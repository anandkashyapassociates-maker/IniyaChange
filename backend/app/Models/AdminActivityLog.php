<?php

namespace App\Models;

use Carbon\Carbon;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Schema;

class AdminActivityLog extends Model
{
    public const LOG_FILE_PREFIX = 'clinic_activity-';

    protected $table = 'admin_activity_logs';

    protected $fillable = [
        'actor_type',
        'actor_name',
        'actor_email',
        'actor_id',
        'clinic_id',
        'action',
        'method',
        'route_path',
        'description',
        'ip_address',
        'user_agent',
    ];

    public function clinic(): BelongsTo
    {
        return $this->belongsTo(Clinic::class, 'clinic_id');
    }

    /**
     * Record an audit event in both `admin_activity_logs` DB table and daily `.log` file.
     */
    public static function record(
        string $actorType,
        int $actorId,
        string $action,
        string $description,
        ?Request $request = null,
        ?int $clinicId = null,
        ?string $actorName = null,
        ?string $actorEmail = null
    ): self {
        $reqUser = $request?->user();
        $resolvedName = $actorName;
        $resolvedEmail = $actorEmail;
        $resolvedClinicId = $clinicId;

        if ($reqUser && (int) ($reqUser->id ?? 0) === $actorId) {
            $resolvedName = $resolvedName ?: ($reqUser->name ?? null);
            $resolvedEmail = $resolvedEmail ?: ($reqUser->email ?? null);
            if ($resolvedClinicId === null && ! empty($reqUser->clinic_id)) {
                $resolvedClinicId = (int) $reqUser->clinic_id;
            }
        }

        if ($resolvedName === null || ($resolvedClinicId === null && in_array(strtolower($actorType), ['admin', 'staff'], true))) {
            $normalized = strtolower($actorType);
            if ($normalized === 'admin') {
                $a = Admin::find($actorId, ['id', 'name', 'email', 'clinic_id']);
                $resolvedName = $resolvedName ?: $a?->name;
                $resolvedEmail = $resolvedEmail ?: $a?->email;
                $resolvedClinicId = $resolvedClinicId ?? ($a?->clinic_id ? (int) $a->clinic_id : null);
            } elseif ($normalized === 'staff') {
                $s = Staff::find($actorId, ['id', 'name', 'email', 'clinic_id']);
                $resolvedName = $resolvedName ?: $s?->name;
                $resolvedEmail = $resolvedEmail ?: $s?->email;
                $resolvedClinicId = $resolvedClinicId ?? ($s?->clinic_id ? (int) $s->clinic_id : null);
            } elseif (in_array($normalized, ['super_admin', 'superadmin'], true)) {
                $sa = SuperAdmin::find($actorId, ['id', 'name', 'email']);
                $resolvedName = $resolvedName ?: $sa?->name;
                $resolvedEmail = $resolvedEmail ?: $sa?->email;
            }
        }

        $payload = [
            'actor_type' => $actorType,
            'actor_id' => $actorId,
            'action' => substr($action, 0, 60),
            'description' => $description,
            'ip_address' => $request ? $request->ip() : null,
            'user_agent' => $request ? substr((string) $request->userAgent(), 0, 500) : null,
        ];

        $method = $request?->method();
        $routePath = $request ? substr($request->path(), 0, 255) : null;

        if (Schema::hasColumn('admin_activity_logs', 'clinic_id')) {
            $payload['clinic_id'] = $resolvedClinicId;
            $payload['actor_name'] = $resolvedName ? substr($resolvedName, 0, 150) : null;
            $payload['actor_email'] = $resolvedEmail ? substr($resolvedEmail, 0, 150) : null;
            $payload['method'] = $method ? substr($method, 0, 12) : null;
            $payload['route_path'] = $routePath;
        }

        $entry = static::create($payload);

        if ($request) {
            $request->attributes->set('_activity_logged', true);
        }

        self::appendToDailyLogFile(
            $actorType,
            $actorId,
            $resolvedName,
            $resolvedClinicId,
            $action,
            $description,
            $method,
            $routePath,
            $payload['ip_address']
        );

        // Once-per-day lazy cleanup if retention setting > 0
        self::runLazyAutoPruneIfDue();

        return $entry;
    }

