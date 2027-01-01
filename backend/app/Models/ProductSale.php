<?php

namespace App\Models;

use Carbon\Carbon;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Support\Facades\DB;

class ProductSale extends Model
{
    use HasFactory, SoftDeletes;

    protected $table = 'product_sales';

    protected $fillable = [
        'sale_number',
        'receipt_number',
        'clinic_id',
        'customer_id',
        'admin_id',
        'sales_member_id',
        'sales_partner_commissions',
        'sale_date',
        'subtotal',
        'discount_amount',
        'tax_amount',
        'total_amount',
        'paid_amount',
        'payment_mode',
        'payment_status',
        'receipt_status',
        'notes',
    ];

    protected $casts = [
        'sale_date' => 'date:Y-m-d',
        'sales_partner_commissions' => 'array',
        'subtotal' => 'decimal:2',
        'discount_amount' => 'decimal:2',
        'tax_amount' => 'decimal:2',
        'total_amount' => 'decimal:2',
        'paid_amount' => 'decimal:2',
    ];

    protected $appends = [
        'total_refunded',
        'net_paid',
    ];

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

    public function salesMember(): BelongsTo
    {
        return $this->belongsTo(SalesMember::class, 'sales_member_id');
    }

    public function items(): HasMany
    {
        return $this->hasMany(ProductSaleItem::class, 'product_sale_id');
    }

    public function payments(): HasMany
    {
        return $this->hasMany(ProductSalePayment::class, 'product_sale_id')->orderByDesc('id');
    }

    public function stockLogs(): HasMany
    {
        return $this->hasMany(InventoryStockLog::class, 'product_sale_id');
    }

    public function refunds(): HasMany
    {
        return $this->hasMany(Refund::class, 'product_sale_id')->orderByDesc('id');
    }

    public function getTotalRefundedAttribute(): float
    {
        if ($this->relationLoaded('refunds')) {
            return round((float) $this->refunds->sum(fn ($r) => (float) $r->refund_amount), 2);
        }

        return round((float) $this->refunds()->sum('refund_amount'), 2);
    }

    public function getNetPaidAttribute(): float
    {
        return round(max(0.0, (float) ($this->paid_amount ?? 0) - $this->total_refunded), 2);
    }

    /**
     * Generate unique sequential sale number (SL-YYYYMMDD-0001) and receipt number (RCP-PRD-YYYYMMDD-0001).
     */
    public static function generateNumbers(?string $date = null): array
    {
        $dateStr = $date ? Carbon::parse($date)->format('Ymd') : Carbon::today()->format('Ymd');
        $salePrefix = "SL-{$dateStr}-";
        $receiptPrefix = "RCP-PRD-{$dateStr}-";

        return DB::transaction(function () use ($salePrefix, $receiptPrefix) {
            $latest = static::withTrashed()
                ->where('sale_number', 'LIKE', "{$salePrefix}%")
                ->lockForUpdate()
                ->orderByRaw('CAST(SUBSTRING(sale_number, -4) AS UNSIGNED) DESC')
                ->first();

            $nextNumber = 1;
            if ($latest && preg_match('/-(\d{4})$/', $latest->sale_number, $matches)) {
                $nextNumber = ((int) $matches[1]) + 1;
            }

            do {
                $saleNumber = sprintf('%s%04d', $salePrefix, $nextNumber);
                $receiptNumber = sprintf('%s%04d', $receiptPrefix, $nextNumber);
                $exists = static::withTrashed()
                    ->where('sale_number', $saleNumber)
                    ->orWhere('receipt_number', $receiptNumber)
                    ->exists();
                if ($exists) {
                    $nextNumber++;
                }
            } while ($exists);

            return [
                'sale_number' => $saleNumber,
                'receipt_number' => $receiptNumber,
            ];
        });
    }
}
