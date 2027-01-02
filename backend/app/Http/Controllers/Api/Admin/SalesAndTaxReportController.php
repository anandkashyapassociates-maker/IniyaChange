<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Models\Clinic;
use App\Models\MasterAppointment;
use App\Models\OpenBooking;
use App\Models\ProductSale;
use App\Models\Staff;
use App\Support\StaffScope;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\DB;

class SalesAndTaxReportController extends Controller
{
    /**
     * Unified Sales Report (All / Package / Retail) with Today's live highlight,
     * date presets (Today, This Week, This Month, Custom Date, All Time), and clinic scoping.
     */
    public function salesReport(Request $request): JsonResponse
    {
        $user = $request->user();
        if ($user instanceof Staff && ! $user->hasPermission('reports.sales.view')) {
            return response()->json([
                'success' => false,
                'message' => 'Staff members are not authorized to view clinic-wide sales reports.',
            ], 403);
        }

        $clinicId = $this->resolveClinicScope($user, $request->input('clinic_id'));
        $staffScopeId = StaffScope::staffIdFor($user);
        $preset = $request->input('preset', 'today');
        $fromDate = $request->input('from_date');
        $toDate = $request->input('to_date');
        $saleType = strtolower((string) $request->input('sale_type', 'all'));
        $paymentModeFilter = strtolower(trim((string) $request->input('payment_mode', 'all')));
        $search = trim((string) $request->input('search', ''));

        [$rangeStart, $rangeEnd] = $this->resolveDateRange($preset, $fromDate, $toDate);
        $todayStr = Carbon::today()->toDateString();

        // Always compute Today's Sales KPI card independently of the active period filter
        $todayStats = $this->computeTodaySalesSnapshot($clinicId, $todayStr, $staffScopeId);

        // Build unified filtered rows from MasterAppointment (Package / Counselling) & ProductSale (Retail)
        $allRecords = collect();

        $includePackages = in_array($saleType, ['all', 'package', 'counselling'], true);
        $includeOpenBookings = in_array($saleType, ['all', 'open_booking'], true);
        $includeRetail = in_array($saleType, ['all', 'retail'], true);

        if ($includePackages) {
            $aptRows = $this->fetchAppointmentSalesRows($clinicId, $rangeStart, $rangeEnd, $saleType, $staffScopeId);
            $allRecords = $allRecords->concat($aptRows);
        }

        if ($includeOpenBookings) {
            $obRows = $this->fetchOpenBookingSalesRows($clinicId, $rangeStart, $rangeEnd, $staffScopeId);
            $allRecords = $allRecords->concat($obRows);
        }

        if ($includeRetail) {
            $retailRows = $this->fetchRetailSalesRows($clinicId, $rangeStart, $rangeEnd, $staffScopeId);
            $allRecords = $allRecords->concat($retailRows);
        }

        // Apply optional Payment Mode filter
        if ($paymentModeFilter !== '' && $paymentModeFilter !== 'all') {
            $allRecords = $allRecords->filter(function (array $row) use ($paymentModeFilter) {
                $modes = $row['payment_modes_raw'] ?? [];
                if (empty($modes) && ! empty($row['payment_mode'])) {
                    $modes = [$row['payment_mode']];
                }
                foreach ($modes as $m) {
                    if ($this->matchesPaymentModeFilter((string) $m, $paymentModeFilter)) {
                        return true;
                    }
                }
                return false;
            });
        }

        // Apply optional Search filter (Invoice #, Patient Name, Mobile, Items)
        if ($search !== '') {
            $needle = mb_strtolower($search);
            $allRecords = $allRecords->filter(function (array $row) use ($needle) {
                return str_contains(mb_strtolower((string) ($row['invoice_number'] ?? '')), $needle)
                    || str_contains(mb_strtolower((string) ($row['customer_name'] ?? '')), $needle)
                    || str_contains(mb_strtolower((string) ($row['customer_mobile'] ?? '')), $needle)
                    || str_contains(mb_strtolower((string) ($row['items_summary'] ?? '')), $needle)
                    || str_contains(mb_strtolower((string) ($row['clinic_name'] ?? '')), $needle);
            });
        }

        // Sort newest date + ID first
        $sorted = $allRecords
            ->sortByDesc(fn (array $r) => sprintf('%s-%010d', $r['sale_date'] ?? '0000-00-00', (int) ($r['source_id'] ?? 0)))
            ->values();

        // Compute filtered period KPIs
        $packageRows = $sorted->where('sale_type', 'package');
        $counsellingRows = $sorted->where('sale_type', 'counselling');
        $openBookingRows = $sorted->where('sale_type', 'open_booking');
        $retailRows = $sorted->where('sale_type', 'retail');

        $summary = [
            'total_bills' => $sorted->count(),
            'package_bills' => $packageRows->count(),
            'counselling_bills' => $counsellingRows->count(),
            'open_booking_bills' => $openBookingRows->count(),
            'retail_bills' => $retailRows->count(),
            'total_sales' => round((float) $sorted->sum('total_amount'), 2),
            'package_sales' => round((float) $packageRows->sum('total_amount'), 2),
            'counselling_sales' => round((float) $counsellingRows->sum('total_amount'), 2),
            'open_booking_sales' => round((float) $openBookingRows->sum('total_amount'), 2),
            'retail_sales' => round((float) $retailRows->sum('total_amount'), 2),
            'total_subtotal' => round((float) $sorted->sum('subtotal'), 2),
            'total_gst' => round((float) $sorted->sum('gst_amount'), 2),
            'total_discount' => round((float) $sorted->sum('discount_amount'), 2),
            'total_collected' => round((float) $sorted->sum('paid_amount'), 2),
            'total_due' => round((float) $sorted->sum('due_amount'), 2),
        ];

        $perPage = max(1, min(100, (int) $request->input('per_page', 20)));
        $page = max(1, (int) $request->input('page', 1));
        $paginated = new LengthAwarePaginator(
            $sorted->forPage($page, $perPage)->values(),
            $sorted->count(),
            $perPage,
            $page,
            ['path' => $request->url(), 'query' => $request->query()]
        );

        return response()->json([
            'success' => true,
            'today_summary' => $todayStats,
            'summary' => $summary,
            'report' => $paginated,
            'clinics' => $this->getAccessibleClinics($user),
            'date_range' => [
                'preset' => $preset,
                'from_date' => $rangeStart,
                'to_date' => $rangeEnd,
                'today' => $todayStr,
            ],
        ]);
    }

