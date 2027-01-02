<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Schema;

class SystemSetting extends Model
{
    public const KEY_SERVICE_GST = 'service_gst_percentage';

    public const DEFAULT_SERVICE_GST = 18.0;

    public const KEY_ACTIVITY_LOG_RETENTION_DAYS = 'activity_log_retention_days';

    public const DEFAULT_ACTIVITY_LOG_RETENTION_DAYS = 90;

    protected $table = 'system_settings';

    protected $fillable = [
        'key',
        'value',
    ];

    public static function getValue(string $key, mixed $default = null): mixed
    {
        if (! Schema::hasTable('system_settings')) {
            return $default;
        }

        $record = static::where('key', $key)->first();

        return $record ? $record->value : $default;
    }

    public static function setValue(string $key, mixed $value): void
    {
        if (! Schema::hasTable('system_settings')) {
            return;
        }

        static::updateOrCreate(
            ['key' => $key],
            ['value' => $value !== null ? (string) $value : null]
        );
    }

    public static function getServiceGstPercentage(): float
    {
        $raw = static::getValue(self::KEY_SERVICE_GST, self::DEFAULT_SERVICE_GST);
        if ($raw === null || $raw === '' || ! is_numeric($raw)) {
            return self::DEFAULT_SERVICE_GST;
        }

        return round(max(0.0, min(100.0, (float) $raw)), 2);
    }

    public static function getActivityLogRetentionDays(): int
    {
        $raw = static::getValue(self::KEY_ACTIVITY_LOG_RETENTION_DAYS, self::DEFAULT_ACTIVITY_LOG_RETENTION_DAYS);
        if ($raw === null || $raw === '' || ! is_numeric($raw)) {
            return self::DEFAULT_ACTIVITY_LOG_RETENTION_DAYS;
        }

        return max(0, min(3650, (int) $raw));
    }
}
