<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Models\AdminActivityLog;
use App\Models\AppointmentPayment;
use App\Models\AppointmentSession;
use App\Models\Customer;
use App\Models\InventoryProduct;
use App\Models\MasterAppointment;
use App\Models\Payout;
use App\Models\ProductSale;
use App\Models\ProductSalePayment;
use App\Models\Service;
use App\Models\Staff;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class AdminDashboardController extends Controller
{
    /**
     * Normalize raw payment mode strings into canonical dashboard buckets.
     */
    protected function normalizePaymentMode(?string $mode): string
    {
        $normalized = strtolower(trim((string) $mode));

        if ($normalized === 'cash') {
            return 'cash';
        }
        if ($normalized === 'upi' || str_contains($normalized, 'qr')) {
            return 'upi';
        }
        if ($normalized === 'card') {
            return 'card';
        }
        if (in_array($normalized, ['bank', 'bank_transfer', 'neft', 'rtgs', 'imps'], true)) {
            return 'bank';
        }

        return $normalized;
    }

    /**
     * Sum staff commissions embedded inside JSON sales_partner_commissions arrays.
     *
     * @return array{total: float, today: float}
     */
    protected function sumPartnerStaffCommissions(
        ?int $staffId,
        ?int $clinicId,
        string $todayStr,
        ?string $startDate = null,
        ?string $endDate = null
    ): array {
        $total = 0.0;
        $today = 0.0;

        $aptPayQuery = AppointmentPayment::whereNotNull('sales_partner_commissions');
        if ($clinicId) {
            $aptPayQuery->whereHas('masterAppointment', fn ($mq) => $mq->where('clinic_id', $clinicId));
        }
        if ($startDate && $endDate) {
            $aptPayQuery->whereBetween('payment_date', [$startDate, $endDate]);
        }

        foreach ($aptPayQuery->get(['id', 'payment_date', 'sales_partner_commissions']) as $pmt) {
            if (! is_array($pmt->sales_partner_commissions)) {
                continue;
            }
            $isToday = $pmt->payment_date && Carbon::parse($pmt->payment_date)->toDateString() === $todayStr;
            foreach ($pmt->sales_partner_commissions as $sp) {
                if (($sp['partner_type'] ?? null) !== 'staff') {
                    continue;
                }
                if ($staffId !== null && (int) ($sp['partner_id'] ?? 0) !== $staffId) {
                    continue;
                }
                $amt = (float) ($sp['commission_amount'] ?? 0);
                $total += $amt;
                if ($isToday) {
                    $today += $amt;
                }
            }
        }

        $saleQuery = ProductSale::whereNotNull('sales_partner_commissions');
        if ($clinicId) {
            $saleQuery->where('clinic_id', $clinicId);
        }
        if ($startDate && $endDate) {
            $saleQuery->whereBetween('sale_date', [$startDate, $endDate]);
        }

        foreach ($saleQuery->get(['id', 'sale_date', 'sales_partner_commissions']) as $ps) {
            if (! is_array($ps->sales_partner_commissions)) {
                continue;
            }
            $isToday = $ps->sale_date && Carbon::parse($ps->sale_date)->toDateString() === $todayStr;
            foreach ($ps->sales_partner_commissions as $sp) {
                if (($sp['partner_type'] ?? null) !== 'staff') {
                    continue;
                }
                if ($staffId !== null && (int) ($sp['partner_id'] ?? 0) !== $staffId) {
                    continue;
                }
                $amt = (float) ($sp['commission_amount'] ?? ($sp['product_commission_amount'] ?? 0));
                $total += $amt;
                if ($isToday) {
                    $today += $amt;
                }
            }
        }

        return [
            'total' => round($total, 2),
            'today' => round($today, 2),
        ];
    }

    /**
     * Calculate reconciled clinic collections & payment mode breakdown across both
     * Appointments/Counselling (AppointmentPayment + legacy sessions) and Retail Product Sales.
     *
     * @return array{total: float, today: float, modes: array{cash: float, upi: float, card: float, bank: float}, appointment_discount: float}
     */
    protected function computeClinicCollections(
        ?int $clinicId,
        string $todayStr,
        ?string $startDate = null,
        ?string $endDate = null
    ): array {
        $modes = [
            'cash' => 0.0,
            'upi' => 0.0,
            'card' => 0.0,
            'bank' => 0.0,
        ];
        $total = 0.0;
        $today = 0.0;
        $appointmentDiscount = 0.0;

        // 1. AppointmentPayment rows (authoritative installment records for Appointments & Counselling)
        $aptPayQuery = AppointmentPayment::whereHas('masterAppointment', function ($mq) use ($clinicId) {
            if ($clinicId) {
                $mq->where('clinic_id', $clinicId);
            }
        });
        if ($startDate && $endDate) {
            $aptPayQuery->whereBetween('payment_date', [$startDate, $endDate]);
        }

        foreach ($aptPayQuery->get(['amount', 'service_discount', 'product_discount', 'payment_date', 'payment_mode']) as $pmt) {
            $amt = (float) ($pmt->amount ?? 0);
            $total += $amt;
            $appointmentDiscount += (float) ($pmt->service_discount ?? 0) + (float) ($pmt->product_discount ?? 0);
            if ($pmt->payment_date && Carbon::parse($pmt->payment_date)->toDateString() === $todayStr) {
                $today += $amt;
            }
            $bucket = $this->normalizePaymentMode($pmt->payment_mode);
            if (isset($modes[$bucket])) {
                $modes[$bucket] += $amt;
            }
        }

        // 2. Legacy sessions ONLY on appointments without AppointmentPayment rows (prevents double-counting)
        $legacySessionQuery = AppointmentSession::whereNotNull('payment_amount')
            ->where('payment_amount', '>', 0)
            ->whereHas('masterAppointment', function ($mq) use ($clinicId) {
                if ($clinicId) {
                    $mq->where('clinic_id', $clinicId);
                }
                $mq->whereDoesntHave('payments');
            });
        if ($startDate && $endDate) {
            $legacySessionQuery->where(function ($q) use ($startDate, $endDate) {
                $q->whereBetween('payment_date', [$startDate, $endDate])
                    ->orWhere(function ($sq) use ($startDate, $endDate) {
                        $sq->whereNull('payment_date')
                            ->whereBetween('session_date', [$startDate, $endDate]);
                    });
            });
        }

        foreach ($legacySessionQuery->get(['payment_amount', 'payment_date', 'payment_mode', 'updated_at']) as $ls) {
            $amt = (float) ($ls->payment_amount ?? 0);
            $total += $amt;
            $effDate = $ls->payment_date
                ? Carbon::parse($ls->payment_date)->toDateString()
                : ($ls->updated_at ? $ls->updated_at->toDateString() : null);
            if ($effDate === $todayStr) {
                $today += $amt;
            }
            $bucket = $this->normalizePaymentMode($ls->payment_mode);
            if (isset($modes[$bucket])) {
                $modes[$bucket] += $amt;
            }
        }

        // 3. Retail ProductSalePayment rows (soft-deleted sales excluded via whereHas)
        $prodPayQuery = ProductSalePayment::whereHas('productSale', function ($sq) use ($clinicId) {
            if ($clinicId) {
                $sq->where('clinic_id', $clinicId);
            }
        });
        if ($startDate && $endDate) {
            $prodPayQuery->whereBetween('payment_date', [$startDate, $endDate]);
        }

        foreach ($prodPayQuery->get(['amount', 'payment_date', 'payment_mode']) as $pp) {
            $amt = (float) ($pp->amount ?? 0);
            $total += $amt;
            if ($pp->payment_date && Carbon::parse($pp->payment_date)->toDateString() === $todayStr) {
                $today += $amt;
            }
            $bucket = $this->normalizePaymentMode($pp->payment_mode);
            if (isset($modes[$bucket])) {
                $modes[$bucket] += $amt;
            }
        }

        // 4. Legacy ProductSale rows that have no ProductSalePayment rows
        $legacyProdQuery = ProductSale::whereNotNull('paid_amount')
            ->where('paid_amount', '>', 0)
            ->whereDoesntHave('payments');
        if ($clinicId) {
            $legacyProdQuery->where('clinic_id', $clinicId);
        }
        if ($startDate && $endDate) {
            $legacyProdQuery->whereBetween('sale_date', [$startDate, $endDate]);
        }

        foreach ($legacyProdQuery->get(['paid_amount', 'sale_date', 'payment_mode']) as $lp) {
            $amt = (float) ($lp->paid_amount ?? 0);
            $total += $amt;
            if ($lp->sale_date && Carbon::parse($lp->sale_date)->toDateString() === $todayStr) {
                $today += $amt;
            }
            $bucket = $this->normalizePaymentMode($lp->payment_mode);
            if (isset($modes[$bucket])) {
                $modes[$bucket] += $amt;
            }
        }

        foreach ($modes as $key => $val) {
            $modes[$key] = round($val, 2);
        }

        return [
            'total' => round($total, 2),
            'today' => round($today, 2),
            'modes' => $modes,
            'appointment_discount' => round($appointmentDiscount, 2),
        ];
    }

    /**
     * Format a collection of AppointmentSession models into schedule queue entries.
     */
    protected function mapScheduleSessions(Collection $sessions, ?int $staffId = null, ?string $todayStr = null): Collection
    {
        $todayStr = $todayStr ?: Carbon::today()->toDateString();

        return $sessions->map(function ($s) use ($staffId, $todayStr) {
            $customer = $s->masterAppointment?->customer;
            $formattedTime = $s->session_time;
            try {
                $formattedTime = Carbon::parse($s->session_time)->format('h:i A');
            } catch (\Throwable) {
                // keep raw string
            }

            $formattedDate = $s->session_date;
            $isToday = false;
            try {
                $parsedDate = Carbon::parse($s->session_date);
                $isToday = $parsedDate->toDateString() === $todayStr;
                $formattedDate = $parsedDate->format('M d, Y');
            } catch (\Throwable) {
                // keep raw string
            }

            $targetStaffId = $staffId ?? ($s->executed_by_staff_id ?: $s->staff_id);
            $partnerComm = 0.0;
            $payments = $s->masterAppointment?->payments;
            if ($payments && $targetStaffId) {
                foreach ($payments as $pmt) {
                    if (! is_array($pmt->sales_partner_commissions)) {
                        continue;
                    }
                    foreach ($pmt->sales_partner_commissions as $sp) {
                        if (($sp['partner_type'] ?? null) !== 'staff') {
                            continue;
                        }
                        if ((int) ($sp['partner_id'] ?? 0) !== (int) $targetStaffId) {
                            continue;
                        }
                        $spSid = isset($sp['session_id']) && $sp['session_id'] ? (int) $sp['session_id'] : null;
                        if ($spSid === (int) $s->id || ($spSid === null && (int) $s->session_number === 1)) {
                            $partnerComm += (float) ($sp['commission_amount'] ?? ($sp['service_commission_amount'] ?? 0));
                        }
                    }
                }
            }
            $effectiveCommission = round((float) ($s->staff_commission ?? 0) + $partnerComm, 2);

            $master = $s->masterAppointment;
            $isCounselling = $master?->booking_type === 'counselling'
                || str_starts_with((string) ($master?->appointment_number ?? ''), 'CNS-');

            return [
                'id' => $s->id,
                'master_appointment_id' => $s->master_appointment_id,
                'appointment_number' => $master?->appointment_number ?? '',
                'booking_type' => $isCounselling ? 'counselling' : 'appointment',
                'session_number' => $s->session_number,
                'slot_number' => $s->slot_number,
                'package_slots' => $s->packageService?->slots ?? $s->service?->slots,
                'slots_consumed' => $s->resolveSlotsConsumed(),
                'time' => $formattedTime,
                'date' => $formattedDate,
                'is_today' => $isToday,
                'treatment_name' => $s->service?->name ?: ($s->treatment_details ?: 'Clinical Service'),
                'patient_name' => $customer?->name ?? 'Walk-in Patient',
                'patient_mobile' => $customer?->mobile ?? '',
                'patient_gender' => $customer?->gender ?? '',
                'patient_initial' => strtoupper(substr($customer?->name ?? 'PT', 0, 2)),
                'doctor_name' => $s->staff?->name ?? 'Staff Practitioner',
                'doctor_department' => $s->staff?->department ?? 'OPD Clinic',
                'status' => $s->status,
                'fee' => (float) ($s->consultation_fee ?? $s->service?->price ?? $s->payment_amount ?? 0),
                'payment_amount' => (float) ($s->payment_amount ?? 0),
                'payment_mode' => $s->payment_mode ?? '',
                'master_payment_status' => $master?->payment_status ?? 'unpaid',
                'master_total_paid' => (float) ($master?->total_paid ?? 0),
                'master_balance' => (float) ($master?->balance_remaining ?? 0),
                'staff_commission' => $effectiveCommission,
            ];
        });
    }

    /**
     * Dashboard statistics, financial analytics, OPD live queue, and clinical metrics.
     */
    public function index(Request $request): JsonResponse
    {
        $admin = $request->user();
        $adminId = $admin?->id;
        $isStaffUser = ($admin instanceof Staff)
            || (isset($admin->role) && in_array(strtolower($admin->role), ['staff', 'staff practitioner']))
            || (isset($admin->user_type) && strtolower($admin->user_type) === 'staff')
            || ($admin && ! empty($admin->staff_code))
            || ($request->user() && $request->user()->tokenCan('role:staff'));

        // Activity log counts (strictly scoped to this staff member if logged in as staff)
        $myActivityCount = 0;
        $recentActivity = collect();
        if (Schema::hasTable('admin_activity_logs')) {
            if ($adminId) {
                $myActivityCount = AdminActivityLog::where('actor_type', $isStaffUser ? 'staff' : 'admin')
                    ->where('actor_id', $adminId)
                    ->count();
            }

            if ($isStaffUser && $adminId) {
                $recentActivity = AdminActivityLog::where('actor_type', 'staff')
                    ->where('actor_id', $adminId)
                    ->latest('id')
                    ->take(6)
                    ->get([
                        'id',
                        'action',
                        'description',
                        'ip_address',
                        'created_at',
                    ]);
            } else {
                $recentActivity = AdminActivityLog::latest('id')
                    ->take(8)
                    ->get([
                        'id',
                        'action',
                        'description',
                        'ip_address',
                        'created_at',
                    ]);
            }
        }

        // Account Details
        $accountDetails = [
            'name' => $admin?->name ?? ($isStaffUser ? 'Staff Practitioner' : 'Clinic Administrator'),
            'email' => $admin?->email ?? '',
            'staff_code' => $isStaffUser ? ($admin?->staff_code ?? '') : '',
            'department' => $isStaffUser ? ($admin?->department ?? '') : '',
            'designation' => $isStaffUser ? ($admin?->designation ?? '') : '',
            'role' => $isStaffUser ? 'Staff Practitioner' : 'Clinic Administrator',
            'is_staff' => $isStaffUser,
            'status' => ($admin && $admin->is_active) ? 'Active' : 'Inactive',
            'member_since' => ($admin && $admin->created_at) ? $admin->created_at->format('M d, Y') : '',
            'last_login' => ($admin && $admin->last_login_at) ? Carbon::parse($admin->last_login_at)->diffForHumans() : 'Active session',
        ];

        $todayStr = Carbon::today()->toDateString();
        $startOfMonth = Carbon::now()->startOfMonth()->toDateString();
        $clinicId = $admin?->clinic_id;

        // 1. Core Counts
        $totalCustomers = $isStaffUser ? 0 : Customer::count();
        $newCustomersThisMonth = $isStaffUser ? 0 : Customer::whereDate('created_at', '>=', $startOfMonth)->count();

        $masterQuery = MasterAppointment::query();
        if ($clinicId) {
            $masterQuery->where('clinic_id', $clinicId);
        }

        $totalMasterAppointments = $isStaffUser ? 0 : (clone $masterQuery)->count();
        $todayMasterAppointments = $isStaffUser ? 0 : (clone $masterQuery)->whereDate('appointment_date', $todayStr)->count();

        $sessionsQuery = AppointmentSession::whereHas('masterAppointment', function ($mq) use ($clinicId) {
            if ($clinicId) {
                $mq->where('clinic_id', $clinicId);
            }
        });
        if ($isStaffUser && $adminId) {
            $sessionsQuery->forStaff($adminId);
        }

        $totalSessions = (clone $sessionsQuery)->count();
        $todaySessionsCount = (clone $sessionsQuery)->whereDate('session_date', $todayStr)
            ->where('status', '!=', AppointmentSession::STATUS_CANCELLED)
            ->count();
        $todayActiveSessionsCount = (clone $sessionsQuery)->whereDate('session_date', $todayStr)
            ->whereIn('status', [AppointmentSession::STATUS_PENDING, AppointmentSession::STATUS_IN_PROGRESS])
            ->count();
        $todayCompletedSessionsCount = (clone $sessionsQuery)->whereDate('session_date', $todayStr)
            ->where('status', AppointmentSession::STATUS_COMPLETED)
            ->count();

        // Session Status Counts
        $pendingSessions = (clone $sessionsQuery)->where('status', AppointmentSession::STATUS_PENDING)->count();
        $inProgressSessions = (clone $sessionsQuery)->where('status', AppointmentSession::STATUS_IN_PROGRESS)->count();
        $completedSessions = (clone $sessionsQuery)->where('status', AppointmentSession::STATUS_COMPLETED)->count();
        $cancelledSessions = (clone $sessionsQuery)->where('status', AppointmentSession::STATUS_CANCELLED)->count();

        // Upcoming active consultations (including today) & strictly future scheduled appointments
        $upcomingSessionsCount = (clone $sessionsQuery)->where('session_date', '>=', $todayStr)
            ->whereIn('status', [AppointmentSession::STATUS_PENDING, AppointmentSession::STATUS_IN_PROGRESS])
            ->count();
        $futureUpcomingSessionsCount = (clone $sessionsQuery)->whereDate('session_date', '>', $todayStr)
            ->where('status', '!=', AppointmentSession::STATUS_CANCELLED)
            ->count();

        $nonCancelledSessions = $completedSessions + $pendingSessions + $inProgressSessions;
        $sessionCompletionRate = $nonCancelledSessions > 0 ? (int) round(($completedSessions / $nonCancelledSessions) * 100) : 0;

        $totalStaffBusinessVolume = 0.0;
        $todayStaffBusinessVolume = 0.0;
        $salesPartnerBizTotal = 0.0;
        $salesPartnerBizToday = 0.0;
        $completedStaffSlotsCount = 0;
        $todayCompletedStaffSlotsCount = 0;

        $completedVolumeQuery = AppointmentSession::whereHas('masterAppointment', function ($mq) use ($clinicId) {
            if ($clinicId) {
                $mq->where('clinic_id', $clinicId);
            }
        })
            ->with([
                'masterAppointment:id,clinic_id,sales_partners',
                'packageService:id,slots,service_fee,per_slot_fee',
                'service:id,price,slots,per_slot_price',
            ])
            ->where('status', AppointmentSession::STATUS_COMPLETED);

        if ($isStaffUser && $adminId) {
            $completedVolumeQuery->where(function ($q) use ($adminId) {
                $q->forStaff($adminId)
                    ->orWhereHas('masterAppointment', fn ($mq) => $mq->whereNotNull('sales_partners'));
            });
        } else {
            $completedVolumeQuery->where(function ($q) {
                $q->whereNotNull('executed_by_staff_id')
                    ->orWhereNotNull('staff_id')
                    ->orWhereHas('masterAppointment', fn ($mq) => $mq->whereNotNull('sales_partners'));
            });
        }

        $completedVolumeSessions = $completedVolumeQuery->get([
            'id',
            'master_appointment_id',
            'master_appointment_service_id',
            'service_id',
            'staff_id',
            'executed_by_staff_id',
            'consultation_fee',
            'session_date',
            'updated_at',
        ]);

        foreach ($completedVolumeSessions as $cs) {
            $slotVol = $this->resolveSessionBusinessVolume($cs);
            $perSlot = $cs->packageService?->per_slot_fee !== null
                ? (float) $cs->packageService->per_slot_fee
                : ($cs->service?->per_slot_price !== null
                    ? (float) $cs->service->per_slot_price
                    : 0.0);
            $slotsInSession = ($perSlot > 0 && (float) ($cs->consultation_fee ?? 0) > $perSlot)
                ? max(1, (int) round((float) $cs->consultation_fee / $perSlot))
                : 1;

            $effDate = $cs->session_date
                ? Carbon::parse($cs->session_date)->toDateString()
                : ($cs->updated_at ? $cs->updated_at->toDateString() : null);

            if ($isStaffUser && $adminId) {
                $partners = is_array($cs->masterAppointment?->sales_partners)
                    ? $cs->masterAppointment->sales_partners
                    : [];
                $sessionPartners = array_values(array_filter(
                    $partners,
                    fn ($sp) => (int) ($sp['session_id'] ?? 0) === (int) $cs->id
                ));
                $effectivePartners = ! empty($sessionPartners)
                    ? $sessionPartners
                    : array_values(array_filter($partners, fn ($sp) => ($sp['session_id'] ?? null) === null));

                $myVol = 0.0;
                $countsForMe = false;
                if (! empty($effectivePartners)) {
                    foreach ($effectivePartners as $sp) {
                        if (($sp['partner_type'] ?? 'staff') !== 'staff' || ! empty($sp['no_commission']) || (int) ($sp['partner_id'] ?? 0) !== (int) $adminId) {
                            continue;
                        }
                        $pct = (float) ($sp['service_percentage'] ?? $sp['percentage'] ?? 0);
                        $shareAmt = round(($slotVol * $pct) / 100, 2);
                        $myVol += $shareAmt;
                        $salesPartnerBizTotal += $shareAmt;
                        if ($effDate === $todayStr) {
                            $salesPartnerBizToday += $shareAmt;
                        }
                        $countsForMe = true;
                    }
                } elseif ((int) ($cs->executed_by_staff_id ?: $cs->staff_id) === (int) $adminId) {
                    $myVol = $slotVol;
                    $countsForMe = true;
                }

                if (! $countsForMe) {
                    continue;
                }

                $totalStaffBusinessVolume += $myVol;
                $completedStaffSlotsCount += $slotsInSession;
                if ($effDate === $todayStr) {
                    $todayStaffBusinessVolume += $myVol;
                    $todayCompletedStaffSlotsCount += $slotsInSession;
                }
            } else {
                $totalStaffBusinessVolume += $slotVol;
                $completedStaffSlotsCount += $slotsInSession;
                if ($effDate === $todayStr) {
                    $todayStaffBusinessVolume += $slotVol;
                    $todayCompletedStaffSlotsCount += $slotsInSession;
                }
            }
        }

        $totalStaffBusinessVolume = round($totalStaffBusinessVolume, 2);
        $todayStaffBusinessVolume = round($todayStaffBusinessVolume, 2);

        // 2. Financial Metrics & Patient Collections
        $totalRetailSales = 0.0;
        $todayRetailSales = 0.0;
        $retailReceived = 0.0;
        $retailBalance = 0.0;
        $retailSalesCount = 0;
        $todayRetailSalesCount = 0;
        $totalAppointmentBooked = 0.0;
        $todayAppointmentBooked = 0.0;
        $totalDiscount = 0.0;
        $packagesCount = 0;
        $todayPackagesCount = 0;
        $totalPackagesBooked = 0.0;
        $packagesReceived = 0.0;
        $packagesBalance = 0.0;
        $counsellingCount = 0;
        $todayCounsellingCount = 0;
        $totalCounsellingBooked = 0.0;
        $counsellingReceived = 0.0;
        $counsellingBalance = 0.0;

        if ($isStaffUser && $adminId) {
            $sessionTotalComm = (float) AppointmentSession::forStaff($adminId)
                ->where('status', AppointmentSession::STATUS_COMPLETED)
                ->sum('staff_commission');

            $sessionTodayComm = (float) AppointmentSession::forStaff($adminId)
                ->whereDate('session_date', $todayStr)
                ->where('status', AppointmentSession::STATUS_COMPLETED)
                ->sum('staff_commission');

            $partnerComm = $this->sumPartnerStaffCommissions($adminId, null, $todayStr);

            $totalStaffCommission = round($sessionTotalComm + $partnerComm['total'] + $salesPartnerBizTotal, 2);
            $todayStaffCommission = round($sessionTodayComm + $partnerComm['today'] + $salesPartnerBizToday, 2);

            $staffPayoutsQuery = Payout::where('staff_id', $adminId)
                ->where('payout_type', Payout::TYPE_STAFF);

            $clearedStaffCommission = round((float) (clone $staffPayoutsQuery)
                ->where(function ($q) {
                    $q->where('paid_amount', '>', 0)->orWhere('status', Payout::STATUS_COMPLETED);
                })
                ->sum(DB::raw('CASE WHEN paid_amount > 0 THEN paid_amount ELSE amount END')), 2);
            $todayClearedCommission = round((float) (clone $staffPayoutsQuery)
                ->where(function ($q) {
                    $q->where('paid_amount', '>', 0)->orWhere('status', Payout::STATUS_COMPLETED);
                })
                ->whereDate('payout_date', $todayStr)
                ->sum(DB::raw('CASE WHEN paid_amount > 0 THEN paid_amount ELSE amount END')), 2);
            $pendingStaffCommission = max(0.0, round($totalStaffCommission - $clearedStaffCommission, 2));

            $todayRevenue = $todayStaffCommission;
            $totalRevenue = $totalStaffCommission;

            $totalPatientPaid = round((float) AppointmentSession::forStaff($adminId)
                ->whereNotNull('payment_amount')
                ->where('payment_amount', '>', 0)
                ->sum('payment_amount'), 2);

            $todayPatientPaid = round((float) AppointmentSession::forStaff($adminId)
                ->whereNotNull('payment_amount')
                ->where('payment_amount', '>', 0)
                ->where(function ($q) use ($todayStr) {
                    $q->whereDate('payment_date', $todayStr)
                        ->orWhere(function ($sq) use ($todayStr) {
                            $sq->whereNull('payment_date')
                                ->whereDate('updated_at', $todayStr);
                        });
                })
                ->sum('payment_amount'), 2);

            $paymentModes = [
                'cash' => 0.0,
                'upi' => 0.0,
                'card' => 0.0,
                'bank' => 0.0,
            ];
            $staffModeRows = AppointmentSession::forStaff($adminId)
                ->whereNotNull('payment_amount')
                ->where('payment_amount', '>', 0)
                ->get(['payment_mode', 'payment_amount']);
            foreach ($staffModeRows as $row) {
                $bucket = $this->normalizePaymentMode($row->payment_mode);
                if (isset($paymentModes[$bucket])) {
                    $paymentModes[$bucket] += (float) ($row->payment_amount ?? 0);
                }
            }
            foreach ($paymentModes as $k => $v) {
                $paymentModes[$k] = round($v, 2);
            }
        } else {
            // Appointments & Counselling Booked Value, Received & Balance Breakdown (clinic-scoped)
            $allMasters = (clone $masterQuery)
                ->with(['payments:id,master_appointment_id,amount,service_discount,product_discount', 'sessions:id,master_appointment_id,payment_amount'])
                ->get(['id', 'booking_type', 'appointment_date', 'appointment_fees']);

            foreach ($allMasters as $m) {
                $fee = (float) ($m->appointment_fees ?? 0);
                $paid = (float) $m->total_paid;
                $bal = (float) $m->balance_remaining;
                $isToday = $m->appointment_date && Carbon::parse($m->appointment_date)->toDateString() === $todayStr;

                $totalAppointmentBooked += $fee;
                if ($isToday) {
                    $todayAppointmentBooked += $fee;
                }

                if ($m->booking_type === 'counselling') {
                    $counsellingCount++;
                    if ($isToday) {
                        $todayCounsellingCount++;
                    }
                    $totalCounsellingBooked += $fee;
                    $counsellingReceived += $paid;
                    $counsellingBalance += $bal;
                } else {
                    $packagesCount++;
                    if ($isToday) {
                        $todayPackagesCount++;
                    }
                    $totalPackagesBooked += $fee;
                    $packagesReceived += $paid;
                    $packagesBalance += $bal;
                }
            }

            // Retail Product Sales (clinic-scoped)
            $productSalesQuery = ProductSale::query();
            if ($clinicId) {
                $productSalesQuery->where('clinic_id', $clinicId);
            }
            $allSales = (clone $productSalesQuery)
                ->with(['payments:id,product_sale_id,amount'])
                ->get(['id', 'sale_date', 'total_amount', 'paid_amount']);
            foreach ($allSales as $sale) {
                $saleTotal = (float) ($sale->total_amount ?? 0);
                $salePaid = $sale->payments->isNotEmpty()
                    ? (float) $sale->payments->sum('amount')
                    : (float) ($sale->paid_amount ?? 0);
                $saleBal = max(0.0, round($saleTotal - $salePaid, 2));
                $isSaleToday = $sale->sale_date && Carbon::parse($sale->sale_date)->toDateString() === $todayStr;

                $retailSalesCount++;
                if ($isSaleToday) {
                    $todayRetailSalesCount++;
                    $todayRetailSales += $saleTotal;
                }
                $totalRetailSales += $saleTotal;
                $retailReceived += $salePaid;
                $retailBalance += $saleBal;
            }

            $todayRevenue = round($todayAppointmentBooked + $todayRetailSales, 2);
            $totalRevenue = round($totalAppointmentBooked + $totalRetailSales, 2);

            // Reconciled Patient Collections & Payment Modes (Appointments + Retail Sales)
            $collections = $this->computeClinicCollections($clinicId, $todayStr);
            $totalPatientPaid = $collections['total'];
            $todayPatientPaid = $collections['today'];
            $paymentModes = $collections['modes'];
            $totalDiscount = $collections['appointment_discount'];

            // Total Staff Commissions Earned across Sessions, AppointmentPayments, and Retail ProductSales
            $sessionTotalComm = (float) (clone $sessionsQuery)
                ->where('status', '!=', AppointmentSession::STATUS_CANCELLED)
                ->sum('staff_commission');
            $sessionTodayComm = (float) (clone $sessionsQuery)
                ->whereDate('session_date', $todayStr)
                ->where('status', AppointmentSession::STATUS_COMPLETED)
                ->sum('staff_commission');

            $partnerComm = $this->sumPartnerStaffCommissions(null, $clinicId, $todayStr);

            $totalStaffCommission = round($sessionTotalComm + $partnerComm['total'] + $salesPartnerBizTotal, 2);
            $todayStaffCommission = round($sessionTodayComm + $partnerComm['today'] + $salesPartnerBizToday, 2);

            $clinicPayoutsQuery = Payout::where('payout_type', Payout::TYPE_STAFF);
            if ($clinicId) {
                $clinicPayoutsQuery->whereHas('staff', fn ($sq) => $sq->where('clinic_id', $clinicId));
            }
            $clearedStaffCommission = round((float) (clone $clinicPayoutsQuery)
                ->where(function ($q) {
                    $q->where('paid_amount', '>', 0)->orWhere('status', Payout::STATUS_COMPLETED);
                })
                ->sum(DB::raw('CASE WHEN paid_amount > 0 THEN paid_amount ELSE amount END')), 2);
            $todayClearedCommission = round((float) (clone $clinicPayoutsQuery)
                ->where(function ($q) {
                    $q->where('paid_amount', '>', 0)->orWhere('status', Payout::STATUS_COMPLETED);
                })
                ->whereDate('payout_date', $todayStr)
                ->sum(DB::raw('CASE WHEN paid_amount > 0 THEN paid_amount ELSE amount END')), 2);
            $pendingStaffCommission = max(0.0, round($totalStaffCommission - $clearedStaffCommission, 2));
        }

        // 3. Inventory Metrics: Strictly separated between Consumable Products & Selling Products
        $lowStockCount = 0;
        $lowStockProducts = collect();
        $sellingLowStockCount = 0;
        $sellingLowStockProducts = collect();

        if (Schema::hasColumn('inventory_products', 'quantity')) {
            // 3A. Consumable Inventory Alerts
            $lowStockQuery = InventoryProduct::consumableInventory()->where(function ($q) {
                $q->whereColumn('quantity', '<=', 'low_stock_threshold')
                    ->orWhere('quantity', '<=', 0);
            });
            if ($clinicId) {
                $lowStockQuery->where('clinic_id', $clinicId);
            }

            $lowStockProducts = (clone $lowStockQuery)
                ->orderBy('quantity', 'asc')
                ->take(5)
                ->get(['id', 'product_name', 'quantity', 'low_stock_threshold', 'business_unit', 'clinic_id', 'product_type']);

            $lowStockCount = (clone $lowStockQuery)->count();

            // 3B. Selling Products Alerts
            $sellingLowQuery = InventoryProduct::selling()->where(function ($q) {
                $q->whereColumn('quantity', '<=', 'low_stock_threshold')
                    ->orWhere('quantity', '<=', 0);
            });
            if ($clinicId) {
                $sellingLowQuery->where('clinic_id', $clinicId);
            }

            $sellingLowStockProducts = (clone $sellingLowQuery)
                ->orderBy('quantity', 'asc')
                ->take(5)
                ->get(['id', 'product_name', 'quantity', 'low_stock_threshold', 'business_unit', 'clinic_id', 'product_type']);

            $sellingLowStockCount = (clone $sellingLowQuery)->count();
        }

        $invProductsQuery = InventoryProduct::consumableInventory();
        if ($clinicId) {
            $invProductsQuery->where('clinic_id', $clinicId);
        }
        $totalInventoryProducts = (clone $invProductsQuery)->count();
        $outOfStockInventoryCount = Schema::hasColumn('inventory_products', 'quantity')
            ? (clone $invProductsQuery)->where('quantity', '<=', 0)->count()
            : 0;

        $sellingProductsQuery = InventoryProduct::selling();
        if ($clinicId) {
            $sellingProductsQuery->where('clinic_id', $clinicId);
        }
        $totalSellingProducts = $sellingProductsQuery->count();

        // 4. Clinical Staff & Doctors on Duty Today (Hidden for staff members; strictly scoped to this admin's clinic)
        if ($isStaffUser) {
            $activeStaffCount = 1;
            $doctorsOnDuty = collect();
        } else {
            $staffQuery = Staff::where('status', 'active');
            if ($clinicId) {
                $staffQuery->where('clinic_id', $clinicId);
            }
            $activeStaffCount = $staffQuery->count();

            $dutyQuery = Staff::where('status', 'active');
            if ($clinicId) {
                $dutyQuery->where('clinic_id', $clinicId);
            }

            $doctorsOnDuty = $dutyQuery
                ->withCount(['appointmentSessions as today_sessions_count' => function ($q) use ($todayStr) {
                    $q->whereDate('session_date', $todayStr)
                        ->where('status', '!=', AppointmentSession::STATUS_CANCELLED);
                }])
                ->orderByDesc('today_sessions_count')
                ->take(6)
                ->get(['id', 'staff_code', 'name', 'department', 'designation', 'mobile', 'clinic_id']);
        }

        // 5. Active Clinical Services Catalog & Top Services (Strictly active services)
        $activePackages = Service::where('status', 'active')->count();
        if ($isStaffUser && $adminId) {
            $topServices = Service::whereHas('sessions', function ($q) use ($adminId) {
                $q->forStaff($adminId);
            })
                ->withCount(['sessions' => function ($q) use ($adminId) {
                    $q->forStaff($adminId);
                }])
                ->orderByDesc('sessions_count')
                ->take(4)
                ->get(['id', 'name', 'price']);
        } else {
            $topServices = Service::whereHas('sessions.masterAppointment', function ($mq) use ($clinicId) {
                if ($clinicId) {
                    $mq->where('clinic_id', $clinicId);
                }
            })
                ->withCount(['sessions' => function ($sq) use ($clinicId) {
                    if ($clinicId) {
                        $sq->whereHas('masterAppointment', fn ($mq) => $mq->where('clinic_id', $clinicId));
                    }
                }])
                ->orderByDesc('sessions_count')
                ->take(4)
                ->get(['id', 'name', 'price']);
        }

        // 6. Dynamic Real Revenue & Collections Trend Data for Interactive Chart
        $revenueDataByPeriod = $this->buildRevenueTrends($isStaffUser ? $adminId : null, $isStaffUser ? null : $clinicId);

        // 7. Recent Patient Registrations (Strictly hidden for staff members)
        $recentPatients = collect();
        if (! $isStaffUser) {
            $recentPatients = Customer::latest('id')
                ->take(6)
                ->get(['id', 'name', 'mobile', 'email', 'gender', 'age', 'created_at']);
        }

        // 8. Live OPD Schedule Feed (Fetch top entries across each tab so Active/Pending/Closed tabs never show false empty)
        $baseScheduleQuery = AppointmentSession::with([
            'masterAppointment:id,appointment_number,booking_type,customer_id,appointment_fees',
            'masterAppointment.customer:id,name,mobile,email,gender,age',
            'masterAppointment.payments:id,master_appointment_id,amount,service_discount,product_discount,payment_mode,sales_partner_commissions',
            'masterAppointment.sessions:id,master_appointment_id,payment_amount',
            'staff:id,staff_code,name,department',
            'service:id,name,price,slots,per_slot_price',
            'packageService:id,slots,service_fee,per_slot_fee',
        ])
            ->where('status', '!=', AppointmentSession::STATUS_CANCELLED)
            ->whereHas('masterAppointment', function ($mq) use ($clinicId) {
                if ($clinicId) {
                    $mq->where('clinic_id', $clinicId);
                }
            });

        if ($isStaffUser && $adminId) {
            $baseScheduleQuery->forStaff($adminId);
        }

        $applyScheduleOrder = function ($q) use ($todayStr) {
            return $q->orderByRaw("CASE WHEN session_date = '{$todayStr}' THEN 0 WHEN session_date > '{$todayStr}' THEN 1 ELSE 2 END ASC")
                ->orderBy('session_date', 'asc')
                ->orderBy('session_time', 'asc')
                ->orderByDesc('id');
        };

        $primaryFeed = $applyScheduleOrder(clone $baseScheduleQuery)->take(8)->get();
        $inProgFeed = $applyScheduleOrder((clone $baseScheduleQuery)->where('status', AppointmentSession::STATUS_IN_PROGRESS))->take(8)->get();
        $pendingFeed = $applyScheduleOrder((clone $baseScheduleQuery)->where('status', AppointmentSession::STATUS_PENDING))->take(8)->get();
        $completedFeed = (clone $baseScheduleQuery)
            ->where('status', AppointmentSession::STATUS_COMPLETED)
            ->orderByDesc('session_date')
            ->orderByDesc('id')
            ->take(8)
            ->get();

        $mergedSchedule = $primaryFeed
            ->concat($inProgFeed)
            ->concat($pendingFeed)
            ->concat($completedFeed)
            ->unique('id')
            ->values();

        $scheduleSessions = $this->mapScheduleSessions($mergedSchedule, $isStaffUser ? $adminId : null, $todayStr);

        return response()->json([
            'stats' => [
                'total_customers' => $totalCustomers,
                'new_customers_this_month' => $newCustomersThisMonth,
                'total_appointments' => $totalMasterAppointments,
                'today_appointments' => $todayMasterAppointments,
                'total_sessions' => $totalSessions,
                'non_cancelled_sessions' => $nonCancelledSessions,
                'today_sessions' => $todaySessionsCount,
                'today_active_sessions' => $todayActiveSessionsCount,
                'today_completed_sessions' => $todayCompletedSessionsCount,
                'upcoming_appointments' => $upcomingSessionsCount,
                'future_upcoming_sessions' => $futureUpcomingSessionsCount,
                'pending_sessions' => $pendingSessions,
                'in_progress_sessions' => $inProgressSessions,
                'completed_sessions' => $completedSessions,
                'cancelled_sessions' => $cancelledSessions,
                'session_completion_rate' => $sessionCompletionRate,
                'today_revenue' => $todayRevenue,
                'total_revenue' => $totalRevenue,
                'today_appointment_booked' => round($todayAppointmentBooked, 2),
                'total_appointment_booked' => round($totalAppointmentBooked, 2),
                'today_retail_sales' => round($todayRetailSales, 2),
                'total_retail_sales' => round($totalRetailSales, 2),
                'retail_received' => round($retailReceived, 2),
                'retail_balance' => round($retailBalance, 2),
                'retail_sales_count' => $retailSalesCount,
                'today_retail_sales_count' => $todayRetailSalesCount,
                'packages_count' => $packagesCount,
                'today_packages_count' => $todayPackagesCount,
                'total_packages_booked' => round($totalPackagesBooked, 2),
                'packages_received' => round($packagesReceived, 2),
                'packages_balance' => round($packagesBalance, 2),
                'counselling_count' => $counsellingCount,
                'today_counselling_count' => $todayCounsellingCount,
                'total_counselling_booked' => round($totalCounsellingBooked, 2),
                'counselling_received' => round($counsellingReceived, 2),
                'counselling_balance' => round($counsellingBalance, 2),
                'out_of_stock_inventory_count' => $outOfStockInventoryCount,
                'total_discount' => $totalDiscount,
                'today_patient_paid' => $todayPatientPaid,
                'total_patient_paid' => $totalPatientPaid,
                'today_payment_received' => $todayPatientPaid,
                'total_payment_received' => $totalPatientPaid,
                'today_staff_commission' => $todayStaffCommission,
                'total_staff_commission' => $totalStaffCommission,
                'total_staff_business_volume' => $totalStaffBusinessVolume,
                'today_staff_business_volume' => $todayStaffBusinessVolume,
                'completed_staff_slots_count' => $completedStaffSlotsCount,
                'today_completed_staff_slots_count' => $todayCompletedStaffSlotsCount,
                'cleared_staff_commission' => $clearedStaffCommission,
                'today_cleared_commission' => $todayClearedCommission,
                'pending_staff_commission' => $pendingStaffCommission,
                'active_packages' => $activePackages,
                'active_staff_count' => $activeStaffCount,
                'low_stock_count' => $lowStockCount,
                'total_inventory_products' => $totalInventoryProducts,
                'selling_low_stock_count' => $sellingLowStockCount,
                'total_selling_products' => $totalSellingProducts,
                'activity_count' => $myActivityCount,
                'account_status' => ($admin && $admin->is_active) ? 'Active' : 'Inactive',
                'last_login' => ($admin && $admin->last_login_at) ? Carbon::parse($admin->last_login_at)->diffForHumans() : 'Active session',
                'joined_days_ago' => ($admin && $admin->created_at) ? $admin->created_at->diffInDays(now()) : 0,
                'is_staff' => $isStaffUser,
            ],
            'account' => $accountDetails,
            'clinic' => $admin?->clinic ? [
                'id' => $admin->clinic->id,
                'clinic_code' => $admin->clinic->clinic_code,
                'name' => $admin->clinic->name,
                'branch_name' => $admin->clinic->branch_name,
                'location' => $admin->clinic->location,
                'address' => $admin->clinic->address,
                'city' => $admin->clinic->city,
                'state' => $admin->clinic->state,
                'postal_code' => $admin->clinic->postal_code,
                'phone' => $admin->clinic->phone,
                'email' => $admin->clinic->email,
                'status' => $admin->clinic->status,
            ] : null,
            'payment_modes' => $paymentModes,
            'revenue_chart' => $revenueDataByPeriod,
            'doctors_on_duty' => $doctorsOnDuty,
            'top_services' => $topServices,
            'low_stock_products' => $lowStockProducts,
            'selling_low_stock_products' => $sellingLowStockProducts,
            'recent_patients' => $recentPatients,
            'recent_activity' => $recentActivity,
            'schedule_sessions' => $scheduleSessions,
        ]);
    }

    /**
     * Compute real dynamic monthly, weekly, and quarterly trends for the interactive chart.
     */
    protected function buildRevenueTrends(?int $staffId = null, ?int $clinicId = null): array
    {
        $now = Carbon::now();
        $todayStr = Carbon::today()->toDateString();

        $computeWindow = function (string $start, string $end) use ($staffId, $clinicId, $todayStr): array {
            if ($staffId) {
                $sessionComm = (float) AppointmentSession::forStaff($staffId)
                    ->whereBetween('session_date', [$start, $end])
                    ->where('status', AppointmentSession::STATUS_COMPLETED)
                    ->sum('staff_commission');
                $partner = $this->sumPartnerStaffCommissions($staffId, null, $todayStr, $start, $end);

                $salesPartnerWindowVol = 0.0;
                $spSessions = AppointmentSession::with([
                    'masterAppointment:id,sales_partners',
                    'packageService:id,slots,service_fee,per_slot_fee',
                    'service:id,price,slots,per_slot_price',
                ])
                    ->where('status', AppointmentSession::STATUS_COMPLETED)
                    ->whereBetween('session_date', [$start, $end])
                    ->whereHas('masterAppointment', fn ($mq) => $mq->whereNotNull('sales_partners'))
                    ->get(['id', 'master_appointment_id', 'master_appointment_service_id', 'service_id', 'consultation_fee']);

                foreach ($spSessions as $spSes) {
                    $spList = is_array($spSes->masterAppointment?->sales_partners)
                        ? $spSes->masterAppointment->sales_partners
                        : [];
                    $slotVol = $this->resolveSessionBusinessVolume($spSes);
                    $sessSpecific = array_values(array_filter($spList, fn ($sp) => (int) ($sp['session_id'] ?? 0) === (int) $spSes->id));
                    $effectiveSp = ! empty($sessSpecific)
                        ? $sessSpecific
                        : array_values(array_filter($spList, fn ($sp) => ($sp['session_id'] ?? null) === null));
                    foreach ($effectiveSp as $sp) {
                        if (($sp['partner_type'] ?? 'staff') !== 'staff' || ! empty($sp['no_commission']) || (int) ($sp['partner_id'] ?? 0) !== (int) $staffId) {
                            continue;
                        }
                        $pct = (float) ($sp['service_percentage'] ?? $sp['percentage'] ?? 0);
                        $salesPartnerWindowVol += round(($slotVol * $pct) / 100, 2);
                    }
                }

                $revenue = round($sessionComm + $partner['total'] + $salesPartnerWindowVol, 2);

                $collections = round((float) AppointmentSession::forStaff($staffId)
                    ->whereBetween('session_date', [$start, $end])
                    ->whereNotNull('payment_amount')
                    ->sum('payment_amount'), 2);
                $val = $revenue > 0 ? $revenue : $collections;

                return [$val, $revenue, $collections];
            }

            $masterQ = MasterAppointment::whereBetween('appointment_date', [$start, $end]);
            $saleQ = ProductSale::whereBetween('sale_date', [$start, $end]);
            if ($clinicId) {
                $masterQ->where('clinic_id', $clinicId);
                $saleQ->where('clinic_id', $clinicId);
            }

            $revenue = round((float) $masterQ->sum('appointment_fees') + (float) $saleQ->sum('total_amount'), 2);
            $collections = $this->computeClinicCollections($clinicId, $todayStr, $start, $end)['total'];
            $val = $revenue > 0 ? $revenue : $collections;

            return [$val, $revenue, $collections];
        };

        // 1. Last 6 Months (Real Data)
        $last6Months = [];
        for ($i = 5; $i >= 0; $i--) {
            $monthDate = $now->copy()->subMonths($i);
            $start = $monthDate->copy()->startOfMonth()->toDateString();
            $end = $monthDate->copy()->endOfMonth()->toDateString();

            [$displayVal, $revenue, $collections] = $computeWindow($start, $end);

            $last6Months[] = [
                'label' => $monthDate->format('M'),
                'value' => $displayVal,
                'revenue' => $revenue,
                'collections' => $collections,
                'display' => '₹' . number_format($displayVal),
            ];
        }

        // 2. Last 30 Days (4 Non-Overlapping 7-Day Windows)
        $last30Days = [];
        for ($w = 3; $w >= 0; $w--) {
            $wStart = $now->copy()->subDays((($w + 1) * 7) - 1)->toDateString();
            $wEnd = $now->copy()->subDays($w * 7)->toDateString();

            [$val, $rev, $col] = $computeWindow($wStart, $wEnd);
            $weekNum = 4 - $w;

            $last30Days[] = [
                'label' => "Week {$weekNum}",
                'value' => $val,
                'revenue' => $rev,
                'collections' => $col,
                'display' => '₹' . number_format($val),
            ];
        }

        // 3. This Year (Quarterly Real Data)
        $thisYear = [];
        $quarters = [
            'Q1' => [1, 3],
            'Q2' => [4, 6],
            'Q3' => [7, 9],
            'Q4' => [10, 12],
        ];

        foreach ($quarters as $qName => [$startM, $endM]) {
            $qStart = Carbon::create($now->year, $startM, 1)->startOfMonth()->toDateString();
            $qEnd = Carbon::create($now->year, $endM, 1)->endOfMonth()->toDateString();

            [$qVal, $qRev, $qCol] = $computeWindow($qStart, $qEnd);

            $thisYear[] = [
                'label' => $qName,
                'value' => $qVal,
                'revenue' => $qRev,
                'collections' => $qCol,
                'display' => '₹' . number_format($qVal),
            ];
        }

        return [
            'Last 6 Months' => $last6Months,
            'Last 30 Days' => $last30Days,
            'This Year' => $thisYear,
        ];
    }

    /**
     * Resolve exact per-slot business volume for a single completed session.
     */
    private function resolveSessionBusinessVolume(AppointmentSession $session): float
    {
        if ($session->consultation_fee !== null && (float) $session->consultation_fee > 0) {
            return round((float) $session->consultation_fee, 2);
        }

        if ($session->packageService) {
            $pkg = $session->packageService;
            if ($pkg->per_slot_fee !== null && (float) $pkg->per_slot_fee > 0) {
                return round((float) $pkg->per_slot_fee, 2);
            }
            if ((float) ($pkg->service_fee ?? 0) > 0) {
                return round((float) $pkg->service_fee / max(1, (int) ($pkg->slots ?? 1)), 2);
            }
        }

        if ($session->service) {
            if ($session->service->per_slot_price !== null && (float) $session->service->per_slot_price > 0) {
                return round((float) $session->service->per_slot_price, 2);
            }
            if ((float) ($session->service->price ?? 0) > 0) {
                return round((float) $session->service->price / max(1, (int) ($session->service->slots ?? 1)), 2);
            }
        }

        return 0.0;
    }
}
