<?php

use Carbon\Carbon;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('refunds') && ! Schema::hasColumn('refunds', 'open_booking_id')) {
            Schema::table('refunds', function (Blueprint $table) {
                $table->unsignedBigInteger('open_booking_id')->nullable()->after('product_sale_id')->index();
            });
        }

        // Backfill any previously refunded Open Bookings into the refunds ledger
        if (Schema::hasTable('open_bookings') && Schema::hasTable('refunds') && Schema::hasColumn('refunds', 'open_booking_id')) {
            $refundedObs = DB::table('open_bookings')
                ->where('status', 'refunded')
                ->where('paid_amount', '>', 0)
                ->whereNotExists(function ($sub) {
                    $sub->select(DB::raw(1))
                        ->from('refunds')
                        ->whereColumn('refunds.open_booking_id', 'open_bookings.id');
                })
                ->orderBy('id')
                ->get();

            foreach ($refundedObs as $ob) {
                $refundDate = $ob->refunded_at
                    ? Carbon::parse($ob->refunded_at)->toDateString()
                    : ($ob->booking_date ?: Carbon::today()->toDateString());
                $refundNum = \App\Models\Refund::generateUniqueNumber($refundDate);

                DB::table('refunds')->insert([
                    'refund_number' => $refundNum,
                    'refund_type' => 'open_booking',
                    'open_booking_id' => $ob->id,
                    'clinic_id' => $ob->clinic_id,
                    'customer_id' => $ob->customer_id,
                    'admin_id' => $ob->refunded_by_admin_id ?? $ob->admin_id,
                    'refund_amount' => round((float) $ob->paid_amount, 2),
                    'refund_mode' => $ob->payment_mode ?: 'Cash',
                    'refund_date' => $refundDate,
                    'reason' => $ob->refund_note ?: 'Open Booking Refund',
                    'notes' => "Open Booking #{$ob->open_booking_number}" . ($ob->receipt_number ? " | Receipt: {$ob->receipt_number}" : ''),
                    'status' => 'processed',
                    'created_at' => $ob->refunded_at ?? $ob->updated_at ?? now(),
                    'updated_at' => $ob->refunded_at ?? $ob->updated_at ?? now(),
                ]);
            }
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('refunds') && Schema::hasColumn('refunds', 'open_booking_id')) {
            Schema::table('refunds', function (Blueprint $table) {
                $table->dropIndex(['open_booking_id']);
                $table->dropColumn('open_booking_id');
            });
        }
    }
};
