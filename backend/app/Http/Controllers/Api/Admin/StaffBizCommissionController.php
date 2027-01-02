<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Models\AppointmentPayment;
use App\Models\AppointmentSession;
use App\Models\Clinic;
use App\Models\MasterAppointment;
use App\Models\Payout;
use App\Models\ProductSale;
use App\Models\Refund;
use App\Models\Staff;
use App\Models\StaffCommission;
use App\Support\StaffScope;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\DB;

class StaffBizCommissionController extends Controller
{
    private function resolveSessionSlotCount(AppointmentSession $ses): int
    {
        $perSlot = $ses->packageService?->per_slot_fee !== null
            ? (float) $ses->packageService->per_slot_fee
            : ($ses->service?->per_slot_price !== null
                ? (float) $ses->service->per_slot_price
                : 0.0);

        if ($perSlot > 0 && (float) ($ses->consultation_fee ?? 0) > $perSlot) {
            return max(1, (int) round((float) $ses->consultation_fee / $perSlot));
        }

        return 1;
    }

    /**
     * Resolve per-staff package biz volume & commission shares from a flat payment row (no Eloquent hydration).
     *
     * @param  array<int, int>  $onlyStaffIds
     * @param  array<int, array<int, array<string, mixed>>>  $masterPartnersCache
     * @return array<int, array{biz_volume: float, commission: float, percentage: float|null}>
     */
    private function resolvePaymentStaffServiceSharesFromRow(
        object $pmt,
        array $onlyStaffIds = [],
        array &$masterPartnersCache = []
    ): array {
        $serviceCash = (float) ($pmt->service_amount > 0
            ? $pmt->service_amount
            : ($pmt->product_amount > 0 ? 0.0 : ($pmt->amount ?? 0.0)));

        $shares = [];
        $rawComm = $pmt->sales_partner_commissions ?? null;
        $commEntries = is_string($rawComm) ? json_decode($rawComm, true) : $rawComm;

        if (is_array($commEntries) && ! empty($commEntries)) {
            foreach ($commEntries as $sp) {
                if (($sp['partner_type'] ?? null) !== 'staff' || ! empty($sp['no_commission']) || empty($sp['partner_id'])) {
                    continue;
                }
                $sid = (int) $sp['partner_id'];
                if (! empty($onlyStaffIds) && ! in_array($sid, $onlyStaffIds, true)) {
                    continue;
                }
                $pct = (float) ($sp['service_percentage'] ?? $sp['percentage'] ?? 0);
                $commAmt = array_key_exists('service_commission_amount', $sp)
                    ? (float) $sp['service_commission_amount']
                    : (float) ($sp['commission_amount'] ?? 0);
                $bizVol = $commAmt > 0
                    ? round($commAmt, 2)
                    : ($pct > 0 && $serviceCash > 0 ? round(($serviceCash * $pct) / 100, 2) : 0.0);

                if ($bizVol <= 0 && $pct <= 0) {
                    continue;
                }

                if (! isset($shares[$sid])) {
                    $shares[$sid] = ['biz_volume' => 0.0, 'commission' => 0.0, 'percentage' => $pct];
                }
                $shares[$sid]['biz_volume'] = round($shares[$sid]['biz_volume'] + $bizVol, 2);
                $shares[$sid]['commission'] = round($shares[$sid]['commission'] + ($commAmt > 0 ? $commAmt : $bizVol), 2);
            }

            return $shares;
        }

        // Legacy fallback when payment has no embedded snapshot: derive from master package-level sales_partners
        $mid = (int) ($pmt->master_appointment_id ?? 0);
        if (! array_key_exists($mid, $masterPartnersCache)) {
            $rawMp = $pmt->master_sales_partners ?? null;
            $decodedMp = is_string($rawMp) ? json_decode($rawMp, true) : $rawMp;
            $masterPartnersCache[$mid] = is_array($decodedMp) ? $decodedMp : [];
        }
        $masterPartners = $masterPartnersCache[$mid];

        if ($serviceCash > 0 && ! empty($masterPartners)) {
            $pkgPartners = array_values(array_filter(
                $masterPartners,
                fn ($sp) => ($sp['session_id'] ?? null) === null
            ));
            $effective = ! empty($pkgPartners) ? $pkgPartners : $masterPartners;

            foreach ($effective as $sp) {
                if (($sp['partner_type'] ?? null) !== 'staff' || ! empty($sp['no_commission']) || empty($sp['partner_id'])) {
                    continue;
                }
                $sid = (int) $sp['partner_id'];
                if (! empty($onlyStaffIds) && ! in_array($sid, $onlyStaffIds, true)) {
                    continue;
                }
                $pct = (float) ($sp['service_percentage'] ?? $sp['percentage'] ?? 0);
                $bizVol = $pct > 0 ? round(($serviceCash * $pct) / 100, 2) : 0.0;
                if ($bizVol <= 0) {
                    continue;
                }
                if (! isset($shares[$sid])) {
                    $shares[$sid] = ['biz_volume' => 0.0, 'commission' => 0.0, 'percentage' => $pct];
                }
                $shares[$sid]['biz_volume'] = round($shares[$sid]['biz_volume'] + $bizVol, 2);
                $shares[$sid]['commission'] = round($shares[$sid]['commission'] + $bizVol, 2);
            }
        }

        return $shares;
    }

    /**
     * Resolve one staff member's retail product biz volume share from a commission entry.
     */
    private function resolveProductSaleStaffShare(array $sp, float $realizedPaid): float
    {
        if (($sp['partner_type'] ?? null) !== 'staff' || ! empty($sp['no_commission']) || empty($sp['partner_id'])) {
            return 0.0;
        }

        $pct = (float) ($sp['product_percentage'] ?? $sp['percentage'] ?? 0);
        $explicitAmt = (float) ($sp['biz_volume'] ?? $sp['product_commission_amount'] ?? $sp['commission_amount'] ?? 0);

        if ($explicitAmt > 0) {
            return round($explicitAmt, 2);
        }

        if ($pct > 0 && $realizedPaid > 0) {
            return round(($realizedPaid * $pct) / 100, 2);
        }

        return 0.0;
    }

    /**
     * Resolve per-staff package biz volume & commission shares for a single collected payment.
     * Uses collected service cash × staff package percentage (frozen at 1st payment).
     *
     * @param  array<int, int>  $onlyStaffIds
     * @return array<int, array{biz_volume: float, commission: float, percentage: float|null}>
     */
    private function resolvePaymentStaffServiceShares(AppointmentPayment $pmt, array $onlyStaffIds = []): array
    {
        $row = (object) [
            'master_appointment_id' => $pmt->master_appointment_id,
            'service_amount' => $pmt->service_amount,
            'product_amount' => $pmt->product_amount,
            'amount' => $pmt->amount,
            'sales_partner_commissions' => $pmt->sales_partner_commissions,
            'master_sales_partners' => $pmt->masterAppointment?->sales_partners,
        ];
        $cache = [];

        return $this->resolvePaymentStaffServiceSharesFromRow($row, $onlyStaffIds, $cache);
    }