    /**
     * GST & Tax Report across Packages / Counselling and Retail Product Sales
     * with slab-wise GST summary (CGST + SGST split) and invoice ledger.
     */
    public function taxReport(Request $request): JsonResponse
    {
        $user = $request->user();
        if ($user instanceof Staff && ! $user->hasPermission('reports.tax.view')) {
            return response()->json([
                'success' => false,
                'message' => 'Staff members are not authorized to view clinic-wide tax reports.',
            ], 403);
        }

        $clinicId = $this->resolveClinicScope($user, $request->input('clinic_id'));
        $staffScopeId = StaffScope::staffIdFor($user);
        $preset = $request->input('preset', 'this_month');
        $fromDate = $request->input('from_date');
        $toDate = $request->input('to_date');
        $saleType = strtolower((string) $request->input('sale_type', 'all'));
        $gstRateFilter = trim((string) $request->input('gst_rate', 'all'));
        $search = trim((string) $request->input('search', ''));

        [$rangeStart, $rangeEnd] = $this->resolveDateRange($preset, $fromDate, $toDate);

        $allRecords = collect();

        if (in_array($saleType, ['all', 'package', 'counselling'], true)) {
            $allRecords = $allRecords->concat(
                $this->fetchAppointmentSalesRows($clinicId, $rangeStart, $rangeEnd, $saleType, $staffScopeId)
            );
        }

        if (in_array($saleType, ['all', 'open_booking'], true)) {
            $allRecords = $allRecords->concat(
                $this->fetchOpenBookingSalesRows($clinicId, $rangeStart, $rangeEnd, $staffScopeId)
            );
        }

        if (in_array($saleType, ['all', 'retail'], true)) {
            $allRecords = $allRecords->concat(
                $this->fetchRetailSalesRows($clinicId, $rangeStart, $rangeEnd, $staffScopeId)
            );
        }

        // Collect all distinct GST rates before applying gst_rate filter so dropdown stays complete
        $availableRates = $allRecords
            ->pluck('gst_percentage')
            ->map(fn ($r) => round((float) $r, 2))
            ->unique()
            ->sort()
            ->values();

        if ($gstRateFilter !== '' && $gstRateFilter !== 'all' && is_numeric($gstRateFilter)) {
            $targetRate = round((float) $gstRateFilter, 2);
            $allRecords = $allRecords->filter(
                fn (array $row) => abs(round((float) ($row['gst_percentage'] ?? 0), 2) - $targetRate) < 0.05
            );
        }

        if ($search !== '') {
            $needle = mb_strtolower($search);
            $allRecords = $allRecords->filter(function (array $row) use ($needle) {
                return str_contains(mb_strtolower((string) ($row['invoice_number'] ?? '')), $needle)
                    || str_contains(mb_strtolower((string) ($row['customer_name'] ?? '')), $needle)
                    || str_contains(mb_strtolower((string) ($row['customer_mobile'] ?? '')), $needle)
                    || str_contains(mb_strtolower((string) ($row['items_summary'] ?? '')), $needle)
                    || str_contains(mb_strtolower((string) ($row['clinic_name'] ?? '')), $needle);
            });
        }

        $sorted = $allRecords
            ->sortByDesc(fn (array $r) => sprintf('%s-%010d', $r['sale_date'] ?? '0000-00-00', (int) ($r['source_id'] ?? 0)))
            ->values();

        // Build GST slab breakdown
        $slabMap = [];
        foreach ($sorted as $row) {
            $rateKey = number_format(round((float) ($row['gst_percentage'] ?? 0), 2), 2, '.', '');
            if (! isset($slabMap[$rateKey])) {
                $rateVal = (float) $rateKey;
                $slabMap[$rateKey] = [
                    'gst_rate' => $rateVal,
                    'label' => $rateVal > 0 ? (rtrim(rtrim(number_format($rateVal, 2, '.', ''), '0'), '.') . '% GST') : '0% / Exempt',
                    'invoice_count' => 0,
                    'taxable_amount' => 0.0,
                    'cgst_amount' => 0.0,
                    'sgst_amount' => 0.0,
                    'gst_amount' => 0.0,
                    'gross_amount' => 0.0,
                ];
            }
            $slabMap[$rateKey]['invoice_count']++;
            $slabMap[$rateKey]['taxable_amount'] += (float) ($row['subtotal'] ?? 0);
            $slabMap[$rateKey]['cgst_amount'] += (float) ($row['cgst_amount'] ?? 0);
            $slabMap[$rateKey]['sgst_amount'] += (float) ($row['sgst_amount'] ?? 0);
            $slabMap[$rateKey]['gst_amount'] += (float) ($row['gst_amount'] ?? 0);
            $slabMap[$rateKey]['gross_amount'] += (float) ($row['total_amount'] ?? 0);
        }

        $gstSlabs = collect($slabMap)
            ->sortByDesc('gst_rate')
            ->map(function (array $s) {
                $s['taxable_amount'] = round($s['taxable_amount'], 2);
                $s['cgst_amount'] = round($s['cgst_amount'], 2);
                $s['sgst_amount'] = round($s['sgst_amount'], 2);
                $s['gst_amount'] = round($s['gst_amount'], 2);
                $s['gross_amount'] = round($s['gross_amount'], 2);
                return $s;
            })
            ->values();

        $packageRows = $sorted->where('sale_type', 'package');
        $counsellingRows = $sorted->where('sale_type', 'counselling');
        $openBookingRows = $sorted->where('sale_type', 'open_booking');
        $retailRows = $sorted->where('sale_type', 'retail');

        $summary = [
            'total_bills' => $sorted->count(),
            'total_invoices' => $sorted->count(),
            'taxable_invoices' => $sorted->filter(fn (array $r) => (float) ($r['gst_amount'] ?? 0) > 0)->count(),
            'zero_tax_invoices' => $sorted->filter(fn (array $r) => (float) ($r['gst_amount'] ?? 0) <= 0)->count(),
            'total_taxable_amount' => round((float) $sorted->sum('subtotal'), 2),
            'total_gst_amount' => round((float) $sorted->sum('gst_amount'), 2),
            'total_cgst_amount' => round((float) $sorted->sum('cgst_amount'), 2),
            'total_sgst_amount' => round((float) $sorted->sum('sgst_amount'), 2),
            'total_gross_amount' => round((float) $sorted->sum('total_amount'), 2),
            'total_discount_amount' => round((float) $sorted->sum('discount_amount'), 2),
            'package_taxable' => round((float) $packageRows->sum('subtotal'), 2),
            'package_gst' => round((float) $packageRows->sum('gst_amount'), 2),
            'counselling_taxable' => round((float) $counsellingRows->sum('subtotal'), 2),
            'counselling_gst' => round((float) $counsellingRows->sum('gst_amount'), 2),
            'open_booking_bills' => $openBookingRows->count(),
            'open_booking_taxable' => round((float) $openBookingRows->sum('subtotal'), 2),
            'open_booking_gst' => round((float) $openBookingRows->sum('gst_amount'), 2),
            'retail_taxable' => round((float) $retailRows->sum('subtotal'), 2),
            'retail_gst' => round((float) $retailRows->sum('gst_amount'), 2),
        ];

        $perPage = max(1, min(100, (int) $request->input('per_page', 20)));
        $page = max(1, (int) $request->input('page', 1));
        $paginated = new LengthAwarePaginator(
            $sorted->forPage($page, $perPage)->values(),
            $sorted->count(),
            $perPage,
            $page,
            ['path' => $request->url(), 'query' => $request->query()]
        );

        return response()->json([
            'success' => true,
            'summary' => $summary,
            'gst_slabs' => $gstSlabs,
            'available_gst_rates' => $availableRates,
            'report' => $paginated,
            'clinics' => $this->getAccessibleClinics($user),
            'date_range' => [
                'preset' => $preset,
                'from_date' => $rangeStart,
                'to_date' => $rangeEnd,
            ],
        ]);
    }

