<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Models\AppointmentPayment;
use App\Models\AppointmentSession;
use App\Models\Clinic;
use App\Models\Customer;
use App\Models\MasterAppointment;
use App\Models\SalesMember;
use App\Models\Service;
use App\Models\ServiceCategory;
use App\Models\Staff;
use App\Support\StaffScope;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class AppointmentReportController extends Controller
{
    /**
     * Master Appointments-Wise Report with KPIs, filters, and session progress summary.
     */
    public function appointmentsReport(Request $request): JsonResponse
    {
        $user = $request->user();
        if ($user instanceof Staff && ! $user->hasPermission('reports.appointments.view')) {
            return response()->json([
                'success' => false,
                'message' => 'Staff members are not authorized to view clinic-wide appointment reports.',
            ], 403);
        }

        $query = MasterAppointment::with([
            'clinic:id,clinic_code,name,branch_name,location,city',
            'customer:id,name,mobile,email,gender,age,address,image',
            'salesTeam:id,sales_code,name,email,mobile,department',
            'admin:id,name,email',
            'payments:id,master_appointment_id,amount,service_discount,product_discount,payment_mode,payment_date,sales_partner_commissions',
            'sessions' => function ($q) {
                $q->with([
                    'staff:id,staff_code,name,department,designation',
                    'executedBy:id,staff_code,name,department,designation',
                    'service:id,service_category_id,name,price',
                    'inventoryProduct:id,product_name,business_unit',
                ])->orderBy('session_number');
            },
        ]);

        // Optional booking_type filter ('appointment' | 'counselling')
        if ($bookingType = $request->input('booking_type')) {
            if (in_array($bookingType, ['appointment', 'counselling'], true)) {
                $query->where('booking_type', $bookingType);
            }
        }

        // Enforce clinic scoping strictly for logged-in admin, or clinic filter for superadmin
        $scopedClinicId = null;
        if ($user && ! empty($user->clinic_id)) {
            $scopedClinicId = (int) $user->clinic_id;
            $query->where('clinic_id', $scopedClinicId);
        } elseif ($clinicId = $request->input('clinic_id')) {
            if ($clinicId !== 'all' && ! empty($clinicId)) {
                $scopedClinicId = (int) $clinicId;
                $query->where('clinic_id', $scopedClinicId);
            }
        }

        if ($staffScopeId = StaffScope::staffIdFor($user)) {
            $allowedMasterIds = StaffScope::matchingMasterAppointmentIds($staffScopeId, $scopedClinicId);
            $query->whereIn('master_appointments.id', ! empty($allowedMasterIds) ? $allowedMasterIds : [0]);
        }

        // 1. Text Search Filter
        if ($search = trim((string) $request->input('search'))) {
            $query->where(function ($q) use ($search) {
                $q->where('appointment_number', 'like', "%{$search}%")
                    ->orWhere('notes', 'like', "%{$search}%")
                    ->orWhereHas('customer', function ($cq) use ($search) {
                        $cq->where('name', 'like', "%{$search}%")
                            ->orWhere('mobile', 'like', "%{$search}%")
                            ->orWhere('email', 'like', "%{$search}%");
                    })
                    ->orWhereHas('salesTeam', function ($sq) use ($search) {
                        $sq->where('name', 'like', "%{$search}%")
                            ->orWhere('sales_code', 'like', "%{$search}%")
                            ->orWhere('department', 'like', "%{$search}%");
                    })
                    ->orWhereHas('sessions', function ($sesQ) use ($search) {
                        $sesQ->where('treatment_details', 'like', "%{$search}%")
                            ->orWhereHas('staff', function ($stQ) use ($search) {
                                $stQ->where('name', 'like', "%{$search}%")
                                    ->orWhere('staff_code', 'like', "%{$search}%");
                            });
                    });
            });
        }

        // 2. Customer Filter
        if ($customerId = $request->input('customer_id')) {
            $query->where('customer_id', $customerId);
        }

        // 3. Sales Team Filter
        if ($salesTeamId = $request->input('sales_team_id')) {
            $query->where('sales_team_id', $salesTeamId);
        }

        // 4. Staff Member Filter (Appointments containing sessions assigned to this staff)
        if ($staffId = $request->input('staff_id')) {
            $query->whereHas('sessions', function ($sq) use ($staffId) {
                $sq->forStaff($staffId);
            });
        }

        // 5. Session Status Filter
        if ($status = $request->input('status')) {
            if ($status !== 'all') {
                if ($status === 'all_completed') {
                    // Appointments where all sessions are completed
                    $query->whereDoesntHave('sessions', function ($sq) {
                        $sq->where('status', '!=', AppointmentSession::STATUS_COMPLETED);
                    })->whereHas('sessions');
                } elseif (in_array($status, AppointmentSession::ALL_STATUSES, true)) {
                    $query->whereHas('sessions', function ($sq) use ($status) {
                        $sq->where('status', $status);
                    });
                }
            }
        }

        // 6. Payment Status / Channel Filter
        if ($paymentStatus = $request->input('payment_status')) {
            if ($paymentStatus === 'paid') {
                $query->whereHas('sessions', function ($sq) {
                    $sq->whereNotNull('payment_amount')->where('payment_amount', '>', 0);
                });
            } elseif ($paymentStatus === 'unpaid') {
                $query->whereDoesntHave('sessions', function ($sq) {
                    $sq->whereNotNull('payment_amount')->where('payment_amount', '>', 0);
                });
            } elseif ($paymentStatus === 'finance') {
                $query->where(function ($q) {
                    $q->whereHas('payments', function ($pq) {
                        $pq->whereRaw("LOWER(payment_mode) LIKE '%finance%'");
                    })->orWhereHas('sessions', function ($sq) {
                        $sq->whereRaw("LOWER(payment_mode) LIKE '%finance%'");
                    });
                });
            } elseif (in_array($paymentStatus, ['cash', 'upi', 'card', 'bank'], true)) {
                $query->where(function ($q) use ($paymentStatus) {
                    $q->whereHas('payments', function ($pq) use ($paymentStatus) {
                        $pq->where('payment_mode', $paymentStatus);
                    })->orWhereHas('sessions', function ($sq) use ($paymentStatus) {
                        $sq->where('payment_mode', $paymentStatus);
                    });
                });
            }
        }

        // 7. Date Presets & Range Filters
        $preset = $request->input('preset', 'all_time');
        $fromDate = $request->input('from_date');
        $toDate = $request->input('to_date');

        $this->applyDateFilter($query, 'appointment_date', $preset, $fromDate, $toDate);

        // Calculate KPI Summary on filtered master appointment records
        $summaryQuery = (clone $query)->setEagerLoads([]);
        $appointmentIds = $summaryQuery->pluck('id');

        $totalAppointments = $appointmentIds->count();
        $totalFees = (float) (clone $query)->setEagerLoads([])->sum('appointment_fees');
        $totalSalesCommission = (float) (clone $query)->setEagerLoads([])->sum('sales_commission');

        // Aggregate session metrics for these appointments
        $sessionStats = AppointmentSession::whereIn('master_appointment_id', $appointmentIds)
            ->selectRaw('
                COUNT(*) as total_sessions,
                SUM(CASE WHEN status = "completed" THEN 1 ELSE 0 END) as completed_sessions,
                SUM(CASE WHEN status = "in_progress" THEN 1 ELSE 0 END) as in_progress_sessions,
                SUM(CASE WHEN status = "pending" THEN 1 ELSE 0 END) as pending_sessions,
                SUM(CASE WHEN status = "cancelled" THEN 1 ELSE 0 END) as cancelled_sessions,
                SUM(COALESCE(payment_amount, 0)) as total_patient_paid,
                SUM(COALESCE(staff_commission, 0)) as total_staff_commission,
                SUM(COALESCE(biz_volume, 0)) as total_biz_volume
            ')
            ->first();

        $paymentStats = AppointmentPayment::whereIn('master_appointment_id', $appointmentIds)
            ->selectRaw('
                COALESCE(SUM(amount), 0) as actual_paid,
                COALESCE(SUM(COALESCE(service_discount, 0) + COALESCE(product_discount, 0)), 0) as total_discount
            ')
            ->first();

        $totalActualPaid = (float) ($paymentStats->actual_paid ?? 0);
        $totalDiscount = (float) ($paymentStats->total_discount ?? 0);
        $hasPaymentsData = $totalActualPaid > 0 || $totalDiscount > 0;
        $summaryActualPaid = $hasPaymentsData ? $totalActualPaid : (float) ($sessionStats->total_patient_paid ?? 0);
        $totalDueBalance = max(0.0, round($totalFees - ($summaryActualPaid + $totalDiscount), 2));

        $partnerCommSum = 0.0;
        if ($appointmentIds->isNotEmpty()) {
            $paymentsWithPartners = \Illuminate\Support\Facades\DB::table('appointment_payments')
                ->whereIn('master_appointment_id', $appointmentIds)
                ->whereNotNull('sales_partner_commissions')
                ->get(['sales_partner_commissions']);
            foreach ($paymentsWithPartners as $pmt) {
                $spList = is_string($pmt->sales_partner_commissions)
                    ? json_decode($pmt->sales_partner_commissions, true)
                    : $pmt->sales_partner_commissions;
                if (! is_array($spList)) {
                    continue;
                }
                foreach ($spList as $sp) {
                    if (($sp['partner_type'] ?? null) === 'staff') {
                        $partnerCommSum += (float) ($sp['commission_amount'] ?? 0);
                    }
                }
            }
        }

        $summary = [
            'total_appointments' => $totalAppointments,
            'total_fees' => $totalFees,
            'total_sales_commission' => $totalSalesCommission,
            'total_sessions' => (int) ($sessionStats->total_sessions ?? 0),
            'completed_sessions' => (int) ($sessionStats->completed_sessions ?? 0),
            'in_progress_sessions' => (int) ($sessionStats->in_progress_sessions ?? 0),
            'pending_sessions' => (int) ($sessionStats->pending_sessions ?? 0),
            'cancelled_sessions' => (int) ($sessionStats->cancelled_sessions ?? 0),
            'total_patient_paid' => (float) ($sessionStats->total_patient_paid ?? 0),
            'total_actual_paid' => $summaryActualPaid,
            'total_discount' => $totalDiscount,
            'total_due_balance' => $totalDueBalance,
            'total_staff_commission' => round((float) ($sessionStats->total_staff_commission ?? 0) + (float) ($sessionStats->total_biz_volume ?? 0) + $partnerCommSum, 2),
            'total_biz_volume' => round((float) ($sessionStats->total_biz_volume ?? 0), 2),
        ];

        // Paginate results
        $perPage = max(1, min(100, (int) $request->input('per_page', 20)));
        $paginated = $query->orderByDesc('appointment_date')
            ->orderByDesc('id')
            ->paginate($perPage);

        // Augment each master appointment with session summary counters
        $paginated->getCollection()->transform(function ($appointment) {
            $sessions = $appointment->sessions ?? collect();
            $totalCount = $sessions->count();
            $completedCount = $sessions->where('status', AppointmentSession::STATUS_COMPLETED)->count();
            $inProgressCount = $sessions->where('status', AppointmentSession::STATUS_IN_PROGRESS)->count();
            $pendingCount = $sessions->where('status', AppointmentSession::STATUS_PENDING)->count();
            $cancelledCount = $sessions->where('status', AppointmentSession::STATUS_CANCELLED)->count();

            $totalPaid = (float) $sessions->sum('payment_amount');
            $actualPaid = (float) $appointment->total_paid;
            $discountAmt = (float) $appointment->total_discount;
            $dueBalance = max(0.0, round((float) $appointment->appointment_fees - ($actualPaid + $discountAmt), 2));
            $totalCommission = (float) $sessions->sum('staff_commission') + (float) $sessions->sum('biz_volume');

            foreach ($appointment->payments ?? [] as $pmt) {
                if (! is_array($pmt->sales_partner_commissions)) {
                    continue;
                }
                foreach ($pmt->sales_partner_commissions as $sp) {
                    if (($sp['partner_type'] ?? null) === 'staff') {
                        $totalCommission += (float) ($sp['commission_amount'] ?? 0);
                    }
                }
            }
            $totalCommission = round($totalCommission, 2);

            // Collect used_products across all sessions
            $usedProducts = [];
            foreach ($sessions as $s) {
                if (is_array($s->used_products)) {
                    foreach ($s->used_products as $up) {
                        $usedProducts[] = $up;
                    }
                }
            }
            $appointment->used_products = $usedProducts;

            $overallStatus = 'pending';
            if ($totalCount > 0 && $completedCount === $totalCount) {
                $overallStatus = 'completed';
            } elseif ($inProgressCount > 0 || $completedCount > 0) {
                $overallStatus = 'in_progress';
            } elseif ($cancelledCount === $totalCount && $totalCount > 0) {
                $overallStatus = 'cancelled';
            }

            $appointment->session_stats = [
                'total' => $totalCount,
                'completed' => $completedCount,
                'in_progress' => $inProgressCount,
                'pending' => $pendingCount,
                'cancelled' => $cancelledCount,
                'overall_status' => $overallStatus,
                'total_paid' => $totalPaid,
                'actual_paid' => $actualPaid,
                'total_discount' => $discountAmt,
                'due_balance' => $dueBalance,
                'total_commission' => $totalCommission,
            ];

            return $appointment;
        });

        return response()->json([
            'success' => true,
            'report' => $paginated,
            'summary' => $summary,
        ]);
    }

    /**
     * Session-Wise Report with KPIs, clinical services, staff assignments, and payments.
     */
    public function sessionsReport(Request $request): JsonResponse
    {
        $user = $request->user();
        if ($user instanceof Staff && ! $user->hasPermission('reports.services.view')) {
            return response()->json([
                'success' => false,
                'message' => 'Staff members are not authorized to view clinic-wide session reports.',
            ], 403);
        }

        $query = AppointmentSession::with([
            'masterAppointment:id,clinic_id,appointment_number,customer_id,sales_team_id,sales_commission,appointment_date,appointment_fees,notes,image',
            'masterAppointment.clinic:id,clinic_code,name,branch_name,location,city',
            'masterAppointment.customer:id,name,mobile,email,gender,age,address,image',
            'masterAppointment.salesTeam:id,sales_code,name,email,mobile,department',
            'staff:id,staff_code,name,department,designation,mobile',
            'executedBy:id,staff_code,name,department,designation,mobile',
            'service:id,service_category_id,name,price,slots,per_slot_price',
            'service.category:id,name',
            'packageService:id,service_id,quantity,slots,service_fee,per_slot_fee',
            'packageService.service:id,name,slots',
            'inventoryProduct:id,product_name,business_unit',
        ]);

        // Enforce clinic scoping strictly for logged-in admin, or clinic filter for superadmin
        $scopedClinicId = null;
        if ($user && ! empty($user->clinic_id)) {
            $scopedClinicId = (int) $user->clinic_id;
            $query->whereHas('masterAppointment', function ($mq) use ($scopedClinicId) {
                $mq->where('clinic_id', $scopedClinicId);
            });
        } elseif ($clinicId = $request->input('clinic_id')) {
            if ($clinicId !== 'all' && ! empty($clinicId)) {
                $scopedClinicId = (int) $clinicId;
                $query->whereHas('masterAppointment', function ($mq) use ($scopedClinicId) {
                    $mq->where('clinic_id', $scopedClinicId);
                });
            }
        }

        if ($staffScopeId = StaffScope::staffIdFor($user)) {
            $allowedSessionIds = StaffScope::matchingSessionIds($staffScopeId, $scopedClinicId);
            $query->whereIn('appointment_sessions.id', ! empty($allowedSessionIds) ? $allowedSessionIds : [0]);
        }

        // Optional booking_type filter ('appointment' | 'counselling')
        if ($bookingType = $request->input('booking_type')) {
            if (in_array($bookingType, ['appointment', 'counselling'], true)) {
                $query->whereHas('masterAppointment', function ($mq) use ($bookingType) {
                    $mq->where('booking_type', $bookingType);
                });
            }
        }

        // 1. Text Search Filter
        if ($search = trim((string) $request->input('search'))) {
            $query->where(function ($q) use ($search) {
                $q->where('treatment_details', 'like', "%{$search}%")
                    ->orWhere('payment_notes', 'like', "%{$search}%")
                    ->orWhere('payment_mode', 'like', "%{$search}%")
                    ->orWhere('session_number', 'like', "%{$search}%")
                    ->orWhereHas('masterAppointment', function ($mq) use ($search) {
                        $mq->where('appointment_number', 'like', "%{$search}%")
                            ->orWhereHas('customer', function ($cq) use ($search) {
                                $cq->where('name', 'like', "%{$search}%")
                                    ->orWhere('mobile', 'like', "%{$search}%")
                                    ->orWhere('email', 'like', "%{$search}%");
                            });
                    })
                    ->orWhereHas('staff', function ($sq) use ($search) {
                        $sq->where('name', 'like', "%{$search}%")
                            ->orWhere('staff_code', 'like', "%{$search}%")
                            ->orWhere('department', 'like', "%{$search}%");
                    })
                    ->orWhereHas('executedBy', function ($sq) use ($search) {
                        $sq->where('name', 'like', "%{$search}%")
                            ->orWhere('staff_code', 'like', "%{$search}%")
                            ->orWhere('department', 'like', "%{$search}%");
                    })
                    ->orWhereHas('service', function ($servQ) use ($search) {
                        $servQ->where('name', 'like', "%{$search}%");
                    });
            });
        }

        // 2. Staff Member Filter
        if ($staffId = $request->input('staff_id')) {
            $query->forStaff($staffId);
        }

        // 3. Service Filter
        if ($serviceId = $request->input('service_id')) {
            $query->where('service_id', $serviceId);
        }

        // 4. Customer Filter
        if ($customerId = $request->input('customer_id')) {
            $query->whereHas('masterAppointment', function ($mq) use ($customerId) {
                $mq->where('customer_id', $customerId);
            });
        }

        // 5. Sales Member Filter
        if ($salesTeamId = $request->input('sales_team_id')) {
            $query->whereHas('masterAppointment', function ($mq) use ($salesTeamId) {
                $mq->where('sales_team_id', $salesTeamId);
            });
        }

        // 6. Session Status Filter
        if ($status = $request->input('status')) {
            if ($status !== 'all' && in_array($status, AppointmentSession::ALL_STATUSES, true)) {
                $query->where('status', $status);
            }
        }

        // 7. Payment Status / Channel Filter
        if ($paymentStatus = $request->input('payment_status')) {
            if ($paymentStatus === 'paid') {
                $query->whereNotNull('payment_amount')->where('payment_amount', '>', 0);
            } elseif ($paymentStatus === 'unpaid') {
                $query->where(function ($q) {
                    $q->whereNull('payment_amount')->orWhere('payment_amount', '<=', 0);
                });
            } elseif ($paymentStatus === 'finance') {
                $query->whereRaw("LOWER(payment_mode) LIKE '%finance%'");
            } elseif (in_array($paymentStatus, ['cash', 'upi', 'card', 'bank'], true)) {
                $query->where('payment_mode', $paymentStatus);
            }
        }

        // 8. Date Presets & Range Filters on session_date
        $preset = $request->input('preset', 'all_time');
        $fromDate = $request->input('from_date');
        $toDate = $request->input('to_date');

        $this->applyDateFilter($query, 'session_date', $preset, $fromDate, $toDate);

        // Calculate KPI Summary on filtered sessions
        $summaryStats = (clone $query)->setEagerLoads([])
            ->selectRaw('
                COUNT(*) as total_sessions,
                SUM(CASE WHEN status = "completed" THEN 1 ELSE 0 END) as completed_sessions,
                SUM(CASE WHEN status = "in_progress" THEN 1 ELSE 0 END) as in_progress_sessions,
                SUM(CASE WHEN status = "pending" THEN 1 ELSE 0 END) as pending_sessions,
                SUM(CASE WHEN status = "cancelled" THEN 1 ELSE 0 END) as cancelled_sessions,
                SUM(COALESCE(payment_amount, 0)) as total_patient_paid,
                SUM(COALESCE(staff_commission, 0)) as total_staff_commission,
                SUM(COALESCE(biz_volume, 0)) as total_biz_volume
            ')
            ->first();

        $sessionMasterIds = (clone $query)->setEagerLoads([])->pluck('master_appointment_id')->filter()->unique()->values();
        $actualPaidSum = $sessionMasterIds->isNotEmpty()
            ? (float) AppointmentPayment::whereIn('master_appointment_id', $sessionMasterIds)->sum('amount')
            : 0.0;
        $totalPackageFees = $sessionMasterIds->isNotEmpty()
            ? (float) MasterAppointment::whereIn('id', $sessionMasterIds)->sum('appointment_fees')
            : 0.0;
        $sessionPaidSum = (float) ($summaryStats->total_patient_paid ?? 0);

        $allFilteredSessions = (clone $query)->setEagerLoads([])
            ->leftJoin('services as srv_s', 'srv_s.id', '=', 'appointment_sessions.service_id')
            ->leftJoin('master_appointment_services as mas_s', 'mas_s.id', '=', 'appointment_sessions.master_appointment_service_id')
            ->leftJoin('services as srv_p', 'srv_p.id', '=', 'mas_s.service_id')
            ->toBase()
            ->get([
                'appointment_sessions.id',
                'appointment_sessions.master_appointment_service_id',
                'appointment_sessions.quantity_used',
                'appointment_sessions.slots_used',
                'appointment_sessions.status',
                'srv_s.slots as direct_srv_slots',
                'mas_s.quantity as mas_qty',
                'mas_s.slots as mas_slots',
                'srv_p.slots as pkg_srv_slots',
            ]);

        $totalSlotsSum = 0;
        $completedSlotsSum = 0;
        $totalQtySum = 0;
        $completedQtySum = 0;
        $seenPkgIds = [];
        foreach ($allFilteredSessions as $fs) {
            $slotsPerUnit = max(1, (int) ($fs->pkg_srv_slots ?? $fs->direct_srv_slots ?? 1));
            $masId = $fs->master_appointment_service_id;
            if ($masId) {
                $qTotal = ($fs->mas_qty !== null && (int) $fs->mas_qty > 0)
                    ? (int) $fs->mas_qty
                    : max(1, intdiv(max(1, (int) ($fs->mas_slots ?? 1)), $slotsPerUnit));
                $sTotal = $qTotal * $slotsPerUnit;
                if (! isset($seenPkgIds[$masId])) {
                    $seenPkgIds[$masId] = true;
                    $totalQtySum += $qTotal;
                    $totalSlotsSum += $sTotal;
                }
            } else {
                $qTotal = 1;
                $sTotal = $slotsPerUnit;
                $totalQtySum += $qTotal;
                $totalSlotsSum += $sTotal;
            }

            if ($fs->status === AppointmentSession::STATUS_COMPLETED) {
                if ($slotsPerUnit > 1) {
                    $sDone = max(1, (int) ($fs->slots_used ?? 1));
                    $qDone = (int) ($fs->quantity_used ?? intdiv($sDone, $slotsPerUnit));
                } else {
                    $qDone = max(1, (int) ($fs->quantity_used ?? 1));
                    $sDone = $qDone;
                }
                $completedSlotsSum += $sDone;
                $completedQtySum += $qDone;
            }
        }
        $dueSlotsSum = max(0, $totalSlotsSum - $completedSlotsSum);
        $dueQtySum = max(0, $totalQtySum - $completedQtySum);

        $summary = [
            'total_sessions' => (int) ($summaryStats->total_sessions ?? 0),
            'total_slots' => $totalSlotsSum,
            'completed_slots' => $completedSlotsSum,
            'due_slots' => $dueSlotsSum,
            'total_quantities' => $totalQtySum,
            'completed_quantities' => $completedQtySum,
            'due_quantities' => $dueQtySum,
            'total_fees' => $totalPackageFees,
            'completed_sessions' => (int) ($summaryStats->completed_sessions ?? 0),
            'in_progress_sessions' => (int) ($summaryStats->in_progress_sessions ?? 0),
            'pending_sessions' => (int) ($summaryStats->pending_sessions ?? 0),
            'cancelled_sessions' => (int) ($summaryStats->cancelled_sessions ?? 0),
            'total_patient_paid' => $sessionPaidSum,
            'total_actual_paid' => $actualPaidSum > 0 ? $actualPaidSum : $sessionPaidSum,
            'total_staff_commission' => round((float) ($summaryStats->total_staff_commission ?? 0) + (float) ($summaryStats->total_biz_volume ?? 0), 2),
            'total_biz_volume' => round((float) ($summaryStats->total_biz_volume ?? 0), 2),
        ];

        // Paginate results
        $perPage = max(1, min(100, (int) $request->input('per_page', 20)));
        $paginated = $query->orderByDesc('session_date')
            ->orderByDesc('id')
            ->paginate($perPage);

        return response()->json([
            'success' => true,
            'report' => $paginated,
            'summary' => $summary,
        ]);
    }

    /**
     * Dropdown filter options for reports (Staff, Sales Members, Services, Customers, Statuses).
     * Scoped clinic-wise for Staff and Sales Members; Customers remain global.
     */
    public function filterOptions(Request $request): JsonResponse
    {
        $user = $request->user();
        $clinicId = $user?->clinic_id ?: $request->input('clinic_id');
        if ($clinicId === 'all') {
            $clinicId = null;
        }

        $clinics = Clinic::where('status', Clinic::STATUS_ACTIVE)
            ->select('id', 'name', 'branch_name', 'location', 'clinic_code')
            ->orderBy('name')
            ->get();

        $staffQuery = Staff::where('status', 'active');
        if ($clinicId) {
            $staffQuery->where('clinic_id', $clinicId);
        }
        if ($staffScopeId = StaffScope::staffIdFor($user)) {
            $staffQuery->where('id', $staffScopeId);
        }
        $staff = $staffQuery
            ->select('id', 'clinic_id', 'name', 'staff_code', 'department', 'designation')
            ->orderBy('name')
            ->get();

        $salesQuery = SalesMember::where('status', 'active');
        if ($clinicId) {
            $salesQuery->where('clinic_id', $clinicId);
        }
        $salesTeam = $salesQuery
            ->select('id', 'clinic_id', 'name', 'sales_code', 'department')
            ->orderBy('name')
            ->get();

        $services = Service::select('id', 'service_category_id', 'name', 'price')
            ->orderBy('name')
            ->get();

        // Customers remain global across clinics as explicitly requested
        $customers = Customer::select('id', 'name', 'mobile')
            ->orderBy('name')
            ->limit(100)
            ->get();

        $statuses = [
            ['id' => 'all', 'label' => 'All Statuses'],
            ['id' => 'pending', 'label' => 'Pending'],
            ['id' => 'in_progress', 'label' => 'In Progress'],
            ['id' => 'completed', 'label' => 'Completed / Closed'],
            ['id' => 'cancelled', 'label' => 'Cancelled'],
        ];

        $paymentStatuses = [
            ['id' => 'all', 'label' => 'All Payments'],
            ['id' => 'paid', 'label' => 'Payment Received'],
            ['id' => 'unpaid', 'label' => 'Payment Pending / Unpaid'],
            ['id' => 'cash', 'label' => 'Cash Mode'],
            ['id' => 'upi', 'label' => 'UPI / QR Mode'],
            ['id' => 'card', 'label' => 'Card Mode'],
            ['id' => 'bank', 'label' => 'Bank Transfer Mode'],
            ['id' => 'finance', 'label' => 'Finance Mode'],
        ];

        return response()->json([
            'success' => true,
            'clinics' => $clinics,
            'staff' => $staff,
            'sales_team' => $salesTeam,
            'services' => $services,
            'customers' => $customers,
            'statuses' => $statuses,
            'payment_statuses' => $paymentStatuses,
        ]);
    }

    /**
     * Package-Wise Report showing total package amount, received amount, pending amount,
     * payment status, package slot progress, and rich filtering.
     */
    public function packagesReport(Request $request): JsonResponse
    {
        $user = $request->user();
        $bookingTypeMode = strtolower((string) $request->input('booking_type', 'package'));
        $isCounsellingMode = $bookingTypeMode === 'counselling';
        $neededPerm = $isCounsellingMode ? 'reports.counselling.view' : 'reports.packages.view';
        if ($user instanceof Staff && ! $user->hasPermission($neededPerm)) {
            return response()->json([
                'success' => false,
                'message' => 'Staff members are not authorized to view this report.',
            ], 403);
        }

        $filterQuery = MasterAppointment::query()->where(function ($q) use ($isCounsellingMode) {
            if ($isCounsellingMode) {
                $q->where('booking_type', 'counselling');
            } else {
                $q->whereNull('booking_type')->orWhere('booking_type', '!=', 'counselling');
            }
        });

        // Clinic scoping
        $scopedClinicId = null;
        if ($user && ! empty($user->clinic_id)) {
            $scopedClinicId = (int) $user->clinic_id;
            $filterQuery->where('clinic_id', $scopedClinicId);
        } elseif ($clinicId = $request->input('clinic_id')) {
            if ($clinicId !== 'all') {
                $scopedClinicId = (int) $clinicId;
                $filterQuery->where('clinic_id', $scopedClinicId);
            }
        }

        if ($staffScopeId = StaffScope::staffIdFor($user)) {
            $allowedMasterIds = StaffScope::matchingMasterAppointmentIds($staffScopeId, $scopedClinicId);
            $filterQuery->whereIn('master_appointments.id', ! empty($allowedMasterIds) ? $allowedMasterIds : [0]);
        }

        // Date filter on appointment_date
        $preset = $request->input('preset', 'all_time');
        $fromDate = $request->input('from_date');
        $toDate = $request->input('to_date');
        $this->applyDateFilter($filterQuery, 'appointment_date', $preset, $fromDate, $toDate);

        // Search filter: package #, package name (notes), patient name/mobile, or service name
        if ($search = trim((string) $request->input('search', ''))) {
            $filterQuery->where(function ($q) use ($search) {
                $q->where('appointment_number', 'like', "%{$search}%")
                    ->orWhere('notes', 'like', "%{$search}%")
                    ->orWhereHas('customer', function ($cq) use ($search) {
                        $cq->where('name', 'like', "%{$search}%")
                            ->orWhere('mobile', 'like', "%{$search}%");
                    })
                    ->orWhereHas('packageServices.service', fn ($sq) => $sq->where('name', 'like', "%{$search}%"))
                    ->orWhereHas('sessions.service', fn ($sq) => $sq->where('name', 'like', "%{$search}%"));
            });
        }

        $baseMasters = (clone $filterQuery)
            ->orderByDesc('appointment_date')
            ->orderByDesc('id')
            ->toBase()
            ->get(['id', 'appointment_fees']);

        $statusFilter = strtolower((string) $request->input('status', 'all'));
        $paymentStatusFilter = strtolower((string) $request->input('payment_status', 'all'));

        $masterIds = $baseMasters->pluck('id')->all();
        $pmtAgg = [];
        $pkgAgg = [];
        $sesAgg = [];
        if (! empty($masterIds)) {
            foreach (\Illuminate\Support\Facades\DB::table('appointment_payments')
                ->whereIn('master_appointment_id', $masterIds)
                ->selectRaw('master_appointment_id, COALESCE(SUM(amount), 0) as paid_sum, COALESCE(SUM(COALESCE(service_discount, 0) + COALESCE(product_discount, 0)), 0) as disc_sum, COUNT(*) as pmt_cnt')
                ->groupBy('master_appointment_id')
                ->get() as $row) {
                $pmtAgg[(int) $row->master_appointment_id] = $row;
            }

            foreach (\Illuminate\Support\Facades\DB::table('master_appointment_services as mas')
                ->leftJoin('services as srv', 'srv.id', '=', 'mas.service_id')
                ->whereIn('mas.master_appointment_id', $masterIds)
                ->get(['mas.id', 'mas.master_appointment_id', 'mas.quantity', 'mas.slots', 'srv.slots as srv_slots']) as $psRow) {
                $pkgAgg[(int) $psRow->master_appointment_id][] = $psRow;
            }

            foreach (\Illuminate\Support\Facades\DB::table('appointment_sessions')
                ->whereIn('master_appointment_id', $masterIds)
                ->get(['master_appointment_id', 'master_appointment_service_id', 'quantity_used', 'slots_used', 'payment_amount', 'status']) as $sRow) {
                $sesAgg[(int) $sRow->master_appointment_id][] = $sRow;
            }
        }

        $filteredIds = [];
        $totalPkgAmt = 0.0;
        $totalRecAmt = 0.0;
        $totalDiscAmt = 0.0;
        $totalPendAmt = 0.0;
        $paidCount = 0;
        $partialCount = 0;
        $unpaidCount = 0;

        foreach ($baseMasters as $m) {
            $mid = (int) $m->id;
            $pkgServices = $pkgAgg[$mid] ?? [];
            $sessions = $sesAgg[$mid] ?? [];
            $pRow = $pmtAgg[$mid] ?? null;

            $packageAmount = round((float) ($m->appointment_fees ?? 0), 2);
            $paymentsPaid = $pRow ? round((float) $pRow->paid_sum, 2) : 0.0;
            $discountAmount = $pRow ? round((float) $pRow->disc_sum, 2) : 0.0;
            $sessionPaidFallback = 0.0;
            $hasInProgress = false;
            $hasCompleted = false;
            $allCancelled = ! empty($sessions);
            $completedByPs = [];
            foreach ($sessions as $s) {
                $sessionPaidFallback += (float) ($s->payment_amount ?? 0);
                if ($s->status === AppointmentSession::STATUS_IN_PROGRESS) {
                    $hasInProgress = true;
                }
                if ($s->status === AppointmentSession::STATUS_COMPLETED) {
                    $hasCompleted = true;
                    if ($s->master_appointment_service_id) {
                        $psid = (int) $s->master_appointment_service_id;
                        $completedByPs[$psid]['slots'] = ($completedByPs[$psid]['slots'] ?? 0) + max(1, (int) ($s->slots_used ?? 1));
                        $completedByPs[$psid]['qty'] = ($completedByPs[$psid]['qty'] ?? 0) + max(1, (int) ($s->quantity_used ?? 1));
                    }
                }
                if ($s->status !== AppointmentSession::STATUS_CANCELLED) {
                    $allCancelled = false;
                }
            }
            $sessionPaidFallback = round($sessionPaidFallback, 2);
            $receivedAmount = ($pRow && (int) $pRow->pmt_cnt > 0) ? $paymentsPaid : $sessionPaidFallback;
            $pendingAmount = max(0.0, round($packageAmount - ($receivedAmount + $discountAmount), 2));

            if ($packageAmount > 0 && $pendingAmount <= 0.01) {
                $paymentStatus = 'paid';
            } elseif ($receivedAmount > 0 || $discountAmount > 0) {
                $paymentStatus = 'partial';
            } else {
                $paymentStatus = 'unpaid';
            }

            if ($paymentStatusFilter !== '' && $paymentStatusFilter !== 'all' && $paymentStatus !== $paymentStatusFilter) {
                continue;
            }

            $totalQty = 0;
            $completedQty = 0;
            if (! empty($pkgServices)) {
                foreach ($pkgServices as $ps) {
                    $slotsPerUnit = max(1, (int) ($ps->srv_slots ?? 1));
                    $psTotalQty = ($ps->quantity !== null && (int) $ps->quantity > 0)
                        ? (int) $ps->quantity
                        : max(1, intdiv(max(1, (int) ($ps->slots ?? 1)), $slotsPerUnit));
                    $comp = $completedByPs[(int) $ps->id] ?? ['slots' => 0, 'qty' => 0];
                    $psDoneQty = $slotsPerUnit > 1
                        ? min($psTotalQty, intdiv($comp['slots'], $slotsPerUnit))
                        : min($psTotalQty, $comp['qty']);
                    $totalQty += $psTotalQty;
                    $completedQty += $psDoneQty;
                }
            } else {
                foreach ($sessions as $s) {
                    $totalQty += 1;
                    $sDone = $s->status === AppointmentSession::STATUS_COMPLETED ? max(1, (int) ($s->quantity_used ?? 1)) : 0;
                    $completedQty += min(1, $sDone);
                }
            }

            if ($totalQty > 0 && $completedQty >= $totalQty) {
                $packageStatus = 'completed';
            } elseif ($allCancelled) {
                $packageStatus = 'cancelled';
            } elseif ($hasInProgress || $completedQty > 0 || $hasCompleted) {
                $packageStatus = 'in_progress';
            } else {
                $packageStatus = 'pending';
            }

            if ($statusFilter !== '' && $statusFilter !== 'all' && $packageStatus !== $statusFilter) {
                continue;
            }

            $filteredIds[] = $mid;
            $totalPkgAmt += $packageAmount;
            $totalRecAmt += $receivedAmount;
            $totalDiscAmt += $discountAmount;
            $totalPendAmt += $pendingAmount;
            if ($paymentStatus === 'paid') {
                $paidCount++;
            } elseif ($paymentStatus === 'partial') {
                $partialCount++;
            } else {
                $unpaidCount++;
            }
        }

        $summary = [
            'total_packages' => count($filteredIds),
            'total_package_amount' => round($totalPkgAmt, 2),
            'total_received_amount' => round($totalRecAmt, 2),
            'total_discount_amount' => round($totalDiscAmt, 2),
            'total_pending_amount' => round($totalPendAmt, 2),
            'paid_count' => $paidCount,
            'partial_count' => $partialCount,
            'unpaid_count' => $unpaidCount,
        ];

        $perPage = max(1, min(100, (int) $request->input('per_page', 20)));
        $page = max(1, (int) $request->input('page', 1));
        $pageIds = array_slice($filteredIds, ($page - 1) * $perPage, $perPage);

        $pageMasters = collect();
        if (! empty($pageIds)) {
            $loaded = MasterAppointment::with([
                'clinic:id,clinic_code,name,branch_name,location,city',
                'customer:id,name,mobile,email,gender,age',
                'packageServices:id,master_appointment_id,service_id,quantity,slots,unit_price,discount,service_fee,per_slot_fee',
                'packageServices.service:id,name,slots',
                'sessions:id,master_appointment_id,master_appointment_service_id,service_id,staff_id,slot_number,quantity_used,slots_used,consultation_fee,payment_amount,status',
                'sessions.service:id,name,slots,per_slot_price',
                'sessions.staff:id,staff_code,name,department',
                'payments:id,master_appointment_id,amount,service_amount,product_amount,service_discount,product_discount,payment_date,payment_mode',
            ])->whereIn('id', $pageIds)->get()->keyBy('id');

            $pageMasters = collect($pageIds)->map(fn ($id) => $loaded->get($id))->filter()->values();
        }

        $rows = $pageMasters->map(function (MasterAppointment $master) {
            $pkgServices = $master->packageServices ?? collect();
            $sessions = $master->sessions ?? collect();
            $payments = $master->payments ?? collect();

            $packageAmount = round((float) ($master->appointment_fees ?? 0), 2);
            $paymentsPaid = round((float) $payments->sum('amount'), 2);
            $discountAmount = round((float) $payments->sum(fn ($p) => (float) ($p->service_discount ?? 0) + (float) ($p->product_discount ?? 0)), 2);
            $sessionPaidFallback = round((float) $sessions->sum('payment_amount'), 2);

            $receivedAmount = $payments->isNotEmpty() ? $paymentsPaid : $sessionPaidFallback;
            $pendingAmount = max(0.0, round($packageAmount - ($receivedAmount + $discountAmount), 2));

            if ($packageAmount > 0 && $pendingAmount <= 0.01) {
                $paymentStatus = 'paid';
            } elseif ($receivedAmount > 0 || $discountAmount > 0) {
                $paymentStatus = 'partial';
            } else {
                $paymentStatus = 'unpaid';
            }

            // Quantity & package progress calculation
            $totalQty = 0;
            $completedQty = 0;
            $servicesSummary = [];

            if ($pkgServices->isNotEmpty()) {
                foreach ($pkgServices as $ps) {
                    $psTotalQty = $ps->resolveQuantity();
                    $slotsPerUnit = max(1, (int) ($ps->service?->slots ?? 1));
                    $psCompleted = $sessions
                        ->where('master_appointment_service_id', $ps->id)
                        ->where('status', AppointmentSession::STATUS_COMPLETED);

                    if ($slotsPerUnit > 1) {
                        $usedSlotsPool = (int) $psCompleted->sum(fn ($cs) => max(1, (int) ($cs->slots_used ?? 1)));
                        $totalSlotsPool = $psTotalQty * $slotsPerUnit;
                        $psDoneQty = min($psTotalQty, intdiv($usedSlotsPool, $slotsPerUnit));
                        $isFullyDone = $usedSlotsPool >= $totalSlotsPool;
                    } else {
                        $psDoneQty = min($psTotalQty, (int) $psCompleted->sum(fn ($cs) => max(1, (int) ($cs->quantity_used ?? 1))));
                        $usedSlotsPool = $psDoneQty;
                        $totalSlotsPool = $psTotalQty;
                        $isFullyDone = $psDoneQty >= $psTotalQty;
                    }

                    $totalQty += $psTotalQty;
                    $completedQty += $psDoneQty;
                    $servicesSummary[] = [
                        'name' => $ps->service?->name ?? 'Service',
                        'total_slots' => $psTotalQty,
                        'completed_slots' => $psDoneQty,
                        'slots_per_unit' => $slotsPerUnit,
                        'total_slots_pool' => $totalSlotsPool,
                        'used_slots_pool' => min($totalSlotsPool, $usedSlotsPool),
                        'is_fully_done' => $isFullyDone,
                    ];
                }
            } else {
                foreach ($sessions as $s) {
                    $sTotal = 1;
                    $sDone = $s->status === AppointmentSession::STATUS_COMPLETED ? max(1, (int) ($s->quantity_used ?? 1)) : 0;
                    $totalQty += $sTotal;
                    $completedQty += min($sTotal, $sDone);
                    $servicesSummary[] = [
                        'name' => $s->service?->name ?? 'Service',
                        'total_slots' => $sTotal,
                        'completed_slots' => min($sTotal, $sDone),
                    ];
                }
            }

            $dueQty = max(0, $totalQty - $completedQty);
            $hasInProgress = $sessions->contains('status', AppointmentSession::STATUS_IN_PROGRESS);
            $allCancelled = $sessions->isNotEmpty() && $sessions->every(fn ($s) => $s->status === AppointmentSession::STATUS_CANCELLED);

            if ($totalQty > 0 && $completedQty >= $totalQty) {
                $packageStatus = 'completed';
            } elseif ($allCancelled) {
                $packageStatus = 'cancelled';
            } elseif ($hasInProgress || $completedQty > 0 || $sessions->contains('status', AppointmentSession::STATUS_COMPLETED)) {
                $packageStatus = 'in_progress';
            } else {
                $packageStatus = 'pending';
            }

            return [
                'id' => $master->id,
                'appointment_number' => $master->appointment_number,
                'package_name' => $master->notes,
                'notes' => $master->notes,
                'appointment_date' => $master->appointment_date?->format('Y-m-d') ?? $master->appointment_date,
                'clinic' => $master->clinic,
                'customer' => $master->customer,
                'services_summary' => $servicesSummary,
                'total_slots' => $totalQty,
                'completed_slots' => $completedQty,
                'due_slots' => $dueQty,
                'total_quantities' => $totalQty,
                'completed_quantities' => $completedQty,
                'due_quantities' => $dueQty,
                'package_amount' => $packageAmount,
                'received_amount' => $receivedAmount,
                'discount_amount' => $discountAmount,
                'pending_amount' => $pendingAmount,
                'payment_status' => $paymentStatus,
                'package_status' => $packageStatus,
                'doctor_name' => $sessions->first()?->staff?->name ?? null,
                'doctor_code' => $sessions->first()?->staff?->staff_code ?? null,
            ];
        });

        $paginated = new \Illuminate\Pagination\LengthAwarePaginator(
            $rows,
            count($filteredIds),
            $perPage,
            $page,
            ['path' => $request->url(), 'query' => $request->query()]
        );

        return response()->json([
            'success' => true,
            'report' => $paginated,
            'summary' => $summary,
        ]);
    }

    /**
     * Get full package / appointment invoice & receipt payload for SuperAdmin or Clinic Admin reports.
     */
    public function packageReceipt(Request $request, int $id): JsonResponse
    {
        $user = $request->user();
        if ($user instanceof Staff && ! $user->hasAnyPermission(['reports.packages.view', 'reports.counselling.view', 'reports.appointments.view', 'reports.services.view'])) {
            return response()->json([
                'success' => false,
                'message' => 'Staff members are not authorized to view clinic-wide report invoices.',
            ], 403);
        }

        $master = MasterAppointment::with(MasterAppointment::receiptRelations())->findOrFail($id);

        if ($user && ! empty($user->clinic_id) && (int) $master->clinic_id !== (int) $user->clinic_id) {
            return response()->json([
                'message' => 'Unauthorized: This package belongs to a different clinic branch.',
            ], 403);
        }

        if ($staffScopeId = StaffScope::staffIdFor($user)) {
            $allowedMasterIds = StaffScope::matchingMasterAppointmentIds($staffScopeId, $user->clinic_id ? (int) $user->clinic_id : null);
            if (! in_array((int) $master->id, $allowedMasterIds, true)) {
                return response()->json([
                    'message' => 'Unauthorized: You can only view receipts for your own packages or services.',
                ], 403);
            }
        }

        if ($master->packageServices->isNotEmpty() || $master->sessions->isNotEmpty() || $master->products->isNotEmpty()) {
            $master->recalculateFees();
        }

        $payment = null;
        if ($paymentId = $request->input('payment_id')) {
            $payment = AppointmentPayment::with('admin:id,name,email')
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

    /**
     * Monthly Service Category-Wise Sales, Business, Received & Pending Report.
     * Supports selecting current or previous months (no future months).
     */
    public function categoriesReport(Request $request): JsonResponse
    {
        $user = $request->user();
        if ($user instanceof Staff && ! $user->hasPermission('reports.categories.view')) {
            return response()->json([
                'success' => false,
                'message' => 'Staff members are not authorized to view category reports.',
            ], 403);
        }

        $now = Carbon::now();
        $currentMonthStr = $now->format('Y-m');
        $requestedMonth = trim((string) $request->input('month', $currentMonthStr));

        if (! preg_match('/^\d{4}-(0[1-9]|1[0-2])$/', $requestedMonth)) {
            $requestedMonth = $currentMonthStr;
        }
        // Prevent future months
        if ($requestedMonth > $currentMonthStr) {
            $requestedMonth = $currentMonthStr;
        }

        $monthStart = Carbon::createFromFormat('Y-m', $requestedMonth)->startOfMonth()->toDateString();
        $monthEnd = Carbon::createFromFormat('Y-m', $requestedMonth)->endOfMonth()->toDateString();

        // Load all top-level service categories + sub-categories + services
        $allCategories = ServiceCategory::categories()
            ->with(['children.services'])
            ->orderBy('name')
            ->get();

        // Map category buckets & per-service buckets
        $categoryBuckets = [];
        $serviceToCategoryMap = [];

        foreach ($allCategories as $cat) {
            $categoryBuckets[$cat->id] = [
                'category_id' => $cat->id,
                'category_name' => $cat->name,
                'status' => $cat->status,
                'sub_categories_count' => $cat->children->count(),
                'services_count' => 0,
                'sales_volume' => 0,
                'bookings_count' => 0,
                'total_business' => 0.0,
                'received_amount' => 0.0,
                'pending_amount' => 0.0,
                'services' => [],
            ];

            foreach ($cat->children as $sub) {
                foreach ($sub->services as $svc) {
                    $categoryBuckets[$cat->id]['services_count']++;
                    $categoryBuckets[$cat->id]['services'][$svc->id] = [
                        'service_id' => $svc->id,
                        'service_name' => $svc->name,
                        'sub_category_name' => $sub->name,
                        'gst_rate' => $svc->gst_rate !== null ? (float) $svc->gst_rate : null,
                        'sales_volume' => 0,
                        'bookings_count' => 0,
                        'total_business' => 0.0,
                        'received_amount' => 0.0,
                        'pending_amount' => 0.0,
                    ];
                    $serviceToCategoryMap[$svc->id] = [
                        'category_id' => $cat->id,
                        'sub_category_name' => $sub->name,
                        'service_name' => $svc->name,
                    ];
                }
            }
        }

        // Query non-counselling packages/appointments in the selected month
        $query = MasterAppointment::with([
            'packageServices:id,master_appointment_id,service_id,quantity,slots,unit_price,discount,gst_rate,gst_amount,service_fee',
            'packageServices.service:id,service_category_id,name,gst_rate',
            'packageServices.service.category:id,parent_id,name',
            'packageServices.service.category.parent:id,name',
            'sessions:id,master_appointment_id,master_appointment_service_id,service_id,consultation_fee,payment_amount,status',
            'sessions.service:id,service_category_id,name,gst_rate',
            'sessions.service.category:id,parent_id,name',
            'sessions.service.category.parent:id,name',
            'products:id,master_appointment_id,inventory_product_id,quantity,unit_price,total_price',
            'products.product:id,gst_percentage',
            'payments:id,master_appointment_id,amount,service_discount,product_discount',
        ])
            ->where(function ($q) {
                $q->whereNull('booking_type')->orWhere('booking_type', '!=', 'counselling');
            })
            ->whereDate('appointment_date', '>=', $monthStart)
            ->whereDate('appointment_date', '<=', $monthEnd);

        // Clinic scoping
        $scopedClinicId = null;
        if ($user && ! empty($user->clinic_id)) {
            $scopedClinicId = (int) $user->clinic_id;
            $query->where('clinic_id', $scopedClinicId);
        } elseif ($clinicId = $request->input('clinic_id')) {
            if ($clinicId !== 'all') {
                $scopedClinicId = (int) $clinicId;
                $query->where('clinic_id', $scopedClinicId);
            }
        }

        if ($staffScopeId = StaffScope::staffIdFor($user)) {
            $allowedMasterIds = StaffScope::matchingMasterAppointmentIds($staffScopeId, $scopedClinicId);
            $query->whereIn('master_appointments.id', ! empty($allowedMasterIds) ? $allowedMasterIds : [0]);
        }

        $masters = $query->get();

        foreach ($masters as $master) {
            $pkgServices = $master->packageServices ?? collect();
            $sessions = $master->sessions ?? collect();
            $products = $master->products ?? collect();
            $payments = $master->payments ?? collect();

            $masterAmount = round((float) ($master->appointment_fees ?? 0), 2);
            $paymentsPaid = round((float) $payments->sum('amount'), 2);
            $discountAmount = round((float) $payments->sum(fn ($p) => (float) ($p->service_discount ?? 0) + (float) ($p->product_discount ?? 0)), 2);
            $sessionPaidFallback = round((float) $sessions->sum('payment_amount'), 2);

            $receivedAmount = $payments->isNotEmpty() ? $paymentsPaid : $sessionPaidFallback;
            $pendingAmount = max(0.0, round($masterAmount - ($receivedAmount + $discountAmount), 2));
            $masterGstPct = (float) ($master->gst_percentage ?? 0);

            // Build line items for proportional attribution
            $serviceLines = [];
            $totalItemsGross = 0.0;

            if ($pkgServices->isNotEmpty()) {
                foreach ($pkgServices as $ps) {
                    $qty = $ps->resolveQuantity();
                    $net = (float) ($ps->service_fee ?? 0);
                    $svcGstPct = $ps->gst_rate !== null
                        ? (float) $ps->gst_rate
                        : ($ps->service?->gst_rate !== null ? (float) $ps->service->gst_rate : $masterGstPct);
                    $itemGst = $ps->gst_amount !== null
                        ? (float) $ps->gst_amount
                        : round(($net * $svcGstPct) / 100, 2);
                    $itemGross = max(0.0, round($net + $itemGst, 2));
                    $totalItemsGross += $itemGross;

                    $serviceLines[] = [
                        'service_id' => $ps->service_id,
                        'service' => $ps->service,
                        'qty' => $qty,
                        'gross' => $itemGross,
                    ];
                }
            } else {
                foreach ($sessions as $ses) {
                    if (! $ses->service_id || $ses->status === AppointmentSession::STATUS_CANCELLED) {
                        continue;
                    }
                    $net = (float) ($ses->consultation_fee ?? 0);
                    $svcGstPct = $ses->service?->gst_rate !== null ? (float) $ses->service->gst_rate : $masterGstPct;
                    $itemGst = round(($net * $svcGstPct) / 100, 2);
                    $itemGross = max(0.0, round($net + $itemGst, 2));
                    $totalItemsGross += $itemGross;

                    $serviceLines[] = [
                        'service_id' => $ses->service_id,
                        'service' => $ses->service,
                        'qty' => 1,
                        'gross' => $itemGross,
                    ];
                }
            }

            if (empty($serviceLines)) {
                continue;
            }

            // Include consumable products in denominator so service share isn't inflated
            foreach ($products as $prod) {
                $pNet = (float) ($prod->total_price ?? 0);
                $pGstPct = $prod->product?->gst_percentage !== null ? (float) $prod->product->gst_percentage : $masterGstPct;
                $pGross = round($pNet + (($pNet * $pGstPct) / 100), 2);
                $totalItemsGross += max(0.0, $pGross);
            }

            $lineCount = count($serviceLines);
            $seenCategoriesInMaster = [];
            $seenServicesInMaster = [];

            foreach ($serviceLines as $line) {
                $svcId = $line['service_id'];
                $catId = $serviceToCategoryMap[$svcId]['category_id']
                    ?? $line['service']?->category?->parent_id
                    ?? $line['service']?->category?->parent?->id
                    ?? null;

                if (! $catId || ! isset($categoryBuckets[$catId])) {
                    continue;
                }

                $ratio = $totalItemsGross > 0
                    ? ($line['gross'] / $totalItemsGross)
                    : (1 / $lineCount);

                $lineBusiness = round($masterAmount * $ratio, 2);
                $lineReceived = round($receivedAmount * $ratio, 2);
                $linePending = round($pendingAmount * $ratio, 2);

                $categoryBuckets[$catId]['sales_volume'] += $line['qty'];
                $categoryBuckets[$catId]['total_business'] = round($categoryBuckets[$catId]['total_business'] + $lineBusiness, 2);
                $categoryBuckets[$catId]['received_amount'] = round($categoryBuckets[$catId]['received_amount'] + $lineReceived, 2);
                $categoryBuckets[$catId]['pending_amount'] = round($categoryBuckets[$catId]['pending_amount'] + $linePending, 2);

                if (! isset($seenCategoriesInMaster[$catId])) {
                    $categoryBuckets[$catId]['bookings_count']++;
                    $seenCategoriesInMaster[$catId] = true;
                }

                if ($svcId && isset($categoryBuckets[$catId]['services'][$svcId])) {
                    $categoryBuckets[$catId]['services'][$svcId]['sales_volume'] += $line['qty'];
                    $categoryBuckets[$catId]['services'][$svcId]['total_business'] = round($categoryBuckets[$catId]['services'][$svcId]['total_business'] + $lineBusiness, 2);
                    $categoryBuckets[$catId]['services'][$svcId]['received_amount'] = round($categoryBuckets[$catId]['services'][$svcId]['received_amount'] + $lineReceived, 2);
                    $categoryBuckets[$catId]['services'][$svcId]['pending_amount'] = round($categoryBuckets[$catId]['services'][$svcId]['pending_amount'] + $linePending, 2);

                    if (! isset($seenServicesInMaster[$svcId])) {
                        $categoryBuckets[$catId]['services'][$svcId]['bookings_count']++;
                        $seenServicesInMaster[$svcId] = true;
                    }
                }
            }
        }

        $totalBusinessAll = round(array_sum(array_column($categoryBuckets, 'total_business')), 2);
        $totalReceivedAll = round(array_sum(array_column($categoryBuckets, 'received_amount')), 2);
        $totalPendingAll = round(array_sum(array_column($categoryBuckets, 'pending_amount')), 2);
        $totalVolumeAll = (int) array_sum(array_column($categoryBuckets, 'sales_volume'));

        $categoriesList = collect($categoryBuckets)->map(function ($bucket) use ($totalBusinessAll) {
            $bucket['share_percentage'] = $totalBusinessAll > 0
                ? round(($bucket['total_business'] / $totalBusinessAll) * 100, 2)
                : 0.0;
            $servicesArr = array_values($bucket['services']);
            usort($servicesArr, fn ($a, $b) => $b['total_business'] <=> $a['total_business']);
            $bucket['services'] = $servicesArr;
            return $bucket;
        })->values();

        return response()->json([
            'success' => true,
            'data' => [
                'month' => $requestedMonth,
                'current_month' => $currentMonthStr,
                'month_label' => Carbon::createFromFormat('Y-m', $requestedMonth)->format('F Y'),
                'kpis' => [
                    'total_categories' => $categoriesList->count(),
                    'total_sales_volume' => $totalVolumeAll,
                    'total_business' => $totalBusinessAll,
                    'total_received' => $totalReceivedAll,
                    'total_pending' => $totalPendingAll,
                ],
                'categories' => $categoriesList,
            ],
        ]);
    }

    /**
     * Helper to apply flexible date presets and custom ranges to any column.
     */
    protected function applyDateFilter($query, string $dateColumn, ?string $preset, ?string $fromDate, ?string $toDate): void
    {
        $now = Carbon::now();

        if ($preset && $preset !== 'all_time' && $preset !== 'custom') {
            match ($preset) {
                'today' => $query->whereDate($dateColumn, $now->toDateString()),
                'yesterday' => $query->whereDate($dateColumn, $now->copy()->subDay()->toDateString()),
                'this_week' => $query->whereDate($dateColumn, '>=', $now->copy()->startOfWeek()->toDateString())
                    ->whereDate($dateColumn, '<=', $now->copy()->endOfWeek()->toDateString()),
                'last_7_days' => $query->whereDate($dateColumn, '>=', $now->copy()->subDays(6)->toDateString()),
                'this_month' => $query->whereDate($dateColumn, '>=', $now->copy()->startOfMonth()->toDateString())
                    ->whereDate($dateColumn, '<=', $now->copy()->endOfMonth()->toDateString()),
                'last_month' => $query->whereDate($dateColumn, '>=', $now->copy()->subMonth()->startOfMonth()->toDateString())
                    ->whereDate($dateColumn, '<=', $now->copy()->subMonth()->endOfMonth()->toDateString()),
                'last_30_days' => $query->whereDate($dateColumn, '>=', $now->copy()->subDays(29)->toDateString()),
                default => null,
            };
        } else {
            if ($fromDate && preg_match('/^\d{4}-\d{2}-\d{2}$/', $fromDate)) {
                $query->whereDate($dateColumn, '>=', $fromDate);
            }
            if ($toDate && preg_match('/^\d{4}-\d{2}-\d{2}$/', $toDate)) {
                $query->whereDate($dateColumn, '<=', $toDate);
            }
        }
    }
}
