<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Models\AppointmentRescheduleHistory;
use App\Models\AppointmentSession;
use App\Models\Staff;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class SessionRescheduleController extends Controller
{
    /**
     * Reschedule an individual appointment session.
     * STRICT BUSINESS RULES:
     * - Only pending sessions can be rescheduled.
     * - In Progress, Completed, and Cancelled sessions are strictly prohibited.
     * - Concurrency safe with row locking (lockForUpdate).
     * - Audit trail saved in appointment_reschedule_history table.
     * - Master Appointment date, fees, customer, sales team remain unchanged.
     */
    public function reschedule(Request $request, int $id): JsonResponse
    {
        $user = $request->user();
        $isStaff = ($user instanceof Staff)
            || (isset($user->role) && in_array(strtolower($user->role), ['staff', 'staff practitioner']))
            || (isset($user->user_type) && strtolower($user->user_type) === 'staff')
            || ($user && ! empty($user->staff_code))
            || ($user && $user->tokenCan('role:staff'));

        if ($isStaff) {
            return response()->json([
                'success' => false,
                'message' => 'Staff members are strictly not authorized to reschedule sessions. Only Clinic Administrators can reschedule appointments.',
            ], 403);
        }

        $validated = $request->validate([
            'session_date' => ['required', 'date', 'after_or_equal:today'],
            'session_time' => ['required', 'string', 'max:20'],
            'staff_id' => ['nullable', 'exists:staff,id'],
            'staff_commission' => ['nullable', 'numeric', 'min:0'],
            'inventory_product_id' => ['nullable'],
            'inventory_product_ids' => ['nullable', 'array'],
            'inventory_product_ids.*' => ['integer', 'exists:inventory_products,id'],
            'reschedule_reason' => ['nullable', 'string', 'max:1000'],
        ]);

        // Validate that new time for today is not in the past (with a 5-minute grace buffer)
        $today = Carbon::today()->toDateString();
        $now = Carbon::now()->subMinutes(5);
        if ($validated['session_date'] === $today) {
            try {
                $candidateDateTime = Carbon::parse("{$today} ".trim((string) $validated['session_time']));
                if ($candidateDateTime->lt($now)) {
                    throw ValidationException::withMessages([
                        'session_time' => ["New session time ({$validated['session_time']}) is in the past for today."],
                    ]);
                }
            } catch (\Exception $e) {
                if ($e instanceof ValidationException) {
                    throw $e;
                }
            }
        }

        $adminName = $request->user()?->name ?? 'Admin';

        // Execute in transaction with row locking
        $result = DB::transaction(function () use ($id, $validated, $adminName, $user) {
            /** @var AppointmentSession $session */
            $session = AppointmentSession::with('masterAppointment')->where('id', $id)
                ->lockForUpdate()
                ->firstOrFail();

            if ($user && ! empty($user->clinic_id) && (int) $session->masterAppointment?->clinic_id !== (int) $user->clinic_id) {
                throw ValidationException::withMessages([
                    'session' => ['Unauthorized: This appointment session belongs to a different clinic branch.'],
                ]);
            }

            if (! empty($validated['staff_id']) && $session->masterAppointment?->clinic_id) {
                $staffValid = Staff::where('id', $validated['staff_id'])
                    ->where('clinic_id', $session->masterAppointment->clinic_id)
                    ->exists();
                if (! $staffValid) {
                    throw ValidationException::withMessages([
                        'staff_id' => ['Selected staff member does not belong to this clinic branch.'],
                    ]);
                }
            }

            // STRICT STATUS ENFORCEMENT
            if ($session->status !== AppointmentSession::STATUS_PENDING) {
                $statusLabel = ucfirst(str_replace('_', ' ', $session->status));
                throw ValidationException::withMessages([
                    'status' => ["Only 'Pending' sessions can be rescheduled. This session is currently '{$statusLabel}', so rescheduling is not allowed."],
                ]);
            }

            // Capture old details for the audit log
            $oldDate = $session->session_date instanceof Carbon
                ? $session->session_date->toDateString()
                : (string) $session->session_date;
            $oldTime = $session->session_time;
            $oldStaffId = $session->staff_id;
            $oldCommission = $session->staff_commission;
            // $newCommission = array_key_exists('staff_commission', $validated) && $validated['staff_commission'] !== null
            //     ? (float) $validated['staff_commission']
            //     : (float) $session->staff_commission;
            $newCommission = (float) $session->staff_commission;

            $oldProductIds = ! empty($session->inventory_product_ids)
                ? array_map('intval', (array) $session->inventory_product_ids)
                : (! empty($session->inventory_product_id) ? [(int) $session->inventory_product_id] : []);

            $productIds = ! empty($validated['inventory_product_ids'])
                ? array_map('intval', (array) $validated['inventory_product_ids'])
                : (! empty($validated['inventory_product_id']) ? [(int) $validated['inventory_product_id']] : []);

            $hasProductUpdate = array_key_exists('inventory_product_ids', $validated) || array_key_exists('inventory_product_id', $validated);
            $newProductIds = $hasProductUpdate ? $productIds : $oldProductIds;

            $targetStaffId = ! empty($validated['staff_id'])
                ? (int) $validated['staff_id']
                : ($session->executed_by_staff_id ?? $session->staff_id);

            // 1. Create reschedule history record
            $history = AppointmentRescheduleHistory::create([
                'session_id' => $session->id,
                'old_date' => $oldDate,
                'old_time' => $oldTime,
                'old_staff_id' => $oldStaffId,
                'old_commission' => $oldCommission,
                'old_inventory_product_ids' => ! empty($oldProductIds) ? array_values($oldProductIds) : null,
                'new_date' => $validated['session_date'],
                'new_time' => $validated['session_time'],
                'new_staff_id' => $targetStaffId,
                'new_commission' => $newCommission,
                'new_inventory_product_ids' => ! empty($newProductIds) ? array_values($newProductIds) : null,
                'reschedule_reason' => $validated['reschedule_reason'] ?? null,
                'rescheduled_by' => $adminName,
                'created_at' => Carbon::now(),
            ]);

            // Preserve original booking staff in staff_id, and assign the newly chosen staff as executed_by_staff_id
            $originalStaffId = $session->staff_id;
            $firstHistory = AppointmentRescheduleHistory::where('session_id', $session->id)->orderBy('id')->first();
            if ($firstHistory && $firstHistory->old_staff_id) {
                $originalStaffId = $firstHistory->old_staff_id;
            }

            // 2. Update session with new date, new time, new staff, commission, and supplies
            $sessionUpdateData = [
                'session_date' => $validated['session_date'],
                'session_time' => $validated['session_time'],
                'staff_id' => $originalStaffId,
                'executed_by_staff_id' => ! empty($validated['staff_id']) ? (int) $validated['staff_id'] : $session->executed_by_staff_id,
                'staff_commission' => $newCommission,
            ];

            if ($hasProductUpdate) {
                $sessionUpdateData['inventory_product_id'] = ! empty($productIds) ? $productIds[0] : null;
                $sessionUpdateData['inventory_product_ids'] = ! empty($productIds) ? $productIds : null;
            }

            $session->update($sessionUpdateData);

            return [
                'session' => $session->fresh(['staff', 'executedBy', 'inventoryProduct']),
                'history' => $history->load(['oldStaff', 'newStaff']),
            ];
        });

        return response()->json([
            'success' => true,
            'message' => 'Session rescheduled successfully and history recorded.',
            'data' => $result,
        ]);
    }

    /**
     * Reassign an individual appointment session to another staff practitioner.
     * STRICT BUSINESS RULES:
     * - Only pending sessions can be reassigned.
     * - In Progress, Completed, and Cancelled sessions are strictly prohibited.
     * - Concurrency safe with row locking (lockForUpdate).
     * - Audit trail saved in appointment_reschedule_history table.
     */
    public function reassignStaff(Request $request, int $id): JsonResponse
    {
        $user = $request->user();
        $isStaff = ($user instanceof Staff)
            || (isset($user->role) && in_array(strtolower($user->role), ['staff', 'staff practitioner']))
            || (isset($user->user_type) && strtolower($user->user_type) === 'staff')
            || ($user && ! empty($user->staff_code))
            || ($user && $user->tokenCan('role:staff'));

        if ($isStaff) {
            return response()->json([
                'success' => false,
                'message' => 'Staff members are strictly not authorized to reassign sessions. Only Clinic Administrators can reassign staff.',
            ], 403);
        }

        $validated = $request->validate([
            'staff_id' => ['required', 'exists:staff,id'],
            // 'staff_commission' => ['nullable', 'numeric', 'min:0'],
            'reason' => ['nullable', 'string', 'max:1000'],
        ]);

        $adminName = $request->user()?->name ?? 'Admin';

        $result = DB::transaction(function () use ($id, $validated, $adminName, $user) {
            /** @var AppointmentSession $session */
            $session = AppointmentSession::with('masterAppointment')->where('id', $id)
                ->lockForUpdate()
                ->firstOrFail();

            if ($user && ! empty($user->clinic_id) && (int) $session->masterAppointment?->clinic_id !== (int) $user->clinic_id) {
                throw ValidationException::withMessages([
                    'session' => ['Unauthorized: This appointment session belongs to a different clinic branch.'],
                ]);
            }

            if ($session->masterAppointment?->clinic_id) {
                $staffValid = Staff::where('id', $validated['staff_id'])
                    ->where('clinic_id', $session->masterAppointment->clinic_id)
                    ->exists();
                if (! $staffValid) {
                    throw ValidationException::withMessages([
                        'staff_id' => ['Selected staff member does not belong to this clinic branch.'],
                    ]);
                }
            }

            // STRICT STATUS ENFORCEMENT
            if ($session->status !== AppointmentSession::STATUS_PENDING) {
                $statusLabel = ucfirst(str_replace('_', ' ', $session->status));
                throw ValidationException::withMessages([
                    'status' => ["Only 'Pending' sessions can have staff reassigned. This session is currently '{$statusLabel}', so staff reassignment is not allowed."],
                ]);
            }

            $sessionDateStr = $session->session_date instanceof Carbon
                ? $session->session_date->toDateString()
                : (string) $session->session_date;

            $oldStaffId = $session->executed_by_staff_id ?? $session->staff_id;
            $oldCommission = $session->staff_commission;
            // $newCommission = array_key_exists('staff_commission', $validated) && $validated['staff_commission'] !== null
            //     ? (float) $validated['staff_commission']
            //     : (float) $session->staff_commission;
            $newCommission = (float) $session->staff_commission;

            $productIds = ! empty($session->inventory_product_ids)
                ? array_map('intval', (array) $session->inventory_product_ids)
                : (! empty($session->inventory_product_id) ? [(int) $session->inventory_product_id] : []);

            // 1. Create reschedule history record for audit
            $history = AppointmentRescheduleHistory::create([
                'session_id' => $session->id,
                'old_date' => $sessionDateStr,
                'old_time' => $session->session_time,
                'old_staff_id' => $oldStaffId,
                'old_commission' => $oldCommission,
                'old_inventory_product_ids' => ! empty($productIds) ? array_values($productIds) : null,
                'new_date' => $sessionDateStr,
                'new_time' => $session->session_time,
                'new_staff_id' => $validated['staff_id'],
                'new_commission' => $newCommission,
                'new_inventory_product_ids' => ! empty($productIds) ? array_values($productIds) : null,
                'reschedule_reason' => ! empty($validated['reason']) ? $validated['reason'] : 'Staff reassigned by admin',
                'rescheduled_by' => $adminName,
                'created_at' => Carbon::now(),
            ]);

            // Preserve original booking staff in staff_id, and assign the newly chosen staff as executed_by_staff_id
            $originalStaffId = $session->staff_id;
            $firstHistory = AppointmentRescheduleHistory::where('session_id', $session->id)->orderBy('id')->first();
            if ($firstHistory && $firstHistory->old_staff_id) {
                $originalStaffId = $firstHistory->old_staff_id;
            }

            $session->update([
                'staff_id' => $originalStaffId,
                'executed_by_staff_id' => $validated['staff_id'],
                // 'staff_commission' => $newCommission,
            ]);

            return [
                'session' => $session->fresh(['staff', 'executedBy', 'inventoryProduct']),
                'history' => $history->load(['oldStaff', 'newStaff']),
            ];
        });

        return response()->json([
            'success' => true,
            'message' => 'Staff reassigned successfully and history recorded.',
            'data' => $result,
        ]);
    }

    /**
     * Retrieve complete reschedule history for an individual session.
     */
    public function history(int $id): JsonResponse
    {
        $session = AppointmentSession::findOrFail($id);

        $histories = AppointmentRescheduleHistory::where('session_id', $session->id)
            ->with([
                'oldStaff:id,staff_code,name,department',
                'newStaff:id,staff_code,name,department',
            ])
            ->orderByDesc('id')
            ->get();

        return response()->json([
            'success' => true,
            'data' => [
                'session_id' => $session->id,
                'session_number' => $session->session_number,
                'histories' => $histories,
            ],
        ]);
    }
}