    /**
     * Append a structured human-readable audit line into storage/logs/clinic_activity-YYYY-MM-DD.log.
     */
    public static function appendToDailyLogFile(
        string $actorType,
        int $actorId,
        ?string $actorName,
        ?int $clinicId,
        string $action,
        string $description,
        ?string $method = null,
        ?string $routePath = null,
        ?string $ip = null
    ): void {
        try {
            $logDir = storage_path('logs');
            if (! is_dir($logDir)) {
                @mkdir($logDir, 0775, true);
            }

            $today = Carbon::now()->format('Y-m-d');
            $timestamp = Carbon::now()->format('Y-m-d H:i:s');
            $filePath = $logDir . DIRECTORY_SEPARATOR . self::LOG_FILE_PREFIX . $today . '.log';

            $clinicTag = $clinicId ? "Clinic:#{$clinicId}" : 'Global';
            $actorLabel = strtoupper($actorType) . ': ' . ($actorName ?: "#{$actorId}") . " (#{$actorId})";
            $cleanDesc = str_replace(["\r", "\n"], ' ', trim($description));
            $httpTag = ($method && $routePath) ? " | {$method} /{$routePath}" : '';
            $ipTag = $ip ? " | IP:{$ip}" : '';

            $line = "[{$timestamp}] [{$clinicTag}] [{$actorLabel}] [{$action}] {$cleanDesc}{$httpTag}{$ipTag}" . PHP_EOL;
            @file_put_contents($filePath, $line, FILE_APPEND | LOCK_EX);
        } catch (\Throwable) {
            // Never break business request if log file write fails
        }
    }

    /**
     * Delete DB audit logs and daily `.log` files older than the given number of days.
     * Pass 0 to purge all logs/files created before right now.
     *
     * @return array{days: int, cutoff: string, deleted_db_rows: int, deleted_files: int, freed_bytes: int}
     */
    public static function pruneOlderThan(int $days, bool $deleteFiles = true): array
    {
        $safeDays = max(0, $days);
        $cutoff = $safeDays === 0 ? Carbon::now() : Carbon::now()->subDays($safeDays);
        $cutoffDateStr = $cutoff->toDateString();

        $deletedDb = 0;
        if (Schema::hasTable('admin_activity_logs')) {
            do {
                $ids = static::where('created_at', '<', $cutoff)
                    ->limit(1000)
                    ->pluck('id')
                    ->all();
                if (empty($ids)) {
                    break;
                }
                $deletedDb += static::whereIn('id', $ids)->delete();
            } while (count($ids) === 1000);
        }

        $deletedFiles = 0;
        $freedBytes = 0;
        if ($deleteFiles) {
            $logDir = storage_path('logs');
            if (is_dir($logDir)) {
                foreach (File::files($logDir) as $file) {
                    $name = $file->getFilename();
                    if (! preg_match('/^clinic_activity-(\d{4}-\d{2}-\d{2})\.log$/', $name, $m)) {
                        continue;
                    }
                    $fileDate = $m[1];
                    $shouldDelete = $safeDays === 0
                        ? $fileDate <= $cutoffDateStr
                        : $fileDate < $cutoffDateStr;
                    if ($shouldDelete) {
                        $size = $file->getSize() ?: 0;
                        if (@unlink($file->getPathname())) {
                            $deletedFiles++;
                            $freedBytes += $size;
                        }
                    }
                }
            }
        }

        return [
            'days' => $safeDays,
            'cutoff' => $cutoff->toDateTimeString(),
            'deleted_db_rows' => $deletedDb,
            'deleted_files' => $deletedFiles,
            'freed_bytes' => $freedBytes,
        ];
    }

    /**
     * List generated daily clinic activity `.log` files sorted newest-first.
     *
     * @return array<int, array{filename: string, date: string, size_bytes: int}>
     */
    public static function listDailyLogFiles(): array
    {
        $logDir = storage_path('logs');
        if (! is_dir($logDir)) {
            return [];
        }

        $files = [];
        foreach (File::files($logDir) as $file) {
            $name = $file->getFilename();
            if (preg_match('/^clinic_activity-(\d{4}-\d{2}-\d{2})\.log$/', $name, $m)) {
                $files[] = [
                    'filename' => $name,
                    'date' => $m[1],
                    'size_bytes' => (int) ($file->getSize() ?: 0),
                ];
            }
        }

        usort($files, fn ($a, $b) => strcmp($b['date'], $a['date']));

        return $files;
    }

    protected static function runLazyAutoPruneIfDue(): void
    {
        try {
            $today = Carbon::today()->toDateString();
            $cacheKey = 'activity_logs_last_auto_prune_date';
            if (Cache::get($cacheKey) === $today) {
                return;
            }
            Cache::put($cacheKey, $today, now()->addHours(24));

            $retentionDays = SystemSetting::getActivityLogRetentionDays();
            if ($retentionDays > 0) {
                self::pruneOlderThan($retentionDays, true);
            }
        } catch (\Throwable) {
            // Skip silently
        }
    }
}
