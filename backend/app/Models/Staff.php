<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Laravel\Sanctum\HasApiTokens;
use App\Support\StaffPermissionCatalog;

class Staff extends Authenticatable
{
    use HasApiTokens, HasFactory, Notifiable;

    protected $table = 'staff';

    public const STATUS_ACTIVE = 'active';

    public const STATUS_INACTIVE = 'inactive';

    public const STATUS_BLOCKED = 'blocked';

    /**
     * The attributes that are mass assignable.
     *
     * @var list<string>
     */
    protected $fillable = [
        'staff_code',
        'clinic_id',
        'name',
        'email',
        'password',
        'mobile',
        'department',
        'designation',
        'employment_type',
        'joining_date',
        'address',
        'profile_photo',
        'status',
        'is_active',
        'last_login_at',
        'created_by_superadmin_id',
    ];

    /**
     * Appended attributes.
     */
    protected $appends = [
        'image_url',
        'image',
    ];

    /**
     * Accessor for image attribute alias.
     */
    public function getImageAttribute(): ?string
    {
        return $this->profile_photo;
    }

    /**
     * Accessor for full image URL.
     */
    public function getImageUrlAttribute(): ?string
    {
        $photo = $this->profile_photo;
        if (! $photo) {
            return null;
        }

        if (str_starts_with($photo, 'http://') || str_starts_with($photo, 'https://')) {
            return $photo;
        }

        return asset('storage/'.ltrim($photo, '/'));
    }

