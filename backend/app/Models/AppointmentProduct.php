<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class AppointmentProduct extends Model
{
    use HasFactory;

    protected $table = 'appointment_products';

    protected $fillable = [
        'master_appointment_id',
        'inventory_product_id',
        'product_name',
        'business_unit',
        'quantity',
        'unit_price',
        'total_price',
        'paid_amount',
        'admin_id',
        'notes',
    ];

    protected function casts(): array
    {
        return [
            'quantity' => 'integer',
            'unit_price' => 'decimal:2',
            'total_price' => 'decimal:2',
            'paid_amount' => 'decimal:2',
        ];
    }

    protected static function booted(): void
    {
        static::saved(function (AppointmentProduct $item) {
            if ($item->master_appointment_id) {
                $master = MasterAppointment::find($item->master_appointment_id);
                if ($master && ! $master->isDeletingMaster) {
                    $master->recalculateFees();
                }
            }
        });

        static::deleted(function (AppointmentProduct $item) {
            if ($item->master_appointment_id) {
                $master = MasterAppointment::find($item->master_appointment_id);
                if ($master && ! $master->isDeletingMaster) {
                    $master->recalculateFees();
                }
            }
        });
    }

    public function masterAppointment(): BelongsTo
    {
        return $this->belongsTo(MasterAppointment::class, 'master_appointment_id');
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(InventoryProduct::class, 'inventory_product_id');
    }

    public function admin(): BelongsTo
    {
        return $this->belongsTo(Admin::class, 'admin_id');
    }
}
