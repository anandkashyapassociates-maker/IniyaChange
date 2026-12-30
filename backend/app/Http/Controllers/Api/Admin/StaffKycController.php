<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Models\AdminActivityLog;
use App\Models\Staff;
use App\Models\StaffKyc;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;

class StaffKycController extends Controller
{
    /**
     * Get the authenticated Staff member's KYC details.
     */
    public function show(Request $request): JsonResponse
    {
        $user = $request->user();
        if (! ($user instanceof Staff)) {
            return response()->json([
                'success' => false,
                'message' => 'Access denied. KYC is only applicable for staff members.',
            ], 403);
        }

        $kyc = $user->kyc()
            ->with('verifiedBySuperAdmin:id,name,email')
            ->first();

        return response()->json([
            'success' => true,
            'kyc' => $kyc,
        ]);
    }

    /**
     * Submit or update Staff KYC (bank details required; Aadhaar front/back and PAN optional).
     */
    public function store(Request $request): JsonResponse
    {
        $user = $request->user();
        if (! ($user instanceof Staff)) {
            return response()->json([
                'success' => false,
                'message' => 'Access denied. KYC is only applicable for staff members.',
            ], 403);
        }

        $existing = $user->kyc()->first();
        if ($existing && $existing->status === StaffKyc::STATUS_VERIFIED) {
            return response()->json([
                'success' => false,
                'message' => 'Your KYC is already verified and locked.',
            ], 422);
        }

        $validated = $request->validate([
            'bank_account_holder_name' => ['required', 'string', 'max:255'],
            'bank_name' => ['required', 'string', 'max:255'],
            'bank_account_number' => ['required', 'string', 'max:100'],
            'ifsc_code' => ['required', 'string', 'max:30'],
            'bank_branch' => ['nullable', 'string', 'max:255'],
            'aadhaar_number' => ['nullable', 'string', 'max:25'],
            'pan_number' => ['nullable', 'string', 'max:25'],
            'aadhaar_front' => ['nullable', 'file', 'mimes:jpeg,png,jpg,webp,pdf', 'max:5120'],
            'aadhaar_back' => ['nullable', 'file', 'mimes:jpeg,png,jpg,webp,pdf', 'max:5120'],
            'pan_card' => ['nullable', 'file', 'mimes:jpeg,png,jpg,webp,pdf', 'max:5120'],
        ]);

        $folder = "staff-kyc/{$user->id}";

        $aadhaarFrontPath = $this->handleUpload($request, 'aadhaar_front', $folder, $existing?->aadhaar_front_path);
        $aadhaarBackPath = $this->handleUpload($request, 'aadhaar_back', $folder, $existing?->aadhaar_back_path);
        $panCardPath = $this->handleUpload($request, 'pan_card', $folder, $existing?->pan_card_path);

        $kyc = StaffKyc::updateOrCreate(
            ['staff_id' => $user->id],
            [
                'bank_account_holder_name' => trim($validated['bank_account_holder_name']),
                'bank_name' => trim($validated['bank_name']),
                'bank_account_number' => trim($validated['bank_account_number']),
                'ifsc_code' => strtoupper(trim($validated['ifsc_code'])),
                'bank_branch' => isset($validated['bank_branch']) ? trim($validated['bank_branch']) ?: null : null,
                'aadhaar_number' => isset($validated['aadhaar_number']) ? preg_replace('/\s+/', '', trim($validated['aadhaar_number'])) ?: null : null,
                'aadhaar_front_path' => $aadhaarFrontPath,
                'aadhaar_back_path' => $aadhaarBackPath,
                'pan_number' => isset($validated['pan_number']) ? strtoupper(trim($validated['pan_number'])) ?: null : null,
                'pan_card_path' => $panCardPath,
                'status' => StaffKyc::STATUS_PENDING,
                'rejection_reason' => null,
                'submitted_at' => Carbon::now(),
                'verified_at' => null,
                'verified_by_superadmin_id' => null,
            ]
        );

        $kyc->load('verifiedBySuperAdmin:id,name,email');

        AdminActivityLog::record(
            'staff',
            $user->id,
            'staff_kyc_submitted',
            "Staff '{$user->name}' ({$user->staff_code}) submitted KYC details for verification.",
            $request
        );

        return response()->json([
            'success' => true,
            'message' => 'KYC has been submitted successfully. Wait for the verification.',
            'kyc' => $kyc,
        ]);
    }

    private function handleUpload(Request $request, string $field, string $folder, ?string $currentPath): ?string
    {
        if (! $request->hasFile($field)) {
            return $currentPath;
        }

        if ($currentPath && ! str_starts_with($currentPath, 'http') && Storage::disk('public')->exists($currentPath)) {
            Storage::disk('public')->delete($currentPath);
        }

        return $request->file($field)->store($folder, 'public');
    }
}
