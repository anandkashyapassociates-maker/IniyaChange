<?php

namespace App\Http\Middleware;

use App\Models\Admin;
use App\Models\AdminActivityLog;
use App\Models\Staff;
use App\Models\SuperAdmin;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class AuditMajorActionsMiddleware
{
    /**
     * Automatically log any mutating Admin, Staff, or SuperAdmin API request
     * that succeeded (2xx) and was not already explicitly logged by its controller.
     */
    public function handle(Request $request, Closure $next): Response
    {
        $response = $next($request);

        if (! in_array($request->method(), ['POST', 'PUT', 'PATCH', 'DELETE'], true)) {
            return $response;
        }

        if ($response->getStatusCode() < 200 || $response->getStatusCode() >= 300) {
            return $response;
        }

        if ($request->attributes->get('_activity_logged')) {
            return $response;
        }

        $path = trim($request->path(), '/');
        if (
            str_contains($path, 'activity-logs/cleanup') ||
            str_contains($path, 'activity-logs/retention') ||
            str_ends_with($path, '/logout') ||
            str_ends_with($path, '/login')
        ) {
            return $response;
        }

        $user = $request->user();
        if (! $user || empty($user->id)) {
            return $response;
        }

        if ($user instanceof SuperAdmin) {
            $actorType = 'super_admin';
        } elseif ($user instanceof Staff) {
            $actorType = 'staff';
        } elseif ($user instanceof Admin) {
            $actorType = 'admin';
        } else {
            return $response;
        }

        $actionSlug = $this->deriveActionSlug($request->method(), $path);
        $actorName = $user->name ?? "#{$user->id}";
        $description = sprintf(
            "%s '%s' performed %s on /%s",
            ucfirst(str_replace('_', ' ', $actorType)),
            $actorName,
            $request->method(),
            $path
        );

        AdminActivityLog::record(
            $actorType,
            (int) $user->id,
            $actionSlug,
            $description,
            $request
        );

        return $response;
    }

    protected function deriveActionSlug(string $method, string $path): string
    {
        $clean = preg_replace('#^api/(superadmin|admin)/#', '', $path) ?? $path;
        $clean = preg_replace('#/\d+(?=/|$)#', '', $clean) ?? $clean;
        $clean = str_replace(['/', '-'], '_', trim($clean, '/'));
        $prefix = match ($method) {
            'POST' => 'create_',
            'PUT', 'PATCH' => 'update_',
            'DELETE' => 'delete_',
            default => '',
        };

        return substr($prefix . ($clean ?: 'action'), 0, 60);
    }
}