    /**
     * Compute Today's live Sales & Collections metrics across Packages, Counselling, and Retail.
     */
    protected function computeTodaySalesSnapshot(?int $clinicId, string $todayStr, ?int $staffScopeId = null): array
    {
        $aptRows = $this->fetchAppointmentSalesRows($clinicId, $todayStr, $todayStr, 'all', $staffScopeId);
        $obRows = $this->fetchOpenBookingSalesRows($clinicId, $todayStr, $todayStr, $staffScopeId);
        $retailRows = $this->fetchRetailSalesRows($clinicId, $todayStr, $todayStr, $staffScopeId);

        $pkgRows = $aptRows->where('sale_type', 'package');
        $cnsRows = $aptRows->where('sale_type', 'counselling');

        $allowedMasterIds = $staffScopeId ? StaffScope::matchingMasterAppointmentIds($staffScopeId, $clinicId) : null;
        $allowedSessionIds = $staffScopeId ? StaffScope::matchingSessionIds($staffScopeId, $clinicId) : null;
        $allowedSaleIds = $staffScopeId ? StaffScope::matchingProductSaleIds($staffScopeId, $clinicId) : null;

        // Also compute cash/installments received today (regardless of booking date)
        $aptPaidToday = DB::table('appointment_payments as ap');
        if ($clinicId) {
            $aptPaidToday->join('master_appointments as ma', 'ma.id', '=', 'ap.master_appointment_id')
                ->where('ma.clinic_id', $clinicId);
        }
        if ($allowedMasterIds !== null) {
            $aptPaidToday->whereIn('ap.master_appointment_id', ! empty($allowedMasterIds) ? $allowedMasterIds : [0]);
        }
        $aptCashToday = (float) $aptPaidToday->whereDate('ap.payment_date', $todayStr)->sum('ap.amount');

        $legacySesToday = DB::table('appointment_sessions as s')
            ->whereNotNull('s.payment_amount')
            ->where('s.payment_amount', '>', 0)
            ->whereNotExists(function ($sub) {
                $sub->select(DB::raw(1))
                    ->from('appointment_payments as ap')
                    ->whereColumn('ap.master_appointment_id', 's.master_appointment_id');
            });
        if ($clinicId) {
            $legacySesToday->join('master_appointments as ma', 'ma.id', '=', 's.master_appointment_id')
                ->where('ma.clinic_id', $clinicId);
        }
        if ($allowedSessionIds !== null) {
            $legacySesToday->whereIn('s.id', ! empty($allowedSessionIds) ? $allowedSessionIds : [0]);
        }
        $legacySesCashToday = (float) $legacySesToday->where(function ($q) use ($todayStr) {
            $q->whereDate('s.payment_date', $todayStr)
                ->orWhere(fn ($sq) => $sq->whereNull('s.payment_date')->whereDate('s.updated_at', $todayStr));
        })->sum('s.payment_amount');

        $retPaidToday = DB::table('product_sale_payments as psp')
            ->join('product_sales as ps', 'ps.id', '=', 'psp.product_sale_id')
            ->whereNull('ps.deleted_at');
        if ($clinicId) {
            $retPaidToday->where('ps.clinic_id', $clinicId);
        }
        if ($allowedSaleIds !== null) {
            $retPaidToday->whereIn('ps.id', ! empty($allowedSaleIds) ? $allowedSaleIds : [0]);
        }
        $retCashToday = (float) $retPaidToday->whereDate('psp.payment_date', $todayStr)->sum('psp.amount');

        $legacyRetToday = DB::table('product_sales as ps')
            ->whereNull('ps.deleted_at')
            ->whereNotNull('ps.paid_amount')
            ->where('ps.paid_amount', '>', 0)
            ->whereNotExists(function ($sub) {
                $sub->select(DB::raw(1))
                    ->from('product_sale_payments as psp')
                    ->whereColumn('psp.product_sale_id', 'ps.id');
            });
        if ($clinicId) {
            $legacyRetToday->where('ps.clinic_id', $clinicId);
        }
        if ($allowedSaleIds !== null) {
            $legacyRetToday->whereIn('ps.id', ! empty($allowedSaleIds) ? $allowedSaleIds : [0]);
        }
        $legacyRetCashToday = (float) $legacyRetToday->whereDate('ps.sale_date', $todayStr)->sum('ps.paid_amount');

        $packageSalesToday = round((float) $pkgRows->sum('total_amount'), 2);
        $counsellingSalesToday = round((float) $cnsRows->sum('total_amount'), 2);
        $openBookingSalesToday = round((float) $obRows->sum('total_amount'), 2);
        $openBookingCashToday = round((float) $obRows->sum('paid_amount'), 2);
        $retailSalesToday = round((float) $retailRows->sum('total_amount'), 2);

        return [
            'today_date' => $todayStr,
            'total_sales' => round($packageSalesToday + $counsellingSalesToday + $openBookingSalesToday + $retailSalesToday, 2),
            'package_sales' => $packageSalesToday,
            'counselling_sales' => $counsellingSalesToday,
            'open_booking_sales' => $openBookingSalesToday,
            'open_booking_bills' => $obRows->count(),
            'retail_sales' => $retailSalesToday,
            'total_bills' => $aptRows->count() + $obRows->count() + $retailRows->count(),
            'package_bills' => $pkgRows->count(),
            'retail_bills' => $retailRows->count(),
            'total_collected_today' => round($aptCashToday + $legacySesCashToday + $retCashToday + $legacyRetCashToday + $openBookingCashToday, 2),
        ];
    }

