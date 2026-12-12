<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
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
        'slots',
        'service_fee',
        'per_slot_fee',
        'treatment_details',
    ];

    protected function casts(): array
    {
        return [
            'slots' => 'integer',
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
