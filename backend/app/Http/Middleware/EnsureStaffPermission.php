<?php

namespace App\Http\Middleware;

use App\Models\Admin;
use App\Models\Staff;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureStaffPermission
{
    /**
     * Allow Clinic Admins unconditionally, or allow Staff members who hold
     * at least one of the specified permission keys.
     */
    public function handle(Request $request, Closure $next, string ...$permissions): Response
    {
        $user = $request->user();

        if (! $user) {
            return response()->json([
                'success' => false,
                'message' => 'Unauthenticated.',
            ], 401);
        }

        // Full clinic Admin always has full clinic access
        if ($user instanceof Admin) {
            return $next($request);
        }

        // Staff user must hold at least one required permission
        if ($user instanceof Staff) {
            if (! empty($permissions) && $user->hasAnyPermission($permissions)) {
                return $next($request);
            }

            return response()->json([
                'success' => false,
                'message' => 'Access denied. SuperAdmin permission is required for this section or action.',
                'required_permissions' => $permissions,
            ], 403);
        }

        return response()->json([
            'success' => false,
            'message' => 'Access denied. Administrative or permitted staff privileges required.',
        ], 403);
    }
}