    /**
     * Fetch normalized Open Booking rows (active & refunded; excluding converted so packages aren't double-counted)
     * for both Sales Report and Tax Report.
     */
    protected function fetchOpenBookingSalesRows(?int $clinicId, ?string $rangeStart, ?string $rangeEnd, ?int $staffScopeId = null)
    {
        $query = OpenBooking::with([
            'clinic:id,clinic_code,name,branch_name',
            'customer:id,name,mobile',
        ])->where('status', '!=', OpenBooking::STATUS_CONVERTED);

        if ($clinicId) {
            $query->where('clinic_id', $clinicId);
        }
        if ($staffScopeId) {
            $allowedObIds = StaffScope::matchingOpenBookingIds($staffScopeId, $clinicId);
            $query->whereIn('open_bookings.id', ! empty($allowedObIds) ? $allowedObIds : [0]);
        }

        if ($rangeStart) {
            $query->whereDate('booking_date', '>=', $rangeStart);
        }
        if ($rangeEnd) {
            $query->whereDate('booking_date', '<=', $rangeEnd);
        }

        return $query->get()->map(function (OpenBooking $ob) {
            $paidAmt = round((float) ($ob->paid_amount ?? 0), 2);
            $rawPackageAmt = round((float) ($ob->package_amount ?? 0), 2);
            $packageAmt = $rawPackageAmt > 0 ? $rawPackageAmt : $paidAmt;
            $dueAmt = max(0.0, round($packageAmt - $paidAmt, 2));
            $gstPct = round((float) ($ob->gst_percentage ?? 0), 2);
            $subtotal = $gstPct > 0
                ? round($packageAmt / (1 + ($gstPct / 100)), 2)
                : $packageAmt;
            $gstAmt = round(max(0.0, $packageAmt - $subtotal), 2);
            $cgst = round($gstAmt / 2, 2);
            $sgst = round($gstAmt - $cgst, 2);
            $mode = trim((string) ($ob->payment_mode ?: 'cash'));
            $paymentStatus = ($packageAmt > 0 && $dueAmt <= 0.01)
                ? 'paid'
                : ($paidAmt > 0 ? 'partial' : 'unpaid');

            return [
                'uid' => 'obk-' . $ob->id,
                'source_id' => $ob->id,
                'sale_type' => 'open_booking',
                'sale_type_label' => 'Open Booking',
                'invoice_number' => $ob->receipt_number ?: $ob->open_booking_number,
                'sale_date' => $ob->booking_date ? Carbon::parse($ob->booking_date)->toDateString() : ($ob->created_at?->toDateString() ?? ''),
                'clinic_id' => $ob->clinic_id,
                'clinic_name' => $ob->clinic?->name ?: 'Main Clinic',
                'customer_name' => $ob->customer?->name ?: 'Walk-in Patient',
                'customer_mobile' => $ob->customer?->mobile ?: '',
                'items_summary' => ($ob->package_name ?: 'Open Package')
                    . ($ob->status === OpenBooking::STATUS_REFUNDED ? ' (Open Booking • Refunded)' : ' (Open Booking)'),
                'is_refunded' => $ob->status === OpenBooking::STATUS_REFUNDED,
                'line_items' => [
                    [
                        'name' => ($ob->package_name ?: 'Open Package') . " [Receipt: {$ob->receipt_number}]",
                        'qty' => 1,
                        'taxable' => $subtotal,
                        'gst_rate' => $gstPct,
                        'gst_amount' => $gstAmt,
                        'total' => $packageAmt,
                    ],
                ],
                'subtotal' => $subtotal,
                'discount_amount' => 0.0,
                'gst_percentage' => $gstPct,
                'gst_amount' => $gstAmt,
                'cgst_amount' => $cgst,
                'sgst_amount' => $sgst,
                'total_amount' => $packageAmt,
                'paid_amount' => $paidAmt,
                'due_amount' => $dueAmt,
                'payment_mode' => $mode,
                'payment_modes_raw' => [$mode],
                'payment_status' => $paymentStatus,
            ];
        });
    }

