<?php

namespace App\Models;

use Carbon\Carbon;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

class MasterAppointment extends Model
{
    use HasFactory;

    protected $table = 'master_appointments';

    /**
     * The attributes that are mass assignable.
     *
     * @var list<string>
     */
    protected $fillable = [
        'appointment_number',
        'booking_type',
        'clinic_id',
        'customer_id',
        'appointment_date',
        'sales_team_id',
        'sales_commission',
        'sales_partners',
        'appointment_fees',
        'subtotal_amount',
        'gst_percentage',
        'gst_amount',
        'is_custom_pricing',
        'notes',
        'image',
        'admin_id',
    ];

    /**
     * The accessors to append to the model's array form.
     *
     * @var list<string>
     */
    protected $appends = [
        'image_url',
        'total_paid',
        'total_refunded',
        'net_paid',
        'total_discount',
        'balance_remaining',
        'payment_status',
    ];

    /**
     * Transient flag to avoid recalculation loops when master appointment is being deleted.
     */
    public bool $isDeletingMaster = false;

    /**
     * Boot the model.
     */
    protected static function booted(): void
    {
        static::deleting(function (MasterAppointment $master) {
            $master->isDeletingMaster = true;

            if ($master->image && Storage::disk('public')->exists($master->image)) {
                Storage::disk('public')->delete($master->image);
            }

            // Ensure child sessions, products, and their files & reschedule logs are cleaned up
            foreach ($master->sessions()->get() as $session) {
                $session->delete();
            }
            $master->products()->delete();
        });
    }

    /**
     * Recalculates and updates appointment fees based on all active sessions and added retail products.
     */
    public function recalculateFees(): float
    {
        if ($this->is_custom_pricing) {
            return (float) ($this->appointment_fees ?? 0);
        }

        $packageServices = $this->relationLoaded('packageServices')
            ? $this->packageServices
            : $this->packageServices()->get();
        $sessions = $this->relationLoaded('sessions')
            ? $this->sessions
            : $this->sessions()->with('service')->get();
        $serviceSubtotal = 0.0;

        if ($packageServices->isNotEmpty()) {
            foreach ($packageServices as $pkgSvc) {
                $serviceSubtotal += (float) ($pkgSvc->service_fee ?? 0);
            }
            $standaloneSessions = $sessions->whereNull('master_appointment_service_id');
        } else {
            $standaloneSessions = $sessions;
        }

        foreach ($standaloneSessions as $session) {
            if ($session->consultation_fee !== null && (float) $session->consultation_fee >= 0) {
                $serviceSubtotal += (float) $session->consultation_fee;
            } elseif ($session->service && $session->service->price !== null) {
                $serviceSubtotal += (float) $session->service->price;
            } elseif ($session->payment_amount !== null && (float) $session->payment_amount > 0) {
                $serviceSubtotal += (float) $session->payment_amount;
            }
        }

        $productFee = (float) ($this->relationLoaded('products')
            ? $this->products->sum('total_price')
            : $this->products()->sum('total_price'));

        $gstPct = max(0.0, (float) ($this->gst_percentage ?? 0));
        $gstAmount = round((($serviceSubtotal + $productFee) * $gstPct) / 100, 2);

        $this->subtotal_amount = round($serviceSubtotal + $productFee, 2);
        $this->gst_amount = $gstAmount;
        $this->appointment_fees = round($serviceSubtotal + $gstAmount + $productFee, 2);
        $this->saveQuietly();

        return (float) $this->appointment_fees;
    }

    /**
     * Eager-load relations required to render a full package/appointment invoice/receipt.
     *
     * @return array<int|string, mixed>
     */
    public static function receiptRelations(): array
    {
        return [
            'clinic',
            'customer',
            'salesTeam',
            'admin:id,name,email',
            'payments.admin:id,name,email',
            'products.product.category:id,name,slug',
            'products.product.brand:id,name',
            'packageServices' => function ($pq) {
                $pq->with([
                    'staff:id,staff_code,name,department,designation',
                    'service.category.parent',
                ])->orderBy('id');
            },
            'sessions' => function ($q) {
                $q->with([
                    'staff',
                    'executedBy',
                    'inventoryProduct',
                    'service.category.parent',
                    'packageService',
                    'rescheduleHistories.oldStaff',
                    'rescheduleHistories.newStaff',
                ])->orderBy('session_number');
            },
        ];
    }

