<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class StaffKyc extends Model
{
    protected $table = 'staff_kycs';

    public const STATUS_PENDING = 'pending';

    public const STATUS_VERIFIED = 'verified';

    public const STATUS_REJECTED = 'rejected';

    protected $fillable = [
        'staff_id',
        'bank_account_holder_name',
        'bank_name',
        'bank_account_number',
        'ifsc_code',
        'bank_branch',
        'aadhaar_number',
        'aadhaar_front_path',
        'aadhaar_back_path',
        'pan_number',
        'pan_card_path',
        'status',
        'rejection_reason',
        'submitted_at',
        'verified_at',
        'verified_by_superadmin_id',
    ];

    protected $appends = [
        'aadhaar_front_url',
        'aadhaar_back_url',
        'pan_card_url',
    ];

    protected function casts(): array
    {
        return [
            'submitted_at' => 'datetime',
            'verified_at' => 'datetime',
        ];
    }

    public function getAadhaarFrontUrlAttribute(): ?string
    {
        return $this->resolvePublicUrl($this->aadhaar_front_path);
    }

    public function getAadhaarBackUrlAttribute(): ?string
    {
        return $this->resolvePublicUrl($this->aadhaar_back_path);
    }

    public function getPanCardUrlAttribute(): ?string
    {
        return $this->resolvePublicUrl($this->pan_card_path);
    }

    private function resolvePublicUrl(?string $path): ?string
    {
        if (! $path) {
            return null;
        }
        if (str_starts_with($path, 'http://') || str_starts_with($path, 'https://')) {
            return $path;
        }

        return asset('storage/' . ltrim($path, '/'));
    }

    public function staff(): BelongsTo
    {
        return $this->belongsTo(Staff::class, 'staff_id');
    }

    public function verifiedBySuperAdmin(): BelongsTo
    {
        return $this->belongsTo(SuperAdmin::class, 'verified_by_superadmin_id');
    }
}