    /**
     * Fetch normalized Package & Counselling sales rows from MasterAppointment.
     */
    protected function fetchAppointmentSalesRows(?int $clinicId, ?string $rangeStart, ?string $rangeEnd, string $saleTypeFilter = 'all', ?int $staffScopeId = null)
    {
        $query = MasterAppointment::with([
            'clinic:id,clinic_code,name,branch_name',
            'customer:id,name,mobile',
            'packageServices.service:id,name,price,gst_rate',
            'payments:id,master_appointment_id,amount,service_discount,product_discount,payment_mode,payment_date',
            'sessions:id,master_appointment_id,service_id,payment_amount,payment_mode',
        ]);

        if ($clinicId) {
            $query->where('clinic_id', $clinicId);
        }
        if ($staffScopeId) {
            $allowedMasterIds = StaffScope::matchingMasterAppointmentIds($staffScopeId, $clinicId);
            $query->whereIn('master_appointments.id', ! empty($allowedMasterIds) ? $allowedMasterIds : [0]);
        }

        if ($saleTypeFilter === 'package') {
            $query->where(fn ($q) => $q->whereNull('booking_type')->orWhere('booking_type', '!=', 'counselling'));
        } elseif ($saleTypeFilter === 'counselling') {
            $query->where('booking_type', 'counselling');
        }

        if ($rangeStart) {
            $query->whereDate('appointment_date', '>=', $rangeStart);
        }
        if ($rangeEnd) {
            $query->whereDate('appointment_date', '<=', $rangeEnd);
        }

        return $query->get()->map(function (MasterAppointment $apt) {
            $isCounselling = $apt->booking_type === 'counselling';
            $totalAmt = round((float) ($apt->appointment_fees ?? 0), 2);
            $gstAmt = round((float) ($apt->gst_amount ?? 0), 2);
            $subtotal = $apt->subtotal_amount !== null
                ? round((float) $apt->subtotal_amount, 2)
                : round(max(0.0, $totalAmt - $gstAmt), 2);

            $gstPct = $apt->gst_percentage !== null
                ? round((float) $apt->gst_percentage, 2)
                : ($subtotal > 0 && $gstAmt > 0 ? round(($gstAmt / $subtotal) * 100, 2) : 0.0);

            $cgst = round($gstAmt / 2, 2);
            $sgst = round($gstAmt - $cgst, 2);

            $payments = $apt->payments ?? collect();
            $sessions = $apt->sessions ?? collect();

            if ($payments->isNotEmpty()) {
                $paidAmt = round((float) $payments->sum('amount'), 2);
                $discAmt = round((float) $payments->sum(fn ($p) => (float) ($p->service_discount ?? 0) + (float) ($p->product_discount ?? 0)), 2);
                $modesRaw = $payments->pluck('payment_mode')->filter()->values()->all();
            } else {
                $paidAmt = round((float) $sessions->sum('payment_amount'), 2);
                $discAmt = round((float) ($apt->packageServices?->sum('discount') ?? 0), 2);
                $modesRaw = $sessions->pluck('payment_mode')->filter()->values()->all();
            }

            $dueAmt = max(0.0, round($totalAmt - ($paidAmt + $discAmt), 2));
            $paymentStatus = ($totalAmt > 0 && $dueAmt <= 0.01)
                ? 'paid'
                : ($paidAmt > 0 || $discAmt > 0 ? 'partial' : 'unpaid');

            $uniqueModes = collect($modesRaw)->map(fn ($m) => trim((string) $m))->filter()->unique()->values()->all();
            $displayMode = empty($uniqueModes) ? ($paidAmt > 0 ? 'Recorded' : 'Unpaid') : implode(', ', $uniqueModes);

            $serviceItems = ($apt->packageServices ?? collect())->map(function ($ps) {
                $total = round((float) ($ps->service_fee ?? 0), 2);
                $gstAmt = round((float) ($ps->gst_amount ?? 0), 2);
                $gstRate = round((float) ($ps->gst_rate ?? $ps->service?->gst_rate ?? 0), 2);
                $computedSub = round((float) ($ps->unit_price ?? 0) * max(1, (int) ($ps->quantity ?? 1)) - (float) ($ps->discount ?? 0), 2);
                $taxable = $computedSub > 0 ? $computedSub : max(0.0, round($total - $gstAmt, 2));
                return [
                    'name' => $ps->service?->name ?: ($ps->treatment_details ?: 'Clinical Service'),
                    'qty' => (int) ($ps->quantity ?? 1),
                    'taxable' => $taxable,
                    'gst_rate' => $gstRate,
                    'gst_amount' => $gstAmt,
                    'total' => $total,
                ];
            })->values()->all();

            $itemsSummary = collect($serviceItems)->map(fn ($i) => $i['name'] . ($i['qty'] > 1 ? " (x{$i['qty']})" : ''))->implode(', ');
            if ($itemsSummary === '') {
                $itemsSummary = $apt->notes ?: ($isCounselling ? 'Counselling Consultation' : 'Clinical Package');
            }

            return [
                'uid' => 'pkg-' . $apt->id,
                'source_id' => $apt->id,
                'sale_type' => $isCounselling ? 'counselling' : 'package',
                'sale_type_label' => $isCounselling ? 'Counselling' : 'Package',
                'invoice_number' => $apt->appointment_number ?: ('APT-' . $apt->id),
                'sale_date' => $apt->appointment_date ? Carbon::parse($apt->appointment_date)->toDateString() : ($apt->created_at?->toDateString() ?? ''),
                'clinic_id' => $apt->clinic_id,
                'clinic_name' => $apt->clinic?->name ?: 'Main Clinic',
                'customer_name' => $apt->customer?->name ?: 'Walk-in Patient',
                'customer_mobile' => $apt->customer?->mobile ?: '',
                'items_summary' => $itemsSummary,
                'line_items' => $serviceItems,
                'subtotal' => $subtotal,
                'discount_amount' => $discAmt,
                'gst_percentage' => $gstPct,
                'gst_amount' => $gstAmt,
                'cgst_amount' => $cgst,
                'sgst_amount' => $sgst,
                'total_amount' => $totalAmt,
                'paid_amount' => $paidAmt,
                'due_amount' => $dueAmt,
                'payment_mode' => $displayMode,
                'payment_modes_raw' => $uniqueModes,
                'payment_status' => $paymentStatus,
            ];
        });
    }