    /**
     * Accessor for full image URL.
     */
    public function getImageUrlAttribute(): ?string
    {
        if (! $this->image) {
            return null;
        }

        if (str_starts_with($this->image, 'http://') || str_starts_with($this->image, 'https://')) {
            return $this->image;
        }

        return asset('storage/'.ltrim($this->image, '/'));
    }

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'appointment_date' => 'date:Y-m-d',
            'appointment_fees' => 'decimal:2',
            'subtotal_amount' => 'decimal:2',
            'gst_percentage' => 'decimal:2',
            'gst_amount' => 'decimal:2',
            'sales_commission' => 'decimal:2',
            'sales_partners' => 'array',
        ];
    }

    /**
     * Generates a unique sequential Master Appointment or Counselling Number.
     * Format: MAPT-YYYYMMDD-0001 or CNS-YYYYMMDD-0001
     */
    public static function generateUniqueNumber(?string $date = null, string $bookingType = 'appointment'): string
    {
        $dateStr = $date ? Carbon::parse($date)->format('Ymd') : Carbon::today()->format('Ymd');
        $typeCode = $bookingType === 'counselling' ? 'CNS' : 'MAPT';
        $prefix = "{$typeCode}-{$dateStr}-";

        return DB::transaction(function () use ($prefix) {
            $latest = static::where('appointment_number', 'LIKE', "{$prefix}%")
                ->lockForUpdate()
                ->orderByRaw('CAST(SUBSTRING(appointment_number, -4) AS UNSIGNED) DESC')
                ->first();

            $nextNumber = 1;
            if ($latest && preg_match('/-(\d{4})$/', $latest->appointment_number, $matches)) {
                $nextNumber = ((int) $matches[1]) + 1;
            }

            do {
                $candidate = sprintf('%s%04d', $prefix, $nextNumber);
                $exists = static::where('appointment_number', $candidate)->exists();
                if ($exists) {
                    $nextNumber++;
                }
            } while ($exists);

            return $candidate;
        });
    }

    /**
     * Clinic branch for this master appointment.
     */
    public function clinic(): BelongsTo
    {
        return $this->belongsTo(Clinic::class, 'clinic_id');
    }

    /**
     * Customer associated with this master appointment.
     */
    public function customer(): BelongsTo
    {
        return $this->belongsTo(Customer::class, 'customer_id');
    }

    /**
     * Sales Team / Sales Member.
     */
    public function salesTeam(): BelongsTo
    {
        return $this->belongsTo(SalesMember::class, 'sales_team_id');
    }

    /**
     * Admin who created/manages this appointment.
     */
    public function admin(): BelongsTo
    {
        return $this->belongsTo(Admin::class, 'admin_id');
    }

    /**
     * Individual sessions under this master appointment.
     */
    public function sessions(): HasMany
    {
        return $this->hasMany(AppointmentSession::class, 'master_appointment_id')->orderBy('session_number');
    }

    /**
     * Purchased package services and slot quotas under this master appointment.
     */
    public function packageServices(): HasMany
    {
        return $this->hasMany(MasterAppointmentService::class, 'master_appointment_id')->orderBy('id');
    }

    /**
     * Retail products attached to this master appointment.
     */
    public function products(): HasMany
    {
        return $this->hasMany(AppointmentProduct::class, 'master_appointment_id')->orderBy('id');
    }

    /**
     * Recorded patient payments for this appointment.
     */
    public function payments(): HasMany
    {
        return $this->hasMany(AppointmentPayment::class, 'master_appointment_id')->orderBy('id', 'desc');
    }

    /**
     * Recorded refunds issued for this appointment.
     */
    public function refunds(): HasMany
    {
        return $this->hasMany(Refund::class, 'master_appointment_id')->orderBy('id', 'desc');
    }

    /**
     * Accessor for cumulative amount refunded so far.
     */
    public function getTotalRefundedAttribute(): float
    {
        if ($this->relationLoaded('refunds')) {
            return round((float) $this->refunds->sum(fn ($r) => (float) $r->refund_amount), 2);
        }

        return round((float) $this->refunds()->sum('refund_amount'), 2);
    }

    /**
     * Accessor for net paid amount (Total Paid - Total Refunded).
     */
    public function getNetPaidAttribute(): float
    {
        return round(max(0.0, $this->total_paid - $this->total_refunded), 2);
    }

    /**
     * Accessor for cumulative amount paid so far.
     */
    public function getTotalPaidAttribute(): float
    {
        if ($this->relationLoaded('payments')) {
            if ($this->payments->isNotEmpty()) {
                return (float) $this->payments->sum(fn ($p) => (float) $p->amount);
            }
        } elseif ($this->payments()->exists()) {
            return (float) $this->payments()->sum('amount');
        }

        // Fallback for appointments recorded prior to payment ledger table
        if ($this->relationLoaded('sessions')) {
            return (float) $this->sessions->sum(fn ($s) => (float) ($s->payment_amount ?? 0));
        }

        return (float) $this->sessions()->sum('payment_amount');
    }

    /**
     * Accessor for cumulative discount granted across appointment payments.
     */
    public function getTotalDiscountAttribute(): float
    {
        if ($this->relationLoaded('payments')) {
            return (float) $this->payments->sum(
                fn ($p) => (float) ($p->service_discount ?? 0) + (float) ($p->product_discount ?? 0)
            );
        }

        if ($this->payments()->exists()) {
            return (float) $this->payments()->reorder()->selectRaw('COALESCE(SUM(COALESCE(service_discount, 0) + COALESCE(product_discount, 0)), 0) as total_disc')->value('total_disc');
        }

        return 0.0;
    }

    /**
     * Accessor for remaining balance due.
     */
    public function getBalanceRemainingAttribute(): float
    {
        $fee = (float) ($this->appointment_fees ?? 0);
        return max(0.0, $fee - ($this->total_paid + $this->total_discount));
    }

    /**
     * Accessor for payment status: paid, partial, or unpaid.
     */
    public function getPaymentStatusAttribute(): string
    {
        $fee = (float) ($this->appointment_fees ?? 0);
        $settled = $this->total_paid + $this->total_discount;
        if ($fee > 0 && $settled >= ($fee - 0.01)) {
            return 'paid';
        }
        if ($settled > 0) {
            return 'partial';
        }
        return 'unpaid';
    }
}
