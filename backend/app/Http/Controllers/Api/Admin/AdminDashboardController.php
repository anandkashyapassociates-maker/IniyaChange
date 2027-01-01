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
        if (str_contains($normalized, 'finance') || str_contains($normalized, 'emi') || str_contains($normalized, 'bajaj') || str_contains($normalized, 'fibe')) {
            return 'finance';
        }

        return $normalized;
    }

    /**
     * Extract YYYY-MM-DD date key cleanly without allocating Carbon objects.
     */
    protected function extractDateKey(mixed $value): ?string
    {
        if (! $value) {
            return null;
        }
        $str = (string) $value;

        return strlen($str) >= 10 ? substr($str, 0, 10) : $str;
    }

    /**
     * Collect partner staff commissions in a single lightweight pass with daily buckets.
     *
     * @return array{total: float, today: float, by_date: array<string, float>}
     */
    protected function collectPartnerStaffCommissionStats(
        ?int $staffId,
        ?int $clinicId,
        string $todayStr,
        ?string $startDate = null,
        ?string $endDate = null
    ): array {
        $total = 0.0;
        $today = 0.0;
        $byDate = [];

        $aptPayQuery = DB::table('appointment_payments as ap')
            ->whereNotNull('ap.sales_partner_commissions');
        if ($clinicId) {
            $aptPayQuery->join('master_appointments as ma', 'ma.id', '=', 'ap.master_appointment_id')
                ->where('ma.clinic_id', $clinicId);
        }
        if ($startDate && $endDate) {
            $aptPayQuery->whereBetween('ap.payment_date', [$startDate, $endDate]);
        }

        foreach ($aptPayQuery->get(['ap.payment_date', 'ap.sales_partner_commissions']) as $pmt) {
            $items = is_string($pmt->sales_partner_commissions)
                ? json_decode($pmt->sales_partner_commissions, true)
                : $pmt->sales_partner_commissions;
            if (! is_array($items)) {
                continue;
            }
            $dateKey = $this->extractDateKey($pmt->payment_date);
            $isToday = $dateKey === $todayStr;
            foreach ($items as $sp) {
                if (($sp['partner_type'] ?? null) !== 'staff') {
                    continue;
                }
                if ($staffId !== null && (int) ($sp['partner_id'] ?? 0) !== $staffId) {
                    continue;
                }
                $amt = (float) ($sp['commission_amount'] ?? 0);
                if ($amt == 0.0) {
                    continue;
                }
                $total += $amt;
                if ($isToday) {
                    $today += $amt;
                }
                if ($dateKey) {
                    $byDate[$dateKey] = ($byDate[$dateKey] ?? 0.0) + $amt;
                }
            }
        }

        $saleQuery = DB::table('product_sales')
            ->whereNull('deleted_at')
            ->whereNotNull('sales_partner_commissions');
        if ($clinicId) {
            $saleQuery->where('clinic_id', $clinicId);
        }
        if ($startDate && $endDate) {
            $saleQuery->whereBetween('sale_date', [$startDate, $endDate]);
        }

        foreach ($saleQuery->get(['sale_date', 'sales_partner_commissions']) as $ps) {
            $items = is_string($ps->sales_partner_commissions)
                ? json_decode($ps->sales_partner_commissions, true)
                : $ps->sales_partner_commissions;
            if (! is_array($items)) {
                continue;
            }
            $dateKey = $this->extractDateKey($ps->sale_date);
            $isToday = $dateKey === $todayStr;
            foreach ($items as $sp) {
                if (($sp['partner_type'] ?? null) !== 'staff') {
                    continue;
                }
                if ($staffId !== null && (int) ($sp['partner_id'] ?? 0) !== $staffId) {
                    continue;
                }
                $amt = (float) ($sp['commission_amount'] ?? ($sp['product_commission_amount'] ?? 0));
                if ($amt == 0.0) {
                    continue;
                }
                $total += $amt;
                if ($isToday) {
                    $today += $amt;
                }
                if ($dateKey) {
                    $byDate[$dateKey] = ($byDate[$dateKey] ?? 0.0) + $amt;
                }
            }
        }

        return [
            'total' => round($total, 2),
            'today' => round($today, 2),
            'by_date' => $byDate,
        ];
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
        $stats = $this->collectPartnerStaffCommissionStats($staffId, $clinicId, $todayStr, $startDate, $endDate);

        return [
            'total' => $stats['total'],
            'today' => $stats['today'],
        ];
    }

    /**
     * Calculate reconciled clinic collections & payment mode breakdown in a single pass
     * with per-date buckets so chart windows need zero extra queries.
     *
     * @return array{total: float, today: float, modes: array{cash: float, upi: float, card: float, bank: float}, appointment_discount: float, by_date: array<string, float>}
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
            'finance' => 0.0,
        ];
        $total = 0.0;
        $today = 0.0;
        $appointmentDiscount = 0.0;
        $byDate = [];

        // 1. AppointmentPayment rows (authoritative installment records for Appointments & Counselling)
        $aptPayQuery = DB::table('appointment_payments as ap');
        if ($clinicId) {
            $aptPayQuery->join('master_appointments as ma', 'ma.id', '=', 'ap.master_appointment_id')
                ->where('ma.clinic_id', $clinicId);
        }
        if ($startDate && $endDate) {
            $aptPayQuery->whereBetween('ap.payment_date', [$startDate, $endDate]);
        }

        foreach ($aptPayQuery->get(['ap.amount', 'ap.service_discount', 'ap.product_discount', 'ap.payment_date', 'ap.payment_mode']) as $pmt) {
            $amt = (float) ($pmt->amount ?? 0);
            $total += $amt;
            $appointmentDiscount += (float) ($pmt->service_discount ?? 0) + (float) ($pmt->product_discount ?? 0);
            $dateKey = $this->extractDateKey($pmt->payment_date);
            if ($dateKey === $todayStr) {
                $today += $amt;
            }
            if ($dateKey) {
                $byDate[$dateKey] = ($byDate[$dateKey] ?? 0.0) + $amt;
            }
            $bucket = $this->normalizePaymentMode($pmt->payment_mode);
            if (isset($modes[$bucket])) {
                $modes[$bucket] += $amt;
            }
        }

        // 2. Legacy sessions ONLY on appointments without AppointmentPayment rows
        $legacySessionQuery = DB::table('appointment_sessions as s')
            ->whereNotNull('s.payment_amount')
            ->where('s.payment_amount', '>', 0)
            ->whereNotExists(function ($sub) {
                $sub->select(DB::raw(1))
                    ->from('appointment_payments as ap')
                    ->whereColumn('ap.master_appointment_id', 's.master_appointment_id');
            });
        if ($clinicId) {
            $legacySessionQuery->join('master_appointments as ma', 'ma.id', '=', 's.master_appointment_id')
                ->where('ma.clinic_id', $clinicId);
        }
        if ($startDate && $endDate) {
            $legacySessionQuery->where(function ($q) use ($startDate, $endDate) {
                $q->whereBetween('s.payment_date', [$startDate, $endDate])
                    ->orWhere(function ($sq) use ($startDate, $endDate) {
                        $sq->whereNull('s.payment_date')
                            ->whereBetween('s.session_date', [$startDate, $endDate]);
                    });
            });
        }

        foreach ($legacySessionQuery->get(['s.payment_amount', 's.payment_date', 's.session_date', 's.payment_mode', 's.updated_at']) as $ls) {
            $amt = (float) ($ls->payment_amount ?? 0);
            $total += $amt;
            $effDate = $this->extractDateKey($ls->payment_date ?: $ls->updated_at);
            $chartDate = $this->extractDateKey($ls->payment_date ?: ($ls->session_date ?: $ls->updated_at));
            if ($effDate === $todayStr) {
                $today += $amt;
            }
            if ($chartDate) {
                $byDate[$chartDate] = ($byDate[$chartDate] ?? 0.0) + $amt;
            }
            $bucket = $this->normalizePaymentMode($ls->payment_mode);
            if (isset($modes[$bucket])) {
                $modes[$bucket] += $amt;
            }
        }

        // 3. Retail ProductSalePayment rows (soft-deleted sales excluded)
        $prodPayQuery = DB::table('product_sale_payments as psp')
            ->join('product_sales as ps', 'ps.id', '=', 'psp.product_sale_id')
            ->whereNull('ps.deleted_at');
        if ($clinicId) {
            $prodPayQuery->where('ps.clinic_id', $clinicId);
        }
        if ($startDate && $endDate) {
            $prodPayQuery->whereBetween('psp.payment_date', [$startDate, $endDate]);
        }

        foreach ($prodPayQuery->get(['psp.amount', 'psp.payment_date', 'psp.payment_mode']) as $pp) {
            $amt = (float) ($pp->amount ?? 0);
            $total += $amt;
            $dateKey = $this->extractDateKey($pp->payment_date);
            if ($dateKey === $todayStr) {
                $today += $amt;
            }
            if ($dateKey) {
                $byDate[$dateKey] = ($byDate[$dateKey] ?? 0.0) + $amt;
            }
            $bucket = $this->normalizePaymentMode($pp->payment_mode);
            if (isset($modes[$bucket])) {
                $modes[$bucket] += $amt;
            }
        }

        // 4. Legacy ProductSale rows that have no ProductSalePayment rows
        $legacyProdQuery = DB::table('product_sales as ps')
            ->whereNull('ps.deleted_at')
            ->whereNotNull('ps.paid_amount')
            ->where('ps.paid_amount', '>', 0)
            ->whereNotExists(function ($sub) {
                $sub->select(DB::raw(1))
                    ->from('product_sale_payments as psp')
                    ->whereColumn('psp.product_sale_id', 'ps.id');
            });
        if ($clinicId) {
            $legacyProdQuery->where('ps.clinic_id', $clinicId);
        }
        if ($startDate && $endDate) {
            $legacyProdQuery->whereBetween('ps.sale_date', [$startDate, $endDate]);
        }

        foreach ($legacyProdQuery->get(['ps.paid_amount', 'ps.sale_date', 'ps.payment_mode']) as $lp) {
            $amt = (float) ($lp->paid_amount ?? 0);
            $total += $amt;
            $dateKey = $this->extractDateKey($lp->sale_date);
            if ($dateKey === $todayStr) {
                $today += $amt;
            }
            if ($dateKey) {
                $byDate[$dateKey] = ($byDate[$dateKey] ?? 0.0) + $amt;
            }
            $bucket = $this->normalizePaymentMode($lp->payment_mode);
            if (isset($modes[$bucket])) {
                $modes[$bucket] += $amt;
            }
        }

        // 5. Subtract issued Refunds so dashboard collections reflect Net Collections
        $refundQuery = DB::table('refunds');
        if ($clinicId) {
            $refundQuery->where('clinic_id', $clinicId);
        }
        if ($startDate && $endDate) {
            $refundQuery->whereBetween('refund_date', [$startDate, $endDate]);
        }
        foreach ($refundQuery->get(['refund_amount', 'refund_date', 'refund_mode']) as $rf) {
            $rAmt = (float) ($rf->refund_amount ?? 0);
            if ($rAmt <= 0) {
                continue;
            }
            $total = max(0.0, $total - $rAmt);
            $dateKey = $this->extractDateKey($rf->refund_date);
            if ($dateKey === $todayStr) {
                $today = max(0.0, $today - $rAmt);
            }
            if ($dateKey) {
                $byDate[$dateKey] = max(0.0, ($byDate[$dateKey] ?? 0.0) - $rAmt);
            }
            $bucket = $this->normalizePaymentMode($rf->refund_mode);
            if (isset($modes[$bucket])) {
                $modes[$bucket] = max(0.0, $modes[$bucket] - $rAmt);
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
            'by_date' => $byDate,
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

        $staffPermissions = ($admin instanceof Staff) ? $admin->getEffectivePermissions() : [];
        $permHas = fn (array $keys) => ! $isStaffUser || (($admin instanceof Staff) && $admin->hasAnyPermission($keys));

        $canPatients = $permHas(['patients.view', 'patients.create']);
        $canPackages = $permHas(['packages.directory.view', 'packages.book.create', 'reports.packages.view']);
        $canAppointmentsList = $permHas(['packages.appointments_list.view', 'packages.appointments_list.manage_status', 'reports.appointments.view', 'reports.services.view']);
        $canCounselling = $permHas(['counselling.view', 'counselling.create', 'reports.counselling.view']);
        $canRetail = $permHas(['retail_products.sell', 'retail_products.history.view', 'reports.retail.view']);
        $canInventory = $permHas(['inventory.stocks.view', 'inventory.products.view', 'reports.inventory.view']);
        $canClinicStaff = $permHas(['clinic_management.staff.view']);
        $canClinicSales = $permHas(['reports.sales.view', 'reports.tax.view', 'packages.directory.collect_payment', 'counselling.collect_payment', 'retail_products.sell', 'retail_products.history.collect_due']);
        $canStaffBiz = $permHas(['reports.staff.view']);

        // 1. Core Counts (Customers gated by patients permission for Staff)
        $totalCustomers = $canPatients ? Customer::count() : 0;
        $newCustomersThisMonth = $canPatients ? Customer::whereDate('created_at', '>=', $startOfMonth)->count() : 0;

        $masterQuery = MasterAppointment::query();
        if ($clinicId) {
            $masterQuery->where('clinic_id', $clinicId);
        }

        $totalMasterAppointments = ($canPackages || $canCounselling) ? (clone $masterQuery)->count() : 0;
        $todayMasterAppointments = ($canPackages || $canCounselling) ? (clone $masterQuery)->whereDate('appointment_date', $todayStr)->count() : 0;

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
        $staffSpVolumeByDate = [];
        $bookedByDate = [];
        $collectionsByDate = [];
        $partnerByDate = [];

        $completedVolumeQuery = DB::table('appointment_sessions as s')
            ->join('master_appointments as ma', 'ma.id', '=', 's.master_appointment_id')
            ->leftJoin('master_appointment_services as mas', 'mas.id', '=', 's.master_appointment_service_id')
            ->leftJoin('services as srv', 'srv.id', '=', 's.service_id')
            ->where('s.status', AppointmentSession::STATUS_COMPLETED);

        if ($clinicId) {
            $completedVolumeQuery->where('ma.clinic_id', $clinicId);
        }

        if ($isStaffUser && $adminId) {
            $completedVolumeQuery->where(function ($q) use ($adminId) {
                $q->where('s.executed_by_staff_id', $adminId)
                    ->orWhere(function ($sq) use ($adminId) {
                        $sq->where('s.staff_id', $adminId)
                            ->whereNull('s.executed_by_staff_id');
                    })
                    ->orWhereNotNull('ma.sales_partners');
            });
        } else {
            $completedVolumeQuery->where(function ($q) {
                $q->whereNotNull('s.executed_by_staff_id')
                    ->orWhereNotNull('s.staff_id')
                    ->orWhereNotNull('ma.sales_partners');
            });
        }

        $completedVolumeSessions = $completedVolumeQuery->get([
            's.id',
            's.master_appointment_id',
            's.staff_id',
            's.executed_by_staff_id',
            's.consultation_fee',
            's.session_date',
            's.updated_at',
            'ma.sales_partners',
            'mas.slots as mas_slots',
            'mas.service_fee as mas_fee',
            'mas.per_slot_fee as mas_per_slot',
            'srv.price as srv_price',
            'srv.slots as srv_slots',
            'srv.per_slot_price as srv_per_slot',
        ]);

        $decodedPartnersCache = [];
        foreach ($completedVolumeSessions as $cs) {
            $slotVol = 0.0;
            if ($cs->consultation_fee !== null && (float) $cs->consultation_fee > 0) {
                $slotVol = round((float) $cs->consultation_fee, 2);
            } elseif ($cs->mas_per_slot !== null && (float) $cs->mas_per_slot > 0) {
                $slotVol = round((float) $cs->mas_per_slot, 2);
            } elseif ((float) ($cs->mas_fee ?? 0) > 0) {
                $slotVol = round((float) $cs->mas_fee / max(1, (int) ($cs->mas_slots ?? 1)), 2);
            } elseif ($cs->srv_per_slot !== null && (float) $cs->srv_per_slot > 0) {
                $slotVol = round((float) $cs->srv_per_slot, 2);
            } elseif ((float) ($cs->srv_price ?? 0) > 0) {
                $slotVol = round((float) $cs->srv_price / max(1, (int) ($cs->srv_slots ?? 1)), 2);
            }

            $perSlot = $cs->mas_per_slot !== null
                ? (float) $cs->mas_per_slot
                : ($cs->srv_per_slot !== null ? (float) $cs->srv_per_slot : 0.0);
            $slotsInSession = ($perSlot > 0 && (float) ($cs->consultation_fee ?? 0) > $perSlot)
                ? max(1, (int) round((float) $cs->consultation_fee / $perSlot))
                : 1;

            $effDate = $this->extractDateKey($cs->session_date ?: $cs->updated_at);
            $sesDateKey = $this->extractDateKey($cs->session_date);

            if ($isStaffUser && $adminId) {
                $mid = (int) $cs->master_appointment_id;
                if (! array_key_exists($mid, $decodedPartnersCache)) {
                    $rawSp = $cs->sales_partners;
                    $decoded = is_string($rawSp) ? json_decode($rawSp, true) : $rawSp;
                    $decodedPartnersCache[$mid] = is_array($decoded) ? $decoded : [];
                }
                $partners = $decodedPartnersCache[$mid];

                $sessionPartners = [];
                $pkgPartners = [];
                foreach ($partners as $sp) {
                    if ((int) ($sp['session_id'] ?? 0) === (int) $cs->id) {
                        $sessionPartners[] = $sp;
                    } elseif (($sp['session_id'] ?? null) === null) {
                        $pkgPartners[] = $sp;
                    }
                }
                $effectivePartners = ! empty($sessionPartners) ? $sessionPartners : $pkgPartners;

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
                        if ($sesDateKey) {
                            $staffSpVolumeByDate[$sesDateKey] = ($staffSpVolumeByDate[$sesDateKey] ?? 0.0) + $shareAmt;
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

            $partnerComm = $this->collectPartnerStaffCommissionStats($adminId, null, $todayStr);
            $partnerByDate = $partnerComm['by_date'];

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
                'finance' => 0.0,
            ];
            $staffModeRows = DB::table('appointment_sessions')
                ->where(function ($q) use ($adminId) {
                    $q->where('executed_by_staff_id', $adminId)
                        ->orWhere(function ($sq) use ($adminId) {
                            $sq->where('staff_id', $adminId)
                                ->whereNull('executed_by_staff_id');
                        });
                })
                ->whereNotNull('payment_amount')
                ->where('payment_amount', '>', 0)
                ->selectRaw('payment_mode, SUM(payment_amount) as total_amt')
                ->groupBy('payment_mode')
                ->get();
            foreach ($staffModeRows as $row) {
                $bucket = $this->normalizePaymentMode($row->payment_mode);
                if (isset($paymentModes[$bucket])) {
                    $paymentModes[$bucket] += (float) ($row->total_amt ?? 0);
                }
            }
            foreach ($paymentModes as $k => $v) {
                $paymentModes[$k] = round($v, 2);
            }
        }

        // Clinic-wide financial breakdown (for Admin always, and for Staff strictly for permitted modules)
        $clinicTodayRevenue = 0.0;
        $clinicTotalRevenue = 0.0;
        $clinicPatientPaid = 0.0;
        $clinicTodayPatientPaid = 0.0;
        $clinicPaymentModes = ['cash' => 0.0, 'upi' => 0.0, 'card' => 0.0, 'bank' => 0.0, 'finance' => 0.0];
        $clinicRevenueChart = [];
        $clinicStaffBusinessVolume = 0.0;
        $clinicTodayStaffBusinessVolume = 0.0;
        $clinicCompletedStaffSlotsCount = 0;

        if (! $isStaffUser || $canPackages || $canCounselling || $canClinicSales) {
            $pmtAggSub = DB::table('appointment_payments')
                ->selectRaw('master_appointment_id, SUM(amount) as pmt_sum, SUM(COALESCE(service_discount, 0) + COALESCE(product_discount, 0)) as disc_sum, COUNT(*) as pmt_cnt')
                ->groupBy('master_appointment_id');

            $sesAggSub = DB::table('appointment_sessions')
                ->selectRaw('master_appointment_id, SUM(COALESCE(payment_amount, 0)) as ses_paid_sum')
                ->groupBy('master_appointment_id');

            $masterRowsQuery = DB::table('master_appointments as ma')
                ->leftJoinSub($pmtAggSub, 'pmt', fn ($j) => $j->on('pmt.master_appointment_id', '=', 'ma.id'))
                ->leftJoinSub($sesAggSub, 'ses', fn ($j) => $j->on('ses.master_appointment_id', '=', 'ma.id'));

            if ($clinicId) {
                $masterRowsQuery->where('ma.clinic_id', $clinicId);
            }

            foreach ($masterRowsQuery->get([
                'ma.booking_type',
                'ma.appointment_date',
                'ma.appointment_fees',
                'pmt.pmt_sum',
                'pmt.disc_sum',
                'pmt.pmt_cnt',
                'ses.ses_paid_sum',
            ]) as $m) {
                $fee = (float) ($m->appointment_fees ?? 0);
                $paid = ((int) ($m->pmt_cnt ?? 0) > 0)
                    ? (float) ($m->pmt_sum ?? 0)
                    : (float) ($m->ses_paid_sum ?? 0);
                $disc = (float) ($m->disc_sum ?? 0);
                $bal = max(0.0, $fee - ($paid + $disc));
                $dateKey = $this->extractDateKey($m->appointment_date);
                $isToday = $dateKey === $todayStr;

                $totalAppointmentBooked += $fee;
                if ($isToday) {
                    $todayAppointmentBooked += $fee;
                }
                if ($dateKey) {
                    $bookedByDate[$dateKey] = ($bookedByDate[$dateKey] ?? 0.0) + $fee;
                }

                if ($m->booking_type === 'counselling') {
                    if (! $isStaffUser || $canCounselling || $canClinicSales) {
                        $counsellingCount++;
                        if ($isToday) {
                            $todayCounsellingCount++;
                        }
                        $totalCounsellingBooked += $fee;
                        $counsellingReceived += $paid;
                        $counsellingBalance += $bal;
                    }
                } else {
                    if (! $isStaffUser || $canPackages || $canClinicSales) {
                        $packagesCount++;
                        if ($isToday) {
                            $todayPackagesCount++;
                        }
                        $totalPackagesBooked += $fee;
                        $packagesReceived += $paid;
                        $packagesBalance += $bal;
                    }
                }
            }
        }

        if (! $isStaffUser || $canRetail || $canClinicSales) {
            $pspAggSub = DB::table('product_sale_payments')
                ->selectRaw('product_sale_id, SUM(amount) as psp_sum, COUNT(*) as psp_cnt')
                ->groupBy('product_sale_id');

            $saleRowsQuery = DB::table('product_sales as ps')
                ->whereNull('ps.deleted_at')
                ->leftJoinSub($pspAggSub, 'psp', fn ($j) => $j->on('psp.product_sale_id', '=', 'ps.id'));
            if ($clinicId) {
                $saleRowsQuery->where('ps.clinic_id', $clinicId);
            }

            foreach ($saleRowsQuery->get(['ps.sale_date', 'ps.total_amount', 'ps.paid_amount', 'psp.psp_sum', 'psp.psp_cnt']) as $sale) {
                $saleTotal = (float) ($sale->total_amount ?? 0);
                $salePaid = ((int) ($sale->psp_cnt ?? 0) > 0)
                    ? (float) ($sale->psp_sum ?? 0)
                    : (float) ($sale->paid_amount ?? 0);
                $saleBal = max(0.0, round($saleTotal - $salePaid, 2));
                $saleDateKey = $this->extractDateKey($sale->sale_date);
                $isSaleToday = $saleDateKey === $todayStr;

                $retailSalesCount++;
                if ($isSaleToday) {
                    $todayRetailSalesCount++;
                    $todayRetailSales += $saleTotal;
                }
                if ($saleDateKey) {
                    $bookedByDate[$saleDateKey] = ($bookedByDate[$saleDateKey] ?? 0.0) + $saleTotal;
                }
                $totalRetailSales += $saleTotal;
                $retailReceived += $salePaid;
                $retailBalance += $saleBal;
            }
        }

        if (! $isStaffUser || $canClinicSales) {
            $clinicTodayRevenue = round($todayAppointmentBooked + $todayRetailSales, 2);
            $clinicTotalRevenue = round($totalAppointmentBooked + $totalRetailSales, 2);
            $collections = $this->computeClinicCollections($clinicId, $todayStr);
            $clinicPatientPaid = $collections['total'];
            $clinicTodayPatientPaid = $collections['today'];
            $clinicPaymentModes = $collections['modes'];
            $collectionsByDate = $collections['by_date'];

            if (! $isStaffUser) {
                $todayRevenue = $clinicTodayRevenue;
                $totalRevenue = $clinicTotalRevenue;
                $totalPatientPaid = $clinicPatientPaid;
                $todayPatientPaid = $clinicTodayPatientPaid;
                $paymentModes = $clinicPaymentModes;
                $totalDiscount = $collections['appointment_discount'];
            } else {
                $clinicRevenueChart = $this->buildRevenueTrends(null, $clinicId, [
                    'booked_by_date' => $bookedByDate,
                    'collections_by_date' => $collectionsByDate,
                    'partner_by_date' => [],
                    'staff_sp_by_date' => [],
                ]);
            }
        }

        if ($isStaffUser && $canStaffBiz) {
            $clinicBizQuery = DB::table('appointment_sessions as s')
                ->join('master_appointments as ma', 'ma.id', '=', 's.master_appointment_id')
                ->leftJoin('master_appointment_services as mas', 'mas.id', '=', 's.master_appointment_service_id')
                ->leftJoin('services as srv', 'srv.id', '=', 's.service_id')
                ->where('s.status', AppointmentSession::STATUS_COMPLETED);
            if ($clinicId) {
                $clinicBizQuery->where('ma.clinic_id', $clinicId);
            }
            $clinicBizQuery->where(function ($q) {
                $q->whereNotNull('s.executed_by_staff_id')
                    ->orWhereNotNull('s.staff_id')
                    ->orWhereNotNull('ma.sales_partners');
            });
            foreach ($clinicBizQuery->get([
                's.consultation_fee',
                's.session_date',
                's.updated_at',
                'mas.slots as mas_slots',
                'mas.service_fee as mas_fee',
                'mas.per_slot_fee as mas_per_slot',
                'srv.price as srv_price',
                'srv.slots as srv_slots',
                'srv.per_slot_price as srv_per_slot',
            ]) as $cs) {
                $slotVol = 0.0;
                if ($cs->consultation_fee !== null && (float) $cs->consultation_fee > 0) {
                    $slotVol = round((float) $cs->consultation_fee, 2);
                } elseif ($cs->mas_per_slot !== null && (float) $cs->mas_per_slot > 0) {
                    $slotVol = round((float) $cs->mas_per_slot, 2);
                } elseif ((float) ($cs->mas_fee ?? 0) > 0) {
                    $slotVol = round((float) $cs->mas_fee / max(1, (int) ($cs->mas_slots ?? 1)), 2);
                } elseif ($cs->srv_per_slot !== null && (float) $cs->srv_per_slot > 0) {
                    $slotVol = round((float) $cs->srv_per_slot, 2);
                } elseif ((float) ($cs->srv_price ?? 0) > 0) {
                    $slotVol = round((float) $cs->srv_price / max(1, (int) ($cs->srv_slots ?? 1)), 2);
                }
                $perSlot = $cs->mas_per_slot !== null ? (float) $cs->mas_per_slot : ($cs->srv_per_slot !== null ? (float) $cs->srv_per_slot : 0.0);
                $slotsInSession = ($perSlot > 0 && (float) ($cs->consultation_fee ?? 0) > $perSlot)
                    ? max(1, (int) round((float) $cs->consultation_fee / $perSlot))
                    : 1;
                $clinicStaffBusinessVolume += $slotVol;
                $clinicCompletedStaffSlotsCount += $slotsInSession;
                if ($this->extractDateKey($cs->session_date ?: $cs->updated_at) === $todayStr) {
                    $clinicTodayStaffBusinessVolume += $slotVol;
                }
            }
            $clinicStaffBusinessVolume = round($clinicStaffBusinessVolume, 2);
            $clinicTodayStaffBusinessVolume = round($clinicTodayStaffBusinessVolume, 2);
        }

        if (! $isStaffUser) {
            // Total Staff Commissions Earned across Sessions, AppointmentPayments, and Retail ProductSales
            $sessionTotalComm = (float) (clone $sessionsQuery)
                ->where('status', '!=', AppointmentSession::STATUS_CANCELLED)
                ->sum('staff_commission');
            $sessionTodayComm = (float) (clone $sessionsQuery)
                ->whereDate('session_date', $todayStr)
                ->where('status', AppointmentSession::STATUS_COMPLETED)
                ->sum('staff_commission');

            $partnerComm = $this->collectPartnerStaffCommissionStats(null, $clinicId, $todayStr);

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

        // Clinic-wide appointment details counts when Staff has appointment-list permission
        $clinicTotalSessions = $totalSessions;
        $clinicTodaySessions = $todaySessionsCount;
        $clinicFutureUpcomingSessions = $futureUpcomingSessionsCount;
        $clinicCompletedSessions = $completedSessions;
        if ($isStaffUser && $canAppointmentsList) {
            $clinicSessionsBase = AppointmentSession::whereHas('masterAppointment', function ($mq) use ($clinicId) {
                if ($clinicId) {
                    $mq->where('clinic_id', $clinicId);
                }
            });
            $clinicTotalSessions = (clone $clinicSessionsBase)->count();
            $clinicTodaySessions = (clone $clinicSessionsBase)->whereDate('session_date', $todayStr)
                ->where('status', '!=', AppointmentSession::STATUS_CANCELLED)
                ->count();
            $clinicFutureUpcomingSessions = (clone $clinicSessionsBase)->whereDate('session_date', '>', $todayStr)
                ->where('status', '!=', AppointmentSession::STATUS_CANCELLED)
                ->count();
            $clinicCompletedSessions = (clone $clinicSessionsBase)->where('status', AppointmentSession::STATUS_COMPLETED)->count();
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

        // 4. Clinical Staff & Doctors on Duty Today (Shown for Admin or Staff with clinic_management.staff.view)
        if ($isStaffUser && ! $canClinicStaff) {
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

            $dutyRatings = Staff::computeRatingsMap($doctorsOnDuty->pluck('id')->all());
            $doctorsOnDuty->transform(function ($doc) use ($dutyRatings) {
                $r = $dutyRatings[(int) $doc->id] ?? ['avg_rating' => 0.0, 'rating_count' => 0];
                $doc->setAttribute('avg_rating', $r['avg_rating']);
                $doc->setAttribute('rating_count', $r['rating_count']);

                return $doc;
            });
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
        $revenueDataByPeriod = $this->buildRevenueTrends(
            $isStaffUser ? $adminId : null,
            $isStaffUser ? null : $clinicId,
            [
                'booked_by_date' => $bookedByDate,
                'collections_by_date' => $collectionsByDate,
                'partner_by_date' => $partnerByDate,
                'staff_sp_by_date' => $staffSpVolumeByDate,
            ]
        );

        // 7. Recent Patient Registrations (Shown for Admin or Staff with patients permission)
        $recentPatients = collect();
        if ($canPatients) {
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

        $clinicScheduleSessions = collect();
        if ($isStaffUser && $canAppointmentsList) {
            $clinicScheduleBase = AppointmentSession::with([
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
            $cPrimary = $applyScheduleOrder(clone $clinicScheduleBase)->take(8)->get();
            $cInProg = $applyScheduleOrder((clone $clinicScheduleBase)->where('status', AppointmentSession::STATUS_IN_PROGRESS))->take(8)->get();
            $cPending = $applyScheduleOrder((clone $clinicScheduleBase)->where('status', AppointmentSession::STATUS_PENDING))->take(8)->get();
            $cCompleted = (clone $clinicScheduleBase)
                ->where('status', AppointmentSession::STATUS_COMPLETED)
                ->orderByDesc('session_date')
                ->orderByDesc('id')
                ->take(8)
                ->get();
            $cMerged = $cPrimary->concat($cInProg)->concat($cPending)->concat($cCompleted)->unique('id')->values();
            $clinicScheduleSessions = $this->mapScheduleSessions($cMerged, null, $todayStr);
        }

        // Gate Inventory/Retail counts for Staff who lack those permissions
        if ($isStaffUser && ! $canInventory) {
            $lowStockCount = 0;
            $lowStockProducts = collect();
            $totalInventoryProducts = 0;
            $outOfStockInventoryCount = 0;
        }
        if ($isStaffUser && ! $canRetail) {
            $sellingLowStockCount = 0;
            $sellingLowStockProducts = collect();
            $totalSellingProducts = 0;
        }

        return response()->json([
            'permissions' => $staffPermissions,
            'stats' => [
                'clinic_total_sessions' => $clinicTotalSessions,
                'clinic_today_sessions' => $clinicTodaySessions,
                'clinic_future_upcoming_sessions' => $clinicFutureUpcomingSessions,
                'clinic_completed_sessions' => $clinicCompletedSessions,
                'clinic_today_revenue' => $clinicTodayRevenue,
                'clinic_total_revenue' => $clinicTotalRevenue,
                'clinic_patient_paid' => $clinicPatientPaid,
                'clinic_today_patient_paid' => $clinicTodayPatientPaid,
                'clinic_staff_business_volume' => $clinicStaffBusinessVolume,
                'clinic_today_staff_business_volume' => $clinicTodayStaffBusinessVolume,
                'clinic_completed_staff_slots_count' => $clinicCompletedStaffSlotsCount,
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
                'avg_rating' => ($isStaffUser && $adminId)
                    ? (Staff::computeRatingsMap([(int) $adminId])[(int) $adminId]['avg_rating'] ?? 0.0)
                    : 0.0,
                'rating_count' => ($isStaffUser && $adminId)
                    ? (Staff::computeRatingsMap([(int) $adminId])[(int) $adminId]['rating_count'] ?? 0)
                    : 0,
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
            'clinic_payment_modes' => $clinicPaymentModes,
            'revenue_chart' => $revenueDataByPeriod,
            'clinic_revenue_chart' => $clinicRevenueChart,
            'doctors_on_duty' => $doctorsOnDuty,
            'top_services' => $topServices,
            'low_stock_products' => $lowStockProducts,
            'selling_low_stock_products' => $sellingLowStockProducts,
            'recent_patients' => $recentPatients,
            'recent_activity' => $recentActivity,
            'schedule_sessions' => $scheduleSessions,
            'clinic_schedule_sessions' => $clinicScheduleSessions,
        ]);
    }

    /**
     * Sum daily map values inside an inclusive YYYY-MM-DD date window.
     *
     * @param  array<string, float>  $map
     */
    protected function sumDateBucketWindow(array $map, string $start, string $end): float
    {
        $sum = 0.0;
        foreach ($map as $dateKey => $val) {
            if ($dateKey >= $start && $dateKey <= $end) {
                $sum += $val;
            }
        }

        return $sum;
    }

    /**
     * Compute real dynamic monthly, weekly, and quarterly trends for the interactive chart.
     *
     * @param  array<string, array<string, float>>  $precomputed
     */
    protected function buildRevenueTrends(?int $staffId = null, ?int $clinicId = null, array $precomputed = []): array
    {
        $now = Carbon::now();
        $todayStr = Carbon::today()->toDateString();

        if ($staffId) {
            $sessionCommByDate = DB::table('appointment_sessions')
                ->where(function ($q) use ($staffId) {
                    $q->where('executed_by_staff_id', $staffId)
                        ->orWhere(function ($sq) use ($staffId) {
                            $sq->where('staff_id', $staffId)
                                ->whereNull('executed_by_staff_id');
                        });
                })
                ->where('status', AppointmentSession::STATUS_COMPLETED)
                ->whereNotNull('session_date')
                ->selectRaw('DATE(session_date) as d, COALESCE(SUM(staff_commission), 0) as comm_sum')
                ->groupBy('d')
                ->pluck('comm_sum', 'd')
                ->map(fn ($v) => (float) $v)
                ->all();

            $sessionColByDate = DB::table('appointment_sessions')
                ->where(function ($q) use ($staffId) {
                    $q->where('executed_by_staff_id', $staffId)
                        ->orWhere(function ($sq) use ($staffId) {
                            $sq->where('staff_id', $staffId)
                                ->whereNull('executed_by_staff_id');
                        });
                })
                ->whereNotNull('payment_amount')
                ->whereNotNull('session_date')
                ->selectRaw('DATE(session_date) as d, COALESCE(SUM(payment_amount), 0) as col_sum')
                ->groupBy('d')
                ->pluck('col_sum', 'd')
                ->map(fn ($v) => (float) $v)
                ->all();

            $partnerByDate = $precomputed['partner_by_date']
                ?? $this->collectPartnerStaffCommissionStats($staffId, null, $todayStr)['by_date'];
            $spByDate = $precomputed['staff_sp_by_date'] ?? [];

            $computeWindow = function (string $start, string $end) use ($sessionCommByDate, $sessionColByDate, $partnerByDate, $spByDate): array {
                $revenue = round(
                    $this->sumDateBucketWindow($sessionCommByDate, $start, $end)
                    + $this->sumDateBucketWindow($partnerByDate, $start, $end)
                    + $this->sumDateBucketWindow($spByDate, $start, $end),
                    2
                );
                $collections = round($this->sumDateBucketWindow($sessionColByDate, $start, $end), 2);
                $val = $revenue > 0 ? $revenue : $collections;

                return [$val, $revenue, $collections];
            };
        } else {
            $bookedByDate = $precomputed['booked_by_date'] ?? [];
            $collectionsByDate = $precomputed['collections_by_date']
                ?? $this->computeClinicCollections($clinicId, $todayStr)['by_date'];

            $computeWindow = function (string $start, string $end) use ($bookedByDate, $collectionsByDate): array {
                $revenue = round($this->sumDateBucketWindow($bookedByDate, $start, $end), 2);
                $collections = round($this->sumDateBucketWindow($collectionsByDate, $start, $end), 2);
                $val = $revenue > 0 ? $revenue : $collections;

                return [$val, $revenue, $collections];
            };
        }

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
