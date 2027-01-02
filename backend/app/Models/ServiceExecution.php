<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class ServiceExecution extends Model
{
    use HasFactory;

    protected $table = 'service_executions';

    protected $fillable = [
        'clinic_id',
        'customer_id',
        'master_appointment_id',
        'appointment_session_id',
        'service_id',
        'execution_number',
        'execution_date',
        'executed_by_staff_id',
        'quantity_used',
        'slots_used',
        'in_result',
        'total_in_measurement',
        'in_treaty',
        'out_result',
        'total_out_measurement',
        'out_treaty',
        'counselors',
        'patient_rating',
        'patient_feedback',
        'digital_signature',
        'signed_by_name',
        'signed_at',
        'payment_notes',
        'status',
        'created_by_admin_id',
        'created_by_staff_id',
    ];

    protected $appends = [
        'digital_signature_url',
    ];

    protected function casts(): array
    {
        return [
            'clinic_id' => 'integer',
            'customer_id' => 'integer',
            'master_appointment_id' => 'integer',
            'appointment_session_id' => 'integer',
            'service_id' => 'integer',
            'execution_number' => 'integer',
            'execution_date' => 'date:Y-m-d',
            'executed_by_staff_id' => 'integer',
            'quantity_used' => 'integer',
            'slots_used' => 'integer',
            'in_treaty' => 'array',
            'out_treaty' => 'array',
            'counselors' => 'array',
            'patient_rating' => 'integer',
            'signed_at' => 'datetime',
        ];
    }

    public function getDigitalSignatureUrlAttribute(): ?string
    {
        if (! $this->digital_signature) {
            return null;
        }

        if (
            str_starts_with($this->digital_signature, 'http://') ||
            str_starts_with($this->digital_signature, 'https://') ||
            str_starts_with($this->digital_signature, 'data:image/')
        ) {
            return $this->digital_signature;
        }

        return asset('storage/' . ltrim($this->digital_signature, '/'));
    }

    public function clinic(): BelongsTo
    {
        return $this->belongsTo(Clinic::class, 'clinic_id');
    }

    public function appointmentSession(): BelongsTo
    {
        return $this->belongsTo(AppointmentSession::class, 'appointment_session_id');
    }

    public function masterAppointment(): BelongsTo
    {
        return $this->belongsTo(MasterAppointment::class, 'master_appointment_id');
    }

    public function customer(): BelongsTo
    {
        return $this->belongsTo(Customer::class, 'customer_id');
    }

    public function service(): BelongsTo
    {
        return $this->belongsTo(Service::class, 'service_id');
    }

    public function executedBy(): BelongsTo
    {
        return $this->belongsTo(Staff::class, 'executed_by_staff_id');
    }

    public function staffCommissions(): HasMany
    {
        return $this->hasMany(StaffCommission::class, 'service_execution_id')->orderBy('id');
    }
}