    private function resolveMasterPackageTitle(?MasterAppointment $master): string
    {
        if (! $master) {
            return 'Package Services';
        }
        if ($master->booking_type === 'counselling') {
            return $master->sessions?->first()?->treatment_details ?: 'Counselling Consultation';
        }
        $pkgNames = collect($master->packageServices ?? [])
            ->map(fn ($ps) => $ps->service?->name)
            ->filter()
            ->unique()
            ->values();
        if ($pkgNames->isNotEmpty()) {
            return $pkgNames->implode(', ');
        }
        $sesNames = collect($master->sessions ?? [])
            ->map(fn ($s) => $s->service?->name ?: $s->treatment_details)
            ->filter()
            ->unique()
            ->values();
        if ($sesNames->isNotEmpty()) {
            return $sesNames->implode(', ');
        }

        return 'Package Services';
    }

    /**
     * Resolve per-staff biz volume shares for a completed session.
     * Kept for legacy completed-session compatibility.
     *
     * @return array<int, array{biz_volume: float, percentage: float|null}>
     */
    private function resolveSessionStaffShares(AppointmentSession $ses): array
    {
        $slotVol = $ses->resolveSlotBusinessVolume();
        $partners = is_array($ses->masterAppointment?->sales_partners)
            ? $ses->masterAppointment->sales_partners
            : [];

        $sessionPartners = array_values(array_filter(
            $partners,
            fn ($sp) => (int) ($sp['session_id'] ?? 0) === (int) $ses->id
        ));

        $effectivePartners = ! empty($sessionPartners)
            ? $sessionPartners
            : array_values(array_filter($partners, fn ($sp) => ($sp['session_id'] ?? null) === null));

        if (! empty($effectivePartners)) {
            $shares = [];
            foreach ($effectivePartners as $sp) {
                if (($sp['partner_type'] ?? 'staff') !== 'staff' || empty($sp['partner_id'])) {
                    continue;
                }
                $pid = (int) $sp['partner_id'];
                $pct = (float) ($sp['service_percentage'] ?? $sp['percentage'] ?? 0);
                $share = round(($slotVol * $pct) / 100, 2);
                if (! isset($shares[$pid])) {
                    $shares[$pid] = ['biz_volume' => 0.0, 'percentage' => $pct];
                }
                $shares[$pid]['biz_volume'] = round($shares[$pid]['biz_volume'] + $share, 2);
            }

            return $shares;
        }

        $fallbackSid = (int) ($ses->executed_by_staff_id ?: $ses->staff_id);
        if ($fallbackSid > 0) {
            return [
                $fallbackSid => ['biz_volume' => $slotVol, 'percentage' => null],
            ];
        }

        return [];
    }

    /**
     * Resolve optional date window from request preset / from_date / to_date.
     *
     * @return array{0: string|null, 1: string|null}
     */
    private function resolveDateRange(Request $request): array
    {
        $today = Carbon::today();
        $preset = $request->input('preset', 'all_time');

        if ($preset === 'today') {
            $todayStr = $today->toDateString();

            return [$todayStr, $todayStr];
        }

        if ($preset === 'this_month') {
            return [$today->copy()->startOfMonth()->toDateString(), $today->copy()->endOfMonth()->toDateString()];
        }

        if ($preset === 'last_30_days') {
            return [$today->copy()->subDays(30)->toDateString(), $today->toDateString()];
        }

        $fromDate = $request->input('from_date') ?: null;
        $toDate = $request->input('to_date') ?: null;
        if ($preset === 'custom' || $fromDate || $toDate) {
            return [$fromDate, $toDate];
        }

        return [null, null];
    }

    /**
     * Determine whether an effective YYYY-MM-DD date falls inside an optional range.
     */
    private function isWithinDateRange(?string $dateStr, ?string $startDate, ?string $endDate): bool
    {
        if (! $startDate && ! $endDate) {
            return true;
        }
        if (! $dateStr) {
            return false;
        }
        if ($startDate && $dateStr < $startDate) {
            return false;
        }
        if ($endDate && $dateStr > $endDate) {
            return false;
        }

        return true;
    }

