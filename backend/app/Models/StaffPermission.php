<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class StaffPermission extends Model
{
    protected $table = 'staff_permissions';

    protected $fillable = [
        'staff_id',
        'permissions',
        'updated_by_superadmin_id',
    ];

    protected function casts(): array
    {
        return [
            'permissions' => 'array',
        ];
    }

    public function staff(): BelongsTo
    {
        return $this->belongsTo(Staff::class, 'staff_id');
    }

    public function updatedBySuperAdmin(): BelongsTo
    {
        return $this->belongsTo(SuperAdmin::class, 'updated_by_superadmin_id');
    }
}