    /**
     * Fetch normalized Retail Product Sales rows from ProductSale.
     */
    protected function fetchRetailSalesRows(?int $clinicId, ?string $rangeStart, ?string $rangeEnd, ?int $staffScopeId = null)
    {
        $query = ProductSale::with([
            'clinic:id,clinic_code,name,branch_name',
            'customer:id,name,mobile',
            'items:id,product_sale_id,product_name,quantity,unit_price,gst_percentage,discount,total_price',
            'payments:id,product_sale_id,amount,payment_mode,payment_date',
        ]);

        if ($clinicId) {
            $query->where('clinic_id', $clinicId);
        }
        if ($staffScopeId) {
            $allowedSaleIds = StaffScope::matchingProductSaleIds($staffScopeId, $clinicId);
            $query->whereIn('product_sales.id', ! empty($allowedSaleIds) ? $allowedSaleIds : [0]);
        }

        if ($rangeStart) {
            $query->whereDate('sale_date', '>=', $rangeStart);
        }
        if ($rangeEnd) {
            $query->whereDate('sale_date', '<=', $rangeEnd);
        }

        return $query->get()->map(function (ProductSale $sale) {
            $subtotal = round((float) ($sale->subtotal ?? 0), 2);
            $gstAmt = round((float) ($sale->tax_amount ?? 0), 2);
            $totalAmt = round((float) ($sale->total_amount ?? 0), 2);

            $cgst = round($gstAmt / 2, 2);
            $sgst = round($gstAmt - $cgst, 2);

            $items = $sale->items ?? collect();
            $itemGstRates = $items->pluck('gst_percentage')->filter(fn ($v) => $v !== null)->map(fn ($v) => round((float) $v, 2))->unique();
            if ($itemGstRates->count() === 1) {
                $gstPct = (float) $itemGstRates->first();
            } elseif ($subtotal > 0 && $gstAmt > 0) {
                $gstPct = round(($gstAmt / $subtotal) * 100, 2);
            } else {
                $gstPct = 0.0;
            }

            $itemDisc = (float) $items->sum('discount');
            $discAmt = round($itemDisc + (float) ($sale->discount_amount ?? 0), 2);

            $payments = $sale->payments ?? collect();
            $paidAmt = $payments->isNotEmpty()
                ? round((float) $payments->sum('amount'), 2)
                : round((float) ($sale->paid_amount ?? 0), 2);
            $dueAmt = max(0.0, round($totalAmt - $paidAmt, 2));

            $paymentStatus = ($totalAmt > 0 && $dueAmt <= 0.01)
                ? 'paid'
                : ($paidAmt > 0 ? 'partial' : 'unpaid');

            $modesRaw = $payments->isNotEmpty()
                ? $payments->pluck('payment_mode')->filter()->values()->all()
                : ($sale->payment_mode ? [$sale->payment_mode] : []);
            $uniqueModes = collect($modesRaw)->map(fn ($m) => trim((string) $m))->filter()->unique()->values()->all();
            $displayMode = empty($uniqueModes) ? ($paidAmt > 0 ? 'Cash' : 'Unpaid') : implode(', ', $uniqueModes);

            $lineItems = $items->map(function ($it) {
                $qty = max(1, (int) ($it->quantity ?? 1));
                $lineTotal = round((float) ($it->total_price ?? 0), 2);
                $rate = round((float) ($it->gst_percentage ?? 0), 2);
                $taxable = $rate > 0 ? round($lineTotal / (1 + ($rate / 100)), 2) : $lineTotal;
                $lineGst = round($lineTotal - $taxable, 2);
                return [
                    'name' => $it->product_name ?: 'Retail Product',
                    'qty' => $qty,
                    'taxable' => $taxable,
                    'gst_rate' => $rate,
                    'gst_amount' => $lineGst,
                    'total' => $lineTotal,
                ];
            })->values()->all();

            $itemsSummary = collect($lineItems)->map(fn ($i) => $i['name'] . " (x{$i['qty']})")->implode(', ');
            if ($itemsSummary === '') {
                $itemsSummary = 'Retail Product Sale';
            }

            return [
                'uid' => 'ret-' . $sale->id,
                'source_id' => $sale->id,
                'sale_type' => 'retail',
                'sale_type_label' => 'Retail',
                'invoice_number' => $sale->receipt_number ?: ($sale->sale_number ?: ('SL-' . $sale->id)),
                'sale_date' => $sale->sale_date ? Carbon::parse($sale->sale_date)->toDateString() : ($sale->created_at?->toDateString() ?? ''),
                'clinic_id' => $sale->clinic_id,
                'clinic_name' => $sale->clinic?->name ?: 'Main Clinic',
                'customer_name' => $sale->customer?->name ?: 'Walk-in Patient',
                'customer_mobile' => $sale->customer?->mobile ?: '',
                'items_summary' => $itemsSummary,
                'line_items' => $lineItems,
                'subtotal' => $subtotal,
                'discount_amount' => $discAmt,
                'gst_percentage' => $gstPct,
                'gst_amount' => $gstAmt,
                'cgst_amount' => $cgst,
                'sgst_amount' => $sgst,
                'total_amount' => $totalAmt,
                'paid_amount' => $paidAmt,
                'due_amount' => $dueAmt,
                'payment_mode' => $displayMode,
                'payment_modes_raw' => $uniqueModes,
                'payment_status' => $paymentStatus,
            ];
        });
    }

