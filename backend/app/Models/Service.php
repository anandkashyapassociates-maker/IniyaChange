<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Service extends Model
{
    use HasFactory;

    protected $table = 'services';

    protected $fillable = [
        'service_category_id',
        'name',
        'description',
        'price',
        'gst_rate',
        'slots',
        'duration_minutes',
        'per_slot_price',
        'execution_commission',
        'execution_commission_staff',
        'status',
    ];

    protected $casts = [
        'price' => 'decimal:2',
        'gst_rate' => 'decimal:2',
        'slots' => 'integer',
        'duration_minutes' => 'integer',
        'per_slot_price' => 'decimal:2',
        'execution_commission' => 'decimal:2',
        'execution_commission_staff' => 'array',
    ];

    /**
     * Sub-category to which this service belongs
     */
    public function category(): BelongsTo
    {
        return $this->belongsTo(ServiceCategory::class, 'service_category_id');
    }

    /**
     * Appointment sessions linked to this service
     */
    public function appointmentSessions(): HasMany
    {
        return $this->hasMany(AppointmentSession::class, 'service_id');
    }

    /**
     * Alias for appointment sessions
     */
    public function sessions(): HasMany
    {
        return $this->hasMany(AppointmentSession::class, 'service_id');
    }

    /**
     * Scope for active services
     */
    public function scopeActive($query)
    {
        return $query->where('status', 'active');
    }
}
