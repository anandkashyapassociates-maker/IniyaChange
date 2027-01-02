<?php

use App\Models\AdminActivityLog;
use App\Models\SystemSetting;
use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Artisan::command('activity-logs:prune {--days= : Override retention days}', function () {
    $opt = $this->option('days');
    $days = ($opt !== null && $opt !== '' && is_numeric($opt))
        ? max(0, (int) $opt)
        : SystemSetting::getActivityLogRetentionDays();

    if ($days === 0 && $opt === null) {
        $this->info('Activity log auto-prune is set to Manual Only (0 days). Nothing pruned.');

        return 0;
    }

    $res = AdminActivityLog::pruneOlderThan($days, true);
    $this->info("Pruned {$res['deleted_db_rows']} DB rows and {$res['deleted_files']} log files older than {$res['days']} days (cutoff {$res['cutoff']}).");

    return 0;
})->purpose('Delete admin & staff activity logs and daily .log files older than configured retention duration');

Schedule::command('activity-logs:prune')->dailyAt('02:00');
