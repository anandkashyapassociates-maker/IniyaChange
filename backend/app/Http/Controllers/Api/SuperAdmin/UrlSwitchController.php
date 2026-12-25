<?php

namespace App\Http\Controllers\Api\SuperAdmin;

use App\Http\Controllers\Controller;
use App\Models\SuperAdmin;
use App\Models\UrlSwitch;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;

class UrlSwitchController extends Controller
{
    /**
     * Dual-Server One-Way Switch Endpoints:
     * - Server 1 (VPS): hosts React frontend + Main Backend + db_main
     * - Server 2 (Shared Hosting): initial active Backend + db_secondary
     */
    public static string $defaultMainApiUrl = 'https://theclinicdesks.com/api';

    public static string $defaultSecondaryApiUrl = 'https://apptesting.fun/api';

    /**
     * Relative path inside storage_path() for permanent main-server lock file.
     */
    public static function lockFilePath(): string
    {
        return storage_path('app/main_server.lock');
    }

    /**
     * Check whether this server is permanently locked to Server 1 (Main VPS).
     */
    public static function isLockedToMain(): bool
    {
        return file_exists(self::lockFilePath());
    }

    /**
     * Read lock metadata from main_server.lock if present.
     *
     * @return array<string, mixed>|null
     */
    public static function readLockMeta(): ?array
    {
        $path = self::lockFilePath();
        if (! file_exists($path)) {
            return null;
        }
        $raw = @file_get_contents($path);
        if (! $raw) {
            return ['locked' => true];
        }
        $decoded = json_decode($raw, true);

        return is_array($decoded) ? $decoded : ['locked' => true];
    }

    /**
     * Resolve Server 1 (Main) and Server 2 (Secondary) API URLs safely for both
     * local development and production dual-server hosting.
     *
     * @return array{main_api_url: string, secondary_api_url: string, is_local: bool}
     */
    public static function resolveEndpoints(Request $request): array
    {
        $host = strtolower((string) $request->getHost());
        $isLocalHost = in_array($host, ['localhost', '127.0.0.1'], true);

        $envMain = trim((string) env('MAIN_API_URL', ''));
        $envSecondary = trim((string) env('SECONDARY_API_URL', ''));

        if ($isLocalHost) {
            $localApi = rtrim($request->getSchemeAndHttpHost(), '/').'/api';
            $mainApiUrl = $envMain !== '' ? rtrim($envMain, '/') : $localApi;
            $secondaryApiUrl = $envSecondary !== '' ? rtrim($envSecondary, '/') : $localApi;
        } else {
            $mainApiUrl = rtrim($envMain !== '' ? $envMain : self::$defaultMainApiUrl, '/');
            $secondaryApiUrl = rtrim($envSecondary !== '' ? $envSecondary : self::$defaultSecondaryApiUrl, '/');
        }

        return [
            'main_api_url' => $mainApiUrl,
            'secondary_api_url' => $secondaryApiUrl,
            'is_local' => $isLocalHost,
        ];
    }

    /**
     * Apply non-cacheable headers for dynamic endpoint discovery.
     */
    private function noCacheJson(array $payload, int $status = 200): JsonResponse
    {
        return response()
            ->json($payload, $status)
            ->header('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0')
            ->header('Pragma', 'no-cache')
            ->header('Expires', '0');
    }

    /**
     * Lightweight health endpoint for Server 1 & Server 2 availability monitoring.
     * GET /api/health
     */
    public function health(): JsonResponse
    {
        $dbStatus = 'connected';
        try {
            DB::connection()->getPdo();
        } catch (\Throwable) {
            $dbStatus = 'error';
        }

        return $this->noCacheJson([
            'status' => $dbStatus === 'connected' ? 'ok' : 'degraded',
            'db' => $dbStatus,
            'locked_to_main' => self::isLockedToMain(),
            'timestamp' => now()->toIso8601String(),
        ]);
    }

    /**
     * Public runtime bootstrap endpoint consulted by React before mounting.
     * GET /api/active-endpoint
     */
    public function activeEndpoint(Request $request): JsonResponse
    {
        $endpoints = self::resolveEndpoints($request);
        $isLocked = self::isLockedToMain();
        $activeApiUrl = $isLocked ? $endpoints['main_api_url'] : $endpoints['secondary_api_url'];

        return $this->noCacheJson([
            'success' => true,
            'active_api_url' => $activeApiUrl,
            'main_api_url' => $endpoints['main_api_url'],
            'secondary_api_url' => $endpoints['secondary_api_url'],
            'is_locked_to_main' => $isLocked,
            'lock_meta' => $isLocked ? self::readLockMeta() : null,
        ]);
    }

    /**
     * Protected SuperAdmin status endpoint.
     * GET /api/superadmin/url-switch
     */
    public function status(Request $request): JsonResponse
    {
        $endpoints = self::resolveEndpoints($request);
        $isLocked = self::isLockedToMain();
        $activeApiUrl = $isLocked ? $endpoints['main_api_url'] : $endpoints['secondary_api_url'];

        return $this->noCacheJson([
            'success' => true,
            'is_locked_to_main' => $isLocked,
            'is_active' => $isLocked,
            'active_api_url' => $activeApiUrl,
            'main_api_url' => $endpoints['main_api_url'],
            'secondary_api_url' => $endpoints['secondary_api_url'],
            'api_url' => $activeApiUrl,
            'lock_meta' => $isLocked ? self::readLockMeta() : null,
            'can_turn_off_from_frontend' => false,
        ]);
    }

