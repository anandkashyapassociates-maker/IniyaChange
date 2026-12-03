<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class StaffTimeBlock extends Model
{
    use HasFactory;

    protected $table = 'staff_time_blocks';

    protected $fillable = [
        'clinic_id',
        'staff_id',
        'block_date',
        'start_time',
        'duration_minutes',
        'reason',
        'created_by',
    ];

    protected function casts(): array
    {
        return [
            'block_date' => 'date:Y-m-d',
            'duration_minutes' => 'integer',
        ];
    }

    public function staff(): BelongsTo
    {
        return $this->belongsTo(Staff::class, 'staff_id');
    }
}
