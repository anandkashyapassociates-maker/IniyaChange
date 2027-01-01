<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Models\AppointmentSession;
use App\Models\MasterAppointment;
use App\Models\Staff;
use App\Models\StaffCommission;
use App\Support\StaffPermissionCatalog;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class StaffAppointmentController extends Controller
{
    /**
     * List appointment sessions assigned to the logged-in staff member.
     */
    public function index(Request $request): JsonResponse
    {
        $user = $request->user();

        if (! ($user instanceof Staff)) {
            return response()->json([
                'message' => 'Access restricted to staff members only.',
            ], 403);
        }

        $staffId = $user->id;

        // Query directly on appointment_sessions where this staff member is actively assigned or executed_by
        $query = AppointmentSession::forStaff($staffId)->with([
            'masterAppointment' => function ($q) {
                $q->with([
                    'clinic:id,clinic_code,name,branch_name,location,city',
                    'customer:id,name,email,mobile,gender,age,address,image',
                    'salesTeam:id,sales_code,name',
                    'admin:id,name,email',
                    'sessions:id,master_appointment_id,payment_amount,status',
                    'payments:id,master_appointment_id,amount,service_discount,product_discount',
                ]);
            },
            'service:id,service_category_id,name,price',
            'service.category:id,name',
            'inventoryProduct:id,product_name,business_unit',
        ]);

        // 1. Search keyword
        if ($search = trim((string) $request->input('search'))) {
            $query->where(function ($q) use ($search) {
                $q->where('treatment_details', 'like', "%{$search}%")
                    ->orWhere('session_time', 'like', "%{$search}%")
                    ->orWhereHas('service', function ($sq) use ($search) {
                        $sq->where('name', 'like', "%{$search}%");
                    })
                    ->orWhereHas('masterAppointment', function ($mq) use ($search) {
                        $mq->where('appointment_number', 'like', "%{$search}%")
                            ->orWhere('notes', 'like', "%{$search}%")
                            ->orWhereHas('customer', function ($cq) use ($search) {
                                $cq->where('name', 'like', "%{$search}%")
                                    ->orWhere('mobile', 'like', "%{$search}%")
                                    ->orWhere('email', 'like', "%{$search}%");
                            });
                    });
            });
        }

        // 2. Date Filtering (applied to session_date)
        $today = Carbon::today()->toDateString();
        $dateFilter = $request->input('date');

        if ($dateFilter === 'today') {
            $query->whereDate('session_date', $today);
        } elseif ($dateFilter === 'upcoming') {
            $query->whereDate('session_date', '>=', $today);
        } elseif ($dateFilter === 'past') {
            $query->whereDate('session_date', '<', $today);
        } elseif ($dateFilter && preg_match('/^\d{4}-\d{2}-\d{2}$/', $dateFilter)) {
            $query->whereDate('session_date', $dateFilter);
        }

        if ($fromDate = $request->input('from_date')) {
            $query->whereDate('session_date', '>=', $fromDate);
        }
        if ($toDate = $request->input('to_date')) {
            $query->whereDate('session_date', '<=', $toDate);
        }

        // 3. Status Filtering
        if ($status = $request->input('status')) {
            if ($status !== 'all' && in_array($status, AppointmentSession::ALL_STATUSES, true)) {
                $query->where('status', $status);
            }
        }

        // 4. Patient Rating Filtering
        $ratingFilter = strtolower(trim((string) $request->input('rating_filter', 'all')));
        if ($ratingFilter !== '' && $ratingFilter !== 'all') {
            if ($ratingFilter === 'unrated') {
                $query->whereNull('patient_rating');
            } elseif (is_numeric($ratingFilter)) {
                $targetRating = max(1, min(5, (int) $ratingFilter));
                $query->where('patient_rating', $targetRating);
            }
        }

        // Summary Statistics for logged-in staff member (single aggregate query)
        $agg = AppointmentSession::forStaff($staffId)
            ->selectRaw('
                COUNT(*) as total_sessions,
                SUM(CASE WHEN DATE(session_date) = ? THEN 1 ELSE 0 END) as today_sessions,
                SUM(CASE WHEN status = ? THEN 1 ELSE 0 END) as pending_sessions,
                SUM(CASE WHEN status = ? THEN 1 ELSE 0 END) as completed_sessions,
                SUM(CASE WHEN status = ? THEN 1 ELSE 0 END) as in_progress_sessions,
                COALESCE(SUM(staff_commission), 0) as total_commission_earned,
                COALESCE(SUM(CASE WHEN DATE(session_date) = ? THEN staff_commission ELSE 0 END), 0) as today_commission_earned,
                COALESCE(SUM(CASE WHEN payment_amount IS NOT NULL AND payment_amount > 0 THEN payment_amount ELSE 0 END), 0) as total_payment_received,
                COALESCE(SUM(CASE WHEN payment_amount IS NOT NULL AND payment_amount > 0 AND (DATE(payment_date) = ? OR (payment_date IS NULL AND DATE(updated_at) = ?)) THEN payment_amount ELSE 0 END), 0) as today_payment_received
            ', [
                $today,
                AppointmentSession::STATUS_PENDING,
                AppointmentSession::STATUS_COMPLETED,
                AppointmentSession::STATUS_IN_PROGRESS,
                $today,
                $today,
                $today,
            ])
            ->first();

        $totalSessionsCount = (int) ($agg->total_sessions ?? 0);
        $todaySessionsCount = (int) ($agg->today_sessions ?? 0);
        $pendingSessionsCount = (int) ($agg->pending_sessions ?? 0);
        $completedSessionsCount = (int) ($agg->completed_sessions ?? 0);
        $inProgressSessionsCount = (int) ($agg->in_progress_sessions ?? 0);
        $totalCommissionEarned = (float) ($agg->total_commission_earned ?? 0);
        $todayCommissionEarned = (float) ($agg->today_commission_earned ?? 0);
        $totalPaymentReceived = (float) ($agg->total_payment_received ?? 0);
        $todayPaymentReceived = (float) ($agg->today_payment_received ?? 0);

        $perPage = min((int) $request->input('per_page', 15), 100);
        $paginated = $query->orderBy('session_date', 'desc')
            ->orderBy('session_time', 'asc')
            ->orderBy('id', 'desc')
            ->paginate($perPage);

        $ratingInfo = Staff::computeRatingsMap([(int) $staffId])[(int) $staffId] ?? ['avg_rating' => 0.0, 'rating_count' => 0];

        return response()->json([
            'sessions' => $paginated,
            'appointments' => $paginated, // backward-compatibility alias
            'summary' => [
                'total_sessions' => $totalSessionsCount,
                'total_appointments' => $totalSessionsCount,
                'today_sessions' => $todaySessionsCount,
                'pending_sessions' => $pendingSessionsCount,
                'completed_sessions' => $completedSessionsCount,
                'in_progress_sessions' => $inProgressSessionsCount,
                'total_commission_earned' => $totalCommissionEarned,
                'today_commission_earned' => $todayCommissionEarned,
                'today_payment_received' => $todayPaymentReceived,
                'total_payment_received' => $totalPaymentReceived,
                'avg_rating' => $ratingInfo['avg_rating'],
                'rating_count' => $ratingInfo['rating_count'],
            ],
        ]);
    }

    /**
     * Resolve target appointment session by exact session id first, falling back to master_appointment_id only if not found.
     *
     * @param  array<int, string|callable>  $with
     */
    private function resolveTargetSession(Request $request, string|int $id, array $with = [], bool $requireWrite = false): ?AppointmentSession
    {
        $user = $request->user();
        $isAdmin = $user instanceof \App\Models\Admin;
        $hasClinicViewPerm = $user instanceof Staff && $user->hasAnyPermission([
            'packages.appointments_list.view',
            'packages.appointments_list.manage_status',
            'packages.directory.view',
            'service_execution.view',
            'service_execution.execute',
        ]);
        $hasClinicManagePerm = $user instanceof Staff && $user->hasAnyPermission([
            'packages.appointments_list.manage_status',
            'service_execution.execute',
        ]);
        $allowClinicScope = $isAdmin || ($requireWrite ? $hasClinicManagePerm : $hasClinicViewPerm);

        $baseQuery = fn () => $allowClinicScope
            ? AppointmentSession::whereHas('masterAppointment', function ($mq) use ($user) {
                if ($user && ! empty($user->clinic_id)) {
                    $mq->where('clinic_id', $user->clinic_id);
                }
            })
            : AppointmentSession::forStaff($user->id);

        $session = $baseQuery()->with($with)->where('id', $id)->first();
        if (! $session) {
            $session = $baseQuery()->with($with)->where('master_appointment_id', $id)->first();
        }

        return $session;
    }

    /**
     * Show single appointment session details for the staff member.
     */
    public function show(Request $request, string|int $id): JsonResponse
    {
        $user = $request->user();

        $isAdmin = $user instanceof \App\Models\Admin;
        if (! ($user instanceof Staff) && ! $isAdmin) {
            return response()->json([
                'message' => 'Access restricted to staff or admin members only.',
            ], 403);
        }

        $session = $this->resolveTargetSession($request, $id, [
            'masterAppointment' => function ($q) {
                $q->with([
                    'clinic:id,clinic_code,name,branch_name,location,city',
                    'customer:id,name,email,mobile,gender,age,address,image',
                    'salesTeam:id,sales_code,name,department,mobile',
                    'admin:id,name,email',
                    'packageServices' => function ($pq) {
                        $pq->with('service:id,service_category_id,name,price,slots,per_slot_price,execution_commission')->orderBy('id');
                    },
                    'sessions' => function ($sq) {
                        $sq->with([
                            'staff:id,staff_code,name,department,designation,mobile',
                            'executedBy:id,staff_code,name,department,designation,mobile',
                            'service:id,service_category_id,name,price,slots,per_slot_price,execution_commission',
                            'service.category:id,name',
                            'packageService:id,master_appointment_id,service_id,slots,service_fee,per_slot_fee',
                            'inventoryProduct:id,product_name,business_unit',
                        ])->orderBy('session_number');
                    },
                ]);
            },
            'staff:id,staff_code,name,department,designation,mobile',
            'executedBy:id,staff_code,name,department,designation,mobile',
            'service:id,service_category_id,name,price,slots,per_slot_price,execution_commission',
            'service.category:id,name',
            'packageService:id,master_appointment_id,service_id,slots,service_fee,per_slot_fee',
            'inventoryProduct:id,product_name,business_unit',
            'rescheduleHistories',
            'staffCommissions.staff:id,staff_code,name,department,designation',
        ]);

        if (! $session) {
            return response()->json([
                'message' => 'Appointment session record not found or you are not assigned to it.',
            ], 404);
        }

        // Compute commission for the executing/assigned staff member (Admin sees practitioner's commission)
        $staffId = $isAdmin
            ? ($session->executed_by_staff_id ?: $session->staff_id)
            : $request->user()?->id;
        $master = $session->masterAppointment;
        $earnedComm = 0.0;
        $staffPct = 0.0;
        if ($master && $staffId) {
            if (is_array($master->sales_partners)) {
                foreach ($master->sales_partners as $sp) {
                    if (($sp['partner_type'] ?? null) === 'staff' && (int) ($sp['partner_id'] ?? 0) === (int) $staffId) {
                        $staffPct = (float) ($sp['service_percentage'] ?? 0);
                        break;
                    }
                }
            }
            $master->loadMissing('payments:id,master_appointment_id,sales_partner_commissions');
            foreach ($master->payments as $pmt) {
                if (! is_array($pmt->sales_partner_commissions)) {
                    continue;
                }
                foreach ($pmt->sales_partner_commissions as $sp) {
                    if (($sp['partner_type'] ?? null) === 'staff' && (int) ($sp['partner_id'] ?? 0) === (int) $staffId) {
                        $earnedComm += (float) ($sp['commission_amount'] ?? 0);
                        if ($staffPct <= 0) {
                            $staffPct = (float) ($sp['service_percentage'] ?? $sp['percentage'] ?? 0);
                        }
                    }
                }
            }
            if ($earnedComm <= 0 && $staffPct > 0) {
                $svcFee = (float) ($session->consultation_fee ?? $session->service?->price ?? $master->appointment_fees ?? 0);
                $earnedComm = round(($svcFee * $staffPct) / 100, 2);
            }
        }
        $session->staff_percentage = $staffPct;
        $session->earned_commission = $earnedComm > 0 ? round($earnedComm, 2) : (float) ($session->staff_commission ?? 0);

        return response()->json([
            'session' => $session,
            'appointment' => $session->masterAppointment,
        ]);
    }

    /**
     * Add / remove execution staff on an appointment session and recalculate divided commission
     * inside the separate staff_commissions table based on quantity_used.
     */
    public function syncExecutionStaff(Request $request, string|int $id): JsonResponse
    {
        $user = $request->user();
        $canManageExecStaff = ($user instanceof \App\Models\Admin)
            || ($user instanceof Staff && $user->hasAnyPermission(['packages.appointments_list.manage_status', 'service_execution.execute']));
        if (! $canManageExecStaff) {
            return response()->json([
                'success' => false,
                'message' => 'Only clinic administrators or permitted staff can assign execution staff commissions.',
            ], 403);
        }

        $session = $this->resolveTargetSession($request, $id, ['service:id,slots,execution_commission', 'masterAppointment:id,clinic_id'], true);
        if (! $session) {
            return response()->json([
                'success' => false,
                'message' => 'Appointment session record not found.',
            ], 404);
        }

        $validated = $request->validate([
            'staff_ids' => ['present', 'array'],
            'staff_ids.*' => ['integer', 'distinct', 'exists:staff,id'],
            'quantity_used' => ['nullable', 'integer', 'min:1'],
            'patient_rating' => ['nullable', 'integer', 'min:1', 'max:5'],
        ]);

        $qtyUsed = isset($validated['quantity_used'])
            ? max(1, (int) $validated['quantity_used'])
            : max(1, (int) ($session->quantity_used ?: 1));

        $ratingOverride = isset($validated['patient_rating']) ? (int) $validated['patient_rating'] : null;

        // Keep quantity_used / patient_rating synced on session when pending/in_progress if explicitly sent
        if (! in_array($session->status, [AppointmentSession::STATUS_COMPLETED, AppointmentSession::STATUS_CANCELLED], true)) {
            $updateFields = [];
            if (isset($validated['quantity_used'])) {
                $slotsPerUnit = max(1, (int) ($session->service?->slots ?? 1));
                $updateFields = $slotsPerUnit > 1
                    ? ['slots_used' => $qtyUsed]
                    : ['quantity_used' => $qtyUsed, 'slots_used' => $qtyUsed];
            }
            if ($ratingOverride !== null) {
                $updateFields['patient_rating'] = $ratingOverride;
            }
            if (! empty($updateFields)) {
                $session->update($updateFields);
            }
        }

        $rows = StaffCommission::syncForSession(
            $session,
            $validated['staff_ids'],
            $qtyUsed,
            StaffPermissionCatalog::resolveAdminForeignId($user),
            $ratingOverride
        );

        return response()->json([
            'success' => true,
            'message' => 'Execution staff commission updated.',
            'staff_commissions' => $rows,
        ]);
    }

    /**
     * Update session status for staff member (pending, in_progress, completed, cancelled).
     */
    public function updateStatus(Request $request, string|int $id): JsonResponse
    {
        $user = $request->user();

        $isAdmin = $user instanceof \App\Models\Admin;
        if (! ($user instanceof Staff) && ! $isAdmin) {
            return response()->json([
                'message' => 'Access restricted to staff or admin members only.',
            ], 403);
        }

        $session = $this->resolveTargetSession($request, $id, [], true);

        if (! $session) {
            return response()->json([
                'message' => 'Appointment session record not found or you are not assigned to it.',
            ], 404);
        }

        // Compute staff's commission from Partner's Commission (earned from payments, or expected from sales_partners)
        $staffId = $request->user()?->id;
        $master = $session->masterAppointment;
        $earnedComm = 0.0;
        $staffPct = 0.0;
        if ($master) {
            if (is_array($master->sales_partners)) {
                foreach ($master->sales_partners as $sp) {
                    if (($sp['partner_type'] ?? null) === 'staff' && (int) ($sp['partner_id'] ?? 0) === (int) $staffId) {
                        $staffPct = (float) ($sp['service_percentage'] ?? 0);
                        break;
                    }
                }
            }
            $master->loadMissing('payments:id,master_appointment_id,sales_partner_commissions');
            foreach ($master->payments as $pmt) {
                if (! is_array($pmt->sales_partner_commissions)) {
                    continue;
                }
                foreach ($pmt->sales_partner_commissions as $sp) {
                    if (($sp['partner_type'] ?? null) === 'staff' && (int) ($sp['partner_id'] ?? 0) === (int) $staffId) {
                        $earnedComm += (float) ($sp['commission_amount'] ?? 0);
                        if ($staffPct <= 0) {
                            $staffPct = (float) ($sp['service_percentage'] ?? $sp['percentage'] ?? 0);
                        }
                    }
                }
            }
            if ($earnedComm <= 0 && $staffPct > 0) {
                $svcFee = (float) ($session->consultation_fee ?? $session->service?->price ?? $master->appointment_fees ?? 0);
                $earnedComm = round(($svcFee * $staffPct) / 100, 2);
            }
        }
        // Only allow status updates when current status is pending or in_progress.
        // Once marked completed or cancelled, staff cannot modify it.
        if (in_array($session->status, [AppointmentSession::STATUS_COMPLETED, AppointmentSession::STATUS_CANCELLED], true)) {
            return response()->json([
                'message' => 'This session is already marked as ' . ucfirst($session->status) . ' and its status cannot be modified.',
            ], 422);
        }

        $validated = $request->validate([
            'status' => ['required', Rule::in(AppointmentSession::ALL_STATUSES)],
            'slot_number' => ['nullable', 'integer', 'min:1'],
            'quantity_used' => ['nullable', 'integer', 'min:0'],
            'slots_used' => ['nullable', 'integer', 'min:1'],
            'payment_amount' => ['nullable', 'numeric', 'min:0'],
            'payment_date' => ['nullable', 'date'],
            'payment_mode' => ['nullable', 'string', 'max:50'],
            'payment_notes' => ['nullable', 'string', 'max:1000'],
            'no_commission' => ['nullable', 'boolean'],
            'commission_qty' => ['nullable', 'integer', 'min:1'],
            'patient_rating' => ['nullable', 'integer', 'min:1', 'max:5'],
            'patient_feedback' => ['nullable', 'string', 'max:2000'],
            'in_result' => ['nullable', 'string', 'max:2000'],
            'total_in_measurement' => ['nullable', 'string', 'max:255'],
            'in_treaty' => ['nullable', 'array'],
            'in_treaty.*.detail' => ['required_with:in_treaty', 'string', 'max:255'],
            'in_treaty.*.qty' => ['nullable', 'numeric', 'min:0'],
            'out_result' => ['nullable', 'string', 'max:2000'],
            'total_out_measurement' => ['nullable', 'string', 'max:255'],
            'out_treaty' => ['nullable', 'array'],
            'out_treaty.*.detail' => ['required_with:out_treaty', 'string', 'max:255'],
            'out_treaty.*.qty' => ['nullable', 'numeric', 'min:0'],
            'digital_signature' => ['nullable', 'string'],
            'signed_by_name' => ['nullable', 'string', 'max:150'],
        ]);

        $effectiveRating = $validated['patient_rating'] ?? $session->patient_rating;
        $incomingSignature = trim((string) ($validated['digital_signature'] ?? ''));

        if (($isAdmin || ($user instanceof Staff && $user->hasAnyPermission(['packages.appointments_list.manage_status', 'service_execution.execute']))) && $validated['status'] === AppointmentSession::STATUS_COMPLETED) {
            $master = $session->masterAppointment;
            $counsellingFee = (float) ($session->consultation_fee ?? $master?->appointment_fees ?? 0);
            if ($master && $master->booking_type === 'counselling' && $counsellingFee > 0) {
                $partners = is_array($master->sales_partners) ? $master->sales_partners : [];
                $hasSessionPartner = collect($partners)->contains(fn ($sp) => (int) ($sp['session_id'] ?? 0) === (int) $session->id);
                if (! $hasSessionPartner && ! $request->boolean('no_commission')) {
                    return response()->json([
                        'message' => 'Please click "Add Commission" for this counselling to select Give Staff\'s Commission or No Staff\'s Commission.',
                    ], 422);
                }
            }
        }

        $session->loadMissing(['service', 'packageService']);
        $pkgService = $session->packageService;

        $completedSlotsBefore = 0;
        $completedFeeBefore = 0.0;
        if ($session->master_appointment_service_id) {
            $otherCompleted = AppointmentSession::where('master_appointment_id', $session->master_appointment_id)
                ->where('master_appointment_service_id', $session->master_appointment_service_id)
                ->where('id', '!=', $session->id)
                ->where('status', AppointmentSession::STATUS_COMPLETED)
                ->with(['service'])
                ->get();

            $completedSum = (int) $otherCompleted->sum(fn (AppointmentSession $s) => $s->resolveSlotsConsumed($pkgService));
            $completedMaxSlot = (int) ($otherCompleted->max('slot_number') ?? 0);
            $completedSlotsBefore = max($completedSum, $completedMaxSlot);
            $completedFeeBefore = (float) $otherCompleted->sum('consultation_fee');
        }

        $svcTotalSlots = max(1, (int) ($pkgService?->slots ?? $session->service?->slots ?? 1));
        $bookedSlot = min($svcTotalSlots, max(1, (int) ($session->slot_number ?? 1), $completedSlotsBefore + 1));
        $svcMaxSlots = max($bookedSlot, $svcTotalSlots);
        $targetSlot = isset($validated['slot_number'])
            ? max($bookedSlot, min($svcMaxSlots, (int) $validated['slot_number']))
            : $bookedSlot;
        $slotsCompleted = max(1, $targetSlot - $bookedSlot + 1);
        $perSlotFee = $session->resolvePerSlotFee($pkgService);
        if ($perSlotFee <= 0) {
            $perSlotFee = (float) ($session->consultation_fee ?? $session->service?->price ?? 0);
        }
        if ($pkgService && $targetSlot >= $svcTotalSlots && $pkgService->service_fee !== null) {
            $slotFee = max(0.0, round((float) $pkgService->service_fee - $completedFeeBefore, 2));
        } else {
            $slotFee = round($perSlotFee * $slotsCompleted, 2);
        }

        $qtyUsed = isset($validated['quantity_used']) ? max(0, (int) $validated['quantity_used']) : 1;
        $slotsUsed = max(1, (int) ($validated['slots_used'] ?? 1));

        $updateData = [
            'status' => $validated['status'],
            'slot_number' => $targetSlot,
        ];
        if (! empty($effectiveRating)) {
            $updateData['patient_rating'] = (int) $effectiveRating;
        }

        if (array_key_exists('patient_feedback', $validated)) {
            $updateData['patient_feedback'] = $validated['patient_feedback'] !== null
                ? trim((string) $validated['patient_feedback'])
                : null;
        }
        foreach (['in_result', 'total_in_measurement', 'out_result', 'total_out_measurement'] as $textCol) {
            if (array_key_exists($textCol, $validated)) {
                $updateData[$textCol] = $validated[$textCol] !== null
                    ? trim((string) $validated[$textCol])
                    : null;
            }
        }
        foreach (['in_treaty', 'out_treaty'] as $jsonCol) {
            if (array_key_exists($jsonCol, $validated)) {
                $items = [];
                foreach ((array) ($validated[$jsonCol] ?? []) as $row) {
                    $detail = trim((string) ($row['detail'] ?? ''));
                    if ($detail === '') {
                        continue;
                    }
                    $items[] = [
                        'detail' => $detail,
                        'qty' => isset($row['qty']) && $row['qty'] !== '' ? (float) $row['qty'] : 0,
                    ];
                }
                $updateData[$jsonCol] = $items;
            }
        }

        if ($incomingSignature !== '' && preg_match('/^data:image\/(\w+);base64,/', $incomingSignature, $sigType)) {
            $sigRaw = substr($incomingSignature, strpos($incomingSignature, ',') + 1);
            $sigExt = strtolower($sigType[1]) === 'jpeg' ? 'jpg' : strtolower($sigType[1]);
            if (! in_array($sigExt, ['png', 'jpg', 'webp'], true)) {
                $sigExt = 'png';
            }
            $sigBinary = base64_decode($sigRaw);
            if ($sigBinary !== false) {
                if ($session->digital_signature && Storage::disk('public')->exists($session->digital_signature)) {
                    Storage::disk('public')->delete($session->digital_signature);
                }
                $sigPath = 'session_signatures/' . Str::random(40) . '.' . $sigExt;
                Storage::disk('public')->put($sigPath, $sigBinary);
                $updateData['digital_signature'] = $sigPath;
                $updateData['signed_by_name'] = ! empty($validated['signed_by_name'])
                    ? trim((string) $validated['signed_by_name'])
                    : ($user?->name ?? 'Authorized Signatory');
                $updateData['signed_at'] = Carbon::now();
            }
        }
        if ($validated['status'] === AppointmentSession::STATUS_COMPLETED) {
            $updateData['quantity_used'] = $qtyUsed;
            $updateData['slots_used'] = $slotsUsed;
        }
        if ($slotsCompleted > 1 || ($pkgService && $perSlotFee > 0)) {
            $updateData['consultation_fee'] = $slotFee;
        }

        if (in_array($validated['status'], [
            AppointmentSession::STATUS_IN_PROGRESS,
            AppointmentSession::STATUS_COMPLETED,
            AppointmentSession::STATUS_CANCELLED,
        ], true) && ! $isAdmin) {
            $updateData['executed_by_staff_id'] = $user->id;
        }

        if (array_key_exists('payment_notes', $validated)) {
            $updateData['payment_notes'] = $validated['payment_notes'];
        }

        if (array_key_exists('payment_amount', $validated) && $validated['payment_amount'] !== null && $validated['payment_amount'] !== '') {
            $updateData['payment_amount'] = (float) $validated['payment_amount'];
            $updateData['payment_date'] = $validated['payment_date'] ?? Carbon::today()->toDateString();
            $updateData['payment_mode'] = $validated['payment_mode'] ?? 'cash';
            if (! $isAdmin) {
                $updateData['executed_by_staff_id'] = $user->id;
            }
        }

        $session->update($updateData);

        // Sync separate staff_commissions table rows for this session (updated status & quantity_used)
        $existingExecRows = StaffCommission::where('appointment_session_id', $session->id)
            ->orderBy('id')
            ->get();
        if ($existingExecRows->isNotEmpty()) {
            $existingExecStaffIds = $existingExecRows->pluck('staff_id')->all();
            $slotsPerUnit = max(1, (int) ($session->service?->slots ?? 1));
            $savedCommQty = (int) ($existingExecRows->first()?->quantity_used ?? 1);
            $effectiveQty = isset($validated['commission_qty'])
                ? max(1, (int) $validated['commission_qty'])
                : max($savedCommQty, $slotsPerUnit > 1 ? max(1, $slotsUsed) : max(1, $qtyUsed));
            StaffCommission::syncForSession($session, $existingExecStaffIds, $effectiveQty, $isAdmin ? $user->id : null);
        }

        // Credit Biz Volume to assigned staff when a slot is completed/closed (scaled by slots completed)
        if ($validated['status'] === AppointmentSession::STATUS_COMPLETED && (float) ($session->biz_volume ?? 0) <= 0) {
            $master = $session->masterAppointment;

            $partners = is_array($master?->sales_partners) ? $master->sales_partners : [];
            $sessionSpecificPartners = array_values(array_filter(
                $partners,
                fn ($sp) => (int) ($sp['session_id'] ?? 0) === (int) $session->id
            ));
            $effectiveBizPartners = ! empty($sessionSpecificPartners)
                ? $sessionSpecificPartners
                : array_values(array_filter($partners, fn ($sp) => ($sp['session_id'] ?? null) === null));

            $totalSessionBiz = 0.0;

            foreach ($effectiveBizPartners as $sp) {
                if (($sp['partner_type'] ?? null) === 'none' || ! empty($sp['no_commission'])) {
                    continue;
                }
                $pct = (float) ($sp['service_percentage'] ?? $sp['percentage'] ?? 0);
                $bizAmt = round(($slotFee * $pct) / 100, 2);
                if ($bizAmt > 0 && ! empty($sp['partner_id'])) {
                    Staff::where('id', (int) $sp['partner_id'])->increment('biz_volume', $bizAmt);
                    $totalSessionBiz += $bizAmt;
                }
            }

            if ($totalSessionBiz > 0) {
                $session->update(['biz_volume' => round($totalSessionBiz, 2)]);
            }
        }

        return response()->json([
            'success' => true,
            'message' => "Session status updated to '{$validated['status']}' successfully.",
            'session' => $session->fresh([
                'service:id,service_category_id,name,price,slots,per_slot_price',
                'service.category:id,name',
                'packageService:id,master_appointment_id,service_id,slots,service_fee,per_slot_fee',
                'executedBy:id,name,staff_code,department',
                'inventoryProduct:id,product_name,business_unit',
                'masterAppointment.customer',
            ]),
        ]);
    }

    /**
     * Upload or update clinical session photo for staff member.
     */
    public function uploadImage(Request $request, string|int $id): JsonResponse
    {
        $user = $request->user();

        $isAdmin = $user instanceof \App\Models\Admin;
        if (! ($user instanceof Staff) && ! $isAdmin) {
            return response()->json([
                'message' => 'Access restricted to staff or admin members only.',
            ], 403);
        }

        $session = $this->resolveTargetSession($request, $id, [], true);

        if (! $session) {
            return response()->json([
                'message' => 'Appointment session record not found or you are not assigned to it.',
            ], 404);
        }

        // Compute staff's commission from Partner's Commission (earned from payments, or expected from sales_partners)
        $staffId = $request->user()?->id;
        $master = $session->masterAppointment;
        $earnedComm = 0.0;
        $staffPct = 0.0;
        if ($master) {
            if (is_array($master->sales_partners)) {
                foreach ($master->sales_partners as $sp) {
                    if (($sp['partner_type'] ?? null) === 'staff' && (int) ($sp['partner_id'] ?? 0) === (int) $staffId) {
                        $staffPct = (float) ($sp['service_percentage'] ?? 0);
                        break;
                    }
                }
            }
            $master->loadMissing('payments:id,master_appointment_id,sales_partner_commissions');
            foreach ($master->payments as $pmt) {
                if (! is_array($pmt->sales_partner_commissions)) {
                    continue;
                }
                foreach ($pmt->sales_partner_commissions as $sp) {
                    if (($sp['partner_type'] ?? null) === 'staff' && (int) ($sp['partner_id'] ?? 0) === (int) $staffId) {
                        $earnedComm += (float) ($sp['commission_amount'] ?? 0);
                        if ($staffPct <= 0) {
                            $staffPct = (float) ($sp['service_percentage'] ?? $sp['percentage'] ?? 0);
                        }
                    }
                }
            }
            if ($earnedComm <= 0 && $staffPct > 0) {
                $svcFee = (float) ($session->consultation_fee ?? $session->service?->price ?? $master->appointment_fees ?? 0);
                $earnedComm = round(($svcFee * $staffPct) / 100, 2);
            }
        }
        $sessionImagePath = null;

        if ($request->hasFile('image')) {
            $request->validate([
                'image' => ['required', 'image', 'mimes:jpeg,png,jpg,webp', 'max:5120'],
            ]);

            if ($session->image && Storage::disk('public')->exists($session->image)) {
                Storage::disk('public')->delete($session->image);
            }
            $sessionImagePath = $request->file('image')->store('appointment_sessions', 'public');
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
                    $fileName = 'appointment_sessions/' . Str::random(40) . '.' . $type;
                    Storage::disk('public')->put($fileName, $data);
                    $sessionImagePath = $fileName;
                }
            }
        }

        if (! $sessionImagePath) {
            return response()->json([
                'message' => 'Please provide a valid image file.',
            ], 422);
        }

        $session->update([
            'image' => $sessionImagePath,
        ]);

        return response()->json([
            'success' => true,
            'message' => 'Session clinical photo uploaded successfully.',
            'image' => $session->image,
            'image_url' => $session->image_url,
            'session' => $session->fresh([
                'service:id,service_category_id,name,price,slots,per_slot_price',
                'service.category:id,name',
                'packageService:id,master_appointment_id,service_id,slots,service_fee,per_slot_fee',
                'executedBy:id,name,staff_code,department',
                'inventoryProduct:id,product_name,business_unit',
                'masterAppointment.customer',
            ]),
        ]);
    }

    /**
     * List active inventory products whose category product_type is 'Consumables Fillers'.
     */
    public function consumableProducts(Request $request): JsonResponse
    {
        $user = $request->user();
        $isStaff = $user instanceof \App\Models\Staff;
        $isAdmin = $user instanceof \App\Models\Admin;
        if (! $isStaff && ! $isAdmin) {
            return response()->json(['message' => 'Access restricted to staff or admin members only.'], 403);
        }

        $query = \App\Models\InventoryProduct::whereHas('category', function ($q) {
            $q->whereIn('product_type', ['Consumable Fillers', 'Consumables Fillers'])
                ->orWhere('name', 'like', '%filler%');
        })->where('status', 'active')->where('quantity', '>', 0);

        if ($user->clinic_id) {
            $query->where('clinic_id', $user->clinic_id);
        }

        $products = $query->orderBy('product_name', 'asc')
            ->get(['id', 'product_name', 'business_unit', 'quantity', 'category_id']);

        return response()->json([
            'success' => true,
            'data' => $products,
        ]);
    }

    /**
     * Deduct a Consumables Fillers product from inventory and record it on the session.
     */
    public function addUsedProduct(Request $request, string|int $id): JsonResponse
    {
        $user = $request->user();
        $isStaff = $user instanceof \App\Models\Staff;
        $isAdmin = $user instanceof \App\Models\Admin;
        if (! $isStaff && ! $isAdmin) {
            return response()->json(['message' => 'Access restricted to staff or admin members only.'], 403);
        }

        $validated = $request->validate([
            'product_id' => ['required', 'integer', 'exists:inventory_products,id'],
            'quantity' => ['required', 'integer', 'min:1'],
        ]);

        $session = $this->resolveTargetSession($request, $id, [], true);

        if (! $session) {
            return response()->json(['message' => 'Appointment session not found or not assigned to you.'], 404);
        }

        if (in_array($session->status, [AppointmentSession::STATUS_COMPLETED, AppointmentSession::STATUS_CANCELLED], true)) {
            return response()->json(['message' => 'Cannot modify used products once the service is completed or closed.'], 422);
        }

        $product = \App\Models\InventoryProduct::with('category')->findOrFail($validated['product_id']);
        $catType = $product->category?->product_type ?? '';
        $catName = $product->category?->name ?? '';
        if (! in_array($catType, ['Consumable Fillers', 'Consumables Fillers', 'Consumable'], true) && ! in_array($catName, ['Consumable Fillers', 'Consumables Fillers'], true)) {
            return response()->json(['message' => 'Only Consumable Fillers products can be used here.'], 422);
        }

        $used = is_array($session->used_products) ? $session->used_products : [];
        if (collect($used)->contains(fn ($item) => (int) ($item['product_id'] ?? 0) === (int) $product->id)) {
            return response()->json([
                'message' => "{$product->product_name} is already added to this appointment.",
            ], 422);
        }

        $qty = (int) $validated['quantity'];
        if ((int) $product->quantity < $qty) {
            return response()->json([
                'message' => "Insufficient stock for {$product->product_name}. Available: {$product->quantity}.",
            ], 422);
        }

        $beforeQty = (int) $product->quantity;
        $product->quantity = $beforeQty - $qty;
        $product->save();

        \App\Models\InventoryStockLog::create([
            'product_id' => $product->id,
            'admin_id' => StaffPermissionCatalog::resolveRequiredAdminForeignId($user, $product->created_by_admin_id),
            'clinic_id' => $product->clinic_id,
            'type' => 'out',
            'quantity' => $qty,
            'previous_quantity' => $beforeQty,
            'new_quantity' => $product->quantity,
            'notes' => "Used in Session #{$session->session_number} by {$user->name}",
        ]);

        $used = is_array($session->used_products) ? $session->used_products : [];
        $used[] = [
            'product_id' => $product->id,
            'product_name' => $product->product_name,
            'unit' => $product->business_unit ?? 'Unit',
            'quantity' => $qty,
            'used_by_staff_id' => $isAdmin ? null : $user->id,
            'used_by_name' => $user->name,
            'used_at' => now()->toDateTimeString(),
        ];
        $session->used_products = $used;
        $session->save();

        return response()->json([
            'success' => true,
            'message' => "{$product->product_name} ({$qty}) deducted from inventory and recorded.",
            'used_products' => $session->used_products,
        ]);
    }

    /**
     * Remove a used product from the session and restore its quantity back to inventory.
     */
    public function removeUsedProduct(Request $request, string|int $id, int $index): JsonResponse
    {
        $user = $request->user();
        $isStaff = $user instanceof \App\Models\Staff;
        $isAdmin = $user instanceof \App\Models\Admin;
        if (! $isStaff && ! $isAdmin) {
            return response()->json(['message' => 'Access restricted to staff or admin members only.'], 403);
        }

        $session = $this->resolveTargetSession($request, $id, [], true);

        if (! $session) {
            return response()->json(['message' => 'Appointment session not found or not assigned to you.'], 404);
        }

        if (in_array($session->status, [AppointmentSession::STATUS_COMPLETED, AppointmentSession::STATUS_CANCELLED], true)) {
            return response()->json(['message' => 'Cannot modify used products once the service is completed or closed.'], 422);
        }

        $used = is_array($session->used_products) ? $session->used_products : [];
        if (! array_key_exists($index, $used)) {
            return response()->json(['message' => 'Used product entry not found.'], 404);
        }

        $removed = $used[$index];
        array_splice($used, $index, 1);
        $session->used_products = array_values($used);
        $session->save();

        if (! empty($removed['product_id']) && ! empty($removed['quantity'])) {
            $product = \App\Models\InventoryProduct::find($removed['product_id']);
            if ($product) {
                $restoreQty = (int) $removed['quantity'];
                $beforeQty = (int) $product->quantity;
                $product->quantity = $beforeQty + $restoreQty;
                $product->save();

                \App\Models\InventoryStockLog::create([
                    'product_id' => $product->id,
                    'admin_id' => StaffPermissionCatalog::resolveRequiredAdminForeignId($user, $product->created_by_admin_id),
                    'clinic_id' => $product->clinic_id,
                    'type' => 'in',
                    'quantity' => $restoreQty,
                    'previous_quantity' => $beforeQty,
                    'new_quantity' => $product->quantity,
                    'notes' => "Restored from Session #{$session->session_number} by {$user->name}",
                ]);
            }
        }

        return response()->json([
            'success' => true,
            'message' => 'Product removed and stock restored to inventory.',
            'used_products' => $session->used_products,
        ]);
    }

    /**
     * Get package / master appointment invoice payload for assigned/attributed Staff or Admin.
     */
    public function receipt(Request $request, string|int $id): JsonResponse
    {
        $user = $request->user();
        $isAdmin = $user instanceof \App\Models\Admin;
        if (! ($user instanceof Staff) && ! $isAdmin) {
            return response()->json([
                'message' => 'Access restricted to staff or admin members only.',
            ], 403);
        }

        $master = MasterAppointment::with(MasterAppointment::receiptRelations())->find($id);
        if (! $master) {
            $sessionLookup = AppointmentSession::find($id);
            if ($sessionLookup) {
                $master = MasterAppointment::with(MasterAppointment::receiptRelations())
                    ->find($sessionLookup->master_appointment_id);
            }
        }

        if (! $master) {
            return response()->json([
                'message' => 'Package or appointment record not found.',
            ], 404);
        }

        if ($isAdmin) {
            if (! empty($user->clinic_id) && (int) $master->clinic_id !== (int) $user->clinic_id) {
                return response()->json([
                    'message' => 'Unauthorized: This package belongs to a different clinic branch.',
                ], 403);
            }
        } else {
            $hasPermittedClinicView = ($user instanceof Staff)
                && $user->hasAnyPermission(['packages.appointments_list.view', 'packages.appointments_list.manage_status', 'packages.directory.view', 'counselling.view', 'service_execution.view', 'service_execution.execute'])
                && (empty($user->clinic_id) || (int) $master->clinic_id === (int) $user->clinic_id);
            $staffId = (int) $user->id;
            $hasSessionAccess = $master->sessions->contains(function ($s) use ($staffId) {
                return (int) ($s->executed_by_staff_id ?: 0) === $staffId || (int) ($s->staff_id ?: 0) === $staffId;
            });
            $hasPackagePartnerAccess = collect($master->sales_partners ?? [])->contains(
                fn ($sp) => ($sp['partner_type'] ?? null) === 'staff' && ! empty($sp['partner_id']) && (int) $sp['partner_id'] === $staffId && empty($sp['no_commission'])
            );
            $hasPaymentPartnerAccess = $master->payments->contains(function ($pmt) use ($staffId) {
                return collect($pmt->sales_partner_commissions ?? [])->contains(
                    fn ($sp) => ($sp['partner_type'] ?? null) === 'staff' && ! empty($sp['partner_id']) && (int) $sp['partner_id'] === $staffId
                );
            });

            if (! $hasPermittedClinicView && ! $hasSessionAccess && ! $hasPackagePartnerAccess && ! $hasPaymentPartnerAccess) {
                return response()->json([
                    'message' => 'Unauthorized: You do not have access to this package invoice.',
                ], 403);
            }
        }

        if ($master->packageServices->isNotEmpty() || $master->sessions->isNotEmpty() || $master->products->isNotEmpty()) {
            $master->recalculateFees();
        }

        $payment = null;
        if ($paymentId = $request->input('payment_id')) {
            $payment = \App\Models\AppointmentPayment::with('admin:id,name,email')
                ->where('master_appointment_id', $master->id)
                ->find($paymentId);
        }

        return response()->json([
            'success' => true,
            'data' => [
                'receipt_number' => $payment?->receipt_number ?: ('RCP-M'.str_pad((string) $master->id, 5, '0', STR_PAD_LEFT)),
                'receipt_date' => Carbon::now()->toIso8601String(),
                'appointment' => $master,
                'payment' => $payment,
            ],
        ]);
    }
}
