<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Facades\Storage;

/**
 * @property int $id
 * @property int $master_appointment_id
 * @property int $session_number
 * @property int|null $service_id
 * @property string|null $treatment_details
 * @property string|null $session_date
 * @property string|null $session_time
 * @property int|null $staff_id
 * @property int|null $executed_by_staff_id
 * @property float|null $staff_commission
 * @property float|null $consultation_fee
 * @property int|null $inventory_product_id
 * @property string|null $image
 * @property string|null $image_url
 * @property string $status
 * @property float|null $payment_amount
 * @property string|null $payment_date
 * @property string|null $payment_mode
 * @property string|null $payment_notes
 */
class AppointmentSession extends Model
{
    use HasFactory;

    protected $table = 'appointment_sessions';

    public const STATUS_PENDING = 'pending';

    public const STATUS_IN_PROGRESS = 'in_progress';

    public const STATUS_COMPLETED = 'completed';

    public const STATUS_CANCELLED = 'cancelled';

    /**
     * All allowed statuses.
     *
     * @var list<string>
     */
    public const ALL_STATUSES = [
        self::STATUS_PENDING,
        self::STATUS_IN_PROGRESS,
        self::STATUS_COMPLETED,
        self::STATUS_CANCELLED,
    ];

    /**
     * The attributes that are mass assignable.
     *
     * @var list<string>
     */
    protected $fillable = [
        'master_appointment_id',
        'master_appointment_service_id',
        'session_number',
        'slot_number',
        'quantity_used',
        'slots_used',
        'service_id',
        'consultation_fee',
        'treatment_details',
        'image',
        'session_date',
        'session_time',
        'duration_minutes',
        'room',
        'request_preference',
        'session_notes',
        'staff_id',
        'executed_by_staff_id',
        'staff_commission',
        'execution_commissions',
        'biz_volume',
        'inventory_product_id',
        'inventory_product_ids',
        'used_products',
        'status',
        'patient_rating',
        'patient_feedback',
        'in_result',
        'total_in_measurement',
        'in_treaty',
        'out_result',
        'total_out_measurement',
        'out_treaty',
        'counselors',
        'digital_signature',
        'signed_by_name',
        'signed_at',
        'payment_amount',
        'payment_date',
        'payment_mode',
        'payment_notes',
    ];

    protected $appends = [
        'selected_products',
        'image_url',
        'digital_signature_url',
    ];

    /**
     * Boot the model.
     */
    protected static function booted(): void
    {
        static::deleting(function (AppointmentSession $session) {
            if ($session->image && Storage::disk('public')->exists($session->image)) {
                Storage::disk('public')->delete($session->image);
            }
            if ($session->digital_signature && Storage::disk('public')->exists($session->digital_signature)) {
                Storage::disk('public')->delete($session->digital_signature);
            }
            $session->rescheduleHistories()->delete();
        });

        static::deleted(function (AppointmentSession $session) {
            if ($session->master_appointment_id) {
                $master = MasterAppointment::find($session->master_appointment_id);
                if ($master && ! $master->isDeletingMaster) {
                    // Re-sequence remaining session numbers
                    $remaining = $master->sessions()->orderBy('session_number')->get();
                    foreach ($remaining as $idx => $s) {
                        $newNum = $idx + 1;
                        if ($s->session_number !== $newNum) {
                            $s->session_number = $newNum;
                            $s->saveQuietly();
                        }
                    }
                    $master->recalculateFees();
                }
            }
        });

        static::saved(function (AppointmentSession $session) {
            if ($session->master_appointment_id) {
                $master = MasterAppointment::find($session->master_appointment_id);
                if ($master && ! $master->isDeletingMaster) {
                    $master->recalculateFees();
                }
            }
        });
    }

    /**
     * Accessor for full session image URL.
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

    public function getDigitalSignatureUrlAttribute(): ?string
    {
        if (! $this->digital_signature) {
            return null;
        }

        if (str_starts_with($this->digital_signature, 'http://') || str_starts_with($this->digital_signature, 'https://') || str_starts_with($this->digital_signature, 'data:image/')) {
            return $this->digital_signature;
        }

        return asset('storage/'.ltrim($this->digital_signature, '/'));
    }

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'session_number' => 'integer',
            'slot_number' => 'integer',
            'duration_minutes' => 'integer',
            'consultation_fee' => 'decimal:2',
            'session_date' => 'date:Y-m-d',
            'staff_commission' => 'decimal:2',
            'execution_commissions' => 'array',
            'inventory_product_ids' => 'array',
            'used_products' => 'array',
            'in_treaty' => 'array',
            'out_treaty' => 'array',
            'counselors' => 'array',
            'patient_rating' => 'integer',
            'signed_at' => 'datetime',
            'payment_amount' => 'decimal:2',
            'payment_date' => 'date:Y-m-d',
        ];
    }

    /**
     * Accessor to return multiple selected inventory product records.
     */
    public function getSelectedProductsAttribute(): array
    {
        $ids = $this->inventory_product_ids;
        if (! empty($ids) && is_array($ids)) {
            return InventoryProduct::whereIn('id', $ids)
                ->select('id', 'product_name', 'business_unit')
                ->get()
                ->toArray();
        }

        if ($this->inventory_product_id) {
            $p = $this->inventoryProduct;

            return $p ? [$p->only(['id', 'product_name', 'business_unit'])] : [];
        }

        return [];
    }