    /**
     * One-Way Switch Activation (Server 2 -> Server 1 / Main VPS).
     * Verifies either an active Server-1 SuperAdmin Sanctum token OR Server-1 SuperAdmin password
     * (for cross-server switches triggered while the user was logged in on Server 2),
     * verifies Server-1 DB connectivity, and creates storage/app/main_server.lock permanently.
     * POST /api/superadmin/url-switch/activate
     */
    public function activate(Request $request): JsonResponse
    {
        $endpoints = self::resolveEndpoints($request);

        // 1. Authenticate caller against Server 1
        $actor = null;
        $sanctumUser = $request->user('sanctum');
        if ($sanctumUser instanceof SuperAdmin && $sanctumUser->tokenCan('role:superadmin')) {
            $actor = $sanctumUser;
        } else {
            $password = (string) $request->input('password', '');
            $email = trim((string) $request->input('email', ''));

            if ($password === '') {
                return $this->noCacheJson([
                    'success' => false,
                    'requires_password' => true,
                    'message' => 'Main Server SuperAdmin password is required to confirm this one-way switch.',
                ], 401);
            }

            $candidateQuery = SuperAdmin::query();
            if ($email !== '') {
                $candidateQuery->where('email', $email);
            }

            $candidates = $candidateQuery->get();
            foreach ($candidates as $candidate) {
                if (Hash::check($password, (string) $candidate->password)) {
                    $actor = $candidate;
                    break;
                }
            }

            // Fallback: if email didn't match (e.g. different SuperAdmin email on Server 1), try any Server-1 SuperAdmin with matching password only if email was omitted
            if (! $actor && $email === '') {
                foreach (SuperAdmin::all() as $candidate) {
                    if (Hash::check($password, (string) $candidate->password)) {
                        $actor = $candidate;
                        break;
                    }
                }
            }

            if (! $actor) {
                return $this->noCacheJson([
                    'success' => false,
                    'requires_password' => true,
                    'message' => 'Invalid Main Server SuperAdmin credentials. Switch aborted.',
                ], 401);
            }
        }

        // 2. Verify Server 1's own DB connectivity (db_main) BEFORE locking
        try {
            DB::connection()->getPdo();
            DB::select('SELECT 1');
        } catch (\Throwable $e) {
            return $this->noCacheJson([
                'success' => false,
                'message' => 'Main Server database connectivity check failed. Switch aborted: '.$e->getMessage(),
            ], 500);
        }

        // 3. Create permanent main_server.lock (idempotent; never reverses)
        $lockPath = self::lockFilePath();
        $lockDir = dirname($lockPath);
        if (! is_dir($lockDir)) {
            @mkdir($lockDir, 0755, true);
        }

        $meta = self::readLockMeta();
        if (! self::isLockedToMain()) {
            $meta = [
                'locked' => true,
                'locked_at' => now()->toIso8601String(),
                'locked_by_admin_id' => $actor->id,
                'locked_by_email' => $actor->email,
                'main_api_url' => $endpoints['main_api_url'],
                'previous_secondary_api_url' => $endpoints['secondary_api_url'],
            ];

            if (@file_put_contents($lockPath, json_encode($meta, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES), LOCK_EX) === false) {
                return $this->noCacheJson([
                    'success' => false,
                    'message' => 'Failed to create main_server.lock file. Check storage/app write permissions.',
                ], 500);
            }

            // Record active URL in url table if available without altering .env or deleting data
            try {
                $record = UrlSwitch::first();
                if ($record) {
                    $record->api_url = $endpoints['main_api_url'];
                    $record->save();
                }
            } catch (\Throwable) {
                // Non-fatal: main_server.lock is the authoritative switch lock
            }
        }

        return $this->noCacheJson([
            'success' => true,
            'message' => 'Permanently switched to Main Server. Please sign in again.',
            'is_locked_to_main' => true,
            'is_active' => true,
            'active_api_url' => $endpoints['main_api_url'],
            'main_api_url' => $endpoints['main_api_url'],
            'secondary_api_url' => $endpoints['secondary_api_url'],
            'api_url' => $endpoints['main_api_url'],
            'url' => $endpoints['main_api_url'],
            'lock_meta' => $meta,
        ]);
    }

    /**
     * One-way switch cannot be reversed from UI/API.
     * POST /api/superadmin/url-switch/deactivate
     */
    public function deactivate(): JsonResponse
    {
        return $this->noCacheJson([
            'success' => false,
            'message' => 'One-way switch cannot be reversed from the panel. Manual server lock removal (main_server.lock) and redeploy is required.',
        ], 403);
    }

    /**
     * Public status endpoint (backward-compatible).
     * GET /api/url-switch/public-status
     */
    public function publicStatus(Request $request): JsonResponse
    {
        $endpoints = self::resolveEndpoints($request);
        $isLocked = self::isLockedToMain();
        $activeApiUrl = $isLocked ? $endpoints['main_api_url'] : $endpoints['secondary_api_url'];

        return $this->noCacheJson([
            'is_active' => $isLocked,
            'is_locked_to_main' => $isLocked,
            'active_api_url' => $activeApiUrl,
            'api_url' => $activeApiUrl,
            'url' => $activeApiUrl,
        ]);
    }
}
