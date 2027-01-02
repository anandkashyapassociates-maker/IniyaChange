<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Models\Admin;
use App\Models\AdminActivityLog;
use App\Models\Clinic;
use App\Models\Staff;
use App\Models\SuperAdmin;
use App\Models\SystemSetting;
use App\Support\StaffPermissionCatalog;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Schema;
use Symfony\Component\HttpFoundation\Response;

class ActivityLogController extends Controller
{
    /**
     * List audit activity logs across Admins, Staff, and SuperAdmin with filtering & `.log` file index.
     */
    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        $isSuperAdmin = $user instanceof SuperAdmin || empty($user?->clinic_id);
        $clinicId = $isSuperAdmin
            ? ($request->input('clinic_id') && $request->input('clinic_id') !== 'all' ? (int) $request->input('clinic_id') : null)
            : (int) $user->clinic_id;

        $hasClinicCol = Schema::hasColumn('admin_activity_logs', 'clinic_id');

        $baseQuery = AdminActivityLog::query();
        if ($hasClinicCol) {
            $baseQuery->with('clinic:id,clinic_code,name,branch_name');
            if ($clinicId) {
                $baseQuery->where('clinic_id', $clinicId);
            }
        }

        $actorType = strtolower(trim((string) $request->input('actor_type', 'all')));
        if ($actorType !== '' && $actorType !== 'all') {
            if ($actorType === 'super_admin' || $actorType === 'superadmin') {
                $baseQuery->whereIn('actor_type', ['super_admin', 'superadmin']);
            } else {
                $baseQuery->where('actor_type', $actorType);
            }
        }

        if ($actorId = $request->input('actor_id')) {
            if (is_numeric($actorId) && (int) $actorId > 0) {
                $baseQuery->where('actor_id', (int) $actorId);
            }
        }

        if (($action = trim((string) $request->input('action', 'all'))) !== '' && $action !== 'all') {
            $baseQuery->where('action', $action);
        }

        if ($dateFrom = trim((string) $request->input('date_from', ''))) {
            $baseQuery->whereDate('created_at', '>=', $dateFrom);
        }
        if ($dateTo = trim((string) $request->input('date_to', ''))) {
            $baseQuery->whereDate('created_at', '<=', $dateTo);
        }

        if ($search = trim((string) $request->input('search', ''))) {
            $baseQuery->where(function ($q) use ($search, $hasClinicCol) {
                $q->where('description', 'like', "%{$search}%")
                    ->orWhere('action', 'like', "%{$search}%")
                    ->orWhere('ip_address', 'like', "%{$search}%");
                if ($hasClinicCol) {
                    $q->orWhere('actor_name', 'like', "%{$search}%")
                        ->orWhere('actor_email', 'like', "%{$search}%")
                        ->orWhere('route_path', 'like', "%{$search}%");
                }
            });
        }

        $summaryBase = clone $baseQuery;
        $today = Carbon::today()->toDateString();

        $totalLogs = (clone $summaryBase)->count();
        $todayLogs = (clone $summaryBase)->whereDate('created_at', $today)->count();
        $adminLogs = (clone $summaryBase)->where('actor_type', 'admin')->count();
        $staffLogs = (clone $summaryBase)->where('actor_type', 'staff')->count();
        $superAdminLogs = (clone $summaryBase)->whereIn('actor_type', ['super_admin', 'superadmin'])->count();

        $perPage = max(5, min(100, (int) $request->input('per_page', 20)));
        $logs = $baseQuery->orderByDesc('id')->paginate($perPage);

        // Collect actor lookup fallback for legacy rows missing actor_name
        $adminsQuery = Admin::select('id', 'clinic_id', 'name', 'email')->orderBy('name');
        $staffQuery = Staff::select('id', 'clinic_id', 'staff_code', 'name', 'email')->orderBy('name');
        if ($clinicId) {
            $adminsQuery->where('clinic_id', $clinicId);
            $staffQuery->where('clinic_id', $clinicId);
        }
        $adminsMap = $adminsQuery->get()->keyBy('id');
        $staffMap = $staffQuery->get()->keyBy('id');

        $logs->getCollection()->transform(function (AdminActivityLog $log) use ($adminsMap, $staffMap) {
            if (empty($log->actor_name)) {
                $t = strtolower((string) $log->actor_type);
                if ($t === 'admin' && ($a = $adminsMap->get($log->actor_id))) {
                    $log->actor_name = $a->name;
                    $log->actor_email = $a->email;
                } elseif ($t === 'staff' && ($s = $staffMap->get($log->actor_id))) {
                    $log->actor_name = $s->name;
                    $log->actor_email = $s->email;
                }
            }

            return $log;
        });

        $logFiles = AdminActivityLog::listDailyLogFiles();
        $totalFileBytes = array_sum(array_column($logFiles, 'size_bytes'));