    /**
     * Check if this session can be rescheduled.
     * Only pending sessions are eligible for reschedule.
     */
    public function canBeRescheduled(): bool
    {
        return $this->status === self::STATUS_PENDING;
    }

    /**
     * Parent master appointment.
     */
    public function masterAppointment(): BelongsTo
    {
        return $this->belongsTo(MasterAppointment::class, 'master_appointment_id');
    }

    /**
     * Parent purchased package service (when booked via Running Packages).
     */
    public function packageService(): BelongsTo
    {
        return $this->belongsTo(MasterAppointmentService::class, 'master_appointment_service_id');
    }

    /**
     * Assigned staff member.
     */
    public function staff(): BelongsTo
    {
        return $this->belongsTo(Staff::class, 'staff_id');
    }

    /**
     * Staff member who executed the session.
     */
    public function executedBy(): BelongsTo
    {
        return $this->belongsTo(Staff::class, 'executed_by_staff_id');
    }

    /**
     * Selected inventory product.
     */
    public function inventoryProduct(): BelongsTo
    {
        return $this->belongsTo(InventoryProduct::class, 'inventory_product_id');
    }

    /**
     * Selected clinical service.
     */
    public function service(): BelongsTo
    {
        return $this->belongsTo(Service::class, 'service_id');
    }

    /**
     * Reschedule history records.
     */
    public function rescheduleHistories(): HasMany
    {
        return $this->hasMany(AppointmentRescheduleHistory::class, 'session_id')->orderByDesc('id');
    }

    /**
     * Separate execution staff commissions stored in staff_commissions table.
     */
    public function staffCommissions(): HasMany
    {
        return $this->hasMany(StaffCommission::class, 'appointment_session_id')->orderBy('id');
    }

    /**
     * Multiple executions recorded for this service session.
     */
    public function serviceExecutions(): HasMany
    {
        return $this->hasMany(ServiceExecution::class, 'appointment_session_id')->orderBy('execution_number');
    }

    /**
     * Scope query to sessions actively assigned to or executed by a specific staff member.
     * When executed_by_staff_id is set (e.g. reassigned staff), that staff owns the session,
     * and the previous staff_id loses active ownership.
     * When executed_by_staff_id is null, the original staff_id owns the session.
     */
    public function scopeForStaff($query, int $staffId)
    {
        return $query->where(function ($q) use ($staffId) {
            $q->where('executed_by_staff_id', $staffId)
                ->orWhere(function ($sq) use ($staffId) {
                    $sq->where('staff_id', $staffId)
                        ->whereNull('executed_by_staff_id');
                });
        });
    }

    /**
     * Resolve the single-slot fee for this session based on package service or service config.
     */
    public function resolvePerSlotFee(?MasterAppointmentService $pkgService = null): float
    {
        $pkg = $pkgService ?? $this->packageService;
        if ($pkg) {
            if ($pkg->per_slot_fee !== null && (float) $pkg->per_slot_fee > 0) {
                return round((float) $pkg->per_slot_fee, 2);
            }
            if ((float) ($pkg->service_fee ?? 0) > 0) {
                return round((float) $pkg->service_fee / max(1, (int) ($pkg->slots ?? 1)), 2);
            }
        }

        if ($this->service) {
            if ($this->service->per_slot_price !== null && (float) $this->service->per_slot_price > 0) {
                return round((float) $this->service->per_slot_price, 2);
            }
            if ((float) ($this->service->price ?? 0) > 0) {
                return round((float) $this->service->price / max(1, (int) ($this->service->slots ?? 1)), 2);
            }
        }

        return 0.0;
    }

    /**
     * Resolve how many slots this session occupies (0 if cancelled, 1 if active/uncompleted,
     * or fee-scaled slot count when completed across multiple slots).
     */
    public function resolveSlotsConsumed(?MasterAppointmentService $pkgService = null): int
    {
        if ($this->status === self::STATUS_CANCELLED) {
            return 0;
        }

        if ($this->status !== self::STATUS_COMPLETED) {
            return 1;
        }

        $perSlot = $this->resolvePerSlotFee($pkgService);
        if ($perSlot > 0 && (float) ($this->consultation_fee ?? 0) > $perSlot) {
            return max(1, (int) round((float) $this->consultation_fee / $perSlot));
        }

        return 1;
    }

    /**
     * Resolve the single-slot revenue / business volume for this session.
     */
    public function resolveSlotBusinessVolume(): float
    {
        if ($this->consultation_fee !== null && (float) $this->consultation_fee > 0) {
            return round((float) $this->consultation_fee, 2);
        }

        return $this->resolvePerSlotFee();
    }
}
