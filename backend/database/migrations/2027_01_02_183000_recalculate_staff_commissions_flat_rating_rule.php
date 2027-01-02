<?php

use App\Models\StaffCommission;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        // Recalculate existing staff_commissions rows to the flat rating rule:
        // Rating 3, 4, or 5 => factor = 1 (full service commission, no multiplier)
        // Rating 1 or 2     => factor = 0 (no commission below 3 stars)
        $groups = DB::table('staff_commissions as sc')
            ->leftJoin('service_executions as se', 'se.id', '=', 'sc.service_execution_id')
            ->leftJoin('appointment_sessions as s', 's.id', '=', 'sc.appointment_session_id')
            ->select([
                'sc.id',
                'sc.service_execution_id',
                'sc.appointment_session_id',
                'sc.quantity_used',
                'sc.base_commission',
                'se.patient_rating as exec_rating',
                's.patient_rating as sess_rating',
            ])
            ->orderBy('sc.id')
            ->get()
            ->groupBy(function ($row) {
                return $row->service_execution_id
                    ? 'exec:' . $row->service_execution_id
                    : 'sess:' . ($row->appointment_session_id ?? $row->id);
            });

        foreach ($groups as $rows) {
            $first = $rows->first();
            $rawRating = $first->exec_rating ?? $first->sess_rating;
            $factor = StaffCommission::resolveRatingFactor($rawRating !== null ? (int) $rawRating : null);
            $qty = max(1, (int) ($first->quantity_used ?? 1));
            $baseComm = round((float) ($first->base_commission ?? 0), 2);
            $totalPool = round($baseComm * $qty * $factor, 2);

            $count = $rows->count();
            $baseShare = floor(($totalPool / $count) * 100) / 100;
            $remainder = round($totalPool - ($baseShare * $count), 2);
            $sharePct = round(100 / $count, 2);

            foreach ($rows->values() as $idx => $row) {
                $amt = $idx === 0 ? round($baseShare + $remainder, 2) : round($baseShare, 2);
                DB::table('staff_commissions')
                    ->where('id', $row->id)
                    ->update([
                        'rating_multiplier' => $factor,
                        'total_commission' => $totalPool,
                        'share_percentage' => $sharePct,
                        'commission_amount' => $amt,
                    ]);
            }
        }
    }

    public function down(): void
    {
        // Historical commission recalculation is forward-only
    }
};