    /**
     * The attributes that should be hidden for serialization.
     *
     * @var list<string>
     */
    protected $hidden = [
        'password',
        'remember_token',
    ];

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'joining_date' => 'date:Y-m-d',
            'is_active' => 'boolean',
            'last_login_at' => 'datetime',
        ];
    }

    /**
     * Model booted event handlers.
     */
    protected static function booted(): void
    {
        static::saving(function (Staff $staff) {
            // Keep status and is_active in sync
            if ($staff->isDirty('status') && ! $staff->isDirty('is_active')) {
                $staff->is_active = ($staff->status === self::STATUS_ACTIVE);
            } elseif ($staff->isDirty('is_active') && ! $staff->isDirty('status')) {
                if (! $staff->is_active && ($staff->status === null || $staff->status === self::STATUS_ACTIVE)) {
                    $staff->status = self::STATUS_INACTIVE;
                } elseif ($staff->is_active && $staff->status !== self::STATUS_ACTIVE) {
                    $staff->status = self::STATUS_ACTIVE;
                }
            } elseif (! isset($staff->status)) {
                $staff->status = $staff->is_active ? self::STATUS_ACTIVE : self::STATUS_INACTIVE;
            }
        });
    }

    /**
     * Safely generate a unique Staff Code (e.g. STF-0001, STF-0002).
     */
    public static function generateUniqueCode(): string
    {
        return DB::transaction(function () {
            // Find the highest existing STF number using row lock for concurrency safety
            $latestStaff = static::where('staff_code', 'LIKE', 'STF-%')
                ->lockForUpdate()
                ->orderByRaw('CAST(SUBSTRING(staff_code, 5) AS UNSIGNED) DESC')
                ->first();

            $nextNumber = 1;
            if ($latestStaff && preg_match('/^STF-(\d+)$/', $latestStaff->staff_code, $matches)) {
                $nextNumber = ((int) $matches[1]) + 1;
            }

            // Ensure uniqueness
            do {
                $candidate = sprintf('STF-%04d', $nextNumber);
                $exists = static::where('staff_code', $candidate)->exists();
                if ($exists) {
                    $nextNumber++;
                }
            } while ($exists);

            return $candidate;
        });
    }

    /**
     * Clinic branch this staff member is assigned to.
     */
    public function clinic(): BelongsTo
    {
        return $this->belongsTo(Clinic::class, 'clinic_id');
    }

    /**
     * Super Admin who created this staff member.
     */
    public function superAdmin(): BelongsTo
    {
        return $this->belongsTo(SuperAdmin::class, 'created_by_superadmin_id');
    }

    /**
     * Appointment sessions assigned to this staff member.
     */
    public function appointmentSessions(): HasMany
    {
        return $this->hasMany(AppointmentSession::class, 'staff_id');
    }

    /**
     * Payout records disbursed to this staff member.
     */
    public function payouts(): HasMany
    {
        return $this->hasMany(Payout::class, 'staff_id');
    }

    /**
     * KYC submission record for this staff member.
     */
    public function kyc(): HasOne
    {
        return $this->hasOne(StaffKyc::class, 'staff_id');
    }

    /**
     * Custom Admin-sidebar & module permissions assigned by SuperAdmin.
     */
    public function permission(): HasOne
    {
        return $this->hasOne(StaffPermission::class, 'staff_id');
    }

    /**
     * Cache key for resolved effective permissions during a single request.
     *
     * @var array<int, string>|null
     */
    protected ?array $resolvedPermissionsCache = null;

    /**
     * Get the normalized list of permission keys granted to this staff member.
     *
     * @return array<int, string>
     */
    public function getEffectivePermissions(): array
    {
        if ($this->resolvedPermissionsCache !== null) {
            return $this->resolvedPermissionsCache;
        }

        if (! Schema::hasTable('staff_permissions')) {
            $this->resolvedPermissionsCache = [];

            return [];
        }

        $this->loadMissing('permission');
        $raw = $this->permission?->permissions;
        $this->resolvedPermissionsCache = is_array($raw)
            ? StaffPermissionCatalog::sanitize($raw)
            : [];

        return $this->resolvedPermissionsCache;
    }

    public function hasPermission(string $permission): bool
    {
        return in_array($permission, $this->getEffectivePermissions(), true);
    }

    /**
     * @param  array<int, string>  $permissions
     */
    public function hasAnyPermission(array $permissions): bool
    {
        $effective = $this->getEffectivePermissions();
        foreach ($permissions as $perm) {
            if (in_array($perm, $effective, true)) {
                return true;
            }
        }

        return false;
    }

    /**
     * Compute aggregate patient ratings (avg_rating, rating_count) per staff_id
     * from rated appointment_sessions (crediting staff_commissions assignees when present,
     * falling back to executed_by_staff_id ?: staff_id).
     *
     * @param  array<int, int>  $staffIds
     * @return array<int, array{avg_rating: float, rating_count: int}>
     */
    public static function computeRatingsMap(
        array $staffIds = [],
        ?string $startDate = null,
        ?string $endDate = null,
        ?int $clinicId = null
    ): array {
        $wantedSet = ! empty($staffIds)
            ? array_flip(array_map('intval', $staffIds))
            : null;

        $map = [];
        foreach ($staffIds as $sid) {
            $map[(int) $sid] = ['sum' => 0, 'count' => 0];
        }

        $query = DB::table('appointment_sessions as s')
            ->join('master_appointments as ma', 'ma.id', '=', 's.master_appointment_id')
            ->whereNotNull('s.patient_rating')
            ->whereBetween('s.patient_rating', [1, 5])
            ->where('s.status', '!=', AppointmentSession::STATUS_CANCELLED);

        if ($clinicId) {
            $query->where('ma.clinic_id', $clinicId);
        }
        if ($startDate) {
            $query->whereDate('s.session_date', '>=', $startDate);
        }
        if ($endDate) {
            $query->whereDate('s.session_date', '<=', $endDate);
        }

        $sessions = $query->get([
            's.id',
            's.staff_id',
            's.executed_by_staff_id',
            's.patient_rating',
        ]);

        if ($sessions->isEmpty()) {
            $out = [];
            foreach ($map as $sid => $agg) {
                $out[$sid] = ['avg_rating' => 0.0, 'rating_count' => 0];
            }

            return $out;
        }

        $sessionIds = $sessions->pluck('id')->all();
        $execMap = DB::table('staff_commissions')
            ->whereIn('appointment_session_id', $sessionIds)
            ->where('status', '!=', AppointmentSession::STATUS_CANCELLED)
            ->get(['appointment_session_id', 'staff_id'])
            ->groupBy('appointment_session_id');

        // Include multi-execution ratings directly from service_executions when present
        $multiExecs = Schema::hasTable('service_executions')
            ? DB::table('service_executions as se')
                ->whereNotNull('se.patient_rating')
                ->whereBetween('se.patient_rating', [1, 5])
                ->where('se.status', '!=', AppointmentSession::STATUS_CANCELLED)
                ->when($clinicId, fn ($q) => $q->where('se.clinic_id', $clinicId))
                ->when($startDate, fn ($q) => $q->whereDate('se.execution_date', '>=', $startDate))
                ->when($endDate, fn ($q) => $q->whereDate('se.execution_date', '<=', $endDate))
                ->get(['se.id', 'se.appointment_session_id', 'se.executed_by_staff_id', 'se.patient_rating'])
            : collect();

        $sessionsWithMultiExecs = $multiExecs->pluck('appointment_session_id')->unique()->flip();

        if ($multiExecs->isNotEmpty()) {
            $multiCommMap = DB::table('staff_commissions')
                ->whereIn('service_execution_id', $multiExecs->pluck('id')->all())
                ->where('status', '!=', AppointmentSession::STATUS_CANCELLED)
                ->get(['service_execution_id', 'staff_id'])
                ->groupBy('service_execution_id');

            foreach ($multiExecs as $me) {
                $rating = (int) $me->patient_rating;
                $commRows = $multiCommMap->get($me->id);
                if ($commRows && $commRows->isNotEmpty()) {
                    $targetIds = $commRows->pluck('staff_id')->map(fn ($v) => (int) $v)->unique()->all();
                } else {
                    $fallbackId = (int) ($me->executed_by_staff_id ?: 0);
                    $targetIds = $fallbackId > 0 ? [$fallbackId] : [];
                }

                foreach ($targetIds as $sid) {
                    if ($wantedSet !== null && ! isset($wantedSet[$sid])) {
                        continue;
                    }
                    if (! isset($map[$sid])) {
                        $map[$sid] = ['sum' => 0, 'count' => 0];
                    }
                    $map[$sid]['sum'] += $rating;
                    $map[$sid]['count']++;
                }
            }
        }

        foreach ($sessions as $ses) {
            if ($sessionsWithMultiExecs->has($ses->id)) {
                continue;
            }
            $rating = (int) $ses->patient_rating;
            $execRows = $execMap->get($ses->id);
            if ($execRows && $execRows->isNotEmpty()) {
                $targetIds = $execRows->pluck('staff_id')->map(fn ($v) => (int) $v)->unique()->all();
            } else {
                $fallbackId = (int) ($ses->executed_by_staff_id ?: $ses->staff_id);
                $targetIds = $fallbackId > 0 ? [$fallbackId] : [];
            }

            foreach ($targetIds as $sid) {
                if ($wantedSet !== null && ! isset($wantedSet[$sid])) {
                    continue;
                }
                if (! isset($map[$sid])) {
                    $map[$sid] = ['sum' => 0, 'count' => 0];
                }
                $map[$sid]['sum'] += $rating;
                $map[$sid]['count']++;
            }
        }

        $result = [];
        foreach ($map as $sid => $agg) {
            $cnt = (int) $agg['count'];
            $result[$sid] = [
                'avg_rating' => $cnt > 0 ? round($agg['sum'] / $cnt, 2) : 0.0,
                'rating_count' => $cnt,
            ];
        }

        return $result;
    }

    /**
     * Evaluate whether a staff member matches a rating filter key.
     */
    public static function matchesRatingFilter(float $avgRating, int $ratingCount, ?string $filter): bool
    {
        if (! $filter || $filter === 'all') {
            return true;
        }
        if ($filter === 'unrated') {
            return $ratingCount === 0;
        }
        if ($ratingCount === 0) {
            return false;
        }
        if (is_numeric($filter)) {
            $target = (int) $filter;
            if ($target >= 5) {
                return $avgRating >= 4.99;
            }
            if ($target >= 1 && $target <= 4) {
                return $avgRating >= $target && $avgRating < ($target + 1);
            }
        }

        return true;
    }
}