    /**
     * Aggregate completed business volume, commissions, and payouts per staff ID.
     *
     * @param  array<int, int>  $staffIds
     * @param  array<int, bool>  $uniquePaidPackagesOut
     * @return array<int, array<string, float|int>>
     */
    private function computeStaffMetricsMap(
        array $staffIds,
        ?int $clinicId,
        ?string $startDate,
        ?string $endDate,
        array &$uniquePaidPackagesOut = [],
        array &$uniqueRetailBillsOut = []
    ): array {
        $metrics = [];
        $paidPackagesByStaff = [];
        $todayPackagesByStaff = [];
        foreach ($staffIds as $sid) {
            $metrics[$sid] = [
                'completed_slots_count' => 0,
                'paid_packages_count' => 0,
                'today_completed_slots_count' => 0,
                'pending_slots_count' => 0,
                'total_biz_volume' => 0.0,
                'today_biz_volume' => 0.0,
                'retail_product_volume' => 0.0,
                'today_retail_volume' => 0.0,
                'retail_sales_count' => 0,
                'execution_commission' => 0.0,
                'today_execution_commission' => 0.0,
                'execution_commission_count' => 0,
                'session_commission' => 0.0,
                'partner_commission' => 0.0,
                'total_commission' => 0.0,
                'paid_commission' => 0.0,
                'due_commission' => 0.0,
                'commission_percentage' => 0.0,
                'avg_rating' => 0.0,
                'rating_count' => 0,
            ];
            $paidPackagesByStaff[$sid] = [];
            $todayPackagesByStaff[$sid] = [];
        }

        if (empty($staffIds)) {
            return $metrics;
        }

        $todayStr = Carbon::today()->toDateString();

        // 1. Collected Package Payments (single flat DB::table pass — zero Eloquent hydration)
        $aptPayQuery = DB::table('appointment_payments as ap')
            ->join('master_appointments as ma', 'ma.id', '=', 'ap.master_appointment_id');

        if ($clinicId) {
            $aptPayQuery->where('ma.clinic_id', $clinicId);
        }

        $masterPartnersCache = [];
        foreach ($aptPayQuery->get([
            'ap.id',
            'ap.master_appointment_id',
            'ap.payment_date',
            'ap.service_amount',
            'ap.product_amount',
            'ap.amount',
            'ap.sales_partner_commissions',
            'ap.created_at',
            'ma.sales_partners as master_sales_partners',
        ]) as $pmt) {
            $rawDate = $pmt->payment_date ?: $pmt->created_at;
            $pmtDateStr = $rawDate ? substr((string) $rawDate, 0, 10) : null;
            if (! $this->isWithinDateRange($pmtDateStr, $startDate, $endDate)) {
                continue;
            }

            // Package service biz volume & commission per staff member
            $shares = $this->resolvePaymentStaffServiceSharesFromRow($pmt, $staffIds, $masterPartnersCache);
            if (! empty($shares)) {
                $uniquePaidPackagesOut[(int) $pmt->master_appointment_id] = true;
            }
            foreach ($shares as $sid => $shareInfo) {
                $metrics[$sid]['total_biz_volume'] += $shareInfo['biz_volume'];
                $metrics[$sid]['partner_commission'] += $shareInfo['commission'];
                $paidPackagesByStaff[$sid][(int) $pmt->master_appointment_id] = true;

                if ($pmtDateStr === $todayStr) {
                    $metrics[$sid]['today_biz_volume'] += $shareInfo['biz_volume'];
                    $todayPackagesByStaff[$sid][(int) $pmt->master_appointment_id] = true;
                }
            }

            // Track retail product volume attributed via appointment product billing
            $prodAmt = (float) ($pmt->product_amount ?? 0);
            if ($prodAmt > 0 && $pmt->sales_partner_commissions) {
                $commArr = is_string($pmt->sales_partner_commissions)
                    ? json_decode($pmt->sales_partner_commissions, true)
                    : $pmt->sales_partner_commissions;
                if (is_array($commArr)) {
                    $countedAptRetailStaff = [];
                    foreach ($commArr as $sp) {
                        if (($sp['partner_type'] ?? null) !== 'staff' || ! empty($sp['no_commission']) || empty($sp['partner_id'])) {
                            continue;
                        }
                        $sid = (int) $sp['partner_id'];
                        if (! isset($metrics[$sid]) || isset($countedAptRetailStaff[$sid])) {
                            continue;
                        }
                        $prodPct = (float) ($sp['product_percentage'] ?? 0);
                        $explicitProdComm = (float) ($sp['product_commission_amount'] ?? 0);
                        $prodShare = $explicitProdComm > 0
                            ? round($explicitProdComm, 2)
                            : ($prodPct > 0 ? round(($prodAmt * $prodPct) / 100, 2) : 0.0);
                        if ($prodShare > 0) {
                            $metrics[$sid]['retail_product_volume'] += $prodShare;
                            if ($pmtDateStr === $todayStr) {
                                $metrics[$sid]['today_retail_volume'] += $prodShare;
                            }
                            $metrics[$sid]['retail_sales_count']++;
                            $countedAptRetailStaff[$sid] = true;
                            $uniqueRetailBillsOut["apt-{$pmt->id}"] = true;
                        }
                    }
                }
            }
        }

        // Count unique paid packages & pending sessions per staff member
        foreach ($staffIds as $sid) {
            $metrics[$sid]['paid_packages_count'] = count($paidPackagesByStaff[$sid]);
            $metrics[$sid]['completed_slots_count'] = count($paidPackagesByStaff[$sid]);
            $metrics[$sid]['today_completed_slots_count'] = count($todayPackagesByStaff[$sid]);
        }

        $pendingQuery = DB::table('appointment_sessions as s')
            ->whereIn('s.status', [AppointmentSession::STATUS_PENDING, AppointmentSession::STATUS_IN_PROGRESS]);
        if ($clinicId) {
            $pendingQuery->join('master_appointments as ma', 'ma.id', '=', 's.master_appointment_id')
                ->where('ma.clinic_id', $clinicId);
        }
        foreach ($pendingQuery
            ->selectRaw('COALESCE(s.executed_by_staff_id, s.staff_id) as assigned_sid, COUNT(*) as cnt')
            ->groupByRaw('COALESCE(s.executed_by_staff_id, s.staff_id)')
            ->get() as $pses) {
            $assignedSid = (int) ($pses->assigned_sid ?? 0);
            if (isset($metrics[$assignedSid])) {
                $metrics[$assignedSid]['pending_slots_count'] = (int) $pses->cnt;
            }
        }

        // 2B. Retail Product Sales Volume per staff member from ProductSale bills
        $saleQuery = DB::table('product_sales')
            ->whereNull('deleted_at')
            ->whereNotNull('sales_partner_commissions');
        if ($clinicId) {
            $saleQuery->where('clinic_id', $clinicId);
        }
        if ($startDate) {
            $saleQuery->whereDate('sale_date', '>=', $startDate);
        }
        if ($endDate) {
            $saleQuery->whereDate('sale_date', '<=', $endDate);
        }

        foreach ($saleQuery->get(['id', 'sale_date', 'paid_amount', 'sales_partner_commissions']) as $ps) {
            $realizedSaleVol = (float) ($ps->paid_amount ?? 0);
            if ($realizedSaleVol <= 0) {
                continue;
            }
            $commArr = is_string($ps->sales_partner_commissions)
                ? json_decode($ps->sales_partner_commissions, true)
                : $ps->sales_partner_commissions;
            if (! is_array($commArr)) {
                continue;
            }
            $saleDateStr = $ps->sale_date ? substr((string) $ps->sale_date, 0, 10) : null;
            $countedStaff = [];
            foreach ($commArr as $sp) {
                $sid = (int) ($sp['partner_id'] ?? 0);
                if (! isset($metrics[$sid]) || isset($countedStaff[$sid])) {
                    continue;
                }
                $staffRetailShare = $this->resolveProductSaleStaffShare($sp, $realizedSaleVol);
                if ($staffRetailShare <= 0) {
                    continue;
                }
                $countedStaff[$sid] = true;
                $metrics[$sid]['retail_product_volume'] += $staffRetailShare;
                if ($saleDateStr === $todayStr) {
                    $metrics[$sid]['today_retail_volume'] += $staffRetailShare;
                }
                $metrics[$sid]['retail_sales_count']++;
                $uniqueRetailBillsOut["sale-{$ps->id}"] = true;
            }
        }

        // 2C. Execution Staff Commissions from separate staff_commissions table
        $execQuery = DB::table('staff_commissions as sc')
            ->leftJoin('appointment_sessions as s', 's.id', '=', 'sc.appointment_session_id')
            ->whereIn('sc.staff_id', $staffIds)
            ->where('sc.status', '!=', AppointmentSession::STATUS_CANCELLED);
        if ($clinicId) {
            $execQuery->where('sc.clinic_id', $clinicId);
        }

        foreach ($execQuery->get([
            'sc.staff_id',
            'sc.commission_amount',
            'sc.created_at',
            's.session_date',
        ]) as $ec) {
            $sid = (int) ($ec->staff_id ?? 0);
            if (! isset($metrics[$sid])) {
                continue;
            }
            $rawDate = $ec->session_date ?: $ec->created_at;
            $effDate = $rawDate ? substr((string) $rawDate, 0, 10) : null;
            if (! $this->isWithinDateRange($effDate, $startDate, $endDate)) {
                continue;
            }
            $amt = (float) ($ec->commission_amount ?? 0);
            $metrics[$sid]['execution_commission'] += $amt;
            $metrics[$sid]['execution_commission_count']++;
            if ($effDate === $todayStr) {
                $metrics[$sid]['today_execution_commission'] += $amt;
            }
        }

        // 3. Paid staff payouts
        $payoutQuery = Payout::where('payout_type', Payout::TYPE_STAFF)
            ->whereIn('staff_id', $staffIds)
            ->where(function ($q) {
                $q->where('paid_amount', '>', 0)
                    ->orWhere('status', Payout::STATUS_COMPLETED);
            });
        if ($startDate) {
            $payoutQuery->whereDate('payout_date', '>=', $startDate);
        }
        if ($endDate) {
            $payoutQuery->whereDate('payout_date', '<=', $endDate);
        }

        $paidMap = $payoutQuery
            ->select(
                'staff_id',
                DB::raw('SUM(CASE WHEN paid_amount > 0 THEN paid_amount ELSE amount END) as total_paid')
            )
            ->groupBy('staff_id')
            ->pluck('total_paid', 'staff_id');

        $ratingsMap = Staff::computeRatingsMap($staffIds, $startDate, $endDate, $clinicId);

        // Subtract any reversed staff biz volume from issued Refunds
        $refundRevQuery = DB::table('refunds')->whereNotNull('reversed_staff_biz');
        if ($clinicId) {
            $refundRevQuery->where('clinic_id', $clinicId);
        }
        if ($startDate) {
            $refundRevQuery->whereDate('refund_date', '>=', $startDate);
        }
        if ($endDate) {
            $refundRevQuery->whereDate('refund_date', '<=', $endDate);
        }
        $todayDateStr = Carbon::today()->toDateString();
        foreach ($refundRevQuery->get(['refund_type', 'refund_date', 'reversed_staff_biz']) as $rf) {
            $revList = is_string($rf->reversed_staff_biz)
                ? json_decode($rf->reversed_staff_biz, true)
                : $rf->reversed_staff_biz;
            if (! is_array($revList)) {
                continue;
            }
            $isTodayRf = $rf->refund_date && substr((string) $rf->refund_date, 0, 10) === $todayDateStr;
            foreach ($revList as $rev) {
                $sid = (int) ($rev['staff_id'] ?? 0);
                $amt = (float) ($rev['reversed_amount'] ?? 0);
                if (! $sid || $amt <= 0 || ! isset($metrics[$sid])) {
                    continue;
                }
                if ($rf->refund_type === 'retail_product') {
                    $metrics[$sid]['retail_product_volume'] = max(0.0, $metrics[$sid]['retail_product_volume'] - $amt);
                    if ($isTodayRf) {
                        $metrics[$sid]['today_retail_volume'] = max(0.0, $metrics[$sid]['today_retail_volume'] - $amt);
                    }
                } else {
                    $metrics[$sid]['total_biz_volume'] = max(0.0, $metrics[$sid]['total_biz_volume'] - $amt);
                    if ($isTodayRf) {
                        $metrics[$sid]['today_biz_volume'] = max(0.0, $metrics[$sid]['today_biz_volume'] - $amt);
                    }
                }
            }
        }

        foreach ($metrics as $sid => $row) {
            $bizVol = round((float) $row['total_biz_volume'], 2);
            $todayBiz = round((float) $row['today_biz_volume'], 2);
            $sessComm = round((float) $row['session_commission'], 2);
            $partComm = round((float) $row['partner_commission'], 2);
            $totalComm = round($sessComm + $partComm, 2);
            $paidComm = round((float) ($paidMap[$sid] ?? 0), 2);
            $dueComm = max(0.0, round($totalComm - $paidComm, 2));
            $ratingInfo = $ratingsMap[(int) $sid] ?? ['avg_rating' => 0.0, 'rating_count' => 0];

            $metrics[$sid]['total_biz_volume'] = $bizVol;
            $metrics[$sid]['today_biz_volume'] = $todayBiz;
            $metrics[$sid]['retail_product_volume'] = round((float) $row['retail_product_volume'], 2);
            $metrics[$sid]['today_retail_volume'] = round((float) $row['today_retail_volume'], 2);
            $metrics[$sid]['execution_commission'] = round((float) $row['execution_commission'], 2);
            $metrics[$sid]['today_execution_commission'] = round((float) $row['today_execution_commission'], 2);
            $metrics[$sid]['session_commission'] = $sessComm;
            $metrics[$sid]['partner_commission'] = $partComm;
            $metrics[$sid]['total_commission'] = $totalComm;
            $metrics[$sid]['paid_commission'] = $paidComm;
            $metrics[$sid]['due_commission'] = $dueComm;
            $metrics[$sid]['commission_percentage'] = $bizVol > 0 ? round(($totalComm / $bizVol) * 100, 2) : 0.0;
            $metrics[$sid]['avg_rating'] = $ratingInfo['avg_rating'];
            $metrics[$sid]['rating_count'] = $ratingInfo['rating_count'];
        }

        return $metrics;
    }

