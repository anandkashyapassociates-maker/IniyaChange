<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Models\Admin;
use App\Models\AdminActivityLog;
use App\Models\AppointmentSession;
use App\Models\Clinic;
use App\Models\Customer;
use App\Models\MasterAppointment;
use App\Models\MasterAppointmentService;
use App\Models\ServiceExecution;
use App\Models\Staff;
use App\Models\StaffCommission;
use App\Support\StaffPermissionCatalog;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class ServiceExecutionController extends Controller
{
    /**
     * List all patients/clients for selection in the Service Execution workspace,
     * enriched with appointment/session summary counts for the active clinic.
     */
    public function customers(Request $request): JsonResponse
    {
        $user = $request->user();
        $clinicId = $this->resolveScopedClinicId($request);
        $isSuperAdmin = empty($user?->clinic_id);
        $search = trim((string) $request->input('search', ''));

        $query = Customer::query()
            ->select(['id', 'name', 'mobile', 'email', 'gender', 'age', 'is_active'])
            ->withCount([
                'masterAppointments as total_bookings_count' => function ($q) use ($clinicId) {
                    if ($clinicId) {
                        $q->where('clinic_id', $clinicId);
                    }
                },
            ]);

        if ($isSuperAdmin && $clinicId) {
            $query->whereHas('masterAppointments', function ($q) use ($clinicId) {
                $q->where('clinic_id', $clinicId);
            });
        }

        if ($search !== '') {
            $query->where(function ($q) use ($search) {
                $q->where('name', 'like', "%{$search}%")
                    ->orWhere('mobile', 'like', "%{$search}%")
                    ->orWhere('email', 'like', "%{$search}%");
            });
        }

        $customers = $query
            ->orderByDesc('total_bookings_count')
            ->orderBy('name')
            ->limit(500)
            ->get();

        // Also compute pending/total sessions count per patient for quick selection context
        $customerIds = $customers->pluck('id')->all();
        $sessionAggs = [];
        if (! empty($customerIds)) {
            $aggQuery = AppointmentSession::query()
                ->join('master_appointments', 'master_appointments.id', '=', 'appointment_sessions.master_appointment_id')
                ->whereIn('master_appointments.customer_id', $customerIds)
                ->selectRaw('
                    master_appointments.customer_id as customer_id,
                    COUNT(appointment_sessions.id) as total_sessions,
                    SUM(CASE WHEN appointment_sessions.status IN (?, ?) THEN 1 ELSE 0 END) as pending_sessions,
                    SUM(CASE WHEN appointment_sessions.status = ? THEN 1 ELSE 0 END) as completed_sessions
                ', [
                    AppointmentSession::STATUS_PENDING,
                    AppointmentSession::STATUS_IN_PROGRESS,
                    AppointmentSession::STATUS_COMPLETED,
                ])
                ->groupBy('master_appointments.customer_id');

            if ($clinicId) {
                $aggQuery->where('master_appointments.clinic_id', $clinicId);
            }

            $sessionAggs = $aggQuery->get()->keyBy('customer_id')->all();
        }

        $customers->transform(function (Customer $c) use ($sessionAggs) {
            $agg = $sessionAggs[$c->id] ?? null;
            $c->total_sessions_count = (int) ($agg->total_sessions ?? 0);
            $c->pending_sessions_count = (int) ($agg->pending_sessions ?? 0);
            $c->completed_sessions_count = (int) ($agg->completed_sessions ?? 0);

            return $c;
        });

        $payload = [
            'success' => true,
            'data' => $customers,
        ];

        if ($isSuperAdmin) {
            $payload['clinics'] = Clinic::select(['id', 'clinic_code', 'name', 'branch_name', 'city'])
                ->orderBy('name')
                ->get();
        }

        return response()->json($payload);
    }

    /**
     * List all service executions across all patients/sessions for the clinic,
     * with search, status, and date filters plus summary KPIs.
     */
    public function allExecutions(Request $request): JsonResponse
    {
        $user = $request->user();
        $clinicId = $this->resolveScopedClinicId($request);
        $isSuperAdmin = empty($user?->clinic_id);

        $search = trim((string) $request->input('search', ''));
        $status = strtolower(trim((string) $request->input('status', 'all')));
        $dateFrom = trim((string) $request->input('date_from', ''));
        $dateTo = trim((string) $request->input('date_to', ''));
        $perPage = max(5, min(100, (int) $request->input('per_page', 15)));

        $baseQuery = ServiceExecution::query();

        if ($clinicId) {
            $baseQuery->where('service_executions.clinic_id', $clinicId);
        }

        if ($dateFrom !== '') {
            $baseQuery->whereDate('service_executions.execution_date', '>=', $dateFrom);
        }

        if ($dateTo !== '') {
            $baseQuery->whereDate('service_executions.execution_date', '<=', $dateTo);
        }

        if ($search !== '') {
            $baseQuery->where(function ($q) use ($search) {
                $q->where('service_executions.id', 'like', "%{$search}%")
                    ->orWhereHas('customer', function ($cq) use ($search) {
                        $cq->where('name', 'like', "%{$search}%")
                            ->orWhere('mobile', 'like', "%{$search}%")
                            ->orWhere('email', 'like', "%{$search}%");
                    })
                    ->orWhereHas('service', function ($sq) use ($search) {
                        $sq->where('name', 'like', "%{$search}%")
                            ->orWhereHas('category', function ($catQ) use ($search) {
                                $catQ->where('name', 'like', "%{$search}%");
                            });
                    })
                    ->orWhereHas('masterAppointment', function ($mq) use ($search) {
                        $mq->where('appointment_number', 'like', "%{$search}%")
                            ->orWhereHas('salesTeam', function ($stq) use ($search) {
                                $stq->where('name', 'like', "%{$search}%")
                                    ->orWhere('sales_code', 'like', "%{$search}%");
                            });
                    })
                    ->orWhereHas('executedBy', function ($eq) use ($search) {
                        $eq->where('name', 'like', "%{$search}%")
                            ->orWhere('staff_code', 'like', "%{$search}%");
                    })
                    ->orWhereHas('staffCommissions.staff', function ($scq) use ($search) {
                        $scq->where('name', 'like', "%{$search}%")
                            ->orWhere('staff_code', 'like', "%{$search}%");
                    });
            });
        }

        // Summary KPIs across the clinic/date/search scope
        $summaryRow = (clone $baseQuery)
            ->selectRaw('
                COUNT(*) as total_executions,
                SUM(CASE WHEN LOWER(COALESCE(status, "pending")) = "completed" THEN 1 ELSE 0 END) as completed_count,
                SUM(CASE WHEN LOWER(COALESCE(status, "pending")) = "in_progress" THEN 1 ELSE 0 END) as in_progress_count,
                SUM(CASE WHEN LOWER(COALESCE(status, "pending")) = "cancelled" THEN 1 ELSE 0 END) as cancelled_count,
                SUM(CASE WHEN LOWER(COALESCE(status, "pending")) NOT IN ("completed", "in_progress", "cancelled") THEN 1 ELSE 0 END) as pending_count
            ')
            ->first();

        $commissionQuery = StaffCommission::query()
            ->whereIn('service_execution_id', (clone $baseQuery)->select('id'));
        $totalCommissionPool = round((float) $commissionQuery->sum('commission_amount'), 2);

        $listQuery = clone $baseQuery;
        if ($status !== '' && $status !== 'all') {
            $listQuery->whereRaw('LOWER(COALESCE(service_executions.status, "pending")) = ?', [$status]);
        }

        $executions = $listQuery
            ->with([
                'clinic:id,clinic_code,name,branch_name,city',
                'customer:id,name,mobile,email,gender,age,image',
                'service:id,service_category_id,name,price,slots,per_slot_price,execution_commission',
                'service.category:id,name',
                'masterAppointment:id,appointment_number,booking_type,appointment_date,sales_team_id,sales_commission,sales_partners,appointment_fees',
                'masterAppointment.salesTeam:id,sales_code,name,department,mobile',
                'appointmentSession:id,master_appointment_id,master_appointment_service_id,session_number,slot_number,service_id,status,session_date,quantity_used,slots_used,consultation_fee,staff_id,image',
                'appointmentSession.staff:id,staff_code,name,designation,department',
                'appointmentSession.packageService:id,master_appointment_id,service_id,quantity,slots,unit_price,service_fee,per_slot_fee',
                'appointmentSession.packageService.service:id,slots',
                'executedBy:id,staff_code,name,designation,department',
                'staffCommissions.staff:id,staff_code,name,designation,department',
            ])
            ->orderByDesc('execution_date')
            ->orderByDesc('id')
            ->paginate($perPage);

        // Batch-fetch completed sessions for all package_service_ids in this page
        $pkgServiceIds = $executions->getCollection()
            ->map(fn (ServiceExecution $e) => $e->appointmentSession?->master_appointment_service_id)
            ->filter()
            ->unique()
            ->values()
            ->all();

        $completedSessionsByPkg = empty($pkgServiceIds)
            ? collect()
            : AppointmentSession::whereIn('master_appointment_service_id', $pkgServiceIds)
                ->where('status', AppointmentSession::STATUS_COMPLETED)
                ->get(['id', 'master_appointment_service_id', 'quantity_used', 'slots_used', 'consultation_fee'])
                ->groupBy('master_appointment_service_id');

        $rows = $executions->getCollection()->map(function (ServiceExecution $exec) use ($completedSessionsByPkg) {
            $session = $exec->appointmentSession;
            $master = $exec->masterAppointment;
            $pkgService = $session?->packageService;
            $slotsPerUnit = max(1, (int) ($exec->service?->slots ?? $pkgService?->service?->slots ?? 1));

            if ($pkgService) {
                $totalQty = $pkgService->resolveQuantity();
                $totalPool = $totalQty * $slotsPerUnit;
                $serviceAmount = round(
                    (float) ($pkgService->service_fee ?? ((float) ($pkgService->unit_price ?? 0) * $totalQty)),
                    2
                );

                $completedForPs = $completedSessionsByPkg->get($pkgService->id, collect());
                $usedQtyRaw = (int) $completedForPs->sum(fn ($s) => max(0, (int) ($s->quantity_used ?? 1)));
                $usedPool = $slotsPerUnit > 1
                    ? (int) $completedForPs->sum(fn ($s) => max(1, (int) ($s->slots_used ?? 1)))
                    : $usedQtyRaw;

                $executedQty = $slotsPerUnit > 1
                    ? min($totalQty, intdiv($usedPool, $slotsPerUnit))
                    : min($totalQty, $usedQtyRaw);
                $balanceQty = $slotsPerUnit > 1
                    ? max(0, intdiv(max(0, $totalPool - $usedPool), $slotsPerUnit))
                    : max(0, $totalQty - $executedQty);

                if ($slotsPerUnit > 1 && $totalPool > 0) {
                    $executedAmount = round(min($serviceAmount, ($serviceAmount * min($usedPool, $totalPool)) / $totalPool), 2);
                } elseif ($totalQty > 0) {
                    $executedAmount = round(min($serviceAmount, ($serviceAmount * $executedQty) / $totalQty), 2);
                } else {
                    $executedAmount = 0.0;
                }
                $balanceAmount = max(0.0, round($serviceAmount - $executedAmount, 2));
            } else {
                $totalQty = max(1, (int) ($exec->quantity_used ?: $session?->quantity_used ?: 1));
                $serviceAmount = round((float) ($session?->consultation_fee ?? $exec->service?->price ?? 0), 2);
                $isCompleted = strtolower((string) $exec->status) === 'completed'
                    || strtolower((string) ($session?->status ?? '')) === 'completed';
                $executedQty = $isCompleted ? $totalQty : 0;
                $balanceQty = $isCompleted ? 0 : $totalQty;
                $executedAmount = $isCompleted ? $serviceAmount : 0.0;
                $balanceAmount = $isCompleted ? 0.0 : $serviceAmount;
            }

            // Collect Sales Managers for the package (from sales_team relation & sales_partners JSON)
            $salesManagers = [];
            $seenSalesKeys = [];
            if ($master?->salesTeam) {
                $key = 'sales-' . $master->salesTeam->id;
                $seenSalesKeys[$key] = true;
                $salesManagers[] = [
                    'name' => $master->salesTeam->name,
                    'code' => $master->salesTeam->sales_code,
                    'type' => 'sales',
                ];
            }
            if ($master && is_array($master->sales_partners)) {
                foreach ($master->sales_partners as $sp) {
                    $spSessionId = $sp['session_id'] ?? null;
                    if ($spSessionId !== null && (int) $spSessionId !== (int) $exec->appointment_session_id) {
                        continue;
                    }
                    $spName = trim((string) ($sp['name'] ?? ''));
                    if ($spName === '') {
                        continue;
                    }
                    $key = ($sp['partner_type'] ?? 'partner') . '-' . ($sp['partner_id'] ?? $spName);
                    if (isset($seenSalesKeys[$key])) {
                        continue;
                    }
                    $seenSalesKeys[$key] = true;
                    $salesManagers[] = [
                        'name' => $spName,
                        'code' => $sp['code'] ?? null,
                        'type' => $sp['partner_type'] ?? 'staff',
                        'percentage' => $sp['percentage'] ?? null,
                    ];
                }
            }

            // Collect Executors & Incentives for this execution
            $executors = [];
            $totalIncentive = round((float) $exec->staffCommissions->sum('commission_amount'), 2);
            if ($exec->staffCommissions->isNotEmpty()) {
                foreach ($exec->staffCommissions as $sc) {
                    $executors[] = [
                        'id' => $sc->staff_id,
                        'name' => $sc->staff?->name ?: ('Staff #' . $sc->staff_id),
                        'code' => $sc->staff?->staff_code,
                        'commission_amount' => round((float) $sc->commission_amount, 2),
                        'source' => 'commission',
                    ];
                }
            } elseif ($exec->executedBy) {
                $executors[] = [
                    'id' => $exec->executedBy->id,
                    'name' => $exec->executedBy->name,
                    'code' => $exec->executedBy->staff_code,
                    'commission_amount' => 0.0,
                    'source' => 'executed_by',
                ];
            } elseif ($session?->staff) {
                $executors[] = [
                    'id' => $session->staff->id,
                    'name' => $session->staff->name,
                    'code' => $session->staff->staff_code,
                    'commission_amount' => 0.0,
                    'source' => 'assigned',
                ];
            }

            $item = $exec->toArray();
            $item['execution_code'] = 'EXEC-' . str_pad((string) $exec->id, 5, '0', STR_PAD_LEFT);
            $item['report_metrics'] = [
                'service_quantity' => $totalQty,
                'service_amount' => $serviceAmount,
                'executed_quantity' => $executedQty,
                'executed_amount' => $executedAmount,
                'balance_quantity' => $balanceQty,
                'balance_amount' => $balanceAmount,
                'total_incentive' => $totalIncentive,
                'booking_date' => $master?->appointment_date?->format('Y-m-d') ?? ($master?->appointment_date ? (string) $master->appointment_date : null),
                'execution_date' => $exec->execution_date?->format('Y-m-d') ?? ($exec->created_at?->format('Y-m-d')),
                'sales_managers' => $salesManagers,
                'executors' => $executors,
            ];

            return $item;
        })->values();

        $payload = [
            'success' => true,
            'data' => $rows,
            'meta' => [
                'current_page' => $executions->currentPage(),
                'last_page' => $executions->lastPage(),
                'per_page' => $executions->perPage(),
                'total' => $executions->total(),
                'from' => $executions->firstItem(),
                'to' => $executions->lastItem(),
            ],
            'summary' => [
                'total_executions' => (int) ($summaryRow->total_executions ?? 0),
                'completed_count' => (int) ($summaryRow->completed_count ?? 0),
                'in_progress_count' => (int) ($summaryRow->in_progress_count ?? 0),
                'pending_count' => (int) ($summaryRow->pending_count ?? 0),
                'cancelled_count' => (int) ($summaryRow->cancelled_count ?? 0),
                'total_commission_pool' => $totalCommissionPool,
            ],
        ];

        if ($isSuperAdmin) {
            $payload['clinics'] = Clinic::select(['id', 'clinic_code', 'name', 'branch_name', 'city'])
                ->orderBy('name')
                ->get();
        }

        return response()->json($payload);
    }

    /**
     * Return a selected client/patient along with ALL their attached services & sessions
     * so each service can be executed individually on its own dedicated execution page.
     */
    public function patientServices(Request $request, int $customerId): JsonResponse
    {
        $clinicId = $this->resolveScopedClinicId($request);

        $customer = Customer::select(['id', 'name', 'mobile', 'email', 'gender', 'age', 'address', 'image', 'is_active'])
            ->findOrFail($customerId);

        $masterQuery = MasterAppointment::with([
            'clinic:id,clinic_code,name,branch_name,city',
            'packageServices' => function ($q) {
                $q->with([
                    'service:id,service_category_id,name,price,slots,per_slot_price,execution_commission',
                    'service.category:id,parent_id,name',
                    'service.category.parent:id,name',
                    'staff:id,staff_code,name,designation,department',
                ])->orderBy('id');
            },
            'sessions' => function ($q) {
                $q->with([
                    'service:id,service_category_id,name,price,slots,per_slot_price,execution_commission',
                    'service.category:id,parent_id,name',
                    'service.category.parent:id,name',
                    'packageService:id,master_appointment_id,service_id,quantity,slots,service_fee,per_slot_fee',
                    'staff:id,staff_code,name,designation,department',
                    'executedBy:id,staff_code,name,designation,department',
                    'staffCommissions.staff:id,staff_code,name,designation,department',
                    'serviceExecutions' => function ($eq) {
                        $eq->with([
                            'staffCommissions.staff:id,staff_code,name,designation,department',
                            'executedBy:id,staff_code,name,designation,department',
                        ])->orderBy('execution_number');
                    },
                ])->orderByDesc('session_date')->orderBy('session_number');
            },
        ])->where('customer_id', $customer->id);

        if ($clinicId) {
            $masterQuery->where('clinic_id', $clinicId);
        }

        $masters = $masterQuery->orderByDesc('appointment_date')->orderByDesc('id')->get();

        $rows = [];
        $pendingCount = 0;
        $inProgressCount = 0;
        $completedCount = 0;
        $cancelledCount = 0;
        $unscheduledCount = 0;

        foreach ($masters as $master) {
            $sessions = $master->sessions;
            $pkgServices = $master->packageServices;

            // Pre-compute slot/quantity usage per package_service_id
            $pkgStatsMap = [];
            foreach ($pkgServices as $ps) {
                $totalQty = $ps->resolveQuantity();
                $slotsPerUnit = max(1, (int) ($ps->service?->slots ?? 1));
                $totalPool = $totalQty * $slotsPerUnit;
                $completedForPs = $sessions
                    ->where('master_appointment_service_id', $ps->id)
                    ->where('status', AppointmentSession::STATUS_COMPLETED);

                $usedQty = (int) $completedForPs->sum(fn (AppointmentSession $s) => max(0, (int) ($s->quantity_used ?? 1)));
                $usedPool = $slotsPerUnit > 1
                    ? (int) $completedForPs->sum(fn (AppointmentSession $s) => max(1, (int) ($s->slots_used ?? 1)))
                    : $usedQty;
                $balanceQty = $slotsPerUnit > 1
                    ? max(0, intdiv(max(0, $totalPool - $usedPool), $slotsPerUnit))
                    : max(0, $totalQty - $usedQty);
                $balancePool = max(0, $totalPool - $usedPool);

                $hasOpenSession = $sessions
                    ->where('master_appointment_service_id', $ps->id)
                    ->whereIn('status', [AppointmentSession::STATUS_PENDING, AppointmentSession::STATUS_IN_PROGRESS])
                    ->isNotEmpty();

                $pkgStatsMap[$ps->id] = [
                    'total_qty' => $totalQty,
                    'used_qty' => $usedQty,
                    'balance_qty' => $balanceQty,
                    'slots_per_unit' => $slotsPerUnit,
                    'total_slots_pool' => $totalPool,
                    'used_slots_pool' => $usedPool,
                    'balance_slots_pool' => $balancePool,
                    'has_open_session' => $hasOpenSession,
                ];
            }

            foreach ($sessions as $ses) {
                $st = strtolower((string) ($ses->status ?? 'pending'));
                if ($st === 'pending') {
                    $pendingCount++;
                } elseif ($st === 'in_progress') {
                    $inProgressCount++;
                } elseif ($st === 'completed') {
                    $completedCount++;
                } elseif ($st === 'cancelled') {
                    $cancelledCount++;
                }

                $pkgStats = $ses->master_appointment_service_id
                    ? ($pkgStatsMap[$ses->master_appointment_service_id] ?? null)
                    : null;

                $catObj = $ses->service?->category;
                $catName = $catObj?->parent?->name ?: ($catObj?->name ?: ($master->booking_type === 'counselling' ? 'Counselling' : null));
                $subCatName = $catObj?->parent ? $catObj->name : null;

                $slotsPerUnit = max(1, (int) ($ses->service?->slots ?? $ses->packageService?->service?->slots ?? 1));
                $fallbackProgress = $pkgStats ?? [
                    'total_qty' => 1,
                    'used_qty' => $st === 'completed' ? max(1, (int) ($ses->quantity_used ?? 1)) : 0,
                    'balance_qty' => $st === 'completed' ? 0 : 1,
                    'slots_per_unit' => $slotsPerUnit,
                    'total_slots_pool' => $slotsPerUnit,
                    'used_slots_pool' => $st === 'completed' ? max(1, (int) ($ses->slots_used ?? $slotsPerUnit)) : 0,
                    'balance_slots_pool' => $st === 'completed' ? 0 : $slotsPerUnit,
                    'has_open_session' => in_array($st, ['pending', 'in_progress'], true),
                ];

                $executions = $ses->serviceExecutions;
                $execCount = $executions->count();
                $completedExecCount = $executions->where('status', AppointmentSession::STATUS_COMPLETED)->count();
                $latestExec = $executions->last();
                $commRows = $ses->staffCommissions;
                $totalExecCommEarned = round((float) $commRows->sum('commission_amount'), 2);

                $rows[] = [
                    'row_key' => 'session-'.$ses->id,
                    'row_type' => 'session',
                    'session_id' => $ses->id,
                    'master_appointment_id' => $master->id,
                    'master_appointment_service_id' => $ses->master_appointment_service_id,
                    'appointment_number' => $master->appointment_number,
                    'appointment_date' => $master->appointment_date,
                    'booking_type' => $master->booking_type ?? 'appointment',
                    'clinic' => $master->clinic,
                    'session_number' => $ses->session_number,
                    'slot_number' => $ses->slot_number,
                    'service_id' => $ses->service_id,
                    'service_name' => $ses->service?->name ?: ($ses->treatment_details ?: 'Clinical Service'),
                    'category_name' => $catName,
                    'sub_category_name' => $subCatName,
                    'treatment_details' => $ses->treatment_details,
                    'session_date' => $ses->session_date?->format('Y-m-d') ?? $ses->session_date,
                    'session_time' => $ses->session_time,
                    'status' => $st,
                    'consultation_fee' => (float) ($ses->consultation_fee ?? $ses->service?->price ?? 0),
                    'execution_commission' => (float) ($ses->service?->execution_commission ?? 0),
                    'quantity_used' => (int) ($ses->quantity_used ?? 0),
                    'slots_used' => (int) ($ses->slots_used ?? 0),
                    'executions_count' => $execCount,
                    'completed_executions_count' => $completedExecCount,
                    'total_commission_earned' => $totalExecCommEarned,
                    'latest_execution' => $latestExec ? [
                        'id' => $latestExec->id,
                        'execution_number' => $latestExec->execution_number,
                        'status' => $latestExec->status,
                        'patient_rating' => $latestExec->patient_rating,
                    ] : null,
                    'patient_rating' => $latestExec?->patient_rating ?? ($ses->patient_rating ? (int) $ses->patient_rating : null),
                    'patient_feedback' => $latestExec?->patient_feedback ?? $ses->patient_feedback,
                    'digital_signature_url' => $latestExec?->digital_signature_url ?? $ses->digital_signature_url,
                    'signed_by_name' => $latestExec?->signed_by_name ?? $ses->signed_by_name,
                    'signed_at' => ($latestExec?->signed_at ?? $ses->signed_at)?->toIso8601String(),
                    'staff' => $ses->staff,
                    'executed_by' => $ses->executedBy,
                    'staff_commissions' => $commRows->map(fn ($sc) => [
                        'id' => $sc->id,
                        'staff_id' => $sc->staff_id,
                        'staff_name' => $sc->staff?->name,
                        'staff_code' => $sc->staff?->staff_code,
                        'commission_amount' => (float) $sc->commission_amount,
                        'share_percentage' => (float) $sc->share_percentage,
                    ])->values(),
                    'package_progress' => $fallbackProgress,
                ];
            }

            // Include any purchased package services that still have remaining balance but no active session yet
            foreach ($pkgServices as $ps) {
                $pkgStats = $pkgStatsMap[$ps->id] ?? null;
                if (! $pkgStats || $pkgStats['has_open_session'] || $pkgStats['balance_slots_pool'] <= 0) {
                    continue;
                }

                $unscheduledCount++;
                $psCatObj = $ps->service?->category;
                $psCatName = $psCatObj?->parent?->name ?: $psCatObj?->name;
                $psSubCatName = $psCatObj?->parent ? $psCatObj->name : null;

                $rows[] = [
                    'row_key' => 'pkg-svc-'.$ps->id,
                    'row_type' => 'unscheduled_package_service',
                    'session_id' => null,
                    'master_appointment_id' => $master->id,
                    'master_appointment_service_id' => $ps->id,
                    'appointment_number' => $master->appointment_number,
                    'appointment_date' => $master->appointment_date,
                    'booking_type' => $master->booking_type ?? 'appointment',
                    'clinic' => $master->clinic,
                    'session_number' => null,
                    'slot_number' => null,
                    'service_id' => $ps->service_id,
                    'service_name' => $ps->service?->name ?: ($ps->treatment_details ?: 'Package Service'),
                    'category_name' => $psCatName,
                    'sub_category_name' => $psSubCatName,
                    'treatment_details' => $ps->treatment_details ?: $ps->service?->name,
                    'session_date' => null,
                    'session_time' => null,
                    'status' => 'not_scheduled',
                    'consultation_fee' => (float) ($ps->per_slot_fee ?? $ps->service_fee ?? $ps->service?->price ?? 0),
                    'execution_commission' => (float) ($ps->service?->execution_commission ?? 0),
                    'quantity_used' => $pkgStats['used_qty'],
                    'slots_used' => $pkgStats['used_slots_pool'],
                    'patient_rating' => null,
                    'patient_feedback' => null,
                    'digital_signature_url' => null,
                    'signed_by_name' => null,
                    'signed_at' => null,
                    'staff' => $ps->staff,
                    'executed_by' => null,
                    'staff_commissions' => [],
                    'package_progress' => $pkgStats,
                ];
            }
        }

        // Sort: Pending/In-Progress/Not Scheduled first, then Completed/Cancelled, newest date first
        $priority = [
            'in_progress' => 1,
            'pending' => 2,
            'not_scheduled' => 3,
            'completed' => 4,
            'cancelled' => 5,
        ];
        usort($rows, function ($a, $b) use ($priority) {
            $pa = $priority[$a['status']] ?? 9;
            $pb = $priority[$b['status']] ?? 9;
            if ($pa !== $pb) {
                return $pa <=> $pb;
            }
            $da = (string) ($a['session_date'] ?: $a['appointment_date'] ?: '');
            $db = (string) ($b['session_date'] ?: $b['appointment_date'] ?: '');
            if ($da !== $db) {
                return strcmp($db, $da);
            }

            return (int) ($b['session_id'] ?? 0) <=> (int) ($a['session_id'] ?? 0);
        });

        return response()->json([
            'success' => true,
            'customer' => $customer,
            'services' => $rows,
            'summary' => [
                'total_services' => count($rows),
                'pending_count' => $pendingCount,
                'in_progress_count' => $inProgressCount,
                'completed_count' => $completedCount,
                'cancelled_count' => $cancelledCount,
                'unscheduled_count' => $unscheduledCount,
            ],
        ]);
    }

    /**
     * Ensure an AppointmentSession exists for a remaining unscheduled MasterAppointmentService
     * so it can be executed on its own dedicated Service Execution page.
     */
    public function prepareSession(Request $request): JsonResponse
    {
        $user = $request->user();
        $validated = $request->validate([
            'master_appointment_service_id' => ['required', 'integer', 'exists:master_appointment_services,id'],
        ]);

        $pkgService = MasterAppointmentService::with(['masterAppointment', 'service:id,name,slots,duration_minutes,price'])
            ->findOrFail($validated['master_appointment_service_id']);
        $master = $pkgService->masterAppointment;

        if ($user && ! empty($user->clinic_id) && (int) $master->clinic_id !== (int) $user->clinic_id) {
            return response()->json([
                'success' => false,
                'message' => 'Unauthorized: This service belongs to a different clinic branch.',
            ], 403);
        }

        // Reuse any active open session for this package service
        $existingOpen = AppointmentSession::where('master_appointment_id', $master->id)
            ->where('master_appointment_service_id', $pkgService->id)
            ->whereIn('status', [AppointmentSession::STATUS_PENDING, AppointmentSession::STATUS_IN_PROGRESS])
            ->orderBy('id')
            ->first();

        if ($existingOpen) {
            return response()->json([
                'success' => true,
                'session_id' => $existingOpen->id,
                'session' => $existingOpen,
            ]);
        }

        $totalQty = $pkgService->resolveQuantity();
        $slotsPerUnit = max(1, (int) ($pkgService->service?->slots ?? 1));
        $completedSessions = $master->sessions()
            ->where('master_appointment_service_id', $pkgService->id)
            ->where('status', AppointmentSession::STATUS_COMPLETED)
            ->get();

        if ($slotsPerUnit > 1) {
            $totalPool = $totalQty * $slotsPerUnit;
            $usedPool = (int) $completedSessions->sum(fn (AppointmentSession $s) => max(1, (int) ($s->slots_used ?? 1)));
            if ($usedPool >= $totalPool) {
                return response()->json([
                    'success' => false,
                    'message' => 'All slots for this package service have already been executed.',
                ], 422);
            }
        } else {
            $usedQty = (int) $completedSessions->sum(fn (AppointmentSession $s) => max(1, (int) ($s->quantity_used ?? 1)));
            if ($usedQty >= $totalQty) {
                return response()->json([
                    'success' => false,
                    'message' => 'All quantities for this package service have already been executed.',
                ], 422);
            }
        }

        $staffId = $pkgService->staff_id
            ?: ($user instanceof Staff ? $user->id : null)
            ?: Staff::where('clinic_id', $master->clinic_id)->orderBy('id')->value('id')
            ?: Staff::orderBy('id')->value('id');

        $nextSessionNumber = ($master->sessions()->max('session_number') ?? 0) + 1;
        $duration = max(5, (int) ($pkgService->service?->duration_minutes ?? 30));
        $fee = $pkgService->per_slot_fee ?? round((float) ($pkgService->service_fee ?? 0) / max(1, (int) ($pkgService->slots ?? 1)), 2);

        $session = AppointmentSession::create([
            'master_appointment_id' => $master->id,
            'master_appointment_service_id' => $pkgService->id,
            'session_number' => $nextSessionNumber,
            'slot_number' => 1,
            'service_id' => $pkgService->service_id,
            'treatment_details' => $pkgService->treatment_details ?: ($pkgService->service?->name ?? 'Clinical Service'),
            'session_date' => Carbon::today()->toDateString(),
            'session_time' => Carbon::now()->format('H:i'),
            'duration_minutes' => $duration,
            'staff_id' => $staffId,
            'consultation_fee' => $fee,
            'status' => AppointmentSession::STATUS_PENDING,
        ]);

        return response()->json([
            'success' => true,
            'session_id' => $session->id,
            'session' => $session,
        ], 201);
    }

    /**
     * Save IN Result / OUT Result measurements and treaty quantity rows for a session.
     */
    public function saveInOutResults(Request $request, string|int $id): JsonResponse
    {
        $user = $request->user();
        $clinicId = ! empty($user?->clinic_id) ? (int) $user->clinic_id : null;

        $session = AppointmentSession::with('masterAppointment:id,clinic_id')
            ->find($id);

        if (! $session) {
            return response()->json([
                'success' => false,
                'message' => 'Service execution session not found.',
            ], 404);
        }

        if ($clinicId && (int) ($session->masterAppointment?->clinic_id ?? 0) !== $clinicId) {
            return response()->json([
                'success' => false,
                'message' => 'Unauthorized: This service belongs to a different clinic branch.',
            ], 403);
        }

        $validated = $request->validate([
            'in_result' => ['nullable', 'string', 'max:2000'],
            'total_in_measurement' => ['nullable', 'string', 'max:2000'],
            'in_treaty' => ['nullable', 'array'],
            'in_treaty.*.detail' => ['required_with:in_treaty', 'string', 'max:255'],
            'in_treaty.*.qty' => ['nullable', 'numeric', 'min:0'],
            'out_result' => ['nullable', 'string', 'max:2000'],
            'total_out_measurement' => ['nullable', 'string', 'max:2000'],
            'out_treaty' => ['nullable', 'array'],
            'out_treaty.*.detail' => ['required_with:out_treaty', 'string', 'max:255'],
            'out_treaty.*.qty' => ['nullable', 'numeric', 'min:0'],
        ]);

        $updateData = [];
        foreach (['in_result', 'total_in_measurement', 'out_result', 'total_out_measurement'] as $textCol) {
            if ($request->exists($textCol)) {
                $updateData[$textCol] = $validated[$textCol] !== null
                    ? trim((string) $validated[$textCol])
                    : null;
            }
        }

        foreach (['in_treaty', 'out_treaty'] as $jsonCol) {
            if ($request->exists($jsonCol)) {
                $updateData[$jsonCol] = $this->sanitizeTreatyItems($validated[$jsonCol] ?? []);
            }
        }

        if ($treatyErr = $this->validateTreatyOutWithinIn(
            $updateData['in_treaty'] ?? ($session->in_treaty ?? []),
            $updateData['out_treaty'] ?? ($session->out_treaty ?? [])
        )) {
            return $treatyErr;
        }

        if (! empty($updateData)) {
            $session->update($updateData);
        }

        return response()->json([
            'success' => true,
            'message' => 'IN / OUT Result details saved successfully.',
            'session' => $session->fresh(),
        ]);
    }

    /**
     * Add / remove counselors on an appointment session (no commission calculation).
     */
    public function syncCounselors(Request $request, string|int $id): JsonResponse
    {
        $user = $request->user();
        $clinicId = ! empty($user?->clinic_id) ? (int) $user->clinic_id : null;

        $session = AppointmentSession::with('masterAppointment:id,clinic_id')->find($id);
        if (! $session) {
            return response()->json([
                'success' => false,
                'message' => 'Service execution session not found.',
            ], 404);
        }

        if ($clinicId && (int) ($session->masterAppointment?->clinic_id ?? 0) !== $clinicId) {
            return response()->json([
                'success' => false,
                'message' => 'Unauthorized: This service belongs to a different clinic branch.',
            ], 403);
        }

        $validated = $request->validate([
            'counselor_ids' => ['present', 'array'],
            'counselor_ids.*' => ['integer', 'distinct', 'exists:staff,id'],
        ]);

        $ids = array_values(array_unique(array_filter(
            array_map('intval', $validated['counselor_ids'] ?? []),
            fn ($sid) => $sid > 0
        )));

        $staffMap = empty($ids)
            ? collect()
            : Staff::whereIn('id', $ids)
                ->get(['id', 'staff_code', 'name', 'department', 'designation'])
                ->keyBy('id');

        $counselorRows = [];
        foreach ($ids as $sid) {
            $st = $staffMap->get($sid);
            if (! $st) {
                continue;
            }
            $counselorRows[] = [
                'id' => (int) $st->id,
                'name' => $st->name,
                'staff_code' => $st->staff_code,
                'department' => $st->department,
                'designation' => $st->designation,
            ];
        }

        $session->update(['counselors' => $counselorRows]);

        return response()->json([
            'success' => true,
            'message' => 'Counselor list updated.',
            'counselors' => $counselorRows,
        ]);
    }

    /**
     * Load parent session scoped to user's clinic (or SuperAdmin selected clinic).
     */
    private function resolveScopedClinicId(Request $request): ?int
    {
        $user = $request->user();
        if (! empty($user?->clinic_id)) {
            return (int) $user->clinic_id;
        }

        $requested = $request->input('clinic_id');
        if ($requested !== null && $requested !== '' && $requested !== 'all') {
            return (int) $requested;
        }

        return null;
    }

    private function loadSessionForExecution(Request $request, string|int $sessionId): ?AppointmentSession
    {
        $clinicId = $this->resolveScopedClinicId($request);

        $session = AppointmentSession::with([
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
            'serviceExecutions' => function ($eq) {
                $eq->with([
                    'executedBy:id,staff_code,name,department,designation',
                    'staffCommissions.staff:id,staff_code,name,department,designation',
                ])->orderBy('execution_number');
            },
        ])->find($sessionId);

        if (! $session) {
            return null;
        }

        if ($clinicId && (int) ($session->masterAppointment?->clinic_id ?? 0) !== $clinicId) {
            return null;
        }

        return $session;
    }

    /**
     * Find existing ServiceExecution or create next execution # for 'new'.
     */
    private function resolveOrCreateExecution(AppointmentSession $session, string|int $executionId, mixed $user): ?ServiceExecution
    {
        if ((string) $executionId === 'new' || (string) $executionId === '') {
            $nextNum = ((int) ServiceExecution::where('appointment_session_id', $session->id)->max('execution_number')) + 1;

            return ServiceExecution::create([
                'clinic_id' => $session->masterAppointment?->clinic_id,
                'customer_id' => $session->masterAppointment?->customer_id,
                'master_appointment_id' => $session->master_appointment_id,
                'appointment_session_id' => $session->id,
                'service_id' => $session->service_id,
                'execution_number' => $nextNum,
                'execution_date' => Carbon::today()->toDateString(),
                'executed_by_staff_id' => ($user instanceof Staff) ? $user->id : null,
                'quantity_used' => 1,
                'slots_used' => 1,
                'status' => AppointmentSession::STATUS_PENDING,
                'created_by_admin_id' => ($user instanceof Admin) ? $user->id : null,
                'created_by_staff_id' => ($user instanceof Staff) ? $user->id : null,
            ]);
        }

        return ServiceExecution::where('appointment_session_id', $session->id)->find($executionId);
    }

    /**
     * List all executions performed for a single appointment session / service.
     */
    public function executionsList(Request $request, string|int $sessionId): JsonResponse
    {
        $session = $this->loadSessionForExecution($request, $sessionId);
        if (! $session) {
            return response()->json([
                'success' => false,
                'message' => 'Service session not found or belongs to a different clinic.',
            ], 404);
        }

        $executions = $session->serviceExecutions;
        $totalPool = 0.0;
        $completedCount = 0;
        $pendingCount = 0;
        $inProgressCount = 0;
        $cancelledCount = 0;

        foreach ($executions as $exec) {
            $st = strtolower((string) ($exec->status ?? 'pending'));
            if ($st === 'completed') {
                $completedCount++;
            } elseif ($st === 'in_progress') {
                $inProgressCount++;
            } elseif ($st === 'cancelled') {
                $cancelledCount++;
            } else {
                $pendingCount++;
            }
            $totalPool += (float) $exec->staffCommissions->sum('commission_amount');
        }

        return response()->json([
            'success' => true,
            'session' => $session,
            'appointment' => $session->masterAppointment,
            'executions' => $executions,
            'summary' => [
                'total_executions' => $executions->count(),
                'completed_count' => $completedCount,
                'pending_count' => $pendingCount,
                'in_progress_count' => $inProgressCount,
                'cancelled_count' => $cancelledCount,
                'total_commission_pool' => round($totalPool, 2),
            ],
        ]);
    }

    /**
     * Load a single execution record (or blank context for 'new') for ServiceExecutionDetailPage.
     */
    public function showExecution(Request $request, string|int $sessionId, string $executionId): JsonResponse
    {
        $session = $this->loadSessionForExecution($request, $sessionId);
        if (! $session) {
            return response()->json([
                'success' => false,
                'message' => 'Service session not found or belongs to a different clinic.',
            ], 404);
        }

        $nextNum = ((int) ServiceExecution::where('appointment_session_id', $session->id)->max('execution_number')) + 1;

        if ($executionId === 'new') {
            return response()->json([
                'success' => true,
                'session' => $session,
                'appointment' => $session->masterAppointment,
                'execution' => null,
                'next_execution_number' => $nextNum,
            ]);
        }

        $execution = ServiceExecution::with([
            'executedBy:id,staff_code,name,department,designation',
            'staffCommissions.staff:id,staff_code,name,department,designation',
        ])->where('appointment_session_id', $session->id)->find($executionId);

        if (! $execution) {
            return response()->json([
                'success' => false,
                'message' => 'Service execution record not found.',
            ], 404);
        }

        return response()->json([
            'success' => true,
            'session' => $session,
            'appointment' => $session->masterAppointment,
            'execution' => $execution,
            'next_execution_number' => $nextNum,
        ]);
    }

    /**
     * Sync execution staff commission for a specific ServiceExecution record.
     */
    public function syncExecutionStaffForRun(Request $request, string|int $sessionId, string $executionId): JsonResponse
    {
        $user = $request->user();
        $session = $this->loadSessionForExecution($request, $sessionId);
        if (! $session) {
            return response()->json(['success' => false, 'message' => 'Service session not found.'], 404);
        }

        $execution = $this->resolveOrCreateExecution($session, $executionId, $user);
        if (! $execution) {
            return response()->json(['success' => false, 'message' => 'Service execution record not found.'], 404);
        }

        $validated = $request->validate([
            'staff_ids' => ['present', 'array'],
            'staff_ids.*' => ['integer', 'distinct', 'exists:staff,id'],
            'quantity_used' => ['nullable', 'integer', 'min:1'],
            'patient_rating' => ['nullable', 'integer', 'min:1', 'max:5'],
        ]);

        $qtyUsed = isset($validated['quantity_used'])
            ? max(1, (int) $validated['quantity_used'])
            : max(1, (int) ($execution->quantity_used ?: 1));
        $ratingOverride = isset($validated['patient_rating']) ? (int) $validated['patient_rating'] : null;

        if (! in_array($execution->status, [AppointmentSession::STATUS_COMPLETED, AppointmentSession::STATUS_CANCELLED], true)) {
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
                $execution->update($updateFields);
            }
        }

        $rows = StaffCommission::syncForExecution(
            $execution,
            $validated['staff_ids'],
            $qtyUsed,
            StaffPermissionCatalog::resolveAdminForeignId($user),
            $ratingOverride
        );

        return response()->json([
            'success' => true,
            'message' => 'Execution staff commission updated.',
            'execution_id' => $execution->id,
            'execution' => $execution->fresh(),
            'staff_commissions' => $rows,
        ]);
    }

    /**
     * Sync counselors (no commission) for a specific ServiceExecution record.
     */
    public function syncCounselorsForRun(Request $request, string|int $sessionId, string $executionId): JsonResponse
    {
        $user = $request->user();
        $session = $this->loadSessionForExecution($request, $sessionId);
        if (! $session) {
            return response()->json(['success' => false, 'message' => 'Service session not found.'], 404);
        }

        $execution = $this->resolveOrCreateExecution($session, $executionId, $user);
        if (! $execution) {
            return response()->json(['success' => false, 'message' => 'Service execution record not found.'], 404);
        }

        $validated = $request->validate([
            'counselor_ids' => ['present', 'array'],
            'counselor_ids.*' => ['integer', 'distinct', 'exists:staff,id'],
        ]);

        $ids = array_values(array_unique(array_filter(
            array_map('intval', $validated['counselor_ids'] ?? []),
            fn ($sid) => $sid > 0
        )));

        $staffMap = empty($ids)
            ? collect()
            : Staff::whereIn('id', $ids)
                ->get(['id', 'staff_code', 'name', 'department', 'designation'])
                ->keyBy('id');

        $counselorRows = [];
        foreach ($ids as $sid) {
            $st = $staffMap->get($sid);
            if (! $st) {
                continue;
            }
            $counselorRows[] = [
                'id' => (int) $st->id,
                'name' => $st->name,
                'staff_code' => $st->staff_code,
                'department' => $st->department,
                'designation' => $st->designation,
            ];
        }

        $execution->update(['counselors' => $counselorRows]);

        return response()->json([
            'success' => true,
            'message' => 'Counselor list updated.',
            'execution_id' => $execution->id,
            'counselors' => $counselorRows,
        ]);
    }

    /**
     * Save IN Result / OUT Result measurements and treaty items for a specific ServiceExecution record.
     */
    public function saveInOutResultsForRun(Request $request, string|int $sessionId, string $executionId): JsonResponse
    {
        $user = $request->user();
        $session = $this->loadSessionForExecution($request, $sessionId);
        if (! $session) {
            return response()->json(['success' => false, 'message' => 'Service session not found.'], 404);
        }

        $execution = $this->resolveOrCreateExecution($session, $executionId, $user);
        if (! $execution) {
            return response()->json(['success' => false, 'message' => 'Service execution record not found.'], 404);
        }

        $validated = $request->validate([
            'in_result' => ['nullable', 'string', 'max:2000'],
            'total_in_measurement' => ['nullable', 'string', 'max:2000'],
            'in_treaty' => ['nullable', 'array'],
            'in_treaty.*.detail' => ['required_with:in_treaty', 'string', 'max:255'],
            'in_treaty.*.qty' => ['nullable', 'numeric', 'min:0'],
            'out_result' => ['nullable', 'string', 'max:2000'],
            'total_out_measurement' => ['nullable', 'string', 'max:2000'],
            'out_treaty' => ['nullable', 'array'],
            'out_treaty.*.detail' => ['required_with:out_treaty', 'string', 'max:255'],
            'out_treaty.*.qty' => ['nullable', 'numeric', 'min:0'],
        ]);

        $updateData = [];
        foreach (['in_result', 'total_in_measurement', 'out_result', 'total_out_measurement'] as $textCol) {
            if ($request->exists($textCol)) {
                $updateData[$textCol] = $validated[$textCol] !== null
                    ? trim((string) $validated[$textCol])
                    : null;
            }
        }

        foreach (['in_treaty', 'out_treaty'] as $jsonCol) {
            if ($request->exists($jsonCol)) {
                $updateData[$jsonCol] = $this->sanitizeTreatyItems($validated[$jsonCol] ?? []);
            }
        }

        if ($treatyErr = $this->validateTreatyOutWithinIn(
            $updateData['in_treaty'] ?? ($execution->in_treaty ?? []),
            $updateData['out_treaty'] ?? ($execution->out_treaty ?? [])
        )) {
            return $treatyErr;
        }

        if (! empty($updateData)) {
            $execution->update($updateData);
        }

        return response()->json([
            'success' => true,
            'message' => 'IN / OUT Result details saved successfully.',
            'execution_id' => $execution->id,
            'execution' => $execution->fresh(),
        ]);
    }

    /**
     * Save final status, rating, feedback, digital signature & commission for a specific ServiceExecution record.
     */
    public function updateExecutionStatus(Request $request, string|int $sessionId, string $executionId): JsonResponse
    {
        $user = $request->user();
        $isAdmin = $user instanceof Admin;

        $session = $this->loadSessionForExecution($request, $sessionId);
        if (! $session) {
            return response()->json(['success' => false, 'message' => 'Service session not found.'], 404);
        }

        $execution = $this->resolveOrCreateExecution($session, $executionId, $user);
        if (! $execution) {
            return response()->json(['success' => false, 'message' => 'Service execution record not found.'], 404);
        }

        if (in_array($execution->status, [AppointmentSession::STATUS_COMPLETED, AppointmentSession::STATUS_CANCELLED], true)) {
            return response()->json([
                'success' => false,
                'message' => 'This execution is already marked as '.ucfirst($execution->status).' and cannot be modified.',
            ], 422);
        }

        $validated = $request->validate([
            'status' => ['required', Rule::in(AppointmentSession::ALL_STATUSES)],
            'quantity_used' => ['nullable', 'integer', 'min:0'],
            'slots_used' => ['nullable', 'integer', 'min:1'],
            'payment_notes' => ['nullable', 'string', 'max:1000'],
            'no_commission' => ['nullable', 'boolean'],
            'commission_qty' => ['nullable', 'integer', 'min:1'],
            'patient_rating' => ['nullable', 'integer', 'min:1', 'max:5'],
            'patient_feedback' => ['nullable', 'string', 'max:2000'],
            'in_result' => ['nullable', 'string', 'max:2000'],
            'total_in_measurement' => ['nullable', 'string', 'max:2000'],
            'in_treaty' => ['nullable', 'array'],
            'in_treaty.*.detail' => ['required_with:in_treaty', 'string', 'max:255'],
            'in_treaty.*.qty' => ['nullable', 'numeric', 'min:0'],
            'out_result' => ['nullable', 'string', 'max:2000'],
            'total_out_measurement' => ['nullable', 'string', 'max:2000'],
            'out_treaty' => ['nullable', 'array'],
            'out_treaty.*.detail' => ['required_with:out_treaty', 'string', 'max:255'],
            'out_treaty.*.qty' => ['nullable', 'numeric', 'min:0'],
            'digital_signature' => ['nullable', 'string'],
            'signed_by_name' => ['nullable', 'string', 'max:150'],
        ]);

        $effectiveRating = $validated['patient_rating'] ?? $execution->patient_rating;
        if (empty($effectiveRating)) {
            return response()->json([
                'message' => 'Please ask the patient and select a 1 to 5 Star Rating before updating status.',
            ], 422);
        }

        $incomingSignature = trim((string) ($validated['digital_signature'] ?? ''));
        if ($incomingSignature === '' && empty($execution->digital_signature)) {
            return response()->json([
                'message' => 'Please add a digital signature before updating status.',
            ], 422);
        }

        if ($validated['status'] === AppointmentSession::STATUS_COMPLETED) {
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

        $qtyUsed = isset($validated['quantity_used']) ? max(0, (int) $validated['quantity_used']) : max(1, (int) ($execution->quantity_used ?: 1));
        $slotsUsed = max(1, (int) ($validated['slots_used'] ?? ($execution->slots_used ?: 1)));

        $updateData = [
            'status' => $validated['status'],
            'patient_rating' => (int) $effectiveRating,
            'execution_date' => $execution->execution_date ?: Carbon::today()->toDateString(),
        ];

        if (array_key_exists('patient_feedback', $validated)) {
            $updateData['patient_feedback'] = $validated['patient_feedback'] !== null
                ? trim((string) $validated['patient_feedback'])
                : null;
        }
        foreach (['in_result', 'total_in_measurement', 'out_result', 'total_out_measurement'] as $textCol) {
            if ($request->exists($textCol)) {
                $updateData[$textCol] = $validated[$textCol] !== null
                    ? trim((string) $validated[$textCol])
                    : null;
            }
        }
        foreach (['in_treaty', 'out_treaty'] as $jsonCol) {
            if ($request->exists($jsonCol)) {
                $updateData[$jsonCol] = $this->sanitizeTreatyItems($validated[$jsonCol] ?? []);
            }
        }

        if ($treatyErr = $this->validateTreatyOutWithinIn(
            $updateData['in_treaty'] ?? ($execution->in_treaty ?? []),
            $updateData['out_treaty'] ?? ($execution->out_treaty ?? [])
        )) {
            return $treatyErr;
        }

        if ($incomingSignature !== '' && preg_match('/^data:image\/(\w+);base64,/', $incomingSignature, $sigType)) {
            $sigRaw = substr($incomingSignature, strpos($incomingSignature, ',') + 1);
            $sigExt = strtolower($sigType[1]) === 'jpeg' ? 'jpg' : strtolower($sigType[1]);
            if (! in_array($sigExt, ['png', 'jpg', 'webp'], true)) {
                $sigExt = 'png';
            }
            $sigBinary = base64_decode($sigRaw);
            if ($sigBinary !== false) {
                if ($execution->digital_signature && Storage::disk('public')->exists($execution->digital_signature)) {
                    Storage::disk('public')->delete($execution->digital_signature);
                }
                $sigPath = 'execution_signatures/'.Str::random(40).'.'.$sigExt;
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
        if (! $isAdmin && in_array($validated['status'], [
            AppointmentSession::STATUS_IN_PROGRESS,
            AppointmentSession::STATUS_COMPLETED,
            AppointmentSession::STATUS_CANCELLED,
        ], true)) {
            $updateData['executed_by_staff_id'] = $user->id;
        }
        if (array_key_exists('payment_notes', $validated)) {
            $updateData['payment_notes'] = $validated['payment_notes'];
        }

        $execution->update($updateData);

        // Sync flat rating-gated commissions (3-5 stars => 100% commission, below 3 stars => 0) for this execution
        $existingExecRows = StaffCommission::where('service_execution_id', $execution->id)
            ->orderBy('id')
            ->get();
        if ($existingExecRows->isNotEmpty()) {
            $existingStaffIds = $existingExecRows->pluck('staff_id')->all();
            $slotsPerUnit = max(1, (int) ($session->service?->slots ?? 1));
            $savedCommQty = (int) ($existingExecRows->first()?->quantity_used ?? 1);
            $effectiveQty = isset($validated['commission_qty'])
                ? max(1, (int) $validated['commission_qty'])
                : max($savedCommQty, $slotsPerUnit > 1 ? max(1, $slotsUsed) : max(1, $qtyUsed));
            StaffCommission::syncForExecution(
                $execution,
                $existingStaffIds,
                $effectiveQty,
                $isAdmin ? $user->id : null,
                (int) $effectiveRating
            );
        }

        // Sync summary rating & status onto parent session for compatibility across appointment lists/reports
        $sessionUpdate = [
            'patient_rating' => (int) $effectiveRating,
            'patient_feedback' => $execution->patient_feedback,
        ];
        if ($validated['status'] === AppointmentSession::STATUS_COMPLETED) {
            $completedExecs = ServiceExecution::where('appointment_session_id', $session->id)
                ->where('status', AppointmentSession::STATUS_COMPLETED)
                ->get();
            $sessionUpdate['status'] = AppointmentSession::STATUS_COMPLETED;
            $sessionUpdate['quantity_used'] = max(1, (int) $completedExecs->sum('quantity_used'));
            $sessionUpdate['slots_used'] = max(1, (int) $completedExecs->sum('slots_used'));
            if (! $session->digital_signature && $execution->digital_signature) {
                $sessionUpdate['digital_signature'] = $execution->digital_signature;
                $sessionUpdate['signed_by_name'] = $execution->signed_by_name;
                $sessionUpdate['signed_at'] = $execution->signed_at;
            }
        } elseif ($validated['status'] === AppointmentSession::STATUS_IN_PROGRESS && $session->status === AppointmentSession::STATUS_PENDING) {
            $sessionUpdate['status'] = AppointmentSession::STATUS_IN_PROGRESS;
        }
        $session->update($sessionUpdate);

        if ($user) {
            $serviceTitle = $session->service?->name ?: 'Service';
            $patientTitle = $session->masterAppointment?->customer?->name ?: 'Patient';
            $apptNum = $session->masterAppointment?->appointment_number ?: "SES-#{$session->id}";
            AdminActivityLog::record(
                StaffPermissionCatalog::actorType($user),
                (int) $user->id,
                'service_execution_' . strtolower((string) $validated['status']),
                "'{$user->name}' marked Execution #{$execution->execution_number} ({$serviceTitle} for {$patientTitle} • {$apptNum}) as '{$validated['status']}' (Rating: {$effectiveRating}★).",
                $request,
                $execution->clinic_id
            );
        }

        return response()->json([
            'success' => true,
            'message' => "Execution #{$execution->execution_number} updated to '{$validated['status']}' successfully.",
            'execution_id' => $execution->id,
            'execution' => $execution->fresh(['executedBy:id,staff_code,name,department,designation', 'staffCommissions.staff:id,staff_code,name,department,designation']),
        ]);
    }

    private function sanitizeTreatyItems(mixed $rawRows): array
    {
        $items = [];
        foreach ((array) $rawRows as $row) {
            $detail = trim((string) ($row['detail'] ?? ''));
            if ($detail === '') {
                continue;
            }
            $items[] = [
                'detail' => $detail,
                'qty' => isset($row['qty']) && $row['qty'] !== '' ? max(0, (float) $row['qty']) : 0,
            ];
        }

        return $items;
    }

    private function validateTreatyOutWithinIn(mixed $inTreaty, mixed $outTreaty): ?JsonResponse
    {
        $inRows = array_values((array) $inTreaty);
        $outRows = array_values((array) $outTreaty);

        $inTotal = round(collect($inRows)->sum(fn ($r) => max(0, (float) ($r['qty'] ?? 0))), 3);
        $outTotal = round(collect($outRows)->sum(fn ($r) => max(0, (float) ($r['qty'] ?? 0))), 3);

        // Enforce per-item OUT qty <= matching IN qty
        $inByDetail = [];
        foreach ($inRows as $row) {
            $key = strtolower(trim((string) ($row['detail'] ?? '')));
            if ($key !== '') {
                $inByDetail[$key] = ($inByDetail[$key] ?? 0.0) + max(0, (float) ($row['qty'] ?? 0));
            }
        }

        foreach ($outRows as $idx => $outRow) {
            $outDetail = trim((string) ($outRow['detail'] ?? ''));
            $outQty = max(0, (float) ($outRow['qty'] ?? 0));
            $key = strtolower($outDetail);

            $allowedMax = null;
            if (
                isset($inRows[$idx]) &&
                strtolower(trim((string) ($inRows[$idx]['detail'] ?? ''))) === $key
            ) {
                $allowedMax = max(0, (float) ($inRows[$idx]['qty'] ?? 0));
            } elseif ($key !== '' && array_key_exists($key, $inByDetail)) {
                $allowedMax = $inByDetail[$key];
            } elseif ($outQty > 0) {
                $allowedMax = 0.0;
            }

            if ($allowedMax !== null && $outQty > $allowedMax + 0.0001) {
                return response()->json([
                    'success' => false,
                    'message' => "OUT Qty ({$outQty}) for \"{$outDetail}\" cannot exceed IN Qty ({$allowedMax}).",
                ], 422);
            }
        }

        if ($outTotal > $inTotal + 0.0001) {
            return response()->json([
                'success' => false,
                'message' => "OUT Used Qty ({$outTotal}) cannot exceed Total IN Qty ({$inTotal}).",
            ], 422);
        }

        return null;
    }
}
