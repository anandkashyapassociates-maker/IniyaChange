<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Facades\DB;

class StaffCommission extends Model
{
    use HasFactory;

    protected $table = 'staff_commissions';

    protected $fillable = [
        'clinic_id',
        'master_appointment_id',
        'appointment_session_id',
        'service_execution_id',
        'service_id',
        'staff_id',
        'added_by_admin_id',
        'quantity_used',
        'rating_multiplier',
        'base_commission',
        'total_commission',
        'share_percentage',
        'commission_amount',
        'status',
    ];

    protected $casts = [
        'clinic_id' => 'integer',
        'master_appointment_id' => 'integer',
        'appointment_session_id' => 'integer',
        'service_execution_id' => 'integer',
        'service_id' => 'integer',
        'staff_id' => 'integer',
        'added_by_admin_id' => 'integer',
        'quantity_used' => 'integer',
        'rating_multiplier' => 'integer',
        'base_commission' => 'decimal:2',
        'total_commission' => 'decimal:2',
        'share_percentage' => 'decimal:2',
        'commission_amount' => 'decimal:2',
    ];

    public function staff(): BelongsTo
    {
        return $this->belongsTo(Staff::class, 'staff_id');
    }

    public function service(): BelongsTo
    {
        return $this->belongsTo(Service::class, 'service_id');
    }

    public function session(): BelongsTo
    {
        return $this->belongsTo(AppointmentSession::class, 'appointment_session_id');
    }

    public function execution(): BelongsTo
    {
        return $this->belongsTo(ServiceExecution::class, 'service_execution_id');
    }

    public function masterAppointment(): BelongsTo
    {
        return $this->belongsTo(MasterAppointment::class, 'master_appointment_id');
    }

    /**
     * Synchronize staff_commissions rows for a specific ServiceExecution record and equally divide
     * (service.execution_commission * quantityUsed * ratingMultiplier) across all assigned staff members.
     *
     * @param  array<int, int|string>  $staffIds
     * @return \Illuminate\Database\Eloquent\Collection<int, self>
     */
    public static function syncForExecution(
        ServiceExecution $execution,
        array $staffIds,
        ?int $quantityUsed = null,
        ?int $adminId = null,
        ?int $ratingOverride = null
    ) {
        $execution->loadMissing(['service:id,execution_commission', 'masterAppointment:id,clinic_id']);

        $uniqueIds = array_values(array_unique(array_filter(array_map('intval', $staffIds), fn ($id) => $id > 0)));
        $qty = max(1, (int) ($quantityUsed ?? ($execution->quantity_used > 0 ? $execution->quantity_used : 1)));
        $rawRating = $ratingOverride ?? $execution->patient_rating;
        $rating = ($rawRating !== null && (int) $rawRating >= 1) ? min(5, max(1, (int) $rawRating)) : 1;
        $baseComm = round((float) ($execution->service?->execution_commission ?? 0), 2);
        $totalPool = round($baseComm * $qty * $rating, 2);

        return DB::transaction(function () use ($execution, $uniqueIds, $qty, $rating, $baseComm, $totalPool, $adminId) {
            if (empty($uniqueIds)) {
                static::where('service_execution_id', $execution->id)->delete();

                return static::where('service_execution_id', $execution->id)->get();
            }

            static::where('service_execution_id', $execution->id)
                ->whereNotIn('staff_id', $uniqueIds)
                ->delete();

            $count = count($uniqueIds);
            $baseShare = floor(($totalPool / $count) * 100) / 100;
            $remainder = round($totalPool - ($baseShare * $count), 2);
            $sharePct = round(100 / $count, 2);

            foreach ($uniqueIds as $idx => $sid) {
                $amt = $idx === 0 ? round($baseShare + $remainder, 2) : round($baseShare, 2);

                static::updateOrCreate(
                    [
                        'service_execution_id' => $execution->id,
                        'staff_id' => $sid,
                    ],
                    [
                        'clinic_id' => $execution->clinic_id ?: $execution->masterAppointment?->clinic_id,
                        'master_appointment_id' => $execution->master_appointment_id,
                        'appointment_session_id' => $execution->appointment_session_id,
                        'service_id' => $execution->service_id,
                        'added_by_admin_id' => $adminId,
                        'quantity_used' => $qty,
                        'rating_multiplier' => $rating,
                        'base_commission' => $baseComm,
                        'total_commission' => $totalPool,
                        'share_percentage' => $sharePct,
                        'commission_amount' => $amt,
                        'status' => $execution->status ?? 'pending',
                    ]
                );
            }

            return static::with('staff:id,staff_code,name,department,designation')
                ->where('service_execution_id', $execution->id)
                ->orderBy('id')
                ->get();
        });
    }

    /**
     * Synchronize staff_commissions rows for an appointment session and equally divide
     * (service.execution_commission * quantityUsed * ratingMultiplier) across all assigned staff members.
     *
     * @param  array<int, int|string>  $staffIds
     * @return \Illuminate\Database\Eloquent\Collection<int, self>
     */
    public static function syncForSession(
        AppointmentSession $session,
        array $staffIds,
        ?int $quantityUsed = null,
        ?int $adminId = null,
        ?int $ratingOverride = null
    ) {
        $session->loadMissing(['service:id,execution_commission', 'masterAppointment:id,clinic_id']);

        $uniqueIds = array_values(array_unique(array_filter(array_map('intval', $staffIds), fn ($id) => $id > 0)));
        $qty = max(1, (int) ($quantityUsed ?? ($session->quantity_used > 0 ? $session->quantity_used : 1)));
        $rawRating = $ratingOverride ?? $session->patient_rating;
        $rating = ($rawRating !== null && (int) $rawRating >= 1) ? min(5, max(1, (int) $rawRating)) : 1;
        $baseComm = round((float) ($session->service?->execution_commission ?? 0), 2);
        $totalPool = round($baseComm * $qty * $rating, 2);

        return DB::transaction(function () use ($session, $uniqueIds, $qty, $rating, $baseComm, $totalPool, $adminId) {
            if (empty($uniqueIds)) {
                static::where('appointment_session_id', $session->id)->delete();

                return static::where('appointment_session_id', $session->id)->get();
            }

            static::where('appointment_session_id', $session->id)
                ->whereNotIn('staff_id', $uniqueIds)
                ->delete();

            $count = count($uniqueIds);
            $baseShare = floor(($totalPool / $count) * 100) / 100;
            $remainder = round($totalPool - ($baseShare * $count), 2);
            $sharePct = round(100 / $count, 2);

            foreach ($uniqueIds as $idx => $sid) {
                $amt = $idx === 0 ? round($baseShare + $remainder, 2) : round($baseShare, 2);

                static::updateOrCreate(
                    [
                        'appointment_session_id' => $session->id,
                        'staff_id' => $sid,
                    ],
                    [
                        'clinic_id' => $session->masterAppointment?->clinic_id,
                        'master_appointment_id' => $session->master_appointment_id,
                        'service_id' => $session->service_id,
                        'added_by_admin_id' => $adminId,
                        'quantity_used' => $qty,
                        'rating_multiplier' => $rating,
                        'base_commission' => $baseComm,
                        'total_commission' => $totalPool,
                        'share_percentage' => $sharePct,
                        'commission_amount' => $amt,
                        'status' => $session->status ?? 'pending',
                    ]
                );
            }

            return static::with('staff:id,staff_code,name,department,designation')
                ->where('appointment_session_id', $session->id)
                ->orderBy('id')
                ->get();
        });
    }
}
