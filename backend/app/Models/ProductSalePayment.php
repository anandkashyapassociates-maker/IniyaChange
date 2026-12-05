<?php

namespace App\Models;

use Carbon\Carbon;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Facades\DB;

class ProductSalePayment extends Model
{
    use HasFactory;

    protected $table = 'product_sale_payments';

    protected $fillable = [
        'receipt_number',
        'product_sale_id',
        'admin_id',
        'amount',
        'discount_amount',
        'payment_date',
        'payment_mode',
        'payment_notes',
        'total_bill_amount',
        'previous_paid_amount',
        'current_paid_amount',
        'balance_remaining',
        'sales_partner_commissions',
    ];

    protected $casts = [
        'payment_date' => 'date:Y-m-d',
        'amount' => 'decimal:2',
        'discount_amount' => 'decimal:2',
        'total_bill_amount' => 'decimal:2',
        'previous_paid_amount' => 'decimal:2',
        'current_paid_amount' => 'decimal:2',
        'balance_remaining' => 'decimal:2',
        'sales_partner_commissions' => 'array',
    ];

    public function productSale(): BelongsTo
    {
        return $this->belongsTo(ProductSale::class, 'product_sale_id');
    }

    public function admin(): BelongsTo
    {
        return $this->belongsTo(Admin::class, 'admin_id');
    }

    /**
     * Generate sequential receipt number (RCP-PRD-PAY-YYYYMMDD-0001).
     */
    public static function generateReceiptNumber(?string $date = null): string
    {
        $dateStr = $date ? Carbon::parse($date)->format('Ymd') : Carbon::today()->format('Ymd');
        $prefix = "RCP-PRD-PAY-{$dateStr}-";

        return DB::transaction(function () use ($prefix) {
            $latest = static::where('receipt_number', 'LIKE', "{$prefix}%")
                ->lockForUpdate()
                ->orderByRaw('CAST(SUBSTRING(receipt_number, -4) AS UNSIGNED) DESC')
                ->first();

            $nextNumber = 1;
            if ($latest && preg_match('/-(\d{4})$/', $latest->receipt_number, $matches)) {
                $nextNumber = ((int) $matches[1]) + 1;
            }

            do {
                $receipt = sprintf('%s%04d', $prefix, $nextNumber);
                $exists = static::where('receipt_number', $receipt)->exists();
                if ($exists) {
                    $nextNumber++;
                }
            } while ($exists);

            return $receipt;
        });
    }
}
