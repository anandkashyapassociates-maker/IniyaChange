<?php

namespace App\Http\Controllers\Api\SuperAdmin;

use App\Http\Controllers\Controller;
use App\Models\AdminActivityLog;
use App\Models\Staff;
use App\Models\StaffKyc;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class StaffKycManagementController extends Controller
{
    /**
     * Summary counts for Staff KYC verification dashboard.
     */
    public function stats(): JsonResponse
    {
        $totalStaff = Staff::count();
        $totalSubmitted = StaffKyc::count();
        $pending = StaffKyc::where('status', StaffKyc::STATUS_PENDING)->count();
        $verified = StaffKyc::where('status', StaffKyc::STATUS_VERIFIED)->count();
        $rejected = StaffKyc::where('status', StaffKyc::STATUS_REJECTED)->count();

        return response()->json([
            'success' => true,
            'stats' => [
                'total_staff' => $totalStaff,
                'total_submitted' => $totalSubmitted,
                'pending' => $pending,
                'verified' => $verified,
                'rejected' => $rejected,
                'not_submitted' => max(0, $totalStaff - $totalSubmitted),
            ],
        ]);
    }

    /**
     * Paginated list of Staff KYC submissions with filters.
     */
    public function index(Request $request): JsonResponse
    {
        $query = StaffKyc::with([
            'staff:id,staff_code,clinic_id,name,email,mobile,department,designation,profile_photo,status',
            'staff.clinic:id,clinic_code,name,branch_name',
            'verifiedBySuperAdmin:id,name,email',
        ]);

        if ($search = trim((string) $request->input('search', ''))) {
            $query->where(function ($q) use ($search) {
                $q->where('bank_account_holder_name', 'like', "%{$search}%")
                    ->orWhere('bank_account_number', 'like', "%{$search}%")
                    ->orWhere('ifsc_code', 'like', "%{$search}%")
                    ->orWhere('aadhaar_number', 'like', "%{$search}%")
                    ->orWhere('pan_number', 'like', "%{$search}%")
                    ->orWhereHas('staff', function ($sq) use ($search) {
                        $sq->where('staff_code', 'like', "%{$search}%")
                            ->orWhere('name', 'like', "%{$search}%")
                            ->orWhere('email', 'like', "%{$search}%")
                            ->orWhere('mobile', 'like', "%{$search}%");
                    });
            });
        }

        if ($status = $request->input('status')) {
            if (in_array($status, [StaffKyc::STATUS_PENDING, StaffKyc::STATUS_VERIFIED, StaffKyc::STATUS_REJECTED], true)) {
                $query->where('status', $status);
            }
        }

        if ($clinicId = $request->input('clinic_id')) {
            if ($clinicId !== '' && $clinicId !== 'all') {
                $query->whereHas('staff', fn ($sq) => $sq->where('clinic_id', $clinicId));
            }
        }

        $query->orderByRaw("FIELD(status, 'pending', 'rejected', 'verified')")
            ->orderByDesc('submitted_at')
            ->orderByDesc('id');

        $perPage = min(max((int) $request->input('per_page', 15), 1), 50);

        return response()->json($query->paginate($perPage));
    }

    /**
     * View single Staff KYC submission.
     */
    public function show(int $id): JsonResponse
    {
        $kyc = StaffKyc::with([
            'staff:id,staff_code,clinic_id,name,email,mobile,department,designation,profile_photo,status',
            'staff.clinic:id,clinic_code,name,branch_name',
            'verifiedBySuperAdmin:id,name,email',
        ])->findOrFail($id);

        return response()->json([
            'success' => true,
            'kyc' => $kyc,
        ]);
    }

    /**
     * Verify / Approve a Staff KYC submission.
     */
    public function verify(Request $request, int $id): JsonResponse
    {
        $kyc = StaffKyc::with('staff:id,staff_code,name')->findOrFail($id);
        $superAdmin = $request->user();

        $kyc->update([
            'status' => StaffKyc::STATUS_VERIFIED,
            'rejection_reason' => null,
            'verified_at' => Carbon::now(),
            'verified_by_superadmin_id' => $superAdmin?->id,
        ]);

        $kyc->load([
            'staff:id,staff_code,clinic_id,name,email,mobile,department,designation,profile_photo,status',
            'staff.clinic:id,clinic_code,name,branch_name',
            'verifiedBySuperAdmin:id,name,email',
        ]);

        AdminActivityLog::record(
            'super_admin',
            $superAdmin?->id ?? 0,
            'staff_kyc_verified',
            "Super Admin verified KYC for staff '{$kyc->staff?->name}' ({$kyc->staff?->staff_code}).",
            $request
        );

        return response()->json([
            'success' => true,
            'message' => 'Staff KYC has been verified successfully.',
            'kyc' => $kyc,
        ]);
    }

    /**
     * Reject a Staff KYC submission with reason.
     */
    public function reject(Request $request, int $id): JsonResponse
    {
        $validated = $request->validate([
            'rejection_reason' => ['required', 'string', 'min:3', 'max:1000'],
        ]);

        $kyc = StaffKyc::with('staff:id,staff_code,name')->findOrFail($id);
        $superAdmin = $request->user();

        $kyc->update([
            'status' => StaffKyc::STATUS_REJECTED,
            'rejection_reason' => trim($validated['rejection_reason']),
            'verified_at' => null,
            'verified_by_superadmin_id' => null,
        ]);

        $kyc->load([
            'staff:id,staff_code,clinic_id,name,email,mobile,department,designation,profile_photo,status',
            'staff.clinic:id,clinic_code,name,branch_name',
            'verifiedBySuperAdmin:id,name,email',
        ]);

        AdminActivityLog::record(
            'super_admin',
            $superAdmin?->id ?? 0,
            'staff_kyc_rejected',
            "Super Admin rejected KYC for staff '{$kyc->staff?->name}' ({$kyc->staff?->staff_code}). Reason: {$kyc->rejection_reason}",
            $request
        );

        return response()->json([
            'success' => true,
            'message' => 'Staff KYC has been rejected.',
            'kyc' => $kyc,
        ]);
    }
}
