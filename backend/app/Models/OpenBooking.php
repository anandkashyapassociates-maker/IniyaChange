<?php

namespace App\Models;

use Carbon\Carbon;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Facades\DB;

class OpenBooking extends Model
{
    use HasFactory;

    public const STATUS_ACTIVE = 'active';
    public const STATUS_CONVERTED = 'converted';
    public const STATUS_REFUNDED = 'refunded';

    protected $table = 'open_bookings';

    protected $fillable = [
        'open_booking_number',
        'receipt_number',
        'clinic_id',
        'customer_id',
        'admin_id',
        'package_name',
        'booking_date',
        'package_amount',
        'subtotal_amount',
        'gst_percentage',
        'gst_amount',
        'paid_amount',
        'balance_amount',
        'payment_mode',
        'sales_partners',
        'staff_commission_total',
        'notes',
        'status',
        'converted_master_appointment_id',
        'converted_at',
        'refunded_at',
        'refund_note',
        'refunded_by_admin_id',
    ];

    protected function casts(): array
    {
        return [
            'booking_date' => 'date:Y-m-d',
            'package_amount' => 'decimal:2',
            'subtotal_amount' => 'decimal:2',
            'gst_percentage' => 'decimal:2',
            'gst_amount' => 'decimal:2',
            'paid_amount' => 'decimal:2',
            'balance_amount' => 'decimal:2',
            'sales_partners' => 'array',
            'staff_commission_total' => 'decimal:2',
            'converted_at' => 'datetime',
            'refunded_at' => 'datetime',
        ];
    }

    public function clinic(): BelongsTo
    {
        return $this->belongsTo(Clinic::class, 'clinic_id');
    }

    public function customer(): BelongsTo
    {
        return $this->belongsTo(Customer::class, 'customer_id');
    }

    public function admin(): BelongsTo
    {
        return $this->belongsTo(Admin::class, 'admin_id');
    }

    public function convertedMasterAppointment(): BelongsTo
    {
        return $this->belongsTo(MasterAppointment::class, 'converted_master_appointment_id');
    }

    /**
     * Generate sequential unique Open Booking & Advance Receipt numbers for a date.
     * Format: OBK-YYYYMMDD-0001 and RCP-OBK-YYYYMMDD-0001
     *
     * @return array{open_booking_number: string, receipt_number: string}
     */
    public static function generateNumbers(?string $date = null): array
    {
        $dateStr = $date ? Carbon::parse($date)->format('Ymd') : Carbon::today()->format('Ymd');
        $obkPrefix = "OBK-{$dateStr}-";
        $rcpPrefix = "RCP-OBK-{$dateStr}-";

        return DB::transaction(function () use ($obkPrefix, $rcpPrefix) {
            $latestObk = static::where('open_booking_number', 'LIKE', "{$obkPrefix}%")
                ->lockForUpdate()
                ->orderByRaw('CAST(SUBSTRING(open_booking_number, -4) AS UNSIGNED) DESC')
                ->value('open_booking_number');

            $latestRcp = static::where('receipt_number', 'LIKE', "{$rcpPrefix}%")
                ->lockForUpdate()
                ->orderByRaw('CAST(SUBSTRING(receipt_number, -4) AS UNSIGNED) DESC')
                ->value('receipt_number');

            $nextSeq = max(
                $latestObk ? ((int) substr($latestObk, -4)) + 1 : 1,
                $latestRcp ? ((int) substr($latestRcp, -4)) + 1 : 1
            );

            $suffix = str_pad((string) $nextSeq, 4, '0', STR_PAD_LEFT);

            return [
                'open_booking_number' => $obkPrefix . $suffix,
                'receipt_number' => $rcpPrefix . $suffix,
            ];
        });
    }
}
