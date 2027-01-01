<?php

namespace App\Http\Controllers\Api\SuperAdmin;

use App\Http\Controllers\Controller;
use App\Models\Admin;
use App\Models\AdminActivityLog;
use App\Models\AppointmentSession;
use App\Models\Clinic;
use App\Models\Customer;
use App\Models\InventoryBrand;
use App\Models\InventoryCategory;
use App\Models\InventoryProduct;
use App\Models\InventoryStockLog;
use App\Models\MasterAppointment;
use App\Models\Payout;
use App\Models\ProductSale;
use App\Models\Refund;
use App\Models\SalesMember;
use App\Models\Service;
use App\Models\Staff;
use App\Models\Vendor;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class SuperAdminDashboardController extends Controller
{
    /**
     * Get comprehensive dashboard statistics and recent records for Super Admin,
     * fully mirroring all sidebar modules with 100% real database data.
     */
    public function index(Request $request): JsonResponse
    {
        // 0. Clinic Network Metrics & Latest 3 Clinics
        $totalClinics = Clinic::count();
        $activeClinics = Clinic::where('status', Clinic::STATUS_ACTIVE)->count();
        $inactiveClinics = Clinic::where('status', Clinic::STATUS_INACTIVE)->count();
        $latestClinics = Clinic::withCount(['admins', 'staff', 'products', 'salesMembers'])
            ->latest()
            ->take(3)
            ->get([
                'id',
                'clinic_code',
                'name',
                'branch_name',
                'location',
                'address',
                'city',
                'state',
                'postal_code',
                'country',
                'phone',
                'alternate_phone',
                'email',
                'contact_person',
                'status',
                'created_at',
            ]);

        // 1. Admin Management Metrics
        $totalAdmins = Admin::count();
        $activeAdmins = Admin::where('status', Admin::STATUS_ACTIVE)
            ->orWhere(function ($q) {
                $q->whereNull('status')->where('is_active', true);
            })->count();
        $blockedAdmins = Admin::where('status', Admin::STATUS_BLOCKED)->count();
        $inactiveAdmins = Admin::where('status', Admin::STATUS_INACTIVE)
            ->orWhere(function ($q) {
                $q->whereNull('status')->where('is_active', false);
            })->count();

        // 2. Staff Management Metrics
        $totalStaff = Staff::count();
        $activeStaff = Staff::where('status', Staff::STATUS_ACTIVE)->count();
        $inactiveStaff = Staff::where('status', Staff::STATUS_INACTIVE)->count();
        $blockedStaff = Staff::where('status', Staff::STATUS_BLOCKED)->count();
        $staffDepartmentsCount = Staff::whereNotNull('department')
            ->where('department', '!=', '')
            ->distinct('department')
            ->count('department');

        // 3. Vendor Management Metrics
        $totalVendors = Vendor::count();
        $activeVendors = Vendor::where('status', Vendor::STATUS_ACTIVE)->count();
        $inactiveVendors = Vendor::where('status', Vendor::STATUS_INACTIVE)->count();
        $blockedVendors = Vendor::where('status', Vendor::STATUS_BLOCKED)->count();
        $vendorTypesCount = Vendor::whereNotNull('vendor_type')
            ->where('vendor_type', '!=', '')
            ->distinct('vendor_type')
            ->count('vendor_type');

        // 4. Sales Team Management Metrics
        $totalSales = SalesMember::count();
        $activeSales = SalesMember::where('status', SalesMember::STATUS_ACTIVE)->count();
        $inactiveSales = SalesMember::where('status', SalesMember::STATUS_INACTIVE)->count();
        $blockedSales = SalesMember::where('status', SalesMember::STATUS_BLOCKED)->count();
        $salesTerritoriesCount = SalesMember::whereNotNull('territory')
            ->where('territory', '!=', '')
            ->distinct('territory')
            ->count('territory');

        // High-level workforce aggregations
        $totalPersonnel = $totalAdmins + $totalStaff + $totalVendors + $totalSales;
        $totalActive = $activeAdmins + $activeStaff + $activeVendors + $activeSales;
        $totalInactive = $inactiveAdmins + $inactiveStaff + $inactiveVendors + $inactiveSales;
        $totalBlocked = $blockedAdmins + $blockedStaff + $blockedVendors + $blockedSales;
        $activeRate = $totalPersonnel > 0 ? round(($totalActive / $totalPersonnel) * 100, 1) : 100.0;

        // 5. Inventory Management Metrics
        $totalInventoryProducts = InventoryProduct::count();
        $totalInventoryUnits = (int) InventoryProduct::sum('quantity');
        $totalInventoryValuation = (float) (InventoryProduct::selectRaw('SUM(quantity * buy_price) as total_val')->value('total_val') ?? 0);
        $lowStockProductsCount = InventoryProduct::where(function ($q) {
            $q->whereColumn('quantity', '<=', 'low_stock_threshold')
                ->orWhere('quantity', '<=', 0);
        })->count();
        $totalCategories = InventoryCategory::count();
        $totalBrands = InventoryBrand::count();
        $totalStockLogs = InventoryStockLog::count();

        // 6. Clinical Appointments & OPD Metrics (Including Today's Real Appointments)
        $totalCustomers = Customer::count();
        $totalMasterAppointments = MasterAppointment::count();
        $totalAppointmentSessions = AppointmentSession::count();
        $totalServices = Service::count();

        $today = Carbon::today();
        $todayAppointmentsCount = MasterAppointment::whereDate('appointment_date', $today)->count();
        $todaySessionsCount = AppointmentSession::whereDate('session_date', $today)->count();
        $todayCompletedSessions = AppointmentSession::whereDate('session_date', $today)->where('status', AppointmentSession::STATUS_COMPLETED)->count();
        $todayPendingSessions = AppointmentSession::whereDate('session_date', $today)->where('status', AppointmentSession::STATUS_PENDING)->count();

        $sessionsPending = AppointmentSession::where('status', AppointmentSession::STATUS_PENDING)->count();
        $sessionsInProgress = AppointmentSession::where('status', AppointmentSession::STATUS_IN_PROGRESS)->count();
        $sessionsCompleted = AppointmentSession::where('status', AppointmentSession::STATUS_COMPLETED)->count();
        $sessionsCancelled = AppointmentSession::where('status', AppointmentSession::STATUS_CANCELLED)->count();

        // 6b. Category-wise breakdown: Package vs Consultation (Counselling) vs Retail Product
        $packageMasterFilter = function ($q) {
            $q->whereNull('booking_type')->orWhere('booking_type', '!=', 'counselling');
        };
        $counsellingMasterFilter = function ($q) {
            $q->where('booking_type', 'counselling');
        };

        $packageCount = MasterAppointment::where($packageMasterFilter)->count();
        $packageTodayCount = MasterAppointment::where($packageMasterFilter)->whereDate('appointment_date', $today)->count();
        $packageBookedValue = (float) (MasterAppointment::where($packageMasterFilter)->sum('appointment_fees') ?? 0);
        $packageSessionsQuery = AppointmentSession::whereHas('masterAppointment', $packageMasterFilter);
        $packageSessionsTotal = (clone $packageSessionsQuery)->count();
        $packageTodaySessions = (clone $packageSessionsQuery)->whereDate('session_date', $today)->count();
        $packageTodayCompleted = (clone $packageSessionsQuery)->whereDate('session_date', $today)->where('status', AppointmentSession::STATUS_COMPLETED)->count();
        $packagePending = (clone $packageSessionsQuery)->where('status', AppointmentSession::STATUS_PENDING)->count();
        $packageInProgress = (clone $packageSessionsQuery)->where('status', AppointmentSession::STATUS_IN_PROGRESS)->count();
        $packageCompleted = (clone $packageSessionsQuery)->where('status', AppointmentSession::STATUS_COMPLETED)->count();
        $packageCancelled = (clone $packageSessionsQuery)->where('status', AppointmentSession::STATUS_CANCELLED)->count();

        $consultationCount = MasterAppointment::where($counsellingMasterFilter)->count();
        $consultationTodayCount = MasterAppointment::where($counsellingMasterFilter)->whereDate('appointment_date', $today)->count();
        $consultationBookedValue = (float) (MasterAppointment::where($counsellingMasterFilter)->sum('appointment_fees') ?? 0);
        $consultationSessionsQuery = AppointmentSession::whereHas('masterAppointment', $counsellingMasterFilter);
        $consultationSessionsTotal = (clone $consultationSessionsQuery)->count();
        $consultationTodaySessions = (clone $consultationSessionsQuery)->whereDate('session_date', $today)->count();
        $consultationTodayCompleted = (clone $consultationSessionsQuery)->whereDate('session_date', $today)->where('status', AppointmentSession::STATUS_COMPLETED)->count();
        $consultationPending = (clone $consultationSessionsQuery)->where('status', AppointmentSession::STATUS_PENDING)->count();
        $consultationInProgress = (clone $consultationSessionsQuery)->where('status', AppointmentSession::STATUS_IN_PROGRESS)->count();
        $consultationCompleted = (clone $consultationSessionsQuery)->where('status', AppointmentSession::STATUS_COMPLETED)->count();
        $consultationCancelled = (clone $consultationSessionsQuery)->where('status', AppointmentSession::STATUS_CANCELLED)->count();

        $retailCount = ProductSale::count();
        $retailTodayCount = ProductSale::whereDate('sale_date', $today)->count();
        $retailTotalValue = (float) (ProductSale::sum('total_amount') ?? 0);
        $retailReceivedValue = (float) (ProductSale::sum('paid_amount') ?? 0);
        $retailCancelled = ProductSale::where(function ($q) {
            $q->where('receipt_status', 'cancelled')->orWhere('payment_status', 'cancelled');
        })->count();
        $retailNotCancelled = function ($q) {
            $q->where(function ($sub) {
                $sub->whereNull('receipt_status')->orWhere('receipt_status', '!=', 'cancelled');
            })->where(function ($sub) {
                $sub->whereNull('payment_status')->orWhere('payment_status', '!=', 'cancelled');
            });
        };
        $retailCompleted = ProductSale::where($retailNotCancelled)->where('payment_status', 'paid')->count();
        $retailInProgress = ProductSale::where($retailNotCancelled)->where('payment_status', 'partial')->count();
        $retailPending = ProductSale::where($retailNotCancelled)->whereIn('payment_status', ['unpaid', 'pending'])->count();
        $retailTodayCompleted = ProductSale::where($retailNotCancelled)->whereDate('sale_date', $today)->where('payment_status', 'paid')->count();

        // 7. Clinical Revenue & Financial Ledger Metrics (Real Database Computations)
        $totalBookedValue = (float) (MasterAppointment::sum('appointment_fees') ?? 0);
        $todayBookedValue = (float) (MasterAppointment::whereDate('appointment_date', $today)->sum('appointment_fees') ?? 0);

        $clinicalCategoryBreakdown = [
            'all' => [
                'count' => $totalMasterAppointments,
                'today_count' => $todayAppointmentsCount,
                'sessions_total' => $totalAppointmentSessions,
                'today_sessions' => $todaySessionsCount,
                'today_completed' => $todayCompletedSessions,
                'pending' => $sessionsPending,
                'in_progress' => $sessionsInProgress,
                'completed' => $sessionsCompleted,
                'cancelled' => $sessionsCancelled,
                'total_value' => $totalBookedValue,
            ],
            'package' => [
                'count' => $packageCount,
                'today_count' => $packageTodayCount,
                'sessions_total' => $packageSessionsTotal,
                'today_sessions' => $packageTodaySessions,
                'today_completed' => $packageTodayCompleted,
                'pending' => $packagePending,
                'in_progress' => $packageInProgress,
                'completed' => $packageCompleted,
                'cancelled' => $packageCancelled,
                'total_value' => $packageBookedValue,
            ],
            'consultation' => [
                'count' => $consultationCount,
                'today_count' => $consultationTodayCount,
                'sessions_total' => $consultationSessionsTotal,
                'today_sessions' => $consultationTodaySessions,
                'today_completed' => $consultationTodayCompleted,
                'pending' => $consultationPending,
                'in_progress' => $consultationInProgress,
                'completed' => $consultationCompleted,
                'cancelled' => $consultationCancelled,
                'total_value' => $consultationBookedValue,
            ],
            'retail' => [
                'count' => $retailCount,
                'today_count' => $retailTodayCount,
                'sessions_total' => $retailCount,
                'today_sessions' => $retailTodayCount,
                'today_completed' => $retailTodayCompleted,
                'pending' => $retailPending,
                'in_progress' => $retailInProgress,
                'completed' => $retailCompleted,
                'cancelled' => $retailCancelled,
                'total_value' => $retailTotalValue,
                'received_value' => $retailReceivedValue,
            ],
        ];

        $aptPaymentsTotal = (float) (\App\Models\AppointmentPayment::sum('amount') ?? 0);
        $aptPaymentsToday = (float) (\App\Models\AppointmentPayment::whereDate('payment_date', $today)->sum('amount') ?? 0);
        $sessionPaidTotal = (float) (AppointmentSession::whereNotNull('payment_amount')->sum('payment_amount') ?? 0);
        $sessionPaidToday = (float) (AppointmentSession::whereDate('payment_date', $today)->whereNotNull('payment_amount')->sum('payment_amount') ?? 0);
        $totalRefundsAmount = round((float) (Refund::sum('refund_amount') ?? 0), 2);
        $todayRefundsAmount = round((float) (Refund::whereDate('refund_date', $today)->sum('refund_amount') ?? 0), 2);
        $totalCollectionsReceived = round(max(0.0, ($aptPaymentsTotal > 0 ? $aptPaymentsTotal : $sessionPaidTotal) - $totalRefundsAmount), 2);
        $todayCollectionsReceived = round(max(0.0, ($aptPaymentsToday > 0 ? $aptPaymentsToday : $sessionPaidToday) - $todayRefundsAmount), 2);

        $totalStaffCommission = (float) (Payout::where('payout_type', Payout::TYPE_STAFF)->sum('total_amount') ?? 0);
        $todayStaffCommission = (float) (Payout::where('payout_type', Payout::TYPE_STAFF)->whereDate('payout_date', $today)->whereIn('status', [Payout::STATUS_COMPLETED, Payout::STATUS_PARTIAL])->sum('paid_amount') ?? 0);

        // Staff Business Volume (strictly completed clinical service slots only; pending slots excluded)
        $todayStr = $today->toDateString();
        $completedStaffSessions = DB::table('appointment_sessions as s')
            ->leftJoin('master_appointment_services as mas', 'mas.id', '=', 's.master_appointment_service_id')
            ->leftJoin('services as srv', 'srv.id', '=', 's.service_id')
            ->where('s.status', AppointmentSession::STATUS_COMPLETED)
            ->where(function ($q) {
                $q->whereNotNull('s.executed_by_staff_id')
                    ->orWhereNotNull('s.staff_id');
            })
            ->get([
                's.consultation_fee',
                's.session_date',
                's.updated_at',
                'mas.slots as mas_slots',
                'mas.service_fee as mas_fee',
                'mas.per_slot_fee as mas_per_slot',
                'srv.price as srv_price',
                'srv.slots as srv_slots',
                'srv.per_slot_price as srv_per_slot',
            ]);

        $totalStaffBusinessVolume = 0.0;
        $todayStaffBusinessVolume = 0.0;
        $completedStaffSlotsCount = 0;
        $todayCompletedStaffSlotsCount = 0;

        foreach ($completedStaffSessions as $cs) {
            $slotVolume = 0.0;
            if ($cs->consultation_fee !== null && (float) $cs->consultation_fee > 0) {
                $slotVolume = round((float) $cs->consultation_fee, 2);
            } elseif ($cs->mas_per_slot !== null && (float) $cs->mas_per_slot > 0) {
                $slotVolume = round((float) $cs->mas_per_slot, 2);
            } elseif ((float) ($cs->mas_fee ?? 0) > 0) {
                $slotVolume = round((float) $cs->mas_fee / max(1, (int) ($cs->mas_slots ?? 1)), 2);
            } elseif ($cs->srv_per_slot !== null && (float) $cs->srv_per_slot > 0) {
                $slotVolume = round((float) $cs->srv_per_slot, 2);
            } elseif ((float) ($cs->srv_price ?? 0) > 0) {
                $slotVolume = round((float) $cs->srv_price / max(1, (int) ($cs->srv_slots ?? 1)), 2);
            }

            $perSlot = $cs->mas_per_slot !== null
                ? (float) $cs->mas_per_slot
                : ($cs->srv_per_slot !== null ? (float) $cs->srv_per_slot : 0.0);
            $slotsInSession = ($perSlot > 0 && (float) ($cs->consultation_fee ?? 0) > $perSlot)
                ? max(1, (int) round((float) $cs->consultation_fee / $perSlot))
                : 1;
            $totalStaffBusinessVolume += $slotVolume;
            $completedStaffSlotsCount += $slotsInSession;

            $effRaw = $cs->session_date ?: $cs->updated_at;
            $effDate = $effRaw ? substr((string) $effRaw, 0, 10) : null;
            if ($effDate === $todayStr) {
                $todayStaffBusinessVolume += $slotVolume;
                $todayCompletedStaffSlotsCount += $slotsInSession;
            }
        }

        $totalStaffBusinessVolume = round($totalStaffBusinessVolume, 2);
        $todayStaffBusinessVolume = round($todayStaffBusinessVolume, 2);

        // 8. Payout Management Metrics
        $totalPayouts = Payout::count();
        $staffPayoutsCount = Payout::where('payout_type', Payout::TYPE_STAFF)->count();
        $staffPayoutsDisbursed = (float) (Payout::where('payout_type', Payout::TYPE_STAFF)->whereIn('status', [Payout::STATUS_COMPLETED, Payout::STATUS_PARTIAL])->sum('paid_amount') ?? 0);
        $staffPayoutsPending = (float) (Payout::where('payout_type', Payout::TYPE_STAFF)->whereIn('status', [Payout::STATUS_PENDING, Payout::STATUS_PARTIAL])->sum('balance_amount') ?? 0);
        $vendorPayoutsCount = Payout::where('payout_type', Payout::TYPE_VENDOR)->count();
        $vendorPayoutsDisbursed = (float) (Payout::where('payout_type', Payout::TYPE_VENDOR)->whereIn('status', [Payout::STATUS_COMPLETED, Payout::STATUS_PARTIAL])->sum('paid_amount') ?? 0);
        $totalVendorBill = (float) (\App\Models\InventoryStockLog::where('type', 'purchase')->whereNotNull('vendor_id')->selectRaw('SUM(quantity * buy_price) as total_val')->value('total_val') ?? 0);
        $vendorPayoutsPending = max(0, $totalVendorBill - $vendorPayoutsDisbursed);
        $salesPayoutsCount = Payout::where('payout_type', Payout::TYPE_SALES)->count();
        $salesPayoutsDisbursed = (float) (Payout::where('payout_type', Payout::TYPE_SALES)->whereIn('status', [Payout::STATUS_COMPLETED, Payout::STATUS_PARTIAL])->sum('paid_amount') ?? 0);
        $salesPayoutsPending = (float) (Payout::where('payout_type', Payout::TYPE_SALES)->whereIn('status', [Payout::STATUS_PENDING, Payout::STATUS_PARTIAL])->sum('balance_amount') ?? 0);
        $totalDisbursed = $staffPayoutsDisbursed + $vendorPayoutsDisbursed + $salesPayoutsDisbursed;
        $pendingPayoutLiabilities = (float) (Payout::whereIn('status', [Payout::STATUS_PENDING, Payout::STATUS_PARTIAL])->sum('balance_amount') ?? 0);

        // 8. Dynamic Growth Trend Data (Computed 100% from real database timestamps)
        $monthlyGrowthTrend = [];
        for ($i = 5; $i >= 0; $i--) {
            $monthObj = Carbon::now()->subMonths($i);
            $monthStart = $monthObj->copy()->startOfMonth();
            $monthEnd = $monthObj->copy()->endOfMonth();
            $monthLabel = $monthObj->format('M');

            $personnelCount = Admin::whereBetween('created_at', [$monthStart, $monthEnd])->count()
                + Staff::whereBetween('created_at', [$monthStart, $monthEnd])->count()
                + Vendor::whereBetween('created_at', [$monthStart, $monthEnd])->count()
                + SalesMember::whereBetween('created_at', [$monthStart, $monthEnd])->count();

            $monthlyGrowthTrend[] = [
                'label' => $monthLabel,
                'value' => $personnelCount,
                'display' => "{$personnelCount} accounts",
            ];
        }

        $departmentBreakdown = [
            ['label' => 'Admins', 'value' => $totalAdmins, 'display' => "{$totalAdmins} Admins"],
            ['label' => 'Staff', 'value' => $totalStaff, 'display' => "{$totalStaff} Staff"],
            ['label' => 'Vendors', 'value' => $totalVendors, 'display' => "{$totalVendors} Vendors"],
            ['label' => 'Sales', 'value' => $totalSales, 'display' => "{$totalSales} Reps"],
            ['label' => 'Products', 'value' => $totalInventoryProducts, 'display' => "{$totalInventoryProducts} Products"],
        ];

        // 9. Recent Records for Each Module (Real DB Data)
        $recentAdmins = Admin::latest()
            ->take(5)
            ->get(['id', 'name', 'email', 'status', 'is_active', 'created_at']);

        $recentStaff = Staff::latest()
            ->take(5)
            ->get(['id', 'staff_code', 'name', 'email', 'department', 'designation', 'status', 'created_at']);

        $allStaffRatings = Staff::computeRatingsMap(Staff::pluck('id')->all());
        $recentStaff->transform(function (Staff $st) use ($allStaffRatings) {
            $r = $allStaffRatings[(int) $st->id] ?? ['avg_rating' => 0.0, 'rating_count' => 0];
            $st->setAttribute('avg_rating', $r['avg_rating']);
            $st->setAttribute('rating_count', $r['rating_count']);

            return $st;
        });
        $ratedRows = collect($allStaffRatings)->filter(fn ($r) => ($r['rating_count'] ?? 0) > 0);
        $overallStaffAvgRating = $ratedRows->isNotEmpty()
            ? round((float) $ratedRows->avg('avg_rating'), 2)
            : 0.0;
        $overallStaffReviewsCount = (int) $ratedRows->sum('rating_count');

        $recentVendors = Vendor::latest()
            ->take(5)
            ->get(['id', 'vendor_code', 'vendor_name', 'company_name', 'email', 'vendor_type', 'status', 'created_at']);

        $recentSales = SalesMember::latest()
            ->take(5)
            ->get(['id', 'sales_code', 'name', 'email', 'territory', 'designation', 'status', 'created_at']);

        $recentAppointments = MasterAppointment::with([
            'customer:id,name,email,mobile',
            'sessions:id,master_appointment_id,status,session_date,session_time,payment_amount',
            'payments:id,master_appointment_id,amount,service_discount,product_discount',
        ])
            ->orderByDesc('appointment_date')
            ->orderByDesc('id')
            ->take(5)
            ->get(['id', 'appointment_number', 'customer_id', 'appointment_date', 'appointment_fees', 'created_at']);

        $lowStockProducts = InventoryProduct::where(function ($q) {
            $q->whereColumn('quantity', '<=', 'low_stock_threshold')
                ->orWhere('quantity', '<=', 0);
        })
            ->with(['category:id,name', 'brand:id,name'])
            ->latest()
            ->take(5)
            ->get(['id', 'product_name', 'category_id', 'brand_id', 'quantity', 'low_stock_threshold', 'buy_price', 'status']);

        $recentPayouts = Payout::with([
            'staff:id,name,staff_code',
            'vendor:id,vendor_name,company_name',
        ])
            ->latest()
            ->take(5)
            ->get(['id', 'payout_number', 'payout_type', 'staff_id', 'vendor_id', 'paid_amount', 'total_amount', 'balance_amount', 'status', 'payout_date']);

        $recentActivity = AdminActivityLog::latest()
            ->take(8)
            ->get([
                'id',
                'actor_type',
                'actor_id',
                'action',
                'description',
                'ip_address',
                'created_at',
            ]);

        return response()->json([
            'summary' => [
                'total_clinics' => $totalClinics,
                'active_clinics' => $activeClinics,
                'total_personnel' => $totalPersonnel,
                'total_active' => $totalActive,
                'total_inactive' => $totalInactive,
                'total_blocked' => $totalBlocked,
                'active_rate' => $activeRate,
                'total_inventory_products' => $totalInventoryProducts,
                'total_inventory_units' => $totalInventoryUnits,
                'total_inventory_valuation' => $totalInventoryValuation,
                'low_stock_products_count' => $lowStockProductsCount,
                'total_customers' => $totalCustomers,
                'total_master_appointments' => $totalMasterAppointments,
                'total_appointment_sessions' => $totalAppointmentSessions,
                'today_appointments_count' => $todayAppointmentsCount,
                'today_sessions_count' => $todaySessionsCount,
                'today_completed_sessions' => $todayCompletedSessions,
                'today_pending_sessions' => $todayPendingSessions,
                'total_services' => $totalServices,
                'total_booked_value' => $totalBookedValue,
                'today_booked_value' => $todayBookedValue,
                'total_collections_received' => $totalCollectionsReceived,
                'today_collections_received' => $todayCollectionsReceived,
                'total_refunds_amount' => $totalRefundsAmount,
                'today_refunds_amount' => $todayRefundsAmount,
                'total_staff_commission' => $totalStaffCommission,
                'today_staff_commission' => $todayStaffCommission,
                'total_staff_business_volume' => $totalStaffBusinessVolume,
                'today_staff_business_volume' => $todayStaffBusinessVolume,
                'completed_staff_slots_count' => $completedStaffSlotsCount,
                'today_completed_staff_slots_count' => $todayCompletedStaffSlotsCount,
                'total_payouts' => $totalPayouts,
                'total_disbursed' => $totalDisbursed,
                'pending_payout_liabilities' => $pendingPayoutLiabilities,
            ],
            'modules' => [
                'clinics' => [
                    'label' => 'Clinic Network',
                    'total' => $totalClinics,
                    'active' => $activeClinics,
                    'inactive' => $inactiveClinics,
                    'active_rate' => $totalClinics > 0 ? round(($activeClinics / $totalClinics) * 100, 1) : 100,
                    'details_url' => '/superadmin/clinics',
                    'create_url' => '/superadmin/clinics/create',
                    'list' => $latestClinics,
                ],
                'admins' => [
                    'label' => 'Admin Management',
                    'total' => $totalAdmins,
                    'active' => $activeAdmins,
                    'inactive' => $inactiveAdmins,
                    'blocked' => $blockedAdmins,
                    'active_rate' => $totalAdmins > 0 ? round(($activeAdmins / $totalAdmins) * 100, 1) : 100,
                    'details_url' => '/superadmin/admin-management/details',
                    'create_url' => '/superadmin/admin-management/create',
                    'recent' => $recentAdmins,
                ],
                'staff' => [
                    'label' => 'Staff Management',
                    'total' => $totalStaff,
                    'active' => $activeStaff,
                    'inactive' => $inactiveStaff,
                    'blocked' => $blockedStaff,
                    'departments_count' => $staffDepartmentsCount,
                    'active_rate' => $totalStaff > 0 ? round(($activeStaff / $totalStaff) * 100, 1) : 100,
                    'avg_rating' => $overallStaffAvgRating,
                    'rating_count' => $overallStaffReviewsCount,
                    'details_url' => '/superadmin/staff-management/details',
                    'create_url' => '/superadmin/staff-management/create',
                    'recent' => $recentStaff,
                ],
                'vendors' => [
                    'label' => 'Vendor Management',
                    'total' => $totalVendors,
                    'active' => $activeVendors,
                    'inactive' => $inactiveVendors,
                    'blocked' => $blockedVendors,
                    'types_count' => $vendorTypesCount,
                    'active_rate' => $totalVendors > 0 ? round(($activeVendors / $totalVendors) * 100, 1) : 100,
                    'details_url' => '/superadmin/vendors',
                    'create_url' => '/superadmin/vendors/create',
                    'recent' => $recentVendors,
                ],
                'sales_team' => [
                    'label' => 'Sales Team Management',
                    'total' => $totalSales,
                    'active' => $activeSales,
                    'inactive' => $inactiveSales,
                    'blocked' => $blockedSales,
                    'territories_count' => $salesTerritoriesCount,
                    'active_rate' => $totalSales > 0 ? round(($activeSales / $totalSales) * 100, 1) : 100,
                    'details_url' => '/superadmin/sales-members',
                    'create_url' => '/superadmin/sales-members/create',
                    'recent' => $recentSales,
                ],
                'inventory' => [
                    'label' => 'Inventory Management',
                    'total_products' => $totalInventoryProducts,
                    'total_units' => $totalInventoryUnits,
                    'total_valuation' => $totalInventoryValuation,
                    'low_stock_count' => $lowStockProductsCount,
                    'categories_count' => $totalCategories,
                    'brands_count' => $totalBrands,
                    'stock_logs_count' => $totalStockLogs,
                    'overview_url' => '/superadmin/inventory/overview',
                    'products_url' => '/superadmin/inventory/products',
                    'stocks_url' => '/superadmin/inventory/stocks',
                    'low_stock_items' => $lowStockProducts,
                ],
                'clinical' => [
                    'label' => 'Appointments & Clinical Reports',
                    'total_customers' => $totalCustomers,
                    'total_master_appointments' => $totalMasterAppointments,
                    'total_sessions' => $totalAppointmentSessions,
                    'today_appointments' => $todayAppointmentsCount,
                    'today_sessions' => $todaySessionsCount,
                    'today_completed' => $todayCompletedSessions,
                    'today_pending' => $todayPendingSessions,
                    'total_services' => $totalServices,
                    'total_booked_value' => $totalBookedValue,
                    'today_booked_value' => $todayBookedValue,
                    'total_collections_received' => $totalCollectionsReceived,
                    'today_collections_received' => $todayCollectionsReceived,
                    'total_staff_commission' => $totalStaffCommission,
                    'today_staff_commission' => $todayStaffCommission,
                    'total_staff_business_volume' => $totalStaffBusinessVolume,
                    'today_staff_business_volume' => $todayStaffBusinessVolume,
                    'completed_staff_slots_count' => $completedStaffSlotsCount,
                    'today_completed_staff_slots_count' => $todayCompletedStaffSlotsCount,
                    'sessions_pending' => $sessionsPending,
                    'sessions_in_progress' => $sessionsInProgress,
                    'sessions_completed' => $sessionsCompleted,
                    'sessions_cancelled' => $sessionsCancelled,
                    'breakdown' => $clinicalCategoryBreakdown,
                    'appointment_reports_url' => '/superadmin/reports/appointments',
                    'session_reports_url' => '/superadmin/reports/sessions',
                    'recent_appointments' => $recentAppointments,
                ],
                'payouts' => [
                    'label' => 'Payout Management',
                    'total_payouts' => $totalPayouts,
                    'staff_disbursed' => $staffPayoutsDisbursed,
                    'staff_pending' => $staffPayoutsPending,
                    'staff_count' => $staffPayoutsCount,
                    'vendor_disbursed' => $vendorPayoutsDisbursed,
                    'vendor_pending' => $vendorPayoutsPending,
                    'vendor_count' => $vendorPayoutsCount,
                    'sales_disbursed' => $salesPayoutsDisbursed,
                    'sales_pending' => $salesPayoutsPending,
                    'sales_count' => $salesPayoutsCount,
                    'total_disbursed' => $totalDisbursed,
                    'pending_liabilities' => $pendingPayoutLiabilities,
                    // 'staff_payouts_url' => '/superadmin/payouts/staff',
                    'vendor_payouts_url' => '/superadmin/payouts/vendors',
                    'sales_payouts_url' => '/superadmin/payouts/sales',
                    // 'ledger_url' => '/superadmin/payouts/ledger',
                    'recent_payouts' => $recentPayouts,
                ],
            ],
            'charts' => [
                'growth_trend' => $monthlyGrowthTrend,
                'department_breakdown' => $departmentBreakdown,
                'workforce_donut' => [
                    ['label' => 'Administrators', 'value' => $totalAdmins, 'color' => '#3b82f6', 'dotClass' => 'bg-blue-500'],
                    ['label' => 'Staff', 'value' => $totalStaff, 'color' => '#10b981', 'dotClass' => 'bg-emerald-500'],
                    ['label' => 'Vendors & Suppliers', 'value' => $totalVendors, 'color' => '#f59e0b', 'dotClass' => 'bg-amber-500'],
                    // ['label' => 'Sales Team', 'value' => $totalSales, 'color' => '#8b5cf6', 'dotClass' => 'bg-purple-500'],
                ],
                'stock_health_donut' => [
                    ['label' => 'Optimal Stock', 'value' => max(0, $totalInventoryProducts - $lowStockProductsCount), 'color' => '#10b981', 'dotClass' => 'bg-emerald-500'],
                    ['label' => 'Low Stock / Alert', 'value' => $lowStockProductsCount, 'color' => '#f59e0b', 'dotClass' => 'bg-amber-500'],
                ],
            ],
            // Backward compatibility
            'stats' => [
                'total_admins' => $totalAdmins,
                'active_admins' => $activeAdmins,
                'inactive_admins' => $inactiveAdmins,
            ],
            'recent_admins' => $recentAdmins,
            'recent_activity' => $recentActivity,
        ]);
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
