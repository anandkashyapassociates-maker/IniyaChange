<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Models\AdminActivityLog;
use App\Models\AppointmentSession;
use App\Models\MasterAppointment;
use App\Models\Service;
use App\Models\Staff;
use App\Models\StaffTimeBlock;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class AppointmentSessionController extends Controller
{
    /**
     * Add an individual session to an existing master appointment.
     */
    public function store(Request $request, int $masterAppointmentId): JsonResponse
    {
        $master = MasterAppointment::findOrFail($masterAppointmentId);

        $user = $request->user();
        if ($user && ! empty($user->clinic_id) && (int) $master->clinic_id !== (int) $user->clinic_id) {
            return response()->json([
                'message' => 'Unauthorized: This master appointment belongs to a different clinic branch.',
            ], 403);
        }

        $validated = $request->validate([
            'service_id' => ['required', 'exists:services,id'],
            'treatment_details' => ['nullable', 'string', 'max:5000'],
            'session_date' => ['required', 'date', 'after_or_equal:today'],
            'session_time' => ['required', 'string', 'max:20'],
            'duration_minutes' => ['nullable', 'integer', 'min:5', 'max:480'],
            'room' => ['nullable', 'string', 'max:100'],
            'request_preference' => ['nullable', 'string', 'max:50'],
            'session_notes' => ['nullable', 'string', 'max:5000'],
            'staff_id' => ['required', 'exists:staff,id'],
            // 'staff_commission' => ['nullable', 'numeric', 'min:0'],
            'consultation_fee' => ['nullable', 'numeric', 'min:0'],
            // 'inventory_product_id' => ['nullable'],
            // 'inventory_product_ids' => ['nullable', 'array'],
            // 'inventory_product_ids.*' => ['integer', 'exists:inventory_products,id'],
            'image' => ['nullable'],
        ]);

        $nextSessionNumber = ($master->sessions()->max('session_number') ?? 0) + 1;
        $serviceModel = Service::find($validated['service_id']);
        $consultationFee = array_key_exists('consultation_fee', $validated) && $validated['consultation_fee'] !== null
            ? $validated['consultation_fee']
            : ($serviceModel?->price ?? 0);
        $treatmentDetails = ! empty(trim((string) ($validated['treatment_details'] ?? '')))
            ? trim((string) $validated['treatment_details'])
            : ($serviceModel?->name ?? '');

        // $productIds = ! empty($validated['inventory_product_ids'])
        //     ? array_map('intval', (array) $validated['inventory_product_ids'])
        //     : (! empty($validated['inventory_product_id']) ? [(int) $validated['inventory_product_id']] : []);

        $sessionImagePath = null;
        if ($request->hasFile('image')) {
            $sessionImagePath = $request->file('image')->store('appointment_sessions', 'public');
        } elseif ($request->filled('image') && is_string($request->input('image')) && str_starts_with($request->input('image'), 'data:image')) {
            $dataUri = $request->input('image');
            if (preg_match('/^data:image\/(\w+);base64,/', $dataUri, $type)) {
                $data = substr($dataUri, strpos($dataUri, ',') + 1);
                $type = strtolower($type[1]);
                $data = base64_decode($data);
                if ($data !== false) {
                    $fileName = 'appointment_sessions/'.Str::random(40).'.'.$type;
                    Storage::disk('public')->put($fileName, $data);
                    $sessionImagePath = $fileName;
                }
            }
        }

        $session = AppointmentSession::create([
            'master_appointment_id' => $master->id,
            'session_number' => $nextSessionNumber,
            'service_id' => $validated['service_id'] ?? null,
            'consultation_fee' => $consultationFee,
            'treatment_details' => $treatmentDetails,
            'image' => $sessionImagePath,
            'session_date' => $validated['session_date'],
            'session_time' => $validated['session_time'],
            'duration_minutes' => $validated['duration_minutes'] ?? 60,
            'room' => $validated['room'] ?? null,
            'request_preference' => $validated['request_preference'] ?? 'Any',
            'session_notes' => $validated['session_notes'] ?? null,
            'staff_id' => $validated['staff_id'],
            // 'staff_commission' => $validated['staff_commission'] ?? 0,
            'staff_commission' => 0,
            // 'inventory_product_id' => ! empty($productIds) ? $productIds[0] : null,
            // 'inventory_product_ids' => ! empty($productIds) ? $productIds : null,
            'status' => AppointmentSession::STATUS_PENDING,
        ]);

        $master->recalculateFees();

        return response()->json([
            'success' => true,
            'message' => 'New session added successfully.',
            'data' => $session->load(['staff', 'executedBy', 'inventoryProduct', 'service.category.parent']),
            'new_appointment_fees' => (float) $master->appointment_fees,
        ], 201);
    }

    /**
     * Update session details (treatment, staff, commission, product).
     */
    public function update(Request $request, int $id): JsonResponse
    {
        $session = AppointmentSession::with('masterAppointment')->findOrFail($id);

        $user = $request->user();
        if ($user && ! empty($user->clinic_id) && (int) $session->masterAppointment?->clinic_id !== (int) $user->clinic_id) {
            return response()->json([
                'message' => 'Unauthorized: This appointment session belongs to a different clinic branch.',
            ], 403);
        }

        $validated = $request->validate([
            'service_id' => ['sometimes', 'nullable', 'exists:services,id'],
            'treatment_details' => ['sometimes', 'nullable', 'string', 'max:5000'],
            'session_date' => ['sometimes', 'required', 'date'],
            'session_time' => ['sometimes', 'required', 'string', 'max:20'],
            'duration_minutes' => ['sometimes', 'nullable', 'integer', 'min:5', 'max:480'],
            'room' => ['sometimes', 'nullable', 'string', 'max:100'],
            'request_preference' => ['sometimes', 'nullable', 'string', 'max:50'],
            'session_notes' => ['sometimes', 'nullable', 'string', 'max:5000'],
            'staff_id' => ['sometimes', 'required', 'exists:staff,id'],
            'staff_commission' => ['sometimes', 'required', 'numeric', 'min:0'],
            'consultation_fee' => ['sometimes', 'nullable', 'numeric', 'min:0'],
            'inventory_product_id' => ['nullable'],
            'inventory_product_ids' => ['nullable', 'array'],
            'inventory_product_ids.*' => ['integer', 'exists:inventory_products,id'],
            'status' => ['sometimes', 'required', Rule::in(AppointmentSession::ALL_STATUSES)],
            'master_notes' => ['sometimes', 'nullable', 'string', 'max:5000'],
            'customer_mobile' => ['sometimes', 'nullable', 'string', 'max:30'],
            'customer_email' => ['sometimes', 'nullable', 'email', 'max:255'],
            'customer_gender' => ['sometimes', 'nullable', 'string', 'max:30'],
        ]);

        if (array_key_exists('staff_id', $validated) && $session->executed_by_staff_id) {
            $validated['executed_by_staff_id'] = $validated['staff_id'];
        }

        if (array_key_exists('inventory_product_ids', $validated)) {
            $validated['inventory_product_id'] = ! empty($validated['inventory_product_ids'])
                ? (int) $validated['inventory_product_ids'][0]
                : null;
        }

        if ($request->hasFile('image')) {
            if ($session->image && Storage::disk('public')->exists($session->image)) {
                Storage::disk('public')->delete($session->image);
            }
            $validated['image'] = $request->file('image')->store('appointment_sessions', 'public');
        } elseif ($request->filled('image') && is_string($request->input('image')) && str_starts_with($request->input('image'), 'data:image')) {
            $dataUri = $request->input('image');
            if (preg_match('/^data:image\/(\w+);base64,/', $dataUri, $type)) {
                $data = substr($dataUri, strpos($dataUri, ',') + 1);
                $type = strtolower($type[1]);
                $data = base64_decode($data);
                if ($data !== false) {
                    if ($session->image && Storage::disk('public')->exists($session->image)) {
                        Storage::disk('public')->delete($session->image);
                    }
                    $fileName = 'appointment_sessions/'.Str::random(40).'.'.$type;
                    Storage::disk('public')->put($fileName, $data);
                    $validated['image'] = $fileName;
                }
            }
        }

        $masterNotes = array_key_exists('master_notes', $validated) ? $validated['master_notes'] : null;
        $hasMasterNotes = array_key_exists('master_notes', $validated);
        $customerFields = [];
        foreach (['customer_mobile' => 'mobile', 'customer_email' => 'email', 'customer_gender' => 'gender'] as $inKey => $col) {
            if (array_key_exists($inKey, $validated) && $validated[$inKey] !== null && $validated[$inKey] !== '') {
                $customerFields[$col] = $validated[$inKey];
            }
            unset($validated[$inKey]);
        }
        unset($validated['master_notes']);

        $session->update($validated);
        if ($hasMasterNotes && $session->masterAppointment) {
            $session->masterAppointment->update(['notes' => $masterNotes]);
        }
        if (! empty($customerFields) && $session->masterAppointment?->customer) {
            $session->masterAppointment->customer->update($customerFields);
        }
        $session->masterAppointment?->recalculateFees();

        return response()->json([
            'success' => true,
            'message' => 'Session details updated successfully.',
            'data' => $session->fresh(['staff', 'executedBy', 'inventoryProduct', 'service.category.parent', 'masterAppointment.customer']),
        ]);
    }

    /**
     * Update session status independently (pending, in_progress, completed, cancelled).
     */
    public function updateStatus(Request $request, int $id): JsonResponse
    {
        $session = AppointmentSession::with('masterAppointment')->findOrFail($id);

        $user = $request->user();
        if ($user && ! empty($user->clinic_id) && (int) $session->masterAppointment?->clinic_id !== (int) $user->clinic_id) {
            return response()->json([
                'message' => 'Unauthorized: This appointment session belongs to a different clinic branch.',
            ], 403);
        }

        $validated = $request->validate([
            'status' => ['required', Rule::in(AppointmentSession::ALL_STATUSES)],
        ]);

        $updatePayload = [
            'status' => $validated['status'],
        ];

        if ($user instanceof \App\Models\Staff && in_array($validated['status'], [
            AppointmentSession::STATUS_IN_PROGRESS,
            AppointmentSession::STATUS_COMPLETED,
            AppointmentSession::STATUS_CANCELLED,
        ], true)) {
            $updatePayload['executed_by_staff_id'] = $user->id;
        }

        $session->update($updatePayload);

        return response()->json([
            'success' => true,
            'message' => "Session status updated to '{$validated['status']}'.",
            'data' => $session->fresh(['staff', 'executedBy', 'inventoryProduct']),
        ]);
    }

    /**
     * Delete an individual session.
     */
    public function destroy(int $id): JsonResponse
    {
        $session = AppointmentSession::findOrFail($id);
        $master = $session->masterAppointment;

        $user = request()->user();
        if ($user && ! empty($user->clinic_id) && $master && (int) $master->clinic_id !== (int) $user->clinic_id) {
            return response()->json([
                'message' => 'Unauthorized: This appointment session belongs to a different clinic branch.',
            ], 403);
        }

        if ($session->image && Storage::disk('public')->exists($session->image)) {
            Storage::disk('public')->delete($session->image);
        }

        $session->delete();

        if ($master) {
            $remaining = $master->sessions()->orderBy('session_number')->get();
            foreach ($remaining as $idx => $s) {
                $newNum = $idx + 1;
                if ($s->session_number !== $newNum) {
                    $s->session_number = $newNum;
                    $s->saveQuietly();
                }
            }
            $master->recalculateFees();
        }

        return response()->json([
            'success' => true,
            'message' => 'Session deleted successfully.',
            'data' => [
                'master_appointment_id' => $master?->id,
                'new_appointment_fees' => $master ? (float) $master->appointment_fees : 0,
            ],
        ]);
    }

    /**
     * Calendar view endpoint: fetch all sessions by date range with staff, guest stats, and time blocks.
     */
    public function calendar(Request $request): JsonResponse
    {
        $query = AppointmentSession::with([
            'masterAppointment.customer:id,name,mobile,email,gender',
            'masterAppointment.salesTeam:id,sales_code,name',
            'masterAppointment.payments',
            'masterAppointment.sessions' => function ($q) {
                $q->with([
                    'staff:id,staff_code,name,department,designation',
                    'executedBy:id,staff_code,name,department,designation',
                    'service:id,service_category_id,name,price',
                ])->orderBy('session_number');
            },
            'staff:id,staff_code,name,department,designation,profile_photo',
            'executedBy:id,staff_code,name,department,designation,profile_photo',
            'inventoryProduct:id,product_name',
            'service:id,service_category_id,name,price',
            'service.category:id,parent_id,name',
            'service.category.parent:id,name',
        ]);

        $startDate = $request->input('start_date') ?: Carbon::now()->startOfMonth()->toDateString();
        $endDate = $request->input('end_date') ?: Carbon::now()->endOfMonth()->toDateString();

        $query->whereDate('session_date', '>=', $startDate)
            ->whereDate('session_date', '<=', $endDate);

        // Filter by Staff (Automatic strict isolation if logged-in user is staff)
        $user = $request->user() ?? auth('sanctum')->user();
        $isStaff = ($user instanceof Staff)
            || (isset($user->role) && in_array(strtolower($user->role), ['staff', 'staff practitioner']))
            || (isset($user->user_type) && strtolower($user->user_type) === 'staff')
            || ($user && ! empty($user->staff_code))
            || ($user && method_exists($user, 'tokenCan') && $user->tokenCan('role:staff'));

        $clinicId = $user?->clinic_id;
        $scopedStaffId = null;

        if ($isStaff) {
            $staffId = $user?->id;
            if (! $staffId && $user?->email) {
                $staffRecord = Staff::where('email', $user->email)->first();
                $staffId = $staffRecord?->id;
            }
            if ($staffId) {
                $scopedStaffId = (int) $staffId;
                $query->forStaff($scopedStaffId);
            }
        } else {
            // Operational Admin: Strictly scope calendar sessions to appointments of their clinic
            if ($clinicId) {
                $query->whereHas('masterAppointment', function ($mq) use ($clinicId) {
                    $mq->where('clinic_id', $clinicId);
                });
            }

            if ($staffId = $request->input('staff_id')) {
                $scopedStaffId = (int) $staffId;
                $query->forStaff($scopedStaffId);
            }
        }

        // Filter by Status
        if ($status = $request->input('status')) {
            if ($status !== 'all' && in_array($status, AppointmentSession::ALL_STATUSES, true)) {
                $query->where('status', $status);
            }
        }

        $sessions = $query->orderBy('session_date')->orderBy('session_time')->get();

        // Batch-compute customer visit stats without N+1 queries
        $customerIds = $sessions->pluck('masterAppointment.customer_id')->filter()->unique()->values()->all();
        if (! empty($customerIds)) {
            $visitRows = MasterAppointment::whereIn('customer_id', $customerIds)
                ->selectRaw('customer_id, COUNT(*) as total_visits, MAX(appointment_date) as last_visit')
                ->groupBy('customer_id')
                ->get()
                ->keyBy('customer_id');

            $openRows = AppointmentSession::join('master_appointments', 'appointment_sessions.master_appointment_id', '=', 'master_appointments.id')
                ->whereIn('master_appointments.customer_id', $customerIds)
                ->whereIn('appointment_sessions.status', [AppointmentSession::STATUS_PENDING, AppointmentSession::STATUS_IN_PROGRESS])
                ->selectRaw('master_appointments.customer_id as cid, COUNT(*) as open_apps')
                ->groupBy('master_appointments.customer_id')
                ->get()
                ->keyBy('cid');

            foreach ($sessions as $s) {
                $cid = $s->masterAppointment?->customer_id;
                if ($cid) {
                    $vr = $visitRows->get($cid);
                    $or = $openRows->get($cid);
                    $s->setAttribute('guest_stats', [
                        'total_visits' => (int) ($vr?->total_visits ?? 1),
                        'last_visit' => $vr?->last_visit ? Carbon::parse($vr->last_visit)->format('d-m-Y') : null,
                        'open_apps' => (int) ($or?->open_apps ?? 0),
                    ]);
                }
            }
        }

        // Fetch clinic staff list & blocked time slots in date range
        $staffQuery = Staff::where('is_active', true)->where('status', Staff::STATUS_ACTIVE);
        if ($clinicId) {
            $staffQuery->where('clinic_id', $clinicId);
        }
        if ($isStaff && $scopedStaffId) {
            $staffQuery->where('id', $scopedStaffId);
        }
        $staffList = $staffQuery
            ->select('id', 'clinic_id', 'staff_code', 'name', 'department', 'designation', 'profile_photo')
            ->orderBy('name')
            ->get();

        $blocksQuery = StaffTimeBlock::whereDate('block_date', '>=', $startDate)
            ->whereDate('block_date', '<=', $endDate);
        if ($clinicId) {
            $blocksQuery->where('clinic_id', $clinicId);
        }
        if ($scopedStaffId) {
            $blocksQuery->where('staff_id', $scopedStaffId);
        }
        $timeBlocks = $blocksQuery->orderBy('block_date')->orderBy('start_time')->get();

        return response()->json([
            'success' => true,
            'data' => $sessions,
            'staff' => $staffList,
            'time_blocks' => $timeBlocks,
        ]);
    }

    /**
     * Repeat / clone an existing session onto future date(s) under its master appointment.
     */
    public function repeat(Request $request, int $id): JsonResponse
    {
        $source = AppointmentSession::with('masterAppointment')->findOrFail($id);
        $master = $source->masterAppointment;

        $user = $request->user();
        if ($user && ! empty($user->clinic_id) && $master && (int) $master->clinic_id !== (int) $user->clinic_id) {
            return response()->json([
                'message' => 'Unauthorized: This appointment session belongs to a different clinic branch.',
            ], 403);
        }

        $validated = $request->validate([
            'repeat_date' => ['required', 'date', 'after_or_equal:today'],
            'repeat_time' => ['nullable', 'string', 'max:20'],
            'staff_id' => ['nullable', 'exists:staff,id'],
            'repeat_count' => ['nullable', 'integer', 'min:1', 'max:12'],
            'interval_days' => ['nullable', 'integer', 'min:1', 'max:90'],
            'duration_minutes' => ['nullable', 'integer', 'min:5', 'max:480'],
            'room' => ['nullable', 'string', 'max:100'],
        ]);

        $count = (int) ($validated['repeat_count'] ?? 1);
        $interval = (int) ($validated['interval_days'] ?? 7);
        $baseDate = Carbon::parse($validated['repeat_date']);
        $targetTime = $validated['repeat_time'] ?? $source->session_time ?? '10:00';
        $targetStaffId = ! empty($validated['staff_id']) ? (int) $validated['staff_id'] : ($source->executed_by_staff_id ?? $source->staff_id);
        $duration = $validated['duration_minutes'] ?? $source->duration_minutes ?? 60;
        $room = array_key_exists('room', $validated) ? $validated['room'] : $source->room;

        $created = DB::transaction(function () use ($source, $master, $count, $interval, $baseDate, $targetTime, $targetStaffId, $duration, $room) {
            $nextNumber = ($master->sessions()->max('session_number') ?? 0);
            $items = [];

            for ($i = 0; $i < $count; $i++) {
                $nextNumber++;
                $dateStr = $baseDate->copy()->addDays($i * $interval)->toDateString();
                $items[] = AppointmentSession::create([
                    'master_appointment_id' => $master->id,
                    'session_number' => $nextNumber,
                    'service_id' => $source->service_id,
                    'consultation_fee' => $source->consultation_fee,
                    'treatment_details' => $source->treatment_details,
                    'session_date' => $dateStr,
                    'session_time' => $targetTime,
                    'duration_minutes' => $duration,
                    'room' => $room,
                    'request_preference' => $source->request_preference ?? 'Any',
                    'session_notes' => $source->session_notes,
                    'staff_id' => $targetStaffId,
                    'staff_commission' => $source->staff_commission ?? 0,
                    'inventory_product_id' => $source->inventory_product_id,
                    'inventory_product_ids' => $source->inventory_product_ids,
                    'status' => AppointmentSession::STATUS_PENDING,
                ]);
            }

            $master->recalculateFees();

            return $items;
        });

        return response()->json([
            'success' => true,
            'message' => count($created).' repeated session(s) scheduled successfully.',
            'data' => $created,
        ], 201);
    }

    /**
     * Block out time on a staff member's calendar timeline.
     */
    public function storeTimeBlock(Request $request): JsonResponse
    {
        $user = $request->user();
        $clinicId = $user?->clinic_id;

        $validated = $request->validate([
            'staff_id' => ['required', 'exists:staff,id'],
            'block_date' => ['required', 'date'],
            'start_time' => ['required', 'string', 'max:20'],
            'duration_minutes' => ['nullable', 'integer', 'min:15', 'max:480'],
            'reason' => ['nullable', 'string', 'max:255'],
        ]);

        if ($clinicId) {
            $staffValid = Staff::where('id', $validated['staff_id'])->where('clinic_id', $clinicId)->exists();
            if (! $staffValid) {
                return response()->json([
                    'message' => 'Selected staff member does not belong to your clinic branch.',
                ], 403);
            }
        }

        $block = StaffTimeBlock::create([
            'clinic_id' => $clinicId,
            'staff_id' => $validated['staff_id'],
            'block_date' => $validated['block_date'],
            'start_time' => $validated['start_time'],
            'duration_minutes' => $validated['duration_minutes'] ?? 30,
            'reason' => $validated['reason'] ?? 'Blocked Out',
            'created_by' => $user?->id,
        ]);

        return response()->json([
            'success' => true,
            'message' => 'Time slot blocked successfully.',
            'data' => $block,
        ], 201);
    }

    /**
     * Remove a blocked out time slot from a staff member's calendar timeline.
     */
    public function destroyTimeBlock(Request $request, int $id): JsonResponse
    {
        $block = StaffTimeBlock::findOrFail($id);
        $user = $request->user();
        if ($user && ! empty($user->clinic_id) && $block->clinic_id && (int) $block->clinic_id !== (int) $user->clinic_id) {
            return response()->json([
                'message' => 'Unauthorized: This blocked slot belongs to a different clinic branch.',
            ], 403);
        }

        $block->delete();

        return response()->json([
            'success' => true,
            'message' => 'Time block removed successfully.',
        ]);
    }

    /**
     * Get receipt data for an individual session.
     */
    public function receipt(Request $request, int $id): JsonResponse
    {
        $session = AppointmentSession::with([
            'masterAppointment.customer',
            'masterAppointment.salesTeam',
            'masterAppointment.clinic',
            'masterAppointment.admin:id,name,email',
            'staff',
            'executedBy',
            'inventoryProduct',
            'service.category.parent',
            'rescheduleHistories.oldStaff',
            'rescheduleHistories.newStaff',
        ])->findOrFail($id);

        $user = $request->user();
        if ($user && ! empty($user->clinic_id) && $session->masterAppointment && (int) $session->masterAppointment->clinic_id !== (int) $user->clinic_id) {
            return response()->json([
                'message' => 'Unauthorized: This appointment session belongs to a different clinic branch.',
            ], 403);
        }

        $admin = $request->user();
        if ($admin) {
            AdminActivityLog::record(
                'admin',
                $admin->id,
                'session_receipt_viewed',
                "Admin '{$admin->name}' generated receipt for Session #{$session->session_number} of Master Appointment #{$session->masterAppointment?->appointment_number}.",
                $request
            );
        }

        return response()->json([
            'success' => true,
            'data' => [
                'receipt_number' => 'RCP-S'.str_pad((string) $session->id, 5, '0', STR_PAD_LEFT),
                'receipt_date' => Carbon::now()->toIso8601String(),
                'session' => $session,
                'appointment' => $session->masterAppointment,
            ],
        ]);
    }
}
