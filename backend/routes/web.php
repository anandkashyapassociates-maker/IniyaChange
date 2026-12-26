<?php

use App\Http\Controllers\StorageFileController;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Route;

// 1. One-click browser helper to create storage symlink without SSH/Terminal
Route::get('/fix-storage-link', function () {
    try {
        Artisan::call('storage:link');
        return response()->json([
            'status' => 'success',
            'message' => 'Storage link successfully created!',
            'exists' => file_exists(public_path('storage')),
        ]);
    } catch (\Throwable $e) {
        return response()->json([
            'status' => 'error',
            'message' => $e->getMessage(),
        ], 500);
    }
});

// 2. Storage diagnostic endpoint
Route::get('/debug-storage', [StorageFileController::class, 'debug']);

// 3. Robust storage file streamer (matches GET, HEAD, OPTIONS)
Route::match(['GET', 'HEAD', 'OPTIONS'], '/storage/{path?}', [StorageFileController::class, 'show'])
    ->where('path', '.*');

// 4. SPA Fallback (disabled when running via `php artisan serve` or local backend-only mode)
Route::get('/{any?}', function (?string $any = null) {
    if (PHP_SAPI === 'cli-server' || app()->isLocal()) {
        $path = trim((string) $any, '/');
        $isPanelPath = $path === ''
            || $path === 'admin'
            || str_starts_with($path, 'admin/')
            || $path === 'superadmin'
            || str_starts_with($path, 'superadmin/');

        if ($path === '') {
            return response()->json([
                'status' => 'ok',
                'service' => 'Iniya Backend API',
                'message' => 'Backend API server is running. Access the Admin / Super Admin panel from the frontend URL.',
            ]);
        }

        return response()->json([
            'status' => 'forbidden',
            'message' => $isPanelPath
                ? 'Admin and Super Admin panels cannot be accessed directly from the backend server. Please use the frontend URL.'
                : 'Not found on backend API server. Please use the frontend URL.',
        ], $isPanelPath ? 403 : 404);
    }

    $indexPath = public_path('index.html');
    if (file_exists($indexPath)) {
        return response()->file($indexPath, [
            'Content-Type' => 'text/html; charset=UTF-8',
        ]);
    }

    return view('welcome');
})->where('any', '^(?!api|sanctum|up|fix-storage-link|debug-storage|storage).*$');