    /**
     * List clinic staff with business volume, total commission, paid commission, and due commission.
     */
    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        $clinicId = ! empty($user?->clinic_id) ? (int) $user->clinic_id : null;
        if (! $clinicId && ($reqClinicId = $request->input('clinic_id'))) {
            if ($reqClinicId !== '' && $reqClinicId !== 'all') {
                $clinicId = (int) $reqClinicId;
            }
        }
        [$startDate, $endDate] = $this->resolveDateRange($request);

        $staffQuery = Staff::with('clinic:id,clinic_code,name,branch_name,location');
        if ($clinicId) {
            $staffQuery->where('clinic_id', $clinicId);
        }
        if ($staffScopeId = StaffScope::staffIdFor($user)) {
            $staffQuery->where('id', $staffScopeId);
        }

        if ($search = trim((string) $request->input('search', ''))) {
            $staffQuery->where(function ($q) use ($search) {
                $q->where('staff_code', 'like', "%{$search}%")
                    ->orWhere('name', 'like', "%{$search}%")
                    ->orWhere('email', 'like', "%{$search}%")
                    ->orWhere('mobile', 'like', "%{$search}%")
                    ->orWhere('department', 'like', "%{$search}%");
            });
        }

        if ($department = $request->input('department')) {
            if ($department !== '' && $department !== 'all') {
                $staffQuery->where('department', $department);
            }
        }

        if ($status = $request->input('status')) {
            if ($status !== '' && $status !== 'all') {
                $staffQuery->where('status', $status);
            }
        }

        $allMatchingStaff = $staffQuery->orderBy('name', 'asc')->get([
            'id',
            'clinic_id',
            'staff_code',
            'name',
            'email',
            'mobile',
            'department',
            'designation',
            'employment_type',
            'joining_date',
            'profile_photo',
            'status',
            'is_active',
        ]);

        $staffIds = $allMatchingStaff->pluck('id')->map(fn ($id) => (int) $id)->all();
        $uniquePaidPackages = [];
        $uniqueRetailBills = [];
        $metricsMap = $this->computeStaffMetricsMap($staffIds, $clinicId, $startDate, $endDate, $uniquePaidPackages, $uniqueRetailBills);

