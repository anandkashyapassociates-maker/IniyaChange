<?php

namespace App\Http\Controllers\Api\SuperAdmin;

use App\Http\Controllers\Controller;
use App\Models\Staff;
use App\Models\StaffPermission;
use App\Support\StaffPermissionCatalog;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Schema;

class StaffPermissionController extends Controller
{
    /**
     * Return full permission catalog (Admin Sidebar sections + inside-section actions) & presets.
     */
    public function catalog(): JsonResponse
    {
        return response()->json([
            'success' => true,
            'sections' => StaffPermissionCatalog::sections(),
            'presets' => StaffPermissionCatalog::presets(),
            'all_keys' => StaffPermissionCatalog::allKeys(),
        ]);
    }

    /**
     * List all staff members with clinic info and their current granted permissions summary.
     */
    public function index(Request $request): JsonResponse
    {
        $query = Staff::with(['clinic:id,clinic_code,name,branch_name,location']);

        if (Schema::hasTable('staff_permissions')) {
            $query->with('permission');
        }

        if ($clinicId = $request->input('clinic_id')) {
            if ($clinicId !== 'all' && $clinicId !== '') {
                $query->where('clinic_id', (int) $clinicId);
            }
        }

        if ($search = trim((string) $request->input('search', ''))) {
            $query->where(function ($q) use ($search) {
                $q->where('name', 'like', "%{$search}%")
                    ->orWhere('staff_code', 'like', "%{$search}%")
                    ->orWhere('email', 'like', "%{$search}%")
                    ->orWhere('mobile', 'like', "%{$search}%")
                    ->orWhere('department', 'like', "%{$search}%")
                    ->orWhere('designation', 'like', "%{$search}%");
            });
        }

        if ($status = $request->input('status')) {
            if ($status !== 'all' && in_array($status, ['active', 'inactive', 'blocked'], true)) {
                $query->where('status', $status);
            }
        }

        $totalCatalogKeys = count(StaffPermissionCatalog::allKeys());

        $staffList = $query->orderBy('name', 'asc')->get()->map(function (Staff $staff) use ($totalCatalogKeys) {
            $perms = $staff->getEffectivePermissions();

            return [
                'id' => $staff->id,
                'staff_code' => $staff->staff_code,
                'name' => $staff->name,
                'email' => $staff->email,
                'mobile' => $staff->mobile,
                'department' => $staff->department,
                'designation' => $staff->designation,
                'clinic_id' => $staff->clinic_id,
                'clinic' => $staff->clinic,
                'status' => $staff->status,
                'is_active' => $staff->is_active,
                'image_url' => $staff->image_url,
                'permissions' => $perms,
                'permissions_count' => count($perms),
                'total_permissions' => $totalCatalogKeys,
                'updated_at' => $staff->permission?->updated_at,
            ];
        })->values();

        return response()->json([
            'success' => true,
            'data' => $staffList,
            'sections' => StaffPermissionCatalog::sections(),
            'presets' => StaffPermissionCatalog::presets(),
            'total_permissions' => $totalCatalogKeys,
        ]);
    }

    /**
     * Show detailed permissions for a specific staff member.
     */
    public function show(int $staffId): JsonResponse
    {
        $staff = Staff::with(['clinic:id,clinic_code,name,branch_name,location', 'permission'])->findOrFail($staffId);

        return response()->json([
            'success' => true,
            'staff' => [
                'id' => $staff->id,
                'staff_code' => $staff->staff_code,
                'name' => $staff->name,
                'email' => $staff->email,
                'mobile' => $staff->mobile,
                'department' => $staff->department,
                'designation' => $staff->designation,
                'clinic' => $staff->clinic,
                'status' => $staff->status,
                'image_url' => $staff->image_url,
            ],
            'permissions' => $staff->getEffectivePermissions(),
            'updated_at' => $staff->permission?->updated_at,
        ]);
    }

    /**
     * Update permissions for a specific staff member.
     */
    public function update(Request $request, int $staffId): JsonResponse
    {
        $staff = Staff::findOrFail($staffId);

        $validated = $request->validate([
            'permissions' => ['present', 'array'],
            'permissions.*' => ['string', 'max:120'],
        ]);

        $cleanPermissions = StaffPermissionCatalog::sanitize($validated['permissions'] ?? []);
        $superAdmin = $request->user();

        $record = StaffPermission::updateOrCreate(
            ['staff_id' => $staff->id],
            [
                'permissions' => $cleanPermissions,
                'updated_by_superadmin_id' => $superAdmin?->id,
            ]
        );

        return response()->json([
            'success' => true,
            'message' => "Permissions updated for {$staff->name} ({$staff->staff_code}).",
            'staff_id' => $staff->id,
            'permissions' => $cleanPermissions,
            'permissions_count' => count($cleanPermissions),
            'updated_at' => $record->updated_at,
        ]);
    }

    /**
     * Copy permissions from one staff member to another (or apply to multiple staff IDs).
     */
    public function bulkApply(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'staff_ids' => ['required', 'array', 'min:1'],
            'staff_ids.*' => ['integer', 'exists:staff,id'],
            'permissions' => ['present', 'array'],
            'permissions.*' => ['string', 'max:120'],
        ]);

        $cleanPermissions = StaffPermissionCatalog::sanitize($validated['permissions'] ?? []);
        $superAdmin = $request->user();
        $updated = 0;

        foreach (array_unique(array_map('intval', $validated['staff_ids'])) as $sid) {
            StaffPermission::updateOrCreate(
                ['staff_id' => $sid],
                [
                    'permissions' => $cleanPermissions,
                    'updated_by_superadmin_id' => $superAdmin?->id,
                ]
            );
            $updated++;
        }

        return response()->json([
            'success' => true,
            'message' => "Applied permissions to {$updated} staff member(s).",
            'permissions' => $cleanPermissions,
            'updated_count' => $updated,
        ]);
    }
}
