<?php

namespace App\Models;

use Carbon\Carbon;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Facades\DB;

class Refund extends Model
{
    use HasFactory;

    public const TYPE_PACKAGE = 'package';
    public const TYPE_COUNSELLING = 'counselling';
    public const TYPE_RETAIL_PRODUCT = 'retail_product';
    public const TYPE_OPEN_BOOKING = 'open_booking';

    protected $table = 'refunds';

    protected $fillable = [
        'refund_number',
        'refund_type',
        'master_appointment_id',
        'product_sale_id',
        'open_booking_id',
        'clinic_id',
        'customer_id',
        'admin_id',
        'refund_amount',
        'refund_mode',
        'refund_date',
        'reason',
        'notes',
        'returned_items',
        'reversed_staff_biz',
        'restock_inventory',
        'cancel_pending_sessions',
        'status',
    ];

    protected function casts(): array
    {
        return [
            'refund_amount' => 'decimal:2',
            'refund_date' => 'date:Y-m-d',
            'returned_items' => 'array',
            'reversed_staff_biz' => 'array',
            'restock_inventory' => 'boolean',
            'cancel_pending_sessions' => 'boolean',
        ];
    }

    public static function generateUniqueNumber(?string $date = null): string
    {
        $dateStr = $date ? Carbon::parse($date)->format('Ymd') : Carbon::today()->format('Ymd');
        $prefix = "REF-{$dateStr}-";

        return DB::transaction(function () use ($prefix) {
            $latest = static::where('refund_number', 'LIKE', "{$prefix}%")
                ->lockForUpdate()
                ->orderByRaw('CAST(SUBSTRING(refund_number, -4) AS UNSIGNED) DESC')
                ->first();

            $nextNumber = 1;
            if ($latest && preg_match('/-(\d{4})$/', $latest->refund_number, $matches)) {
                $nextNumber = ((int) $matches[1]) + 1;
            }

            do {
                $candidate = sprintf('%s%04d', $prefix, $nextNumber);
                $exists = static::where('refund_number', $candidate)->exists();
                if ($exists) {
                    $nextNumber++;
                }
            } while ($exists);

            return $candidate;
        });
    }

    public function masterAppointment(): BelongsTo
    {
        return $this->belongsTo(MasterAppointment::class, 'master_appointment_id');
    }

    public function productSale(): BelongsTo
    {
        return $this->belongsTo(ProductSale::class, 'product_sale_id');
    }

    public function openBooking(): BelongsTo
    {
        return $this->belongsTo(OpenBooking::class, 'open_booking_id');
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
}
