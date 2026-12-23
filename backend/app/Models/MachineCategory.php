<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class MachineCategory extends Model
{
    use HasFactory;

    protected $table = 'machine_categories';

    protected $fillable = [
        'name',
        'description',
        'status',
    ];

    public function machines(): HasMany
    {
        return $this->hasMany(Machine::class, 'machine_category_id');
    }

    public function scopeActive($query)
    {
        return $query->where('status', 'active');
    }
}
