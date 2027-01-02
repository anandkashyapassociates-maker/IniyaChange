<?php

use App\Http\Middleware\AuditMajorActionsMiddleware;
use App\Http\Middleware\EnsureAdmin;
use App\Http\Middleware\EnsureAdminOnly;
use App\Http\Middleware\EnsureStaffPermission;
use App\Http\Middleware\EnsureSuperAdmin;
use App\Models\SuperAdmin;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->redirectGuestsTo(function (Request $request) {
            if ($request->expectsJson() || $request->is('api/*') || PHP_SAPI === 'cli-server' || app()->isLocal()) {
                return null;
            }

            if ($request->is('superadmin', 'superadmin/*')) {
                return '/superadmin';
            }

            return '/admin';
        });

        $middleware->redirectUsersTo(function (Request $request) {
            if ($request->expectsJson() || $request->is('api/*') || PHP_SAPI === 'cli-server' || app()->isLocal()) {
                return null;
            }

            $user = $request->user();
            if ($user instanceof SuperAdmin) {
                return '/superadmin/dashboard';
            }

            return '/admin/dashboard';
        });

        $middleware->appendToGroup('api', AuditMajorActionsMiddleware::class);

        $middleware->alias([
            'auth.superadmin' => EnsureSuperAdmin::class,
            'auth.admin' => EnsureAdmin::class,
            'auth.admin_only' => EnsureAdminOnly::class,
            'auth.permission' => EnsureStaffPermission::class,
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson(),
        );
    })->create();