    protected function resolveClinicScope($user, $requestedClinicId): ?int
    {
        if ($user && ! empty($user->clinic_id)) {
            return (int) $user->clinic_id;
        }
        if ($requestedClinicId && $requestedClinicId !== 'all' && is_numeric($requestedClinicId)) {
            return (int) $requestedClinicId;
        }
        return null;
    }

    protected function getAccessibleClinics($user)
    {
        $query = Clinic::where('status', 'active')
            ->select('id', 'clinic_code', 'name', 'branch_name', 'location', 'city')
            ->orderBy('name');
        if ($user && ! empty($user->clinic_id)) {
            $query->where('id', (int) $user->clinic_id);
        }
        return $query->get();
    }

    /**
     * Resolve [startDate, endDate] strings for date presets or custom ranges.
     */
    protected function resolveDateRange(?string $preset, ?string $fromDate, ?string $toDate): array
    {
        $now = Carbon::now();

        if ($preset && ! in_array($preset, ['all_time', 'custom'], true)) {
            return match ($preset) {
                'today' => [$now->toDateString(), $now->toDateString()],
                'yesterday' => [$now->copy()->subDay()->toDateString(), $now->copy()->subDay()->toDateString()],
                'this_week' => [$now->copy()->startOfWeek()->toDateString(), $now->copy()->endOfWeek()->toDateString()],
                'last_7_days' => [$now->copy()->subDays(6)->toDateString(), $now->toDateString()],
                'this_month' => [$now->copy()->startOfMonth()->toDateString(), $now->copy()->endOfMonth()->toDateString()],
                'last_month' => [$now->copy()->subMonth()->startOfMonth()->toDateString(), $now->copy()->subMonth()->endOfMonth()->toDateString()],
                'last_30_days' => [$now->copy()->subDays(29)->toDateString(), $now->toDateString()],
                default => [null, null],
            };
        }

        if ($preset === 'all_time') {
            return [null, null];
        }

        $start = ($fromDate && preg_match('/^\d{4}-\d{2}-\d{2}$/', $fromDate)) ? $fromDate : null;
        $end = ($toDate && preg_match('/^\d{4}-\d{2}-\d{2}$/', $toDate)) ? $toDate : null;
        return [$start, $end];
    }

    protected function matchesPaymentModeFilter(string $mode, string $filter): bool
    {
        $lower = strtolower(trim($mode));
        if ($filter === 'finance') {
            return str_contains($lower, 'finance') || in_array($lower, ['emi', 'bajaj', 'fibe'], true);
        }
        if (in_array($filter, ['bank', 'bank_transfer'], true)) {
            return in_array($lower, ['bank', 'bank_transfer'], true);
        }
        return $lower === $filter;
    }
}