        $enriched = $allMatchingStaff->map(function (Staff $staff) use ($metricsMap) {
            $m = $metricsMap[$staff->id] ?? [];

            return array_merge($staff->toArray(), [
                'completed_slots_count' => (int) ($m['completed_slots_count'] ?? 0),
                'paid_packages_count' => (int) ($m['paid_packages_count'] ?? 0),
                'today_completed_slots_count' => (int) ($m['today_completed_slots_count'] ?? 0),
                'pending_slots_count' => (int) ($m['pending_slots_count'] ?? 0),
                'total_biz_volume' => (float) ($m['total_biz_volume'] ?? 0),
                'today_biz_volume' => (float) ($m['today_biz_volume'] ?? 0),
                'retail_product_volume' => (float) ($m['retail_product_volume'] ?? 0),
                'today_retail_volume' => (float) ($m['today_retail_volume'] ?? 0),
                'retail_sales_count' => (int) ($m['retail_sales_count'] ?? 0),
                'execution_commission' => (float) ($m['execution_commission'] ?? 0),
                'today_execution_commission' => (float) ($m['today_execution_commission'] ?? 0),
                'execution_commission_count' => (int) ($m['execution_commission_count'] ?? 0),
                'session_commission' => (float) ($m['session_commission'] ?? 0),
                'partner_commission' => (float) ($m['partner_commission'] ?? 0),
                'total_commission' => (float) ($m['total_commission'] ?? 0),
                'paid_commission' => (float) ($m['paid_commission'] ?? 0),
                'due_commission' => (float) ($m['due_commission'] ?? 0),
                'commission_percentage' => (float) ($m['commission_percentage'] ?? 0),
                'avg_rating' => (float) ($m['avg_rating'] ?? 0),
                'rating_count' => (int) ($m['rating_count'] ?? 0),
            ]);
        });

        // Optional Rating Filter
        $ratingFilter = strtolower(trim((string) $request->input('rating_filter', 'all')));
        if ($ratingFilter !== '' && $ratingFilter !== 'all') {
            $enriched = $enriched->filter(function (array $row) use ($ratingFilter) {
                return Staff::matchesRatingFilter(
                    (float) ($row['avg_rating'] ?? 0),
                    (int) ($row['rating_count'] ?? 0),
                    $ratingFilter
                );
            })->values();
        }

        // Sort cleanly (default highest biz volume first, then name)
        $sortBy = $request->input('sort_by', 'total_biz_volume');
        $sortDir = strtolower((string) $request->input('sort_direction', 'desc')) === 'asc' ? 'asc' : 'desc';
        if ($sortBy === 'avg_rating') {
            $enriched = $sortDir === 'asc'
                ? $enriched->sortBy(fn (array $r) => sprintf('%06.2f-%06d', (float) $r['avg_rating'], (int) $r['rating_count']))->values()
                : $enriched->sortByDesc(fn (array $r) => sprintf('%06.2f-%06d', (float) $r['avg_rating'], (int) $r['rating_count']))->values();
        } elseif (in_array($sortBy, ['total_biz_volume', 'execution_commission', 'retail_product_volume', 'today_biz_volume', 'total_commission', 'due_commission', 'completed_slots_count', 'name'], true)) {
            $enriched = $sortDir === 'asc'
                ? $enriched->sortBy($sortBy)->values()
                : $enriched->sortByDesc($sortBy)->values();
        }

        $uniqueCompletedSlots = count($uniquePaidPackages);
        $clinicRetailVolume = round((float) $enriched->sum('retail_product_volume'), 2);
        $todayClinicRetailVolume = round((float) $enriched->sum('today_retail_volume'), 2);
        $clinicRetailSalesCount = count($uniqueRetailBills);

        $summary = [
            'total_staff' => $enriched->count(),
            'active_staff' => $enriched->filter(fn ($r) => ($r['status'] ?? '') === Staff::STATUS_ACTIVE || ! empty($r['is_active']))->count(),
            'total_completed_slots' => $uniqueCompletedSlots,
            'total_paid_packages' => $uniqueCompletedSlots,
            'total_biz_volume' => round((float) $enriched->sum('total_biz_volume'), 2),
            'today_biz_volume' => round((float) $enriched->sum('today_biz_volume'), 2),
            'total_retail_volume' => round($clinicRetailVolume, 2),
            'today_retail_volume' => round($todayClinicRetailVolume, 2),
            'total_retail_sales' => $clinicRetailSalesCount,
            'total_execution_commission' => round((float) $enriched->sum('execution_commission'), 2),
            'today_execution_commission' => round((float) $enriched->sum('today_execution_commission'), 2),
            'total_commission' => round((float) $enriched->sum('total_commission'), 2),
            'paid_commission' => round((float) $enriched->sum('paid_commission'), 2),
            'due_commission' => round((float) $enriched->sum('due_commission'), 2),
        ];

        $perPage = max(1, min((int) $request->input('per_page', 15), 100));
        $page = max(1, (int) $request->input('page', 1));
        $paginated = new LengthAwarePaginator(
            $enriched->forPage($page, $perPage)->values(),
            $enriched->count(),
            $perPage,
            $page,
            ['path' => $request->url(), 'query' => $request->query()]
        );

        $deptQuery = Staff::whereNotNull('department')->where('department', '!=', '');
        if ($clinicId) {
            $deptQuery->where('clinic_id', $clinicId);
        }
        $departments = $deptQuery->distinct()->orderBy('department', 'asc')->pluck('department');

        $clinics = ! empty($user?->clinic_id)
            ? []
            : Clinic::orderBy('name', 'asc')->get(['id', 'clinic_code', 'name', 'branch_name']);