        $actionsQuery = AdminActivityLog::query()->select('action')->distinct()->orderBy('action');
        if ($hasClinicCol && $clinicId) {
            $actionsQuery->where('clinic_id', $clinicId);
        }

        $clinicsQuery = Clinic::where('status', 'active')
            ->select('id', 'clinic_code', 'name', 'branch_name')
            ->orderBy('name');
        if (! $isSuperAdmin && $user?->clinic_id) {
            $clinicsQuery->where('id', (int) $user->clinic_id);
        }

        return response()->json([
            'success' => true,
            'data' => $logs,
            'summary' => [
                'total_logs' => $totalLogs,
                'today_logs' => $todayLogs,
                'admin_logs' => $adminLogs,
                'staff_logs' => $staffLogs,
                'superadmin_logs' => $superAdminLogs,
                'log_files_count' => count($logFiles),
                'log_files_total_bytes' => $totalFileBytes,
            ],
            'log_files' => $logFiles,
            'retention_days' => SystemSetting::getActivityLogRetentionDays(),
            'actions' => $actionsQuery->pluck('action')->values(),
            'actors' => [
                'admins' => $adminsMap->values(),
                'staff' => $staffMap->values(),
            ],
            'clinics' => $clinicsQuery->get(),
        ]);
    }

    /**
     * Save configurable auto-retention duration (days) in system_settings.
     */
    public function updateRetention(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'retention_days' => ['required', 'integer', 'min:0', 'max:3650'],
        ]);

        $days = (int) $validated['retention_days'];
        SystemSetting::setValue(SystemSetting::KEY_ACTIVITY_LOG_RETENTION_DAYS, $days);

        $user = $request->user();
        if ($user) {
            $label = $days === 0 ? 'Manual Only (Disabled Auto-Delete)' : "{$days} days";
            AdminActivityLog::record(
                $user instanceof SuperAdmin ? 'super_admin' : StaffPermissionCatalog::actorType($user),
                (int) $user->id,
                'activity_log_retention_updated',
                "'{$user->name}' updated Activity Log retention policy to: {$label}.",
                $request
            );
        }

        return response()->json([
            'success' => true,
            'message' => $days === 0
                ? 'Retention policy updated to Manual Cleanup Only.'
                : "Auto-retention policy set to {$days} days.",
            'retention_days' => $days,
        ]);
    }

    /**
     * Manually delete DB logs and daily `.log` files older than the selected number of days.
     */
    public function cleanup(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'older_than_days' => ['required', 'integer', 'min:0', 'max:3650'],
        ]);

        $days = (int) $validated['older_than_days'];
        $result = AdminActivityLog::pruneOlderThan($days, true);

        $user = $request->user();
        if ($user) {
            $scopeText = $days === 0 ? 'all historical logs' : "logs older than {$days} days";
            AdminActivityLog::record(
                $user instanceof SuperAdmin ? 'super_admin' : StaffPermissionCatalog::actorType($user),
                (int) $user->id,
                'activity_logs_pruned',
                "'{$user->name}' manually pruned {$scopeText}: removed {$result['deleted_db_rows']} DB entries & {$result['deleted_files']} .log files.",
                $request
            );
        }

        return response()->json([
            'success' => true,
            'message' => "Cleanup complete: deleted {$result['deleted_db_rows']} DB entries and {$result['deleted_files']} log files.",
            'result' => $result,
        ]);
    }

    /**
     * Download a daily `clinic_activity-YYYY-MM-DD.log` file safely.
     */
    public function downloadFile(Request $request, string $filename): Response
    {
        if (! preg_match('/^clinic_activity-\d{4}-\d{2}-\d{2}\.log$/', $filename)) {
            return response()->json(['message' => 'Invalid log file name.'], 422);
        }

        $filePath = storage_path('logs' . DIRECTORY_SEPARATOR . $filename);
        if (! is_file($filePath)) {
            return response()->json(['message' => 'Log file not found.'], 404);
        }

        $user = $request->user();
        $isSuperAdmin = $user instanceof SuperAdmin || empty($user?->clinic_id);

        if ($isSuperAdmin) {
            return response()->download($filePath, $filename, [
                'Content-Type' => 'text/plain; charset=UTF-8',
            ]);
        }

        // Scope downloaded file lines to the Clinic Admin's assigned clinic only
        $clinicTag = "[Clinic:#{$user->clinic_id}]";
        $lines = @file($filePath, FILE_IGNORE_NEW_LINES) ?: [];
        $filtered = array_values(array_filter($lines, fn (string $line) => str_contains($line, $clinicTag)));
        $content = empty($filtered)
            ? "# No activity lines recorded for {$clinicTag} in {$filename}\n"
            : implode(PHP_EOL, $filtered) . PHP_EOL;

        return response($content, 200, [
            'Content-Type' => 'text/plain; charset=UTF-8',
            'Content-Disposition' => 'attachment; filename="clinic_' . $user->clinic_id . '_' . $filename . '"',
        ]);
    }
}
