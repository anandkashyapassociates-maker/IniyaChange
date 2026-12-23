<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Collection;

class MasterAppointmentService extends Model
{
    use HasFactory;

    protected $table = 'master_appointment_services';

    protected $fillable = [
        'master_appointment_id',
        'service_id',
        'staff_id',
        'quantity',
        'slots',
        'unit_price',
        'discount',
        'gst_rate',
        'gst_amount',
        'service_fee',
        'per_slot_fee',
        'treatment_details',
    ];

    protected function casts(): array
    {
        return [
            'quantity' => 'integer',
            'slots' => 'integer',
            'unit_price' => 'decimal:2',
            'discount' => 'decimal:2',
            'gst_rate' => 'decimal:2',
            'gst_amount' => 'decimal:2',
            'service_fee' => 'decimal:2',
            'per_slot_fee' => 'decimal:2',
        ];
    }

    public function masterAppointment(): BelongsTo
    {
        return $this->belongsTo(MasterAppointment::class, 'master_appointment_id');
    }

    public function service(): BelongsTo
    {
        return $this->belongsTo(Service::class, 'service_id');
    }

    public function staff(): BelongsTo
    {
        return $this->belongsTo(Staff::class, 'staff_id');
    }

    public function sessions(): HasMany
    {
        return $this->hasMany(AppointmentSession::class, 'master_appointment_service_id')
            ->orderBy('session_number');
    }

    public function machines(): BelongsToMany
    {
        return $this->belongsToMany(Machine::class, 'master_appointment_service_machines')->withTimestamps();
    }

    /**
     * Resolve purchased quantity (falls back to inferring from legacy slots if quantity is null).
     */
    public function resolveQuantity(): int
    {
        if ($this->quantity !== null && (int) $this->quantity > 0) {
            return max(1, (int) $this->quantity);
        }

        $rawSlots = max(1, (int) ($this->slots ?? 1));
        $svcSlots = (int) ($this->service?->slots ?? 0);
        if ($svcSlots > 1 && $rawSlots >= $svcSlots && $rawSlots % $svcSlots === 0) {
            return max(1, intdiv($rawSlots, $svcSlots));
        }

        return $rawSlots;
    }

    /**
     * Count total scheduled/used slots across non-cancelled sessions for this package service.
     */
    public function scheduledSlotsCount(?Collection $activeSessions = null): int
    {
        $active = $activeSessions ?? $this->sessions()
            ->where('status', '!=', AppointmentSession::STATUS_CANCELLED)
            ->with(['service'])
            ->get();

        $sum = (int) $active->sum(fn (AppointmentSession $s) => $s->resolveSlotsConsumed($this));
        $maxSlot = (int) ($active->max('slot_number') ?? 0);

        return max($sum, $maxSlot);
    }
}