        return response()->json([
            'success' => true,
            'staff' => $paginated,
            'summary' => $summary,
            'departments' => $departments,
            'clinics' => $clinics,
        ]);
    }

    /**
     * Build unified package-wise payment volume & retail product volume breakdown entries for a staff member.
     */
    private function buildStaffBreakdownRecords(
        int $staffId,
        ?int $clinicId,
        ?string $startDate,
        ?string $endDate,
        string $typeFilter = 'all',
        string $search = ''
    ): \Illuminate\Support\Collection {
        $records = collect();

        // 1. Package Payment-Wise Business Volume: scan flat rows first, hydrate titles ONLY for matched appointments
        if ($typeFilter !== 'retail') {
            $pkgPayQuery = DB::table('appointment_payments as ap')
                ->join('master_appointments as ma', 'ma.id', '=', 'ap.master_appointment_id')
                ->orderByDesc('ap.payment_date')
                ->orderByDesc('ap.id');

            if ($clinicId) {
                $pkgPayQuery->where('ma.clinic_id', $clinicId);
            }

            $matchedPayments = [];
            $matchedMasterIds = [];
            $masterPartnersCache = [];

            foreach ($pkgPayQuery->get([
                'ap.id',
                'ap.master_appointment_id',
                'ap.receipt_number',
                'ap.payment_date',
                'ap.service_amount',
                'ap.product_amount',
                'ap.amount',
                'ap.sales_partner_commissions',
                'ap.created_at',
                'ma.appointment_number',
                'ma.booking_type',
                'ma.appointment_fees',
                'ma.sales_partners as master_sales_partners',
            ]) as $pmt) {
                $rawDate = $pmt->payment_date ?: $pmt->created_at;
                $effDate = $rawDate ? substr((string) $rawDate, 0, 10) : null;
                if (! $this->isWithinDateRange($effDate, $startDate, $endDate)) {
                    continue;
                }

                $shares = $this->resolvePaymentStaffServiceSharesFromRow($pmt, [$staffId], $masterPartnersCache);
                if (! isset($shares[$staffId])) {
                    continue;
                }

                $matchedPayments[] = ['pmt' => $pmt, 'effDate' => $effDate, 'share' => $shares[$staffId]];
                $matchedMasterIds[(int) $pmt->master_appointment_id] = true;
            }

            $mastersById = collect();
            if (! empty($matchedMasterIds)) {
                $mastersById = MasterAppointment::with([
                    'customer:id,name,mobile',
                    'packageServices.service:id,name',
                    'sessions.service:id,name',
                ])
                    ->whereIn('id', array_keys($matchedMasterIds))
                    ->get(['id', 'appointment_number', 'booking_type', 'customer_id', 'appointment_fees'])
                    ->keyBy('id');
            }

            foreach ($matchedPayments as $entry) {
                $pmt = $entry['pmt'];
                $mid = (int) $pmt->master_appointment_id;
                $master = $mastersById->get($mid);
                if (! $master) {
                    continue;
                }

                $serviceCash = (float) ($pmt->service_amount > 0
                    ? $pmt->service_amount
                    : ($pmt->product_amount > 0 ? 0.0 : ($pmt->amount ?? 0.0)));
                $myShare = $entry['share'];
                $pkgFee = (float) ($master->appointment_fees ?? 0);
                $pct = $myShare['percentage'];

                $subtitleParts = [];
                if ($pmt->receipt_number) {
                    $subtitleParts[] = "Receipt: {$pmt->receipt_number}";
                }
                $subtitleParts[] = 'Paid: ₹'.number_format($serviceCash, 0).' / ₹'.number_format($pkgFee > 0 ? $pkgFee : $serviceCash, 0);
                if ($pct !== null && $pct > 0) {
                    $subtitleParts[] = "Ratio: {$pct}%";
                }

                $records->push([
                    'id' => "pmt-{$pmt->id}",
                    'payment_id' => $pmt->id,
                    'master_appointment_id' => $mid,
                    'latest_payment_id' => $pmt->id,
                    'record_type' => 'package',
                    'booking_type' => $master->booking_type ?: 'appointment',
                    'reference_number' => $master->appointment_number ?: "MAPT-#{$mid}",
                    'receipt_number' => $pmt->receipt_number,
                    'title' => $this->resolveMasterPackageTitle($master),
                    'subtitle' => implode(' • ', $subtitleParts),
                    'package_total_fee' => round($pkgFee, 2),
                    'package_paid_amount' => round($serviceCash, 2),
                    'commission_percentage' => $pct !== null ? (float) $pct : null,
                    'patient_name' => $master->customer?->name ?: 'Walk-in Patient',
                    'patient_mobile' => $master->customer?->mobile,
                    'record_date' => $entry['effDate'],
                    'session_time' => null,
                    'biz_volume' => round($myShare['biz_volume'], 2),
                ]);
            }
        }

        // 2 & 3. Retail Product Sales & Appointment Retail Products (only when type !== package/service)
        if (! in_array($typeFilter, ['service', 'package'], true)) {
            $saleQuery = DB::table('product_sales')
                ->whereNull('deleted_at')
                ->whereNotNull('sales_partner_commissions');

            if ($clinicId) {
                $saleQuery->where('clinic_id', $clinicId);
            }
            if ($startDate) {
                $saleQuery->whereDate('sale_date', '>=', $startDate);
            }
            if ($endDate) {
                $saleQuery->whereDate('sale_date', '<=', $endDate);
            }

            $matchedSalesInfo = [];
            foreach ($saleQuery->get(['id', 'paid_amount', 'sales_partner_commissions']) as $psRow) {
                $paidAmt = (float) ($psRow->paid_amount ?? 0);
                if ($paidAmt <= 0) {
                    continue;
                }
                $spList = is_string($psRow->sales_partner_commissions)
                    ? json_decode($psRow->sales_partner_commissions, true)
                    : $psRow->sales_partner_commissions;
                if (! is_array($spList)) {
                    continue;
                }
                foreach ($spList as $sp) {
                    if ((int) ($sp['partner_id'] ?? 0) !== $staffId) {
                        continue;
                    }
                    $share = $this->resolveProductSaleStaffShare($sp, $paidAmt);
                    if ($share > 0) {
                        $matchedSalesInfo[(int) $psRow->id] = [
                            'biz_volume' => $share,
                            'pct' => (float) ($sp['product_percentage'] ?? $sp['percentage'] ?? 0),
                        ];
                        break;
                    }
                }
            }

            if (! empty($matchedSalesInfo)) {
                $matchedSales = ProductSale::with([
                    'customer:id,name,mobile',
                    'items:id,product_sale_id,product_name,quantity',
                ])->whereIn('id', array_keys($matchedSalesInfo))->get();

                foreach ($matchedSales as $ps) {
                    $info = $matchedSalesInfo[(int) $ps->id];
                    $itemNames = $ps->items->pluck('product_name')->filter()->take(2)->implode(', ');
                    $extraItems = $ps->items->count() > 2 ? ' +'.($ps->items->count() - 2).' more' : '';
                    $paidAmt = (float) ($ps->paid_amount ?? 0);
                    $subtitle = $ps->items->sum('quantity').' unit(s) • Paid: ₹'.number_format($paidAmt, 0);
                    if ($info['pct'] > 0) {
                        $subtitle .= ' • Ratio: '.$info['pct'].'%';
                    }

                    $records->push([
                        'id' => "sale-{$ps->id}",
                        'record_type' => 'retail',
                        'reference_number' => $ps->receipt_number ?: $ps->sale_number,
                        'title' => $itemNames ? "{$itemNames}{$extraItems}" : 'Retail Product Sale',
                        'subtitle' => $subtitle,
                        'patient_name' => $ps->customer?->name ?: 'Walk-in Customer',
                        'patient_mobile' => $ps->customer?->mobile,
                        'record_date' => $ps->sale_date ? substr((string) $ps->sale_date, 0, 10) : null,
                        'biz_volume' => round($info['biz_volume'], 2),
                    ]);
                }
            }

            $aptProdQuery = DB::table('appointment_payments as ap')
                ->join('master_appointments as ma', 'ma.id', '=', 'ap.master_appointment_id')
                ->leftJoin('customers as c', 'c.id', '=', 'ma.customer_id')
                ->whereNotNull('ap.sales_partner_commissions')
                ->whereNotNull('ap.product_amount')
                ->where('ap.product_amount', '>', 0);

            if ($clinicId) {
                $aptProdQuery->where('ma.clinic_id', $clinicId);
            }
            if ($startDate) {
                $aptProdQuery->whereDate('ap.payment_date', '>=', $startDate);
            }
            if ($endDate) {
                $aptProdQuery->whereDate('ap.payment_date', '<=', $endDate);
            }

            foreach ($aptProdQuery->get([
                'ap.id',
                'ap.master_appointment_id',
                'ap.receipt_number',
                'ap.payment_date',
                'ap.product_amount',
                'ap.sales_partner_commissions',
                'ma.appointment_number',
                'c.name as customer_name',
                'c.mobile as customer_mobile',
            ]) as $pmt) {
                $spList = is_string($pmt->sales_partner_commissions)
                    ? json_decode($pmt->sales_partner_commissions, true)
                    : $pmt->sales_partner_commissions;
                if (! is_array($spList)) {
                    continue;
                }
                $matchedShare = 0.0;
                foreach ($spList as $sp) {
                    if (($sp['partner_type'] ?? null) !== 'staff' || ! empty($sp['no_commission']) || (int) ($sp['partner_id'] ?? 0) !== $staffId) {
                        continue;
                    }
                    $prodPct = (float) ($sp['product_percentage'] ?? 0);
                    $explicitProdComm = (float) ($sp['product_commission_amount'] ?? 0);
                    $share = $explicitProdComm > 0
                        ? round($explicitProdComm, 2)
                        : ($prodPct > 0 ? round(((float) $pmt->product_amount * $prodPct) / 100, 2) : 0.0);
                    if ($share > 0) {
                        $matchedShare = $share;
                        break;
                    }
                }
                if ($matchedShare <= 0) {
                    continue;
                }

                $records->push([
                    'id' => "aptprod-{$pmt->id}",
                    'master_appointment_id' => $pmt->master_appointment_id,
                    'record_type' => 'retail',
                    'reference_number' => $pmt->receipt_number ?: ($pmt->appointment_number ?: "PMT-#{$pmt->id}"),
                    'title' => 'Appointment Retail Products',
                    'subtitle' => $pmt->appointment_number ?: 'Package Retail',
                    'patient_name' => $pmt->customer_name ?: 'Walk-in Patient',
                    'patient_mobile' => $pmt->customer_mobile,
                    'record_date' => $pmt->payment_date ? substr((string) $pmt->payment_date, 0, 10) : null,
                    'biz_volume' => round($matchedShare, 2),
                ]);
            }
        }

        // 3. Separate Service Execution Commissions from staff_commissions table
        if (in_array($typeFilter, ['all', 'commission'], true)) {
            $execCommQuery = StaffCommission::with([
                'service:id,name',
                'session:id,session_date,session_number,treatment_details,patient_rating',
                'execution:id,patient_rating',
                'masterAppointment:id,appointment_number,customer_id',
                'masterAppointment.customer:id,name,mobile',
            ])
                ->where('staff_id', $staffId)
                ->where('status', '!=', AppointmentSession::STATUS_CANCELLED)
                ->orderByDesc('id');

            if ($clinicId) {
                $execCommQuery->where('clinic_id', $clinicId);
            }

            foreach ($execCommQuery->get() as $ec) {
                $rawDate = $ec->session?->session_date ?: $ec->created_at;
                $effDate = $rawDate ? Carbon::parse($rawDate)->toDateString() : null;
                if (! $this->isWithinDateRange($effDate, $startDate, $endDate)) {
                    continue;
                }

                $actualRating = $ec->execution?->patient_rating ?? $ec->session?->patient_rating;
                $ratingText = ($actualRating !== null && (int) $actualRating > 0)
                    ? ((int) $actualRating >= 3
                        ? "Rating: {$actualRating}★ (Full Comm)"
                        : "Rating: {$actualRating}★ (<3★ No Comm)")
                    : 'Rating: Pending';
                $records->push([
                    'id' => "execcomm-{$ec->id}",
                    'master_appointment_id' => $ec->master_appointment_id,
                    'record_type' => 'commission',
                    'reference_number' => $ec->masterAppointment?->appointment_number ?: "SES-#{$ec->appointment_session_id}",
                    'title' => $ec->service?->name ?: ($ec->session?->treatment_details ?: 'Service Execution Commission'),
                    'subtitle' => "Qty: {$ec->quantity_used} • {$ratingText} • Service Comm: ₹" . number_format((float) $ec->base_commission, 2) . " • Share: {$ec->share_percentage}%",
                    'patient_name' => $ec->masterAppointment?->customer?->name ?: 'Patient',
                    'patient_mobile' => $ec->masterAppointment?->customer?->mobile,
                    'record_date' => $effDate,
                    'biz_volume' => round((float) $ec->commission_amount, 2),
                ]);
            }
        }

        if (in_array($typeFilter, ['service', 'package'], true)) {
            $records = $records->where('record_type', 'package')->values();
        } elseif ($typeFilter === 'retail') {
            $records = $records->where('record_type', 'retail')->values();
        } elseif ($typeFilter === 'commission') {
            $records = $records->where('record_type', 'commission')->values();
        }

        // 4. Refund Biz Volume Deductions (for Staff transparency on package/retail volume)
        if ($typeFilter !== 'commission') {
            $staffRefundsQuery = Refund::with(['customer:id,name,mobile', 'masterAppointment:id,appointment_number', 'productSale:id,receipt_number,sale_number'])
                ->whereNotNull('reversed_staff_biz');
            if ($clinicId) {
                $staffRefundsQuery->where('clinic_id', $clinicId);
            }
            if ($startDate) {
                $staffRefundsQuery->whereDate('refund_date', '>=', $startDate);
            }
            if ($endDate) {
                $staffRefundsQuery->whereDate('refund_date', '<=', $endDate);
            }
            foreach ($staffRefundsQuery->get() as $rf) {
                $isRetailRefund = $rf->refund_type === Refund::TYPE_RETAIL_PRODUCT;
                if ($typeFilter === 'retail' && ! $isRetailRefund) {
                    continue;
                }
                if (in_array($typeFilter, ['service', 'package'], true) && $isRetailRefund) {
                    continue;
                }
                $revList = is_array($rf->reversed_staff_biz) ? $rf->reversed_staff_biz : [];
                foreach ($revList as $rev) {
                    if ((int) ($rev['staff_id'] ?? 0) !== $staffId) {
                        continue;
                    }
                    $revAmt = round((float) ($rev['reversed_amount'] ?? 0), 2);
                    if ($revAmt <= 0) {
                        continue;
                    }
                    $refLabel = $rf->masterAppointment?->appointment_number
                        ?? $rf->productSale?->receipt_number
                        ?? $rf->refund_number;
                    $records->push([
                        'id' => "refund-{$rf->id}",
                        'record_type' => 'refund',
                        'reference_number' => $rf->refund_number,
                        'title' => "Refund Deduction ({$refLabel})",
                        'subtitle' => "Mode: {$rf->refund_mode} • Reason: {$rf->reason}",
                        'patient_name' => $rf->customer?->name ?: 'Patient',
                        'patient_mobile' => $rf->customer?->mobile,
                        'record_date' => $rf->refund_date ? substr((string) $rf->refund_date, 0, 10) : null,
                        'biz_volume' => -$revAmt,
                    ]);
                }
            }
        }

        $needle = strtolower(trim($search));
        if ($needle !== '') {
            $records = $records->filter(function (array $row) use ($needle) {
                return str_contains(strtolower((string) ($row['reference_number'] ?? '')), $needle)
                    || str_contains(strtolower((string) ($row['receipt_number'] ?? '')), $needle)
                    || str_contains(strtolower((string) ($row['title'] ?? '')), $needle)
                    || str_contains(strtolower((string) ($row['patient_name'] ?? '')), $needle)
                    || str_contains(strtolower((string) ($row['patient_mobile'] ?? '')), $needle);
            })->values();
        }

        return $records->sortByDesc('record_date')->values();
    }

    /**
     * Personal Staff Biz Commission breakdown for the currently logged-in Staff practitioner.
     */
    public function myBizCommission(Request $request): JsonResponse
    {
        $user = $request->user();
        if (! ($user instanceof Staff)) {
            return response()->json([
                'message' => 'Access restricted to staff members only.',
            ], 403);
        }

        $user->loadMissing('clinic:id,clinic_code,name,branch_name,location');
        $clinicId = $user->clinic_id ? (int) $user->clinic_id : null;
        [$startDate, $endDate] = $this->resolveDateRange($request);

        $metricsMap = $this->computeStaffMetricsMap([(int) $user->id], $clinicId, $startDate, $endDate);
        $metrics = $metricsMap[(int) $user->id] ?? [];

        $records = $this->buildStaffBreakdownRecords(
            (int) $user->id,
            $clinicId,
            $startDate,
            $endDate,
            (string) $request->input('type', 'all'),
            (string) $request->input('search', '')
        );

        $perPage = max(1, min((int) $request->input('per_page', 15), 100));
        $page = max(1, (int) $request->input('page', 1));
        $paginated = new LengthAwarePaginator(
            $records->forPage($page, $perPage)->values(),
            $records->count(),
            $perPage,
            $page,
            ['path' => $request->url(), 'query' => $request->query()]
        );

        $payoutQuery = Payout::where('payout_type', Payout::TYPE_STAFF)
            ->where('staff_id', $user->id)
            ->orderByDesc('payout_date')
            ->orderByDesc('id');
        if ($startDate) {
            $payoutQuery->whereDate('payout_date', '>=', $startDate);
        }
        if ($endDate) {
            $payoutQuery->whereDate('payout_date', '<=', $endDate);
        }
        $payouts = $payoutQuery->take(20)->get([
            'id',
            'payout_number',
            'total_amount',
            'paid_amount',
            'balance_amount',
            'amount',
            'payout_date',
            'account_type',
            'status',
            'note',
        ]);

        return response()->json([
            'success' => true,
            'staff' => array_merge($user->toArray(), $metrics),
            'records' => $paginated,
            'payouts' => $payouts,
        ]);
    }

    /**
     * Detailed business volume & commission breakdown for one clinic staff member.
     */
    public function show(Request $request, string|int $id): JsonResponse
    {
        $user = $request->user();
        $clinicId = ! empty($user?->clinic_id) ? (int) $user->clinic_id : null;
        if (! $clinicId && ($reqClinicId = $request->input('clinic_id'))) {
            if ($reqClinicId !== '' && $reqClinicId !== 'all') {
                $clinicId = (int) $reqClinicId;
            }
        }
        [$startDate, $endDate] = $this->resolveDateRange($request);

        $staffScopeId = StaffScope::staffIdFor($user);
        if ($staffScopeId && (int) $id !== $staffScopeId) {
            return response()->json([
                'message' => 'Unauthorized: You can only view your own staff report & payout details.',
            ], 403);
        }

        $staff = Staff::with('clinic:id,clinic_code,name,branch_name,location')->findOrFail($id);
        if ($clinicId && (int) $staff->clinic_id !== $clinicId) {
            return response()->json([
                'message' => 'Unauthorized: This staff member belongs to a different clinic branch.',
            ], 403);
        }

        $metricsMap = $this->computeStaffMetricsMap([(int) $staff->id], $clinicId, $startDate, $endDate);
        $metrics = $metricsMap[(int) $staff->id] ?? [];

        $sessionsQuery = AppointmentSession::with([
            'masterAppointment:id,appointment_number,customer_id,clinic_id,sales_partners',
            'masterAppointment.customer:id,name,mobile',
            'service:id,name,price,slots,per_slot_price',
            'packageService:id,slots,service_fee,per_slot_fee',
        ])
            ->where(function ($q) use ($staff) {
                $q->forStaff((int) $staff->id)
                    ->orWhereHas('masterAppointment', fn ($mq) => $mq->whereNotNull('sales_partners'));
            })
            ->where('status', AppointmentSession::STATUS_COMPLETED)
            ->orderByDesc('session_date')
            ->orderByDesc('id');

        if ($clinicId) {
            $sessionsQuery->whereHas('masterAppointment', fn ($mq) => $mq->where('clinic_id', $clinicId));
        }

        $completedSessions = $sessionsQuery->get()->filter(function (AppointmentSession $ses) use ($startDate, $endDate, $staff) {
            $effDate = $ses->session_date
                ? Carbon::parse($ses->session_date)->toDateString()
                : ($ses->updated_at ? $ses->updated_at->toDateString() : null);

            if (! $this->isWithinDateRange($effDate, $startDate, $endDate)) {
                return false;
            }

            $shares = $this->resolveSessionStaffShares($ses);

            return isset($shares[(int) $staff->id]);
        })->take(50)->values()->map(function (AppointmentSession $ses) use ($staff) {
            $shares = $this->resolveSessionStaffShares($ses);
            $shareInfo = $shares[(int) $staff->id] ?? ['biz_volume' => $ses->resolveSlotBusinessVolume()];

            return [
                'id' => $ses->id,
                'master_appointment_id' => $ses->master_appointment_id,
                'appointment_number' => $ses->masterAppointment?->appointment_number,
                'patient_name' => $ses->masterAppointment?->customer?->name ?? 'Walk-in Patient',
                'patient_mobile' => $ses->masterAppointment?->customer?->mobile,
                'service_name' => $ses->service?->name ?? $ses->treatment_details ?? 'Clinical Service',
                'slot_number' => $ses->slot_number,
                'session_date' => $ses->session_date?->format('Y-m-d') ?? $ses->session_date,
                'session_time' => $ses->session_time,
                'biz_volume' => $shareInfo['biz_volume'],
                'staff_commission' => round((float) ($ses->staff_commission ?? 0), 2),
                'patient_rating' => $ses->patient_rating ? (int) $ses->patient_rating : null,
                'status' => $ses->status,
            ];
        });

        $records = $this->buildStaffBreakdownRecords(
            (int) $staff->id,
            $clinicId,
            $startDate,
            $endDate,
            (string) $request->input('type', 'all'),
            (string) $request->input('search', '')
        );

        $perPage = max(1, min((int) $request->input('per_page', 15), 100));
        $page = max(1, (int) $request->input('page', 1));
        $paginatedRecords = new LengthAwarePaginator(
            $records->forPage($page, $perPage)->values(),
            $records->count(),
            $perPage,
            $page,
            ['path' => $request->url(), 'query' => $request->query()]
        );

        $payoutQuery = Payout::where('payout_type', Payout::TYPE_STAFF)
            ->where('staff_id', $staff->id)
            ->orderByDesc('payout_date')
            ->orderByDesc('id');
        if ($startDate) {
            $payoutQuery->whereDate('payout_date', '>=', $startDate);
        }
        if ($endDate) {
            $payoutQuery->whereDate('payout_date', '<=', $endDate);
        }
        $payouts = $payoutQuery->take(20)->get([
            'id',
            'payout_number',
            'total_amount',
            'paid_amount',
            'balance_amount',
            'amount',
            'payout_date',
            'account_type',
            'status',
            'note',
        ]);

        return response()->json([
            'success' => true,
            'staff' => array_merge($staff->toArray(), $metrics),
            'records' => $paginatedRecords,
            'completed_sessions' => $completedSessions,
            'payouts' => $payouts,
        ]);
    }
}
