import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Users,
  Calendar,
  Clock,
  CheckCircle2,
  FolderTree,
  IndianRupee,
  TrendingUp,
  UserPlus,
  Zap,
  CalendarPlus,
  Boxes,
  Eye,
  AlertTriangle,
  Activity,
  ChevronRight,
  RefreshCw,
  CreditCard,
  Landmark,
  Smartphone,
  Wallet,
  Stethoscope,
  ShieldCheck,
  Award,
  FileText,
  Package,
  ArrowUpRight,
  ChevronDown,
  Building2,
  Lock,
  MapPin,
  Phone,
  XCircle,
  Star,
  ShoppingBag,
  BookmarkPlus,
} from 'lucide-react';
import StatCard from '../../components/StatCard';
import DashboardSkeleton from '../../components/DashboardSkeleton';
import StaffRatingBadge from '../../components/StaffRatingBadge';
import { TableFetchOverlay } from '../../components/TableLoader';
import TablePagination, { paginateRows } from '../../components/TablePagination';
import adminService from '../../services/adminService';
import adminMasterAppointmentService from '../../services/adminMasterAppointmentService';
import adminInventoryService from '../../services/adminInventoryService';
import { useAdminAuth } from '../../features/auth/AdminAuthContext';
import { hasStaffPermission, hasAnyStaffPermission } from '../../utils/staffPermissions';
import {
  ClinicBannerBackground,
  ClinicHeartbeatLine,
} from '../../components/ClinicArtwork';
import {
  SplineAreaChart,
  MultiSegmentDonut,
} from '../../components/MiniCharts';
import { getIndianGreeting } from '../../utils/timeGreeting';

export default function AdminDashboardPage() {
  const { user, updateUser } = useAdminAuth();

  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [dashboardData, setDashboardData] = useState(null);
  const [appointmentStats, setAppointmentStats] = useState(null);
  const [categoryStats, setCategoryStats] = useState(null);
  const [inventoryStats, setInventoryStats] = useState(null);

  // Live Queue Tab Filter: 'all' | 'in_progress' | 'pending' | 'completed'
  const [queueTab, setQueueTab] = useState('all');
  const [queueScope, setQueueScope] = useState('mine');
  const [queuePage, setQueuePage] = useState(1);
  const [queuePerPage, setQueuePerPage] = useState(10);

  // Collapsible Dropdown for System Audit & Activity Feed
  const [activityFeedOpen, setActivityFeedOpen] = useState(false);

  const loadAllDashboardData = useCallback(async (refresh = false) => {
    if (refresh) {
      setIsRefreshing(true);
    } else {
      setIsLoading(true);
    }

    try {
      const userIsStaff =
        user?.role?.toLowerCase() === 'staff' ||
        user?.user_type?.toLowerCase() === 'staff' ||
        Boolean(user?.is_staff) ||
        user?.role === 'Staff Practitioner' ||
        Boolean(user?.staff_code);

      if (userIsStaff) {
        const dashRes = await adminService.getDashboard();
        setDashboardData(dashRes);
        if (Array.isArray(dashRes?.permissions) && user) {
          const prevStr = JSON.stringify(user.permissions || []);
          const nextStr = JSON.stringify(dashRes.permissions);
          if (prevStr !== nextStr) {
            updateUser({ ...user, permissions: dashRes.permissions });
          }
        }
      } else {
        const [dashRes, masterAptStatsRes, catStatsRes, stockStatsRes] = await Promise.allSettled([
          adminService.getDashboard(),
          adminMasterAppointmentService.getStats(),
          adminService.getCategoryStats(),
          adminInventoryService.getStockStats(),
        ]);

        if (dashRes.status === 'fulfilled') setDashboardData(dashRes.value);
        if (masterAptStatsRes.status === 'fulfilled') setAppointmentStats(masterAptStatsRes.value);
        if (catStatsRes.status === 'fulfilled') setCategoryStats(catStatsRes.value);
        if (stockStatsRes.status === 'fulfilled') setInventoryStats(stockStatsRes.value);
      }
    } catch (err) {
      console.error('Failed to load Admin dashboard data:', err);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [user]);

  useEffect(() => {
    loadAllDashboardData(false);
  }, [loadAllDashboardData]);

  if (isLoading) {
    return <DashboardSkeleton title="Loading Clinic Dashboard & Command Center..." />;
  }

  const {
    stats = {},
    account = {},
    payment_modes = {},
    clinic_payment_modes = {},
    revenue_chart = {},
    doctors_on_duty = [],
    low_stock_products = [],
    selling_low_stock_products = [],
    recent_patients = [],
    recent_activity = [],
    schedule_sessions = [],
    clinic_schedule_sessions = [],
    permissions: responsePermissions,
  } = dashboardData || {};

  const effectiveUserForPerms = Array.isArray(responsePermissions)
    ? { ...user, permissions: responsePermissions }
    : user;

  const masterStats = appointmentStats?.data || appointmentStats || {};

  // Check if current user is Staff or Administrator (strictly verified)
  const isStaff =
    user?.role?.toLowerCase() === 'staff' ||
    user?.user_type?.toLowerCase() === 'staff' ||
    Boolean(user?.is_staff) ||
    user?.role === 'Staff Practitioner' ||
    Boolean(user?.staff_code) ||
    account?.role === 'staff' ||
    Boolean(account?.is_staff) ||
    account?.role === 'Staff Practitioner' ||
    Boolean(stats?.is_staff);

  const canPerm = (perm) => !isStaff || hasStaffPermission(effectiveUserForPerms, perm);
  const canAnyPerm = (perms) => !isStaff || hasAnyStaffPermission(effectiveUserForPerms, perms);

  const canPatients = canAnyPerm(['patients.view', 'patients.create']);
  const canPackages = canAnyPerm(['packages.directory.view', 'packages.book.create', 'reports.packages.view']);
  const canAppointmentsList = canAnyPerm(['packages.appointments_list.view', 'packages.appointments_list.manage_status', 'reports.appointments.view', 'reports.services.view']);
  const canCounselling = canAnyPerm(['counselling.view', 'counselling.create', 'reports.counselling.view']);
  const canRetail = canAnyPerm(['retail_products.sell', 'retail_products.history.view', 'reports.retail.view']);
  const canInventory = canAnyPerm(['inventory.stocks.view', 'inventory.products.view', 'reports.inventory.view']);
  const canClinicStaff = canPerm('clinic_management.staff.view');
  const canClinicSales = canAnyPerm(['reports.sales.view', 'reports.tax.view', 'packages.directory.collect_payment', 'counselling.collect_payment', 'retail_products.sell', 'retail_products.history.collect_due']);
  const canStaffBiz = canPerm('reports.staff.view');
  const hasAnyGrantedClinicCards =
    isStaff &&
    (canPatients || canPackages || canCounselling || canRetail || canInventory || canAppointmentsList || canStaffBiz);

  // Operational metrics (unlocked cleanly for Staff based on SuperAdmin permissions)
  const totalPatients = canPatients ? (stats?.total_customers ?? 0) : 0;
  const newPatientsThisMonth = canPatients ? (stats?.new_customers_this_month ?? 0) : 0;
  const totalSessionsBooked = stats?.total_sessions ?? (isStaff ? 0 : (masterStats?.total_sessions ?? 0));
  const todaySessionsCount = stats?.today_sessions ?? (isStaff ? 0 : (masterStats?.today_sessions ?? 0));
  const upcomingQueueCount = stats?.upcoming_appointments ?? (isStaff ? 0 : (masterStats?.upcoming_sessions ?? 0));
  const futureUpcomingSessionsCount = stats?.future_upcoming_sessions ?? 0;
  const todayActiveCount = stats?.today_active_sessions ?? upcomingQueueCount;
  const todayCompletedCount = stats?.today_completed_sessions ?? 0;
  const pendingCount = stats?.pending_sessions ?? (isStaff ? 0 : (masterStats?.pending_sessions ?? 0));
  const inProgressCount = stats?.in_progress_sessions ?? (isStaff ? 0 : (masterStats?.in_progress_sessions ?? 0));
  const completedCount = stats?.completed_sessions ?? (isStaff ? 0 : (masterStats?.completed_sessions ?? 0));
  const cancelledCount = stats?.cancelled_sessions ?? (isStaff ? 0 : (masterStats?.cancelled_sessions ?? 0));
  const nonCancelledCount = stats?.non_cancelled_sessions ?? (completedCount + inProgressCount + pendingCount);
  const activePackages = stats?.active_packages ?? (isStaff ? 0 : (categoryStats?.active ?? categoryStats?.total ?? 0));
  const lowStockCount = canInventory ? (stats?.low_stock_count ?? inventoryStats?.total_low_stock_alerts ?? 0) : 0;
  const totalInventory = canInventory ? (stats?.total_inventory_products ?? (isStaff ? 0 : (inventoryStats?.total_products ?? 0))) : 0;
  const sellingLowStockCount = canRetail ? (stats?.selling_low_stock_count ?? 0) : 0;
  const totalSellingProducts = canRetail ? (stats?.total_selling_products ?? 0) : 0;
  const sessionCompletionRate = stats?.session_completion_rate ?? 0;

  // Filtered live queue sessions (supports My Queue vs Clinic Queue when Staff has clinic permission)
  const activeScheduleSource =
    isStaff && canAppointmentsList && queueScope === 'clinic' && Array.isArray(clinic_schedule_sessions) && clinic_schedule_sessions.length > 0
      ? clinic_schedule_sessions
      : schedule_sessions;
  const filteredSessions = Array.isArray(activeScheduleSource)
    ? (queueTab === 'all'
        ? activeScheduleSource
        : activeScheduleSource.filter((s) => s.status === queueTab)
      )
    : [];
  const { rows: paginatedSessions } = paginateRows(filteredSessions, queuePage, queuePerPage);

  // Financial metrics
  const todayRevenue = stats?.today_revenue ?? 0;
  const totalRevenue = stats?.total_revenue ?? 0;
  const todayPatientPaid = stats?.today_patient_paid ?? stats?.today_payment_received ?? 0;
  const totalPatientPaid = stats?.total_patient_paid ?? stats?.total_payment_received ?? 0;
  const packagesCount = stats?.packages_count ?? 0;
  const todayPackagesCount = stats?.today_packages_count ?? 0;
  const totalPackagesBooked = stats?.total_packages_booked ?? 0;
  const packagesReceived = stats?.packages_received ?? 0;
  const packagesBalance = stats?.packages_balance ?? 0;
  const retailSalesCount = stats?.retail_sales_count ?? 0;
  const totalRetailSales = stats?.total_retail_sales ?? 0;
  const retailReceived = stats?.retail_received ?? 0;
  const retailBalance = stats?.retail_balance ?? 0;
  const counsellingCount = stats?.counselling_count ?? 0;
  const todayCounsellingCount = stats?.today_counselling_count ?? 0;
  const totalCounsellingBooked = stats?.total_counselling_booked ?? 0;
  const counsellingReceived = stats?.counselling_received ?? 0;
  const counsellingBalance = stats?.counselling_balance ?? 0;
  const outOfStockInventoryCount = stats?.out_of_stock_inventory_count ?? 0;
  const fmtRs = (val) => `₹${Number(val || 0).toLocaleString('en-IN')}`;
  const todayStaffCommission = stats?.today_staff_commission ?? 0;
  const totalStaffCommission = stats?.total_staff_commission ?? 0;
  const clearedStaffCommission = stats?.cleared_staff_commission ?? 0;
  const pendingStaffCommission = stats?.pending_staff_commission ?? 0;
  const totalStaffBusinessVolume = stats?.total_staff_business_volume ?? 0;
  const todayStaffBusinessVolume = stats?.today_staff_business_volume ?? 0;
  const completedStaffSlotsCount = stats?.completed_staff_slots_count ?? 0;

  // Filtered live queue sessions handled above based on activeScheduleSource & queueTab
  const todayScheduleSessions = Array.isArray(schedule_sessions)
    ? schedule_sessions.filter((s) => s.is_today)
    : [];

  const adminDisplayName = user?.name || account?.name || (isStaff ? 'Dr. Staff Practitioner' : 'Clinic Administrator');
  const greeting = getIndianGreeting();

  // Dynamic zero-filled revenue chart fallback if API returns empty
  const empty6Months = Array.from({ length: 6 }, (_, idx) => {
    const d = new Date();
    d.setMonth(d.getMonth() - (5 - idx));
    return { label: d.toLocaleString('en-US', { month: 'short' }), value: 0, display: '₹0' };
  });
  const defaultRevenueDataByPeriod = {
    'Last 6 Months': empty6Months,
    'Last 30 Days': [
      { label: 'Week 1', value: 0, display: '₹0' },
      { label: 'Week 2', value: 0, display: '₹0' },
      { label: 'Week 3', value: 0, display: '₹0' },
      { label: 'Week 4', value: 0, display: '₹0' },
    ],
    'This Year': [
      { label: 'Q1', value: 0, display: '₹0' },
      { label: 'Q2', value: 0, display: '₹0' },
      { label: 'Q3', value: 0, display: '₹0' },
      { label: 'Q4', value: 0, display: '₹0' },
    ],
  };

  const chartData = revenue_chart && Object.keys(revenue_chart).length > 0
    ? revenue_chart
    : defaultRevenueDataByPeriod;

  return (
    <div className="space-y-6 pb-14 animate-fade-in font-sans">
      {/* ======================================================== */}
      {/* 1. EXECUTIVE COMMAND BANNER (Role-Tailored)               */}
      {/* ======================================================== */}
      <div className="border border-blue-200/80 rounded-3xl p-6 sm:p-8 relative overflow-hidden shadow-xs min-h-[175px] flex items-center">
        {/* Animated Background */}
        <ClinicBannerBackground isSuperAdmin={false} />

        <div className="relative z-10 w-full flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="max-w-xl">
            {/* Top Operational Status Pill */}
            <div className="flex flex-wrap items-center gap-2 mb-3">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-50/90 border border-blue-200/90 text-blue-800 text-xs font-bold shadow-2xs">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                <span>
                  {isStaff
                    ? "PRACTITIONER CLINICAL DESK • TODAY'S OPD CONSULTATIONS"
                    : 'OPD CLINICAL DESK ONLINE • ALL SYSTEMS OPERATIONAL'}
                </span>
              </div>
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200/90 text-emerald-800 text-xs font-bold shadow-2xs font-mono">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                <span>100% Real Database Metrics</span>
              </div>
            </div>

            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 font-display flex items-center gap-2">
              <span>{greeting}, {adminDisplayName}!</span>
              <span className="text-2xl sm:text-3xl animate-bounce">👋</span>
            </h1>

            {/* Active Clinic Profile Context Card */}
            {(user?.clinic || dashboardData?.clinic) && (
              <div className="my-2.5 inline-flex flex-wrap items-center gap-2 p-2 px-3 rounded-2xl bg-blue-50/80 border border-blue-200/80 shadow-2xs">
                <div className="flex items-center gap-1.5 text-blue-900 font-bold text-xs">
                  <Building2 className="w-4 h-4 text-blue-600" />
                  <span>{(user?.clinic || dashboardData?.clinic).name}</span>
                  {((user?.clinic || dashboardData?.clinic).branch_name) && (
                    <span className="text-blue-600 font-semibold">({(user?.clinic || dashboardData?.clinic).branch_name})</span>
                  )}
                </div>
                <span className="inline-flex items-center gap-1 font-mono text-[10px] bg-white px-2 py-0.5 rounded-full border border-blue-200 text-blue-700 font-bold">
                  <Lock className="w-2.5 h-2.5" />
                  {(user?.clinic || dashboardData?.clinic).clinic_code}
                </span>
                {((user?.clinic || dashboardData?.clinic).location) && (
                  <span className="text-[11px] text-slate-500 font-medium hidden sm:inline">
                    • {(user?.clinic || dashboardData?.clinic).location}
                  </span>
                )}
                {((user?.clinic || dashboardData?.clinic).phone) && (
                  <span className="text-[11px] text-slate-500 font-mono hidden md:inline">
                    • {(user?.clinic || dashboardData?.clinic).phone}
                  </span>
                )}
              </div>
            )}

            <p className="text-xs sm:text-sm text-slate-600 font-medium mt-1 leading-relaxed max-w-lg">
              {isStaff
                ? `${account.department || user?.department || 'Clinical'} Specialist • Staff ID: ${account.staff_code || user?.staff_code || 'STF'} • Manage your assigned consultations, review treatment progress, and monitor your personal clinical earnings.`
                : 'Welcome to your Clinic Command Center. Manage consultations, monitor live doctor queues, control medical supplies, and review instant financial collections.'}
            </p>

            {/* Heartbeat ECG Line beneath greeting */}
            <div className="mt-3 max-w-xs text-blue-500 opacity-80">
              <ClinicHeartbeatLine className="w-full h-5" />
            </div>

            {/* Quick Action Command Buttons */}
            <div className="flex flex-wrap items-center gap-2.5 mt-4">
              {isStaff ? (
                <>
                  <Link
                    to="/admin/my-appointments"
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white text-xs font-bold shadow-md shadow-blue-900/20 transition-all cursor-pointer font-display"
                  >
                    <Calendar className="w-4 h-4 text-blue-200" />
                    <span>My Assigned Services</span>
                  </Link>
                  {canPerm('packages.book.create') && (
                    <Link
                      to="/admin/package/create"
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs transition-all cursor-pointer font-display"
                    >
                      <CalendarPlus className="w-4 h-4 text-indigo-200" />
                      <span>+ Book Package</span>
                    </Link>
                  )}
                  {canPerm('patients.create') && (
                    <Link
                      to="/admin/customers/create"
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-all cursor-pointer font-display shadow-xs"
                    >
                      <UserPlus className="w-4 h-4 text-teal-300" />
                      <span>+ Register Patient</span>
                    </Link>
                  )}
                  {canPerm('open_bookings.create') && (
                    <Link
                      to="/admin/open-bookings/create"
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold border border-slate-300 transition-all cursor-pointer font-display shadow-xs"
                    >
                      <BookmarkPlus className="w-4 h-4 text-indigo-600" />
                      <span>Open Booking</span>
                    </Link>
                  )}
                  {canPerm('retail_products.sell') && (
                    <Link
                      to="/admin/selling-products/sell"
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold border border-slate-300 transition-all cursor-pointer font-display shadow-xs"
                    >
                      <ShoppingBag className="w-4 h-4 text-emerald-600" />
                      <span>Product Billing</span>
                    </Link>
                  )}
                  {canPerm('inventory.stocks.view') && (
                    <Link
                      to="/admin/inventory/stocks"
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold border border-slate-300 transition-all cursor-pointer font-display shadow-xs"
                    >
                      <Boxes className="w-4 h-4 text-amber-600" />
                      <span>Medical Supplies</span>
                    </Link>
                  )}
                  {canAnyPerm(['service_execution.view', 'service_execution.execute']) && (
                    <Link
                      to="/admin/service-execution"
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition-all cursor-pointer font-display"
                    >
                      <CheckCircle2 className="w-4 h-4 text-emerald-200" />
                      <span>Service Execution</span>
                    </Link>
                  )}
                  <Link
                    to="/admin/profile"
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold border border-slate-300 hover:border-slate-400 transition-all cursor-pointer font-display shadow-xs"
                  >
                    <Stethoscope className="w-4 h-4 text-teal-600" />
                    <span>My Profile</span>
                  </Link>
                </>
              ) : (
                <>
                  <Link
                    to="/admin/package/create"
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white text-xs font-bold shadow-md shadow-blue-900/20 transition-all cursor-pointer font-display"
                  >
                    <CalendarPlus className="w-4 h-4 text-blue-200" />
                    <span>+ Book Appointment</span>
                  </Link>
                  <Link
                    to="/admin/customers/create"
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold border border-slate-800 transition-all cursor-pointer font-display shadow-xs"
                  >
                    <UserPlus className="w-4 h-4 text-teal-300" />
                    <span>+ Register Patient</span>
                  </Link>
                  <Link
                    to="/admin/appointments/calendar"
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold border border-slate-300 hover:border-slate-400 transition-all cursor-pointer font-display shadow-xs"
                  >
                    <Calendar className="w-4 h-4 text-purple-600" />
                    <span>Service Calendar</span>
                  </Link>
                  <Link
                    to="/admin/service-execution"
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold border border-emerald-600 transition-all cursor-pointer font-display shadow-xs"
                  >
                    <CheckCircle2 className="w-4 h-4 text-emerald-100" />
                    <span>Service Execution</span>
                  </Link>
                  <Link
                    to="/admin/inventory/stocks"
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold border border-slate-300 hover:border-slate-400 transition-all cursor-pointer font-display shadow-xs"
                  >
                    <Boxes className="w-4 h-4 text-amber-600" />
                    <span>Medical Supplies</span>
                  </Link>
                </>
              )}

              <button
                type="button"
                onClick={() => loadAllDashboardData(true)}
                disabled={isRefreshing}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold border border-slate-300 hover:border-slate-400 transition-all cursor-pointer shadow-xs disabled:opacity-50"
                title="Refresh Live Clinic Data"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-blue-600 ${isRefreshing ? 'animate-spin' : ''}`} />
                <span>{isRefreshing ? 'Refreshing...' : 'Refresh'}</span>
              </button>

              {isStaff && (
                <Link
                  to="/admin/appointments/calendar"
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold border border-slate-300 hover:border-slate-400 transition-all cursor-pointer font-display shadow-xs"
                >
                  <Calendar className="w-4 h-4 text-purple-600" />
                  <span>Service Calendar</span>
                </Link>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ======================================================== */}
      {/* 2. CRITICAL LOW INVENTORY ALERT BANNERS (Consumable & Selling Separated) */}
      {/* ======================================================== */}
      {((canInventory && lowStockCount > 0) || (canRetail && sellingLowStockCount > 0)) && (
        <div className="space-y-3">
          {canInventory && lowStockCount > 0 && (
            <div className="bg-gradient-to-r from-amber-50 via-orange-50/80 to-rose-50/70 border border-amber-300 border-l-4 border-l-amber-500 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-sm">
              <div className="flex items-start sm:items-center gap-3.5">
                <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-amber-500 to-orange-600 text-white flex items-center justify-center shrink-0 shadow-md shadow-amber-500/25">
                  <AlertTriangle className="w-5 h-5 animate-pulse" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-slate-900 flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-blue-100 text-blue-800 border border-blue-300">
                      Consumable Product
                    </span>
                    <span className="text-amber-950">Consumable Supplies Low Stock Alert</span>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-600 text-white shadow-2xs">
                      {lowStockCount} item{lowStockCount > 1 ? 's' : ''} low / out of stock
                    </span>
                  </h4>
                  <p className="text-xs text-slate-700 mt-1">
                    Clinic consumable supplies require replenishment before performing clinical treatments.
                    {low_stock_products.length > 0 && (
                      <span className="ml-1.5 font-semibold text-rose-700">
                        ({low_stock_products.map((p) => `${p.product_name}: ${p.quantity}`).join(', ')})
                      </span>
                    )}
                  </p>
                </div>
              </div>
              <Link
                to="/admin/inventory/stocks?status=low_stock"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-700 hover:to-orange-700 text-white text-xs font-bold shadow-sm transition-all shrink-0"
              >
                <span>Review Consumables</span>
                <ChevronRight className="w-4 h-4" />
              </Link>
            </div>
          )}

          {canRetail && sellingLowStockCount > 0 && (
            <div className="bg-gradient-to-r from-rose-50 via-amber-50/90 to-orange-50/70 border border-rose-300 border-l-4 border-l-rose-600 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-sm">
              <div className="flex items-start sm:items-center gap-3.5">
                <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-rose-600 to-amber-500 text-white flex items-center justify-center shrink-0 shadow-md shadow-rose-500/25">
                  <AlertTriangle className="w-5 h-5 animate-pulse" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-slate-900 flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-purple-100 text-purple-800 border border-purple-300">
                      Retail Product
                    </span>
                    <span className="text-rose-950">Retail Products Low Stock Alert</span>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-600 text-white shadow-2xs">
                      {sellingLowStockCount} item{sellingLowStockCount > 1 ? 's' : ''} low / out of stock
                    </span>
                  </h4>
                  <p className="text-xs text-slate-700 mt-1">
                    Patient-sellable retail products are low or out of stock. Replenish via Retail Products Stock Ledger.
                    {selling_low_stock_products.length > 0 && (
                      <span className="ml-1.5 font-semibold text-rose-700">
                        ({selling_low_stock_products.map((p) => `${p.product_name}: ${p.quantity}`).join(', ')})
                      </span>
                    )}
                  </p>
                </div>
              </div>
              <Link
                to="/admin/selling-products/stocks"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-rose-600 to-orange-600 hover:from-rose-700 hover:to-orange-700 text-white text-xs font-bold shadow-sm transition-all shrink-0"
              >
                <span>Review Retail Stock</span>
                <ChevronRight className="w-4 h-4" />
              </Link>
            </div>
          )}
        </div>
      )}

      {/* ======================================================== */}
      {/* 3. EXECUTIVE FINANCIAL & CLINICAL KPI MATRIX (100% Real DB) */}
      {/* ======================================================== */}
      {isStaff ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
          {/* STAFF CARD 1: My Total Consultations */}
          <Link to="/admin/my-appointments" className="block group">
            <StatCard
              compact
              title="My Consultations"
              value={stats?.total_sessions ?? 0}
              details={[
                { label: 'Today', value: `${todaySessionsCount} scheduled`, tone: 'blue' },
                { label: 'Completed', value: completedCount, tone: 'emerald' },
              ]}
              icon={Calendar}
              colorScheme="blue"
              trend={stats?.total_sessions > 0 ? `${stats.total_sessions} Assigned` : '0 Assigned'}
              trendColor={stats?.total_sessions > 0 ? 'blue' : 'slate'}
              actionText="Queue ↗"
            />
          </Link>

          {/* STAFF CARD 2: Today's Active Consultations */}
          <Link to="/admin/my-appointments" className="block group">
            <StatCard
              compact
              title="Today's Services"
              value={todaySessionsCount}
              details={[
                { label: 'Active / Pending', value: todayActiveCount, tone: 'emerald' },
                { label: 'Completed', value: todayCompletedCount, tone: 'blue' },
              ]}
              icon={Clock}
              colorScheme="emerald"
              trend={
                todayActiveCount > 0
                  ? `${todayActiveCount} Active`
                  : todayCompletedCount > 0
                    ? `${todayCompletedCount} Closed`
                    : '0 Today'
              }
              trendColor={todayActiveCount > 0 ? 'emerald' : todayCompletedCount > 0 ? 'blue' : 'slate'}
              actionText="Live ↗"
            />
          </Link>

          {/* STAFF CARD 3: In-Progress Treatments */}
          <Link to="/admin/my-appointments" className="block group">
            <StatCard
              compact
              title="In-Progress Cases"
              value={inProgressCount}
              details={[
                { label: 'Status', value: inProgressCount > 0 ? 'Active Therapy' : 'None Active', tone: inProgressCount > 0 ? 'blue' : 'slate' },
                { label: 'Pending Queue', value: pendingCount, tone: 'amber' },
              ]}
              icon={Activity}
              colorScheme="indigo"
              trend={inProgressCount > 0 ? `${inProgressCount} Active` : '0 Active'}
              trendColor={inProgressCount > 0 ? 'blue' : 'slate'}
              actionText="Cases ↗"
            />
          </Link>

          {/* STAFF CARD 4: Completed Services */}
          <Link to="/admin/my-appointments" className="block group">
            <StatCard
              compact
              title="Completed Services"
              value={completedCount}
              details={[
                { label: 'Completion Rate', value: `${sessionCompletionRate}%`, tone: 'emerald' },
                { label: 'Today Closed', value: todayCompletedCount, tone: 'blue' },
              ]}
              icon={CheckCircle2}
              colorScheme="emerald"
              trend={completedCount > 0 ? `${completedCount} Closed` : '0 Closed'}
              trendColor={completedCount > 0 ? 'emerald' : 'slate'}
              actionText="Reports ↗"
            />
          </Link>

          {/* STAFF CARD 5: Pending Queue */}
          <Link to="/admin/my-appointments" className="block group">
            <StatCard
              compact
              title="Pending Queue"
              value={pendingCount}
              details={[
                { label: 'Upcoming Active', value: upcomingQueueCount, tone: 'amber' },
                { label: 'Awaiting', value: pendingCount, tone: pendingCount > 0 ? 'rose' : 'slate' },
              ]}
              icon={Clock}
              colorScheme="amber"
              trend={pendingCount > 0 ? `${pendingCount} Awaiting` : '0 Pending'}
              trendColor={pendingCount > 0 ? 'amber' : 'slate'}
              actionText="Queue ↗"
            />
          </Link>

          {/* STAFF CARD 6: Cancelled Services */}
          <Link to="/admin/my-appointments" className="block group">
            <StatCard
              compact
              title="Cancelled Services"
              value={cancelledCount}
              details={[
                { label: 'Cancelled', value: cancelledCount, tone: cancelledCount > 0 ? 'rose' : 'slate' },
                { label: 'Total Assigned', value: stats?.total_sessions ?? 0, tone: 'slate' },
              ]}
              icon={XCircle}
              colorScheme="rose"
              trend={cancelledCount > 0 ? `${cancelledCount} Cancelled` : '0 Cancelled'}
              trendColor={cancelledCount > 0 ? 'rose' : 'slate'}
              actionText="History ↗"
            />
          </Link>

          {/* STAFF CARD 7: Pending Commission (Commented out)
          <Link to="/admin/my-payments" className="block group">
            <StatCard
              compact
              title="Pending Commission"
              value={pendingStaffCommission > 0 ? `₹${pendingStaffCommission.toLocaleString('en-IN')}` : '₹0'}
              subtitle={`₹${clearedStaffCommission.toLocaleString('en-IN')} already paid out`}
              icon={IndianRupee}
              colorScheme="amber"
              animateCount={false}
              trend={pendingStaffCommission > 0 ? 'Pending' : 'Settled'}
              trendColor={pendingStaffCommission > 0 ? 'amber' : 'emerald'}
              actionText="Payments ↗"
            />
          </Link>
          */}

          {/* STAFF CARD 8: Today's Biz Volume */}
          <Link to="/admin/my-biz-volume" className="block group">
            <StatCard
              compact
              title="Today's Biz Volume"
              value={fmtRs(todayStaffCommission)}
              details={[
                { label: 'Today Slots', value: todayCompletedCount, tone: 'emerald' },
                { label: 'Source', value: 'Services & Sales', tone: 'slate' },
              ]}
              icon={IndianRupee}
              colorScheme="teal"
              animateCount={false}
              trend={todayStaffCommission > 0 ? fmtRs(todayStaffCommission) : '₹0 Today'}
              trendColor={todayStaffCommission > 0 ? 'emerald' : 'slate'}
              actionText="Biz Volume ↗"
            />
          </Link>

          {/* STAFF CARD 9: Total Biz Volume */}
          <Link to="/admin/my-biz-volume" className="block group">
            <StatCard
              compact
              title="Total Biz Volume"
              value={fmtRs(totalStaffCommission)}
              details={[
                { label: 'Today', value: fmtRs(todayStaffCommission), tone: 'emerald' },
                { label: 'Slots Done', value: completedStaffSlotsCount, tone: 'purple' },
              ]}
              icon={Award}
              colorScheme="purple"
              animateCount={false}
              trend={totalStaffCommission > 0 ? fmtRs(totalStaffCommission) : '₹0 Earned'}
              trendColor={totalStaffCommission > 0 ? 'purple' : 'slate'}
              actionText="Biz Volume ↗"
            />
          </Link>

          {/* STAFF CARD 10: My Service Rating */}
          <Link to="/admin/my-appointments" className="block group">
            <StatCard
              compact
              title="My Service Rating"
              value={Number(stats?.rating_count || 0) > 0 ? `${Number(stats.avg_rating || 0).toFixed(1)} ★` : 'No Rating'}
              details={[
                { label: 'Total Reviews', value: Number(stats?.rating_count || 0), tone: 'amber' },
                { label: 'Scale', value: 'Out of 5 Stars', tone: 'slate' },
              ]}
              icon={Star}
              colorScheme="amber"
              animateCount={false}
              trend={Number(stats?.rating_count || 0) > 0 ? `${stats.rating_count} Review${stats.rating_count === 1 ? '' : 's'}` : 'Unrated'}
              trendColor={Number(stats?.rating_count || 0) > 0 ? 'amber' : 'slate'}
              actionText="Reviews ↗"
            />
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
          {/* ADMIN CARD 1: Packages Booked / Received / Balance */}
          <Link to="/admin/appointments" className="block group">
            <StatCard
              compact
              title="Packages Value"
              value={fmtRs(totalPackagesBooked)}
              details={[
                { label: 'Received', value: fmtRs(packagesReceived), tone: 'emerald' },
                { label: 'Balance', value: fmtRs(packagesBalance), tone: packagesBalance > 0 ? 'rose' : 'slate' },
              ]}
              icon={Package}
              colorScheme="violet"
              animateCount={false}
              trend={`${packagesCount} Packages`}
              trendColor="purple"
              actionText="Packages ↗"
            />
          </Link>

          {/* ADMIN CARD 2: Retail Sales / Received / Balance */}
          <Link to="/admin/selling-products/billing-history" className="block group">
            <StatCard
              compact
              title="Retail Sales"
              value={fmtRs(totalRetailSales)}
              details={[
                { label: 'Received', value: fmtRs(retailReceived), tone: 'emerald' },
                { label: 'Balance', value: fmtRs(retailBalance), tone: retailBalance > 0 ? 'rose' : 'slate' },
              ]}
              icon={IndianRupee}
              colorScheme="emerald"
              animateCount={false}
              trend={`${retailSalesCount} Sales`}
              trendColor="emerald"
              actionText="Retail ↗"
            />
          </Link>

          {/* ADMIN CARD 3: Counselling Total / Received / Balance */}
          <Link to="/admin/counselling" className="block group">
            <StatCard
              compact
              title="Counselling Value"
              value={fmtRs(totalCounsellingBooked)}
              details={[
                { label: 'Received', value: fmtRs(counsellingReceived), tone: 'emerald' },
                { label: 'Balance', value: fmtRs(counsellingBalance), tone: counsellingBalance > 0 ? 'rose' : 'slate' },
              ]}
              icon={Stethoscope}
              colorScheme="cyan"
              animateCount={false}
              trend={`${counsellingCount} Counselling`}
              trendColor="cyan"
              actionText="Counselling ↗"
            />
          </Link>

          {/* ADMIN CARD 4: Packages & Counselling Count */}
          <Link to="/admin/appointments" className="block group">
            <StatCard
              compact
              title="Bookings Count"
              value={packagesCount + counsellingCount}
              details={[
                { label: 'Packages Booked', value: `${packagesCount} (${todayPackagesCount} today)`, tone: 'blue' },
                { label: 'Counselling', value: `${counsellingCount} (${todayCounsellingCount} today)`, tone: 'cyan' },
              ]}
              icon={Calendar}
              colorScheme="blue"
              trend={`${todayPackagesCount + todayCounsellingCount} Today`}
              trendColor={todayPackagesCount + todayCounsellingCount > 0 ? 'blue' : 'slate'}
              actionText="Directory ↗"
            />
          </Link>

          {/* ADMIN ROW 2 - CARD 5: Staff Business Volume (Completed Slots Only) */}
          <Link to="/admin/reports/staff-biz-volume" className="block group">
            <StatCard
              compact
              title="Staff Business Volume"
              value={fmtRs(totalStaffBusinessVolume)}
              details={[
                { label: 'Generated Today', value: fmtRs(todayStaffBusinessVolume), tone: 'purple' },
                { label: 'Slots Completed', value: `${completedStaffSlotsCount}`, tone: 'emerald' },
              ]}
              icon={Award}
              colorScheme="purple"
              animateCount={false}
              trend={`${completedStaffSlotsCount} Slots`}
              trendColor={totalStaffBusinessVolume > 0 ? 'emerald' : 'slate'}
              actionText="Biz Volume ↗"
            />
          </Link>

          {/* ADMIN ROW 2 - CARD 6 & 7: Execution Success Rate & Clinical Services Catalog (Commented out)
          <Link to="/admin/appointments" className="block group">
            <StatCard
              title="Execution Success Rate"
              value={`${sessionCompletionRate}%`}
              subtitle={`${completedCount} of ${nonCancelledCount} services closed`}
              icon={CheckCircle2}
              colorScheme="amber"
              animateCount={false}
              trend={completedCount > 0 ? `${completedCount} Closed` : '0 Closed'}
              trendColor={completedCount > 0 ? 'emerald' : 'slate'}
              actionText="Reports ↗"
            />
          </Link>

          <Link to="/admin/appointments/services" className="block group">
            <StatCard
              compact
              title="Clinical Services Catalog"
              value={activePackages}
              subtitle="Treatments & Procedures Active"
              icon={FolderTree}
              colorScheme="cyan"
              trend={`${activePackages} Active`}
              trendColor="cyan"
              actionText="Catalog ↗"
            />
          </Link>
          */}

          {/* ADMIN CARD 6: Appointment Details (Booked / Today / Upcoming) */}
          <Link to="/admin/appointment-details" className="block group">
            <StatCard
              compact
              title="Appointment Details"
              value={totalSessionsBooked}
              details={[
                { label: 'Today', value: `${todaySessionsCount}`, tone: 'blue' },
                { label: 'Upcoming', value: `${futureUpcomingSessionsCount}`, tone: 'purple' },
              ]}
              icon={CheckCircle2}
              colorScheme="emerald"
              trend={`${completedCount} Completed`}
              trendColor={completedCount > 0 ? 'emerald' : 'slate'}
              actionText="Details ↗"
            />
          </Link>

          {/* ADMIN CARD 7: Medical Inventory */}
          <Link to="/admin/inventory/stocks" className="block group">
            <StatCard
              compact
              title="Medical Inventory"
              value={totalInventory}
              details={[
                { label: 'Listed Products', value: `${totalInventory}`, tone: 'slate' },
                { label: 'Out of Stock', value: `${outOfStockInventoryCount}`, tone: outOfStockInventoryCount > 0 ? 'rose' : 'emerald' },
              ]}
              icon={Boxes}
              colorScheme={outOfStockInventoryCount > 0 || lowStockCount > 0 ? 'amber' : 'emerald'}
              trend={
                outOfStockInventoryCount > 0
                  ? `${outOfStockInventoryCount} Out of Stock`
                  : lowStockCount > 0
                    ? `${lowStockCount} Low Stock`
                    : 'In Stock'
              }
              trendColor={outOfStockInventoryCount > 0 ? 'rose' : lowStockCount > 0 ? 'amber' : 'emerald'}
              actionText="Inventory ↗"
            />
          </Link>

          {/* ADMIN CARD 8: Registered Patients */}
          <Link to="/admin/customers" className="block group">
            <StatCard
              compact
              title="Registered Patients"
              value={totalPatients}
              subtitle={`${newPatientsThisMonth} registered this month`}
              icon={Users}
              colorScheme="blue"
              trend={totalPatients > 0 ? `${totalPatients} Verified` : '0 Registered'}
              trendColor={totalPatients > 0 ? 'blue' : 'slate'}
              actionText="Patients ↗"
            />
          </Link>
        </div>
      )}

      {/* STAFF UPGRADED CLINIC MODULE KPIs (Unlocked dynamically per granted permissions) */}
      {hasAnyGrantedClinicCards && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-indigo-600" />
              <h2 className="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-slate-700 font-display">
                Clinic Modules Unlocked For You
              </h2>
            </div>
            <span className="text-[11px] font-semibold text-indigo-600 bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 rounded-full">
              Permission-Based Live View
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
            {canPackages && (
              <Link
                to={canPerm('packages.directory.view') ? '/admin/appointments' : '/admin/package/create'}
                className="block group"
              >
                <StatCard
                  compact
                  title="Packages Value"
                  value={fmtRs(totalPackagesBooked)}
                  details={[
                    { label: 'Received', value: fmtRs(packagesReceived), tone: 'emerald' },
                    { label: 'Balance', value: fmtRs(packagesBalance), tone: packagesBalance > 0 ? 'rose' : 'slate' },
                  ]}
                  icon={Package}
                  colorScheme="violet"
                  animateCount={false}
                  trend={`${packagesCount} Packages`}
                  trendColor="purple"
                  actionText="Packages ↗"
                />
              </Link>
            )}

            {canRetail && (
              <Link
                to={canPerm('retail_products.history.view') ? '/admin/selling-products/billing-history' : '/admin/selling-products/sell'}
                className="block group"
              >
                <StatCard
                  compact
                  title="Retail Sales"
                  value={fmtRs(totalRetailSales)}
                  details={[
                    { label: 'Received', value: fmtRs(retailReceived), tone: 'emerald' },
                    { label: 'Balance', value: fmtRs(retailBalance), tone: retailBalance > 0 ? 'rose' : 'slate' },
                  ]}
                  icon={IndianRupee}
                  colorScheme="emerald"
                  animateCount={false}
                  trend={`${retailSalesCount} Sales`}
                  trendColor="emerald"
                  actionText="Retail ↗"
                />
              </Link>
            )}

            {canCounselling && (
              <Link
                to={canPerm('counselling.view') ? '/admin/counselling' : '/admin/counselling/create'}
                className="block group"
              >
                <StatCard
                  compact
                  title="Counselling Value"
                  value={fmtRs(totalCounsellingBooked)}
                  details={[
                    { label: 'Received', value: fmtRs(counsellingReceived), tone: 'emerald' },
                    { label: 'Balance', value: fmtRs(counsellingBalance), tone: counsellingBalance > 0 ? 'rose' : 'slate' },
                  ]}
                  icon={Stethoscope}
                  colorScheme="cyan"
                  animateCount={false}
                  trend={`${counsellingCount} Counselling`}
                  trendColor="cyan"
                  actionText="Counselling ↗"
                />
              </Link>
            )}

            {(canPackages || canCounselling) && (
              <Link
                to={canPerm('packages.directory.view') ? '/admin/appointments' : '/admin/counselling'}
                className="block group"
              >
                <StatCard
                  compact
                  title="Clinic Bookings"
                  value={packagesCount + counsellingCount}
                  details={[
                    { label: 'Packages', value: `${packagesCount} (${todayPackagesCount} today)`, tone: 'blue' },
                    { label: 'Counselling', value: `${counsellingCount} (${todayCounsellingCount} today)`, tone: 'cyan' },
                  ]}
                  icon={Calendar}
                  colorScheme="blue"
                  trend={`${todayPackagesCount + todayCounsellingCount} Today`}
                  trendColor={todayPackagesCount + todayCounsellingCount > 0 ? 'blue' : 'slate'}
                  actionText="Directory ↗"
                />
              </Link>
            )}

            {canStaffBiz && (
              <Link to="/admin/reports/staff-biz-volume" className="block group">
                <StatCard
                  compact
                  title="Clinic Staff Biz Volume"
                  value={fmtRs(stats?.clinic_staff_business_volume ?? 0)}
                  details={[
                    { label: 'Today', value: fmtRs(stats?.clinic_today_staff_business_volume ?? 0), tone: 'purple' },
                    { label: 'Slots Done', value: `${stats?.clinic_completed_staff_slots_count ?? 0}`, tone: 'emerald' },
                  ]}
                  icon={Award}
                  colorScheme="purple"
                  animateCount={false}
                  trend={`${stats?.clinic_completed_staff_slots_count ?? 0} Slots`}
                  trendColor="purple"
                  actionText="Reports ↗"
                />
              </Link>
            )}

            {canAppointmentsList && (
              <Link to="/admin/appointment-details" className="block group">
                <StatCard
                  compact
                  title="Clinic Appointment Details"
                  value={stats?.clinic_total_sessions ?? 0}
                  details={[
                    { label: 'Today', value: `${stats?.clinic_today_sessions ?? 0}`, tone: 'blue' },
                    { label: 'Upcoming', value: `${stats?.clinic_future_upcoming_sessions ?? 0}`, tone: 'purple' },
                  ]}
                  icon={CheckCircle2}
                  colorScheme="emerald"
                  trend={`${stats?.clinic_completed_sessions ?? 0} Completed`}
                  trendColor="emerald"
                  actionText="Details ↗"
                />
              </Link>
            )}

            {canInventory && (
              <Link
                to={canPerm('inventory.stocks.view') ? '/admin/inventory/stocks' : '/admin/inventory/products'}
                className="block group"
              >
                <StatCard
                  compact
                  title="Medical Inventory"
                  value={totalInventory}
                  details={[
                    { label: 'Listed Products', value: `${totalInventory}`, tone: 'slate' },
                    { label: 'Out of Stock', value: `${outOfStockInventoryCount}`, tone: outOfStockInventoryCount > 0 ? 'rose' : 'emerald' },
                  ]}
                  icon={Boxes}
                  colorScheme={outOfStockInventoryCount > 0 || lowStockCount > 0 ? 'amber' : 'emerald'}
                  trend={
                    outOfStockInventoryCount > 0
                      ? `${outOfStockInventoryCount} Out of Stock`
                      : lowStockCount > 0
                        ? `${lowStockCount} Low Stock`
                        : 'In Stock'
                  }
                  trendColor={outOfStockInventoryCount > 0 ? 'rose' : lowStockCount > 0 ? 'amber' : 'emerald'}
                  actionText="Inventory ↗"
                />
              </Link>
            )}

            {canPatients && (
              <Link
                to={canPerm('patients.view') ? '/admin/customers' : '/admin/customers/create'}
                className="block group"
              >
                <StatCard
                  compact
                  title="Registered Patients"
                  value={totalPatients}
                  subtitle={`${newPatientsThisMonth} registered this month`}
                  icon={Users}
                  colorScheme="blue"
                  trend={totalPatients > 0 ? `${totalPatients} Verified` : '0 Registered'}
                  trendColor={totalPatients > 0 ? 'blue' : 'slate'}
                  actionText="Patients ↗"
                />
              </Link>
            )}
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* 4. FINANCIAL TREND SPLINE & PAYMENT DISTRIBUTION (7:5)   */}
      {/* ======================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-stretch">
        {/* Left (Col 1-7): Interactive Revenue & Collections Spline Chart */}
        <div className="lg:col-span-7 xl:col-span-7 flex flex-col min-w-0">
          <SplineAreaChart
            title={isStaff ? 'My Clinical Biz Volume Trend' : 'OPD Revenue Trend'}
            subtitle="Monthly analytics trend & service execution telemetry"
            icon={TrendingUp}
            headline={`₹${(isStaff ? totalStaffCommission : totalRevenue || 0).toLocaleString('en-IN')}`}
            trendBadge={isStaff ? 'Personal Biz Volume' : 'Real Clinic Ledger'}
            totalLabel={isStaff ? 'Total Biz Volume: ' : undefined}
            periods={['Last 6 Months', 'Last 30 Days', 'This Year']}
            dataByPeriod={chartData}
            className="h-full"
          />
        </div>

        {/* Right (Col 8-12): Session Status Donut & Payment Mode Breakdown */}
        <div className="lg:col-span-5 xl:col-span-5 flex flex-col space-y-4 min-w-0">
          {/* Donut Card */}
          <MultiSegmentDonut
            title={isStaff ? 'My Service Status Distribution' : 'Service Execution Status'}
            icon={Clock}
            segments={[
              { label: 'Completed', value: completedCount, color: '#10b981', dotClass: 'bg-emerald-500' },
              { label: 'In Progress', value: inProgressCount, color: '#3b82f6', dotClass: 'bg-blue-500' },
              { label: 'Pending', value: pendingCount, color: '#f59e0b', dotClass: 'bg-amber-500' },
              { label: 'Cancelled', value: cancelledCount, color: '#ef4444', dotClass: 'bg-rose-500' },
            ]}
            centerValue={`${sessionCompletionRate}%`}
            centerLabel="Closed"
            className="h-auto"
          />

          {/* Payment Mode Distribution Card (Admin only; for Staff, Practitioner Desk Console moves up here) */}
          {!isStaff ? (
          <div className="bg-white rounded-3xl border border-slate-200/90 p-5 sm:p-6 shadow-2xs hover:shadow-xl transition-all duration-300 relative overflow-hidden group">
            {/* Ambient Background Glow */}
            <div className="absolute -top-12 -right-12 w-32 h-32 bg-emerald-500/5 rounded-full blur-2xl group-hover:bg-emerald-500/10 transition-colors pointer-events-none" />

            {/* Header */}
            <div className="flex items-center justify-between pb-4 border-b border-slate-100 gap-3 relative z-10">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-emerald-500 via-teal-500 to-cyan-500 text-white flex items-center justify-center icon-3d shadow-md shadow-emerald-500/25 group-hover:scale-110 group-hover:-rotate-3 transition-all duration-300 shrink-0">
                  <CreditCard className="w-6 h-6 drop-shadow-sm" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-slate-900 font-display">
                    {isStaff ? 'Patient Payments in My Services' : 'Collections by Payment Mode'}
                  </h3>
                  <p className="text-xs text-slate-500 font-medium mt-0.5">
                    Total ₹{(totalPatientPaid || 0).toLocaleString('en-IN')} Received &bull; Reconciled
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/80 text-xs font-bold font-mono shadow-2xs shrink-0">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                <span>Verified</span>
              </span>
            </div>

            {/* 4 Payment Tiles Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 mt-4 relative z-10">
              {/* Tile 1: Cash */}
              <div className="p-3.5 rounded-2xl bg-slate-50/70 hover:bg-white border border-slate-200/70 hover:border-emerald-200 hover:shadow-md hover:-translate-y-1 transition-all duration-300 flex flex-col justify-between group/tile">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-emerald-500 to-teal-600 text-white flex items-center justify-center icon-3d shadow-sm shadow-emerald-500/20 group-hover/tile:scale-110 group-hover/tile:rotate-6 transition-all duration-300 shrink-0">
                      <Wallet className="w-4 h-4 drop-shadow-xs" />
                    </div>
                    <div className="min-w-0">
                      <span className="text-xs font-bold text-slate-800 block truncate group-hover/tile:text-emerald-700 transition-colors">
                        Cash
                      </span>
                      <span className="text-[10px] text-slate-400 block font-medium">Counter Desk</span>
                    </div>
                  </div>
                  <span className="font-mono font-black text-slate-900 text-sm tabular-numbers break-all text-right">
                    ₹{(payment_modes.cash || 0).toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="mt-3">
                  <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono mb-1">
                    <span>Share</span>
                    <span className="font-bold text-slate-600">
                      {totalPatientPaid > 0 ? Math.round(((payment_modes.cash || 0) / totalPatientPaid) * 100) : 0}%
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-200/80 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-emerald-400 to-teal-500 rounded-full transition-all duration-1000 ease-out"
                      style={{ width: `${totalPatientPaid > 0 ? Math.round(((payment_modes.cash || 0) / totalPatientPaid) * 100) : 0}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Tile 2: UPI / QR */}
              <div className="p-3.5 rounded-2xl bg-slate-50/70 hover:bg-white border border-slate-200/70 hover:border-blue-200 hover:shadow-md hover:-translate-y-1 transition-all duration-300 flex flex-col justify-between group/tile">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-blue-500 via-indigo-600 to-cyan-500 text-white flex items-center justify-center icon-3d shadow-sm shadow-blue-500/20 group-hover/tile:scale-110 group-hover/tile:-rotate-6 transition-all duration-300 shrink-0">
                      <Smartphone className="w-4 h-4 drop-shadow-xs" />
                    </div>
                    <div className="min-w-0">
                      <span className="text-xs font-bold text-slate-800 block truncate group-hover/tile:text-blue-700 transition-colors">
                        UPI / QR
                      </span>
                      <span className="text-[10px] text-slate-400 block font-medium">Instant Pay</span>
                    </div>
                  </div>
                  <span className="font-mono font-black text-slate-900 text-sm tabular-numbers break-all text-right">
                    ₹{(payment_modes.upi || 0).toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="mt-3">
                  <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono mb-1">
                    <span>Share</span>
                    <span className="font-bold text-slate-600">
                      {totalPatientPaid > 0 ? Math.round(((payment_modes.upi || 0) / totalPatientPaid) * 100) : 0}%
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-200/80 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-blue-400 via-indigo-500 to-cyan-500 rounded-full transition-all duration-1000 ease-out"
                      style={{ width: `${totalPatientPaid > 0 ? Math.round(((payment_modes.upi || 0) / totalPatientPaid) * 100) : 0}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Tile 3: Card POS */}
              <div className="p-3.5 rounded-2xl bg-slate-50/70 hover:bg-white border border-slate-200/70 hover:border-indigo-200 hover:shadow-md hover:-translate-y-1 transition-all duration-300 flex flex-col justify-between group/tile">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-indigo-500 via-purple-600 to-violet-600 text-white flex items-center justify-center icon-3d shadow-sm shadow-indigo-500/20 group-hover/tile:scale-110 group-hover/tile:rotate-6 transition-all duration-300 shrink-0">
                      <CreditCard className="w-4 h-4 drop-shadow-xs" />
                    </div>
                    <div className="min-w-0">
                      <span className="text-xs font-bold text-slate-800 block truncate group-hover/tile:text-indigo-700 transition-colors">
                        Card POS
                      </span>
                      <span className="text-[10px] text-slate-400 block font-medium">Terminal Swipe</span>
                    </div>
                  </div>
                  <span className="font-mono font-black text-slate-900 text-sm tabular-numbers break-all text-right">
                    ₹{(payment_modes.card || 0).toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="mt-3">
                  <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono mb-1">
                    <span>Share</span>
                    <span className="font-bold text-slate-600">
                      {totalPatientPaid > 0 ? Math.round(((payment_modes.card || 0) / totalPatientPaid) * 100) : 0}%
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-200/80 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-indigo-400 via-purple-500 to-violet-500 rounded-full transition-all duration-1000 ease-out"
                      style={{ width: `${totalPatientPaid > 0 ? Math.round(((payment_modes.card || 0) / totalPatientPaid) * 100) : 0}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Tile 4: Bank Transfer */}
              <div className="p-3.5 rounded-2xl bg-slate-50/70 hover:bg-white border border-slate-200/70 hover:border-purple-200 hover:shadow-md hover:-translate-y-1 transition-all duration-300 flex flex-col justify-between group/tile">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-purple-500 via-violet-600 to-pink-500 text-white flex items-center justify-center icon-3d shadow-sm shadow-purple-500/20 group-hover/tile:scale-110 group-hover/tile:-rotate-6 transition-all duration-300 shrink-0">
                      <Landmark className="w-4 h-4 drop-shadow-xs" />
                    </div>
                    <div className="min-w-0">
                      <span className="text-xs font-bold text-slate-800 block truncate group-hover/tile:text-purple-700 transition-colors">
                        Bank Transfer
                      </span>
                      <span className="text-[10px] text-slate-400 block font-medium">NEFT / RTGS</span>
                    </div>
                  </div>
                  <span className="font-mono font-black text-slate-900 text-sm tabular-numbers break-all text-right">
                    ₹{(payment_modes.bank || 0).toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="mt-3">
                  <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono mb-1">
                    <span>Share</span>
                    <span className="font-bold text-slate-600">
                      {totalPatientPaid > 0 ? Math.round(((payment_modes.bank || 0) / totalPatientPaid) * 100) : 0}%
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-200/80 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-purple-400 via-pink-500 to-rose-500 rounded-full transition-all duration-1000 ease-out"
                      style={{ width: `${totalPatientPaid > 0 ? Math.round(((payment_modes.bank || 0) / totalPatientPaid) * 100) : 0}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Tile 5: Finance */}
              <div className="sm:col-span-2 p-3.5 rounded-2xl bg-slate-50/70 hover:bg-white border border-slate-200/70 hover:border-amber-200 hover:shadow-md hover:-translate-y-1 transition-all duration-300 flex flex-col justify-between group/tile">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-amber-500 via-orange-500 to-yellow-500 text-white flex items-center justify-center icon-3d shadow-sm shadow-amber-500/20 group-hover/tile:scale-110 group-hover/tile:rotate-6 transition-all duration-300 shrink-0">
                      <IndianRupee className="w-4 h-4 drop-shadow-xs" />
                    </div>
                    <div className="min-w-0">
                      <span className="text-xs font-bold text-slate-800 block truncate group-hover/tile:text-amber-700 transition-colors">
                        Finance
                      </span>
                      <span className="text-[10px] text-slate-400 block font-medium">EMI / Finance Partner</span>
                    </div>
                  </div>
                  <span className="font-mono font-black text-slate-900 text-sm tabular-numbers break-all text-right">
                    ₹{(payment_modes.finance || 0).toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="mt-3">
                  <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono mb-1">
                    <span>Share</span>
                    <span className="font-bold text-slate-600">
                      {totalPatientPaid > 0 ? Math.round(((payment_modes.finance || 0) / totalPatientPaid) * 100) : 0}%
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-200/80 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-amber-400 via-orange-500 to-yellow-500 rounded-full transition-all duration-1000 ease-out"
                      style={{ width: `${totalPatientPaid > 0 ? Math.round(((payment_modes.finance || 0) / totalPatientPaid) * 100) : 0}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
          ) : (
            <div className="bg-white rounded-3xl border border-slate-200/90 p-5 sm:p-6 shadow-2xs hover:shadow-xl transition-all duration-300 relative overflow-hidden group flex flex-col justify-between">
              <div className="absolute -top-12 -right-12 w-36 h-36 bg-amber-500/5 rounded-full blur-2xl group-hover:bg-amber-500/10 transition-colors pointer-events-none" />
              <div className="relative z-10">
                <div className="flex items-center justify-between pb-4 border-b border-slate-100 gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-amber-500 via-orange-500 to-yellow-500 text-white flex items-center justify-center icon-3d shadow-md shadow-amber-500/25 ring-4 ring-amber-500/10 group-hover:scale-110 group-hover:-rotate-3 transition-all duration-300 shrink-0">
                      <Zap className="w-6 h-6 drop-shadow-sm" />
                    </div>
                    <div>
                      <h2 className="text-sm sm:text-base font-bold font-display tracking-tight text-slate-900">
                        Practitioner Desk Console
                      </h2>
                      <p className="text-xs text-slate-500 font-medium mt-0.5">
                        Direct shortcuts for your clinical tasks
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200/80 text-xs font-bold font-mono shadow-2xs shrink-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                    <span>Practitioner</span>
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 mt-4">
                  <Link
                    to="/admin/my-appointments"
                    className="p-4 rounded-2xl bg-slate-50/70 hover:bg-white border border-slate-200/70 hover:border-blue-300 hover:shadow-md hover:-translate-y-1 transition-all duration-300 flex flex-col justify-between group/tile relative overflow-hidden cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-2 mb-3">
                      <div className="w-11 h-11 rounded-xl bg-gradient-to-tr from-blue-600 via-indigo-600 to-cyan-500 text-white flex items-center justify-center icon-3d shadow-sm shadow-blue-500/20 group-hover/tile:scale-110 group-hover/tile:rotate-6 transition-all duration-300 shrink-0">
                        <Calendar className="w-5 h-5 drop-shadow-xs" />
                      </div>
                      <ArrowUpRight className="w-4 h-4 text-slate-300 opacity-40 group-hover/tile:opacity-100 group-hover/tile:text-blue-600 group-hover/tile:translate-x-0.5 group-hover/tile:-translate-y-0.5 transition-all" />
                    </div>
                    <div>
                      <span className="text-sm font-bold text-slate-800 group-hover/tile:text-blue-700 transition-colors block">
                        My Appointments Queue
                      </span>
                      <span className="text-xs text-slate-400 group-hover/tile:text-slate-500 transition-colors mt-0.5 block leading-snug">
                        Assigned patient clinical services &amp; records
                      </span>
                    </div>
                  </Link>

                  {canAnyPerm(['service_execution.view', 'service_execution.execute']) && (
                    <Link
                      to="/admin/service-execution"
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition-all cursor-pointer font-display"
                    >
                      <CheckCircle2 className="w-4 h-4 text-emerald-200" />
                      <span>Service Execution</span>
                    </Link>
                  )}
                  <Link
                    to="/admin/profile"
                    className="p-4 rounded-2xl bg-slate-50/70 hover:bg-white border border-slate-200/70 hover:border-teal-300 hover:shadow-md hover:-translate-y-1 transition-all duration-300 flex flex-col justify-between group/tile relative overflow-hidden cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-2 mb-3">
                      <div className="w-11 h-11 rounded-xl bg-gradient-to-tr from-teal-500 via-emerald-500 to-cyan-500 text-white flex items-center justify-center icon-3d shadow-sm shadow-teal-500/20 group-hover/tile:scale-110 group-hover/tile:rotate-6 transition-all duration-300 shrink-0">
                        <Stethoscope className="w-5 h-5 drop-shadow-xs" />
                      </div>
                      <ArrowUpRight className="w-4 h-4 text-slate-300 opacity-40 group-hover/tile:opacity-100 group-hover/tile:text-teal-600 group-hover/tile:translate-x-0.5 group-hover/tile:-translate-y-0.5 transition-all" />
                    </div>
                    <div>
                      <span className="text-sm font-bold text-slate-800 group-hover/tile:text-teal-700 transition-colors block">
                        My Profile &amp; Credentials
                      </span>
                      <span className="text-xs text-slate-400 group-hover/tile:text-slate-500 transition-colors mt-0.5 block leading-snug">
                        Doctor details, schedule timeslots &amp; settings
                      </span>
                    </div>
                  </Link>
                </div>
              </div>

              <div className="mt-4 pt-3.5 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500 relative z-10">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
                  <span>Role: <strong className="text-slate-700">Staff Practitioner</strong></span>
                </span>
                <Link to="/admin/profile" className="font-bold text-blue-600 hover:text-blue-700 flex items-center gap-1 font-display group/link">
                  <span>Profile Settings</span>
                  <ChevronRight className="w-3.5 h-3.5 group-hover/link:translate-x-1 transition-transform" />
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ======================================================== */}
      {/* 5. LIVE OPD CLINICAL QUEUE & QUICK CONTROL HUB (7 : 5)   */}
      {/* ======================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6">
        {/* Left (Col 1-7 or Full for Staff): Today's Live OPD & Session Dispatch Queue */}
        <div className={`${isStaff ? 'lg:col-span-12' : 'lg:col-span-7 xl:col-span-7'} bg-white rounded-3xl border border-slate-200/90 p-5 sm:p-6 shadow-2xs hover:shadow-xl transition-all duration-300 relative overflow-hidden group flex flex-col justify-between`}>
          {/* Ambient Background Glow */}
          <div className="absolute -top-12 -right-12 w-36 h-36 bg-blue-500/5 rounded-full blur-2xl group-hover:bg-blue-500/10 transition-colors pointer-events-none" />

          <div className="relative z-10">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-100 gap-3">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-blue-600 via-indigo-600 to-cyan-500 text-white flex items-center justify-center icon-3d shadow-md shadow-blue-500/25 ring-4 ring-blue-500/10 group-hover:scale-110 group-hover:rotate-3 transition-all duration-300 shrink-0">
                  <Calendar className="w-6 h-6 drop-shadow-sm" />
                </div>
                <div>
                  <h2 className="text-sm sm:text-base font-bold font-display tracking-tight text-slate-900">
                    {isStaff ? 'My Scheduled Patient Consultations' : 'Live OPD Clinical Queue & Services'}
                  </h2>
                  <p className="text-xs text-slate-500 font-medium mt-0.5">
                    {isStaff
                      ? 'Your personal patient treatment queue and assigned services'
                      : 'Real-time consultation feed with patient & doctor assignment'}
                  </p>
                </div>
              </div>

              {/* Filter Tabs */}
              <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                {isStaff && canAppointmentsList && (
                  <div className="flex items-center gap-1 bg-indigo-50 p-1 rounded-xl border border-indigo-200/70">
                    <button
                      type="button"
                      onClick={() => { setQueueScope('mine'); setQueuePage(1); }}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-all ${
                        queueScope === 'mine' ? 'bg-indigo-600 text-white shadow-2xs' : 'text-indigo-700 hover:bg-white/70'
                      }`}
                    >
                      My Queue
                    </button>
                    <button
                      type="button"
                      onClick={() => { setQueueScope('clinic'); setQueuePage(1); }}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-all ${
                        queueScope === 'clinic' ? 'bg-indigo-600 text-white shadow-2xs' : 'text-indigo-700 hover:bg-white/70'
                      }`}
                    >
                      Clinic Queue
                    </button>
                  </div>
                )}

              <div className="flex items-center gap-1 bg-slate-100/90 p-1 rounded-xl border border-slate-200/60 shadow-2xs">
                {[
                  { key: 'all', label: 'All', count: nonCancelledCount },
                  { key: 'in_progress', label: 'Active', count: inProgressCount },
                  { key: 'pending', label: 'Pending', count: pendingCount },
                  { key: 'completed', label: 'Closed', count: completedCount },
                ].map((tab) => {
                  const isActive = queueTab === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => { setQueueTab(tab.key); setQueuePage(1); }}
                      className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all duration-200 cursor-pointer flex items-center gap-1.5 ${isActive
                        ? 'bg-white text-blue-700 shadow-xs border border-slate-200/50 scale-[1.02]'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                        }`}
                    >
                      <span>{tab.label}</span>
                      <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono font-bold ${isActive ? 'bg-blue-100/80 text-blue-800' : 'bg-slate-200/70 text-slate-600'
                        }`}>
                        {tab.count}
                      </span>
                    </button>
                  );
                })}
              </div>
              </div>
            </div>

            {/* Queue Table */}
            {filteredSessions.length === 0 ? (
              <div className="py-14 text-center">
                <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-blue-50 to-indigo-50/80 border border-blue-100/80 text-blue-600 flex items-center justify-center shadow-xs mx-auto mb-3.5 icon-3d group-hover:scale-105 transition-transform duration-300">
                  <Calendar className="w-7 h-7 drop-shadow-xs" />
                </div>
                <p className="text-sm font-bold text-slate-800">No services match the selected filter</p>
                <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
                  {isStaff ? 'All consultations for this filter are cleared' : 'Schedule an appointment or review all consultations'}
                </p>
                {isStaff ? (
                  <Link
                    to="/admin/my-appointments"
                    className="inline-flex items-center gap-2 mt-4 px-4 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 text-white text-xs font-bold shadow-md shadow-blue-500/20 hover:shadow-lg hover:shadow-blue-500/30 hover:-translate-y-0.5 transition-all duration-300 group/btn"
                  >
                    <Calendar className="w-3.5 h-3.5 group-hover/btn:scale-110 transition-transform" />
                    <span>View All My Appointments</span>
                  </Link>
                ) : (
                  <Link
                    to="/admin/package/create"
                    className="inline-flex items-center gap-2 mt-4 px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-600 via-blue-600 to-cyan-600 text-white text-xs font-bold shadow-md shadow-indigo-500/20 hover:shadow-lg hover:shadow-indigo-500/30 hover:-translate-y-0.5 transition-all duration-300 group/btn"
                  >
                    <CalendarPlus className="w-4 h-4 group-hover/btn:scale-110 transition-transform" />
                    <span>+ Book Appointment</span>
                  </Link>
                )}
              </div>
            ) : (
              <div className="relative overflow-x-auto mt-3">
                <TableFetchOverlay isLoading={isRefreshing} message="Refreshing live schedule..." accent="blue" compact />
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-100 text-[11px] font-bold uppercase tracking-wider text-slate-400 bg-slate-50/60">
                      <th className="py-2.5 px-3 rounded-l-lg">Time / Date</th>
                      <th className="py-2.5 px-3">Patient Profile</th>
                      <th className="py-2.5 px-3">{isStaff ? 'Treatment & Service' : 'Service / Package'}</th>
                      <th className="py-2.5 px-3">Fee / Payment</th>
                      <th className="py-2.5 px-3">{isStaff ? 'Commission' : 'Status'}</th>
                      {isStaff && <th className="py-2.5 px-3">Execution</th>}
                      <th className="py-2.5 px-3 text-right rounded-r-lg">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100/70">
                    {paginatedSessions.map((ses) => {
                      const isComplete = ses.status === 'completed';
                      const isInProg = ses.status === 'in_progress';
                      const isPend = ses.status === 'pending';

                      const statusColor = isComplete
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : isInProg
                          ? 'bg-blue-50 text-blue-700 border-blue-200'
                          : isPend
                            ? 'bg-amber-50 text-amber-700 border-amber-200'
                            : 'bg-rose-50 text-rose-700 border-rose-200';

                      return (
                        <tr key={ses.id} className="hover:bg-blue-50/30 transition-colors group/row">
                          <td className="py-3 px-3 font-mono font-medium text-slate-600 whitespace-nowrap">
                            <div className="font-bold text-slate-800">{ses.time || '--'}</div>
                            <div className="text-[10px] text-slate-400 font-sans">{ses.date || '--'}</div>
                          </td>
                          <td className="py-3 px-3">
                            <div className="flex items-center gap-2.5">
                              <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-blue-500 to-indigo-600 text-white font-bold flex items-center justify-center text-[10px] shrink-0 font-display icon-3d shadow-2xs group-hover/row:scale-105 transition-transform">
                                {ses.patient_initial || 'PT'}
                              </div>
                              <div className="min-w-0">
                                <span className="font-bold text-slate-800 block truncate group-hover/row:text-blue-600 transition-colors" title={ses.patient_name}>
                                  {ses.patient_name}
                                </span>
                                <span className="text-[10px] text-slate-400 block truncate">
                                  {ses.patient_gender ? (ses.patient_gender.charAt(0).toUpperCase() + ses.patient_gender.slice(1)) : 'Patient'} • {ses.patient_mobile}
                                </span>
                              </div>
                            </div>
                          </td>

                          {/* Staff sees Treatment & Service #; Admin sees Service, Package # link & Doctor */}
                          <td className="py-3 px-3 whitespace-nowrap">
                            {isStaff ? (
                              <div>
                                <span className="font-medium text-slate-800 block truncate max-w-[150px]" title={ses.treatment_name}>
                                  {ses.treatment_name || 'Clinical Service'}
                                </span>
                                <span className="text-[10px] text-blue-600 font-semibold">
                                  Service #{ses.session_number || 1} • {ses.appointment_number}
                                </span>
                              </div>
                            ) : (
                              <div>
                                <div className="font-semibold text-slate-800 truncate max-w-[165px]" title={ses.treatment_name}>
                                  {ses.treatment_name || 'Clinical Service'}
                                </div>
                                <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                                  {ses.master_appointment_id && (
                                    <Link
                                      to={
                                        ses.booking_type === 'counselling'
                                          ? `/admin/counselling/${ses.master_appointment_id}`
                                          : `/admin/appointments/${ses.master_appointment_id}`
                                      }
                                      className="text-[10px] font-mono font-bold text-blue-600 hover:text-blue-800 hover:underline"
                                      title={ses.booking_type === 'counselling' ? 'Open Counselling Record' : 'Open Package Details'}
                                    >
                                      {ses.appointment_number || `#${ses.master_appointment_id}`}
                                    </Link>
                                  )}
                                  {ses.booking_type === 'counselling' ? (
                                    <span className="px-1.5 py-0.2 rounded bg-cyan-50 text-cyan-700 border border-cyan-200/70 text-[9px] font-bold">
                                      Counselling
                                    </span>
                                  ) : ses.slot_number ? (
                                    <span className="px-1.5 py-0.2 rounded bg-indigo-50 text-indigo-700 border border-indigo-200/70 text-[9px] font-bold">
                                      {Number(ses.slots_consumed || 1) > 1
                                        ? `Slots ${Math.max(1, Number(ses.slot_number) - Number(ses.slots_consumed) + 1)}-${ses.slot_number}`
                                        : `Slot ${ses.slot_number}`}
                                    </span>
                                  ) : null}
                                  <span className="text-[10px] text-slate-400">• {ses.doctor_name}</span>
                                </div>
                              </div>
                            )}
                          </td>

                          <td className="py-3 px-3 whitespace-nowrap">
                            {(() => {
                              const feeAmt = Number(ses.fee || 0);
                              const mStatus = ses.master_payment_status || (ses.payment_amount > 0 ? 'paid' : 'unpaid');
                              return (
                                <div>
                                  <div className="font-mono font-bold text-slate-800 text-xs">
                                    ₹{feeAmt.toLocaleString('en-IN')}
                                  </div>
                                  {mStatus === 'paid' ? (
                                    <span className="inline-block mt-0.5 text-[9px] font-bold uppercase text-emerald-700 bg-emerald-50 px-1.5 py-0.2 rounded border border-emerald-200/70">
                                      Paid
                                    </span>
                                  ) : mStatus === 'partial' ? (
                                    <span className="inline-block mt-0.5 text-[9px] font-bold uppercase text-blue-700 bg-blue-50 px-1.5 py-0.2 rounded border border-blue-200/70">
                                      Partial
                                    </span>
                                  ) : (
                                    <span className="inline-block mt-0.5 text-[9px] font-bold uppercase text-amber-700 bg-amber-50 px-1.5 py-0.2 rounded border border-amber-200/70">
                                      Unpaid
                                    </span>
                                  )}
                                </div>
                              );
                            })()}
                          </td>

                          {/* If Staff: show staff commission, else show status badge */}
                          {isStaff ? (
                            <td className="py-3 px-3 whitespace-nowrap">
                              <span className="font-mono font-bold text-purple-700 text-xs">
                                ₹{(ses.staff_commission || 0).toLocaleString('en-IN')}
                              </span>
                            </td>
                          ) : null}

                          <td className="py-3 px-3 whitespace-nowrap">
                            <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-semibold border ${statusColor}`}>
                              {isInProg ? 'In Progress' : isComplete ? 'Completed' : (ses.status?.charAt(0).toUpperCase() + ses.status?.slice(1))}
                            </span>
                          </td>

                          <td className="py-3 px-3 text-right whitespace-nowrap">
                            <Link
                              to={`/admin/appointment-details/${ses.id}`}
                              state={{ from: '/admin/dashboard' }}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-all inline-flex items-center justify-center hover:scale-110"
                              title="Open Appointment Details"
                            >
                              <Eye className="w-4 h-4" />
                            </Link>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <TablePagination
                  totalItems={filteredSessions.length}
                  page={queuePage}
                  perPage={queuePerPage}
                  onPageChange={setQueuePage}
                  onPerPageChange={setQueuePerPage}
                  perPageOptions={[5, 10, 20, 50]}
                  itemLabel="services"
                  className="mt-2 rounded-xl border border-slate-100"
                />
              </div>
            )}
          </div>

          <div className="mt-4 pt-3.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs relative z-10">
            <span className="inline-flex items-center gap-2 text-slate-500 font-medium">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span>Live Queue Feed &bull; {filteredSessions.length} service{filteredSessions.length === 1 ? '' : 's'} shown</span>
            </span>
            {isStaff ? (
              <Link
                to="/admin/my-appointments"
                className="font-bold text-blue-600 hover:text-blue-700 flex items-center gap-1 font-display group/link"
              >
                <span>View My Appointments</span>
                <ChevronRight className="w-3.5 h-3.5 group-hover/link:translate-x-1 transition-transform" />
              </Link>
            ) : (
              <div className="flex items-center gap-4">
                <Link
                  to="/admin/appointment-details"
                  className="font-bold text-blue-600 hover:text-blue-700 flex items-center gap-1 font-display group/link"
                >
                  <span>Appointment Directory</span>
                  <ChevronRight className="w-3.5 h-3.5 group-hover/link:translate-x-1 transition-transform" />
                </Link>
                <Link
                  to="/admin/appointments"
                  className="font-bold text-indigo-600 hover:text-indigo-700 flex items-center gap-1 font-display group/link"
                >
                  <span>Packages Directory</span>
                  <ChevronRight className="w-3.5 h-3.5 group-hover/link:translate-x-1 transition-transform" />
                </Link>
              </div>
            )}
          </div>
        </div>

        {/* Right (Col 8-12): Role-Tailored Clinical Control Console (Admin only; moved up for Staff) */}
        {!isStaff && (
        <div className="lg:col-span-5 xl:col-span-5 bg-white rounded-3xl border border-slate-200/90 p-5 sm:p-6 shadow-2xs hover:shadow-xl transition-all duration-300 relative overflow-hidden group flex flex-col justify-between">
          {/* Ambient Background Glow */}
          <div className="absolute -top-12 -right-12 w-36 h-36 bg-amber-500/5 rounded-full blur-2xl group-hover:bg-amber-500/10 transition-colors pointer-events-none" />

          <div className="relative z-10">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100 gap-3">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-amber-500 via-orange-500 to-yellow-500 text-white flex items-center justify-center icon-3d shadow-md shadow-amber-500/25 ring-4 ring-amber-500/10 group-hover:scale-110 group-hover:-rotate-3 transition-all duration-300 shrink-0">
                  <Zap className="w-6 h-6 drop-shadow-sm" />
                </div>
                <div>
                  <h2 className="text-sm sm:text-base font-bold font-display tracking-tight text-slate-900">
                    {isStaff ? 'Practitioner Desk Console' : 'Clinical Control Console'}
                  </h2>
                  <p className="text-xs text-slate-500 font-medium mt-0.5">
                    {isStaff ? 'Direct shortcuts for your clinical tasks' : 'Direct admin actions & management shortcuts'}
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200/80 text-xs font-bold font-mono shadow-2xs shrink-0">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                <span>{isStaff ? 'Practitioner' : 'Admin'}</span>
              </span>
            </div>

            {/* Role Action Tiles */}
            {isStaff ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 mt-4">
                {/* Staff Tile 1: My Appointments Queue (Active Page) */}
                <Link
                  to="/admin/my-appointments"
                  className="p-4 rounded-2xl bg-slate-50/70 hover:bg-white border border-slate-200/70 hover:border-blue-300 hover:shadow-md hover:-translate-y-1 transition-all duration-300 flex flex-col justify-between group/tile relative overflow-hidden cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-2 mb-3">
                    <div className="w-11 h-11 rounded-xl bg-gradient-to-tr from-blue-600 via-indigo-600 to-cyan-500 text-white flex items-center justify-center icon-3d shadow-sm shadow-blue-500/20 group-hover/tile:scale-110 group-hover/tile:rotate-6 transition-all duration-300 shrink-0">
                      <Calendar className="w-5 h-5 drop-shadow-xs" />
                    </div>
                    <ArrowUpRight className="w-4 h-4 text-slate-300 opacity-40 group-hover/tile:opacity-100 group-hover/tile:text-blue-600 group-hover/tile:translate-x-0.5 group-hover/tile:-translate-y-0.5 transition-all" />
                  </div>
                  <div>
                    <span className="text-sm font-bold text-slate-800 group-hover/tile:text-blue-700 transition-colors block">
                      My Appointments Queue
                    </span>
                    <span className="text-xs text-slate-400 group-hover/tile:text-slate-500 transition-colors mt-0.5 block leading-snug">
                      Assigned patient clinical services &amp; records
                    </span>
                  </div>
                </Link>

                {/* Staff Tile 2: My Profile & Credentials (Active Page) */}
                <Link
                  to="/admin/profile"
                  className="p-4 rounded-2xl bg-slate-50/70 hover:bg-white border border-slate-200/70 hover:border-teal-300 hover:shadow-md hover:-translate-y-1 transition-all duration-300 flex flex-col justify-between group/tile relative overflow-hidden cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-2 mb-3">
                    <div className="w-11 h-11 rounded-xl bg-gradient-to-tr from-teal-500 via-emerald-500 to-cyan-500 text-white flex items-center justify-center icon-3d shadow-sm shadow-teal-500/20 group-hover/tile:scale-110 group-hover/tile:rotate-6 transition-all duration-300 shrink-0">
                      <Stethoscope className="w-5 h-5 drop-shadow-xs" />
                    </div>
                    <ArrowUpRight className="w-4 h-4 text-slate-300 opacity-40 group-hover/tile:opacity-100 group-hover/tile:text-teal-600 group-hover/tile:translate-x-0.5 group-hover/tile:-translate-y-0.5 transition-all" />
                  </div>
                  <div>
                    <span className="text-sm font-bold text-slate-800 group-hover/tile:text-teal-700 transition-colors block">
                      My Profile & Credentials
                    </span>
                    <span className="text-xs text-slate-400 group-hover/tile:text-slate-500 transition-colors mt-0.5 block leading-snug">
                      Doctor details, schedule timeslots & settings
                    </span>
                  </div>
                </Link>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 mt-4">
                {/* Admin Tile 1: Book Appointment */}
                <Link
                  to="/admin/package/create"
                  className="p-3.5 rounded-2xl bg-slate-50/70 hover:bg-white border border-slate-200/70 hover:border-blue-300 hover:shadow-md hover:-translate-y-1 transition-all duration-300 flex flex-col justify-between group/tile relative overflow-hidden cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-blue-600 via-indigo-600 to-cyan-500 text-white flex items-center justify-center icon-3d shadow-sm shadow-blue-500/20 group-hover/tile:scale-110 group-hover/tile:rotate-6 transition-all duration-300 shrink-0">
                      <CalendarPlus className="w-5 h-5 drop-shadow-xs" />
                    </div>
                    <ArrowUpRight className="w-4 h-4 text-slate-300 opacity-40 group-hover/tile:opacity-100 group-hover/tile:text-blue-600 group-hover/tile:translate-x-0.5 group-hover/tile:-translate-y-0.5 transition-all" />
                  </div>
                  <div>
                    <span className="text-xs font-bold text-slate-800 group-hover/tile:text-blue-700 transition-colors block">
                      Book Appointment
                    </span>
                    <span className="text-[11px] text-slate-400 group-hover/tile:text-slate-500 transition-colors mt-0.5 block leading-snug">
                      New consultation slot
                    </span>
                  </div>
                </Link>

                {/* Admin Tile 2: Register Patient */}
                <Link
                  to="/admin/customers/create"
                  className="p-3.5 rounded-2xl bg-slate-50/70 hover:bg-white border border-slate-200/70 hover:border-emerald-300 hover:shadow-md hover:-translate-y-1 transition-all duration-300 flex flex-col justify-between group/tile relative overflow-hidden cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-emerald-500 via-teal-500 to-cyan-500 text-white flex items-center justify-center icon-3d shadow-sm shadow-emerald-500/20 group-hover/tile:scale-110 group-hover/tile:rotate-6 transition-all duration-300 shrink-0">
                      <UserPlus className="w-5 h-5 drop-shadow-xs" />
                    </div>
                    <ArrowUpRight className="w-4 h-4 text-slate-300 opacity-40 group-hover/tile:opacity-100 group-hover/tile:text-emerald-600 group-hover/tile:translate-x-0.5 group-hover/tile:-translate-y-0.5 transition-all" />
                  </div>
                  <div>
                    <span className="text-xs font-bold text-slate-800 group-hover/tile:text-emerald-700 transition-colors block">
                      Register Patient
                    </span>
                    <span className="text-[11px] text-slate-400 group-hover/tile:text-slate-500 transition-colors mt-0.5 block leading-snug">
                      New clinical file
                    </span>
                  </div>
                </Link>

                {/* Admin Tile 3: OPD Schedule Calendar */}
                <Link
                  to="/admin/appointments/calendar"
                  className="p-3.5 rounded-2xl bg-slate-50/70 hover:bg-white border border-slate-200/70 hover:border-purple-300 hover:shadow-md hover:-translate-y-1 transition-all duration-300 flex flex-col justify-between group/tile relative overflow-hidden cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-purple-600 via-violet-600 to-indigo-600 text-white flex items-center justify-center icon-3d shadow-sm shadow-purple-500/20 group-hover/tile:scale-110 group-hover/tile:rotate-6 transition-all duration-300 shrink-0">
                      <Calendar className="w-5 h-5 drop-shadow-xs" />
                    </div>
                    <ArrowUpRight className="w-4 h-4 text-slate-300 opacity-40 group-hover/tile:opacity-100 group-hover/tile:text-purple-600 group-hover/tile:translate-x-0.5 group-hover/tile:-translate-y-0.5 transition-all" />
                  </div>
                  <div>
                    <span className="text-xs font-bold text-slate-800 group-hover/tile:text-purple-700 transition-colors block">
                      Service Calendar
                    </span>
                    <span className="text-[11px] text-slate-400 group-hover/tile:text-slate-500 transition-colors mt-0.5 block leading-snug">
                      Doctor timeslots &amp; rooms
                    </span>
                  </div>
                </Link>

                {/* Admin Tile 4: Inventory & Supplies */}
                <Link
                  to="/admin/inventory/stocks"
                  className="p-3.5 rounded-2xl bg-slate-50/70 hover:bg-white border border-slate-200/70 hover:border-amber-300 hover:shadow-md hover:-translate-y-1 transition-all duration-300 flex flex-col justify-between group/tile relative overflow-hidden cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-amber-500 via-orange-500 to-yellow-500 text-white flex items-center justify-center icon-3d shadow-sm shadow-amber-500/20 group-hover/tile:scale-110 group-hover/tile:rotate-6 transition-all duration-300 shrink-0">
                      <Boxes className="w-5 h-5 drop-shadow-xs" />
                    </div>
                    <ArrowUpRight className="w-4 h-4 text-slate-300 opacity-40 group-hover/tile:opacity-100 group-hover/tile:text-amber-600 group-hover/tile:translate-x-0.5 group-hover/tile:-translate-y-0.5 transition-all" />
                  </div>
                  <div>
                    <span className="text-xs font-bold text-slate-800 group-hover/tile:text-amber-700 transition-colors block">
                      Inventory Supplies
                    </span>
                    <span className="text-[11px] text-slate-400 group-hover/tile:text-slate-500 transition-colors mt-0.5 block leading-snug">
                      Stock audits &amp; reorders
                    </span>
                  </div>
                </Link>

                {/* Admin Tile 5: Treatment Catalog */}
                <Link
                  to="/admin/appointments/services"
                  className="p-3.5 rounded-2xl bg-slate-50/70 hover:bg-white border border-slate-200/70 hover:border-cyan-300 hover:shadow-md hover:-translate-y-1 transition-all duration-300 flex flex-col justify-between group/tile relative overflow-hidden cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-cyan-500 via-sky-500 to-blue-500 text-white flex items-center justify-center icon-3d shadow-sm shadow-cyan-500/20 group-hover/tile:scale-110 group-hover/tile:rotate-6 transition-all duration-300 shrink-0">
                      <FolderTree className="w-5 h-5 drop-shadow-xs" />
                    </div>
                    <ArrowUpRight className="w-4 h-4 text-slate-300 opacity-40 group-hover/tile:opacity-100 group-hover/tile:text-cyan-600 group-hover/tile:translate-x-0.5 group-hover/tile:-translate-y-0.5 transition-all" />
                  </div>
                  <div>
                    <span className="text-xs font-bold text-slate-800 group-hover/tile:text-cyan-700 transition-colors block">
                      Services &amp; Pricing
                    </span>
                    <span className="text-[11px] text-slate-400 group-hover/tile:text-slate-500 transition-colors mt-0.5 block leading-snug">
                      Treatment package catalog
                    </span>
                  </div>
                </Link>

                {/* Admin Tile 6: Clinical Reports */}
                <Link
                  to="/admin/reports/sessions"
                  className="p-3.5 rounded-2xl bg-slate-50/70 hover:bg-white border border-slate-200/70 hover:border-rose-300 hover:shadow-md hover:-translate-y-1 transition-all duration-300 flex flex-col justify-between group/tile relative overflow-hidden cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-rose-500 via-pink-500 to-red-500 text-white flex items-center justify-center icon-3d shadow-sm shadow-rose-500/20 group-hover/tile:scale-110 group-hover/tile:rotate-6 transition-all duration-300 shrink-0">
                      <FileText className="w-5 h-5 drop-shadow-xs" />
                    </div>
                    <ArrowUpRight className="w-4 h-4 text-slate-300 opacity-40 group-hover/tile:opacity-100 group-hover/tile:text-rose-600 group-hover/tile:translate-x-0.5 group-hover/tile:-translate-y-0.5 transition-all" />
                  </div>
                  <div>
                    <span className="text-xs font-bold text-slate-800 group-hover/tile:text-rose-700 transition-colors block">
                      Clinical Reports
                    </span>
                    <span className="text-[11px] text-slate-400 group-hover/tile:text-slate-500 transition-colors mt-0.5 block leading-snug">
                      Services, fees &amp; audits
                    </span>
                  </div>
                </Link>
              </div>
            )}
          </div>

          <div className="mt-4 pt-3.5 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500 relative z-10">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
              <span>Role: <strong className="text-slate-700">{isStaff ? 'Staff Practitioner' : 'Clinic Administrator'}</strong></span>
            </span>
            <Link to="/admin/profile" className="font-bold text-blue-600 hover:text-blue-700 flex items-center gap-1 font-display group/link">
              <span>Profile Settings</span>
              <ChevronRight className="w-3.5 h-3.5 group-hover/link:translate-x-1 transition-transform" />
            </Link>
          </div>
        </div>
        )}
      </div>

      {/* ======================================================== */}
      {/* 6. OPERATIONAL HUB (Doctors / Watchlist / Patients / Schedule) */}
      {/* ======================================================== */}
      <div className={`grid grid-cols-1 ${!isStaff || canClinicStaff || canInventory || canRetail || canPatients ? 'md:grid-cols-2 lg:grid-cols-3' : ''} gap-5 sm:gap-6`}>
        {/* DOCTORS ON DUTY (Admin or Staff with clinic_management.staff.view) */}
        {canClinicStaff && (
          <div className="bg-white rounded-3xl border border-slate-200/90 p-5 sm:p-6 shadow-2xs hover:shadow-xl transition-all duration-300 relative overflow-hidden group flex flex-col justify-between">
            {/* Ambient Background Glow */}
            <div className="absolute -top-12 -right-12 w-32 h-32 bg-blue-500/5 rounded-full blur-2xl group-hover:bg-blue-500/10 transition-colors pointer-events-none" />

            <div className="relative z-10">
              {/* Header */}
              <div className="flex items-center justify-between pb-4 border-b border-slate-100 gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-blue-600 via-indigo-600 to-cyan-500 text-white flex items-center justify-center icon-3d shadow-md shadow-blue-500/25 ring-4 ring-blue-500/10 group-hover:scale-110 group-hover:rotate-3 transition-all duration-300 shrink-0">
                    <Stethoscope className="w-5 h-5 drop-shadow-sm" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 font-display tracking-tight">Doctors on Duty Today</h3>
                    <p className="text-xs text-slate-500 font-medium mt-0.5">{doctors_on_duty.length} active practitioners</p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/80 text-[11px] font-bold font-mono shadow-2xs shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  <span>Live</span>
                </span>
              </div>

              {/* Doctors List */}
              <div className="divide-y divide-slate-100/70 mt-3">
                {doctors_on_duty.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-400">
                    <Stethoscope className="w-6 h-6 mx-auto text-slate-300 mb-1.5" />
                    No doctors currently marked on duty.
                  </div>
                ) : (
                  doctors_on_duty.map((doc) => (
                    <div key={doc.id} className="py-2.5 px-2 rounded-xl flex items-center justify-between gap-3 hover:bg-blue-50/40 transition-colors group/doc">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-600 text-white font-bold flex items-center justify-center text-xs shrink-0 font-display icon-3d shadow-xs group-hover/doc:scale-105 transition-transform">
                          {doc.name ? doc.name.replace('Dr. ', '').substring(0, 2).toUpperCase() : 'DR'}
                        </div>
                        <div className="min-w-0">
                          <span className="font-bold text-xs text-slate-800 group-hover/doc:text-blue-600 transition-colors block truncate">
                            {doc.name}
                          </span>
                          <span className="text-[11px] text-slate-400 block truncate">
                            {doc.department || 'Clinical Desk'} • {doc.staff_code}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <StaffRatingBadge avgRating={doc.avg_rating} ratingCount={doc.rating_count} />
                        <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200/70 font-mono shadow-2xs">
                          {doc.today_sessions_count || 0} service{doc.today_sessions_count === 1 ? '' : 's'}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="mt-4 pt-3.5 border-t border-slate-100 flex items-center justify-end relative z-10">
              <Link to="/admin/appointments" className="text-xs font-bold text-blue-600 hover:text-blue-700 flex items-center gap-1 font-display group/link">
                <span>View Consultation Slots</span>
                <ChevronRight className="w-3.5 h-3.5 group-hover/link:translate-x-1 transition-transform" />
              </Link>
            </div>
          </div>
        )}

        {/* CRITICAL MEDICAL SUPPLIES & CONSUMABLES WATCHLIST (Admin or Staff with Inventory/Retail permission) */}
        {(canInventory || canRetail) && (
          <div className="bg-white rounded-3xl border border-slate-200/90 p-5 sm:p-6 shadow-2xs hover:shadow-xl transition-all duration-300 relative overflow-hidden group flex flex-col justify-between">
            {/* Ambient Background Glow */}
            <div className="absolute -top-12 -right-12 w-32 h-32 bg-amber-500/5 rounded-full blur-2xl group-hover:bg-amber-500/10 transition-colors pointer-events-none" />

            <div className="relative z-10">
              {/* Header */}
              <div className="flex items-center justify-between pb-4 border-b border-slate-100 gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-amber-500 via-orange-500 to-yellow-500 text-white flex items-center justify-center icon-3d shadow-md shadow-amber-500/25 ring-4 ring-amber-500/10 group-hover:scale-110 group-hover:-rotate-3 transition-all duration-300 shrink-0">
                    <Package className="w-5 h-5 drop-shadow-sm" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 font-display tracking-tight">
                      Low Stock Watchlist
                    </h3>
                    <p className="text-xs text-slate-500 font-medium mt-0.5">Consumable &amp; Retail product alerts</p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200/80 text-[11px] font-bold font-mono shadow-2xs shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                  <span>{lowStockCount + sellingLowStockCount} Alerts</span>
                </span>
              </div>

              {/* Separated Consumable & Selling Lists */}
              <div className="space-y-4 mt-3">
                {/* 1. Consumable Products */}
                {canInventory && (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-blue-50 text-blue-700 border border-blue-200">
                      Consumable Products ({lowStockCount})
                    </span>
                    <Link to="/admin/inventory/stocks" className="text-[11px] font-semibold text-blue-600 hover:underline">
                      Ledger →
                    </Link>
                  </div>
                  {low_stock_products.length === 0 ? (
                    <div className="py-3 px-2 rounded-xl bg-emerald-50/50 text-[11px] text-emerald-700 font-medium flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                      <span>All consumable supplies are adequately stocked.</span>
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100/70">
                      {low_stock_products.map((item) => {
                        const isDepleted = item.quantity <= 0;
                        return (
                          <div key={`cons-${item.id}`} className="py-2 px-2 rounded-xl flex items-center justify-between gap-3 hover:bg-amber-50/40 transition-colors group/item">
                            <div className="min-w-0">
                              <span className="font-bold text-xs text-slate-800 group-hover/item:text-amber-700 transition-colors block truncate" title={item.product_name}>
                                {item.product_name}
                              </span>
                              <span className="text-[10px] text-slate-400 block truncate">
                                Consumable • Unit: {item.business_unit || 'Item'} • Threshold: {item.low_stock_threshold || 10}
                              </span>
                            </div>
                            <span
                              className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full shrink-0 font-mono shadow-2xs border ${isDepleted
                                ? 'bg-rose-50 text-rose-700 border-rose-200'
                                : 'bg-amber-50 text-amber-800 border-amber-200'
                                }`}
                            >
                              {item.quantity} in stock
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
                )}

                {/* 2. Retail Products */}
                {canRetail && (
                <div className={canInventory ? 'pt-2 border-t border-slate-100' : ''}>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-emerald-50 text-emerald-700 border border-emerald-200">
                      Retail Products ({sellingLowStockCount})
                    </span>
                    <Link to="/admin/selling-products/stocks" className="text-[11px] font-semibold text-emerald-600 hover:underline">
                      Ledger →
                    </Link>
                  </div>
                  {selling_low_stock_products.length === 0 ? (
                    <div className="py-3 px-2 rounded-xl bg-emerald-50/50 text-[11px] text-emerald-700 font-medium flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                      <span>All retail products are adequately stocked.</span>
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100/70">
                      {selling_low_stock_products.map((item) => {
                        const isDepleted = item.quantity <= 0;
                        return (
                          <div key={`sell-${item.id}`} className="py-2 px-2 rounded-xl flex items-center justify-between gap-3 hover:bg-emerald-50/40 transition-colors group/item">
                            <div className="min-w-0">
                              <span className="font-bold text-xs text-slate-800 group-hover/item:text-emerald-700 transition-colors block truncate" title={item.product_name}>
                                {item.product_name}
                              </span>
                              <span className="text-[10px] text-slate-400 block truncate">
                                Retail Product • Unit: {item.business_unit || 'Item'} • Threshold: {item.low_stock_threshold || 10}
                              </span>
                            </div>
                            <span
                              className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full shrink-0 font-mono shadow-2xs border ${isDepleted
                                ? 'bg-rose-50 text-rose-700 border-rose-200'
                                : 'bg-amber-50 text-amber-800 border-amber-200'
                                }`}
                            >
                              {item.quantity} in stock
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
                )}
              </div>
            </div>

            <div className="mt-4 pt-3.5 border-t border-slate-100 flex items-center justify-between relative z-10">
              <span className="text-xs text-slate-400 font-medium">
                {totalInventory} Consumables • {totalSellingProducts} Selling
              </span>
              <Link to="/admin/selling-products/stocks" className="text-xs font-bold text-emerald-700 hover:text-emerald-800 flex items-center gap-1 font-display group/link">
                <span>Selling Stock</span>
                <ChevronRight className="w-3.5 h-3.5 group-hover/link:translate-x-1 transition-transform" />
              </Link>
            </div>
          </div>
        )}

        {/* RECENT PATIENT ONBOARDING (Admin or Staff with Patients permission) */}
        {canPatients && (
          <div className="bg-white rounded-3xl border border-slate-200/90 p-5 sm:p-6 shadow-2xs hover:shadow-xl transition-all duration-300 relative overflow-hidden group flex flex-col justify-between">
            {/* Ambient Background Glow */}
            <div className="absolute -top-12 -right-12 w-32 h-32 bg-teal-500/5 rounded-full blur-2xl group-hover:bg-teal-500/10 transition-colors pointer-events-none" />

            <div className="relative z-10">
              {/* Header */}
              <div className="flex items-center justify-between pb-4 border-b border-slate-100 gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-teal-500 via-emerald-500 to-cyan-500 text-white flex items-center justify-center icon-3d shadow-md shadow-teal-500/25 ring-4 ring-teal-500/10 group-hover:scale-110 group-hover:rotate-3 transition-all duration-300 shrink-0">
                    <Users className="w-5 h-5 drop-shadow-sm" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 font-display tracking-tight">Recent Patients Onboarded</h3>
                    <p className="text-xs text-slate-500 font-medium mt-0.5">New patient registration records</p>
                  </div>
                </div>
                {canPerm('patients.create') && (
                  <Link
                    to="/admin/customers/create"
                    className="w-8 h-8 rounded-xl bg-teal-50 hover:bg-teal-600 text-teal-700 hover:text-white flex items-center justify-center transition-all hover:scale-105 shadow-2xs"
                    title="Register New Patient"
                  >
                    <UserPlus className="w-4 h-4" />
                  </Link>
                )}
              </div>

              {/* Patients List */}
              <div className="divide-y divide-slate-100/70 mt-3">
                {recent_patients.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-400">
                    <Users className="w-6 h-6 mx-auto text-slate-300 mb-1.5" />
                    No patients registered yet.
                  </div>
                ) : (
                  recent_patients.slice(0, 5).map((p) => {
                    const initial = p.name ? p.name.substring(0, 2).toUpperCase() : 'PT';
                    return (
                      <div key={p.id} className="py-2.5 px-2 rounded-xl flex items-center justify-between gap-3 hover:bg-teal-50/40 transition-colors group/pat">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-teal-500 to-emerald-600 text-white font-bold flex items-center justify-center text-xs shrink-0 font-display icon-3d shadow-xs group-hover/pat:scale-105 transition-transform">
                            {initial}
                          </div>
                          <div className="min-w-0">
                            <span className="font-bold text-xs text-slate-800 group-hover/pat:text-teal-700 transition-colors block truncate">
                              {p.name}
                            </span>
                            <span className="text-[11px] text-slate-400 block truncate">
                              {p.gender ? (p.gender.charAt(0).toUpperCase() + p.gender.slice(1)) : 'Patient'} • {p.age ? `${p.age} yrs` : 'OPD'} • {p.mobile}
                            </span>
                          </div>
                        </div>

                        {canPerm('patients.edit') && (
                          <Link
                            to={`/admin/customers/${p.id}/edit`}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-teal-600 hover:bg-teal-50 transition-all hover:scale-110"
                            title="Edit Patient Details"
                          >
                            <ChevronRight className="w-4 h-4" />
                          </Link>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            <div className="mt-4 pt-3.5 border-t border-slate-100 flex items-center justify-between relative z-10">
              <span className="text-xs text-slate-400 font-medium">Total {totalPatients} profiles</span>
              <Link to={canPerm('patients.view') ? '/admin/customers' : '/admin/customers/create'} className="text-xs font-bold text-blue-600 hover:text-blue-700 flex items-center gap-1 font-display group/link">
                <span>Patient Directory</span>
                <ChevronRight className="w-3.5 h-3.5 group-hover/link:translate-x-1 transition-transform" />
              </Link>
            </div>
          </div>
        )}

        {/* STAFF VIEW: TODAY'S SCHEDULE OVERVIEW (Full-Row Layout for Staff) */}
        {isStaff && (
          <div className={`bg-white rounded-3xl border border-slate-200/90 p-5 sm:p-6 shadow-2xs hover:shadow-xl transition-all duration-300 relative overflow-hidden group flex flex-col justify-between w-full ${canClinicStaff || canInventory || canRetail || canPatients ? 'md:col-span-2 lg:col-span-3' : ''}`}>
            {/* Ambient Background Glow */}
            <div className="absolute -top-12 -right-12 w-48 h-48 bg-teal-500/5 rounded-full blur-2xl group-hover:bg-teal-500/10 transition-colors pointer-events-none" />

            <div className="relative z-10">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-100 gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-teal-500 via-emerald-500 to-cyan-500 text-white flex items-center justify-center icon-3d shadow-md shadow-teal-500/25 ring-4 ring-teal-500/10 group-hover:scale-110 group-hover:rotate-3 transition-all duration-300 shrink-0">
                    <Calendar className="w-6 h-6 drop-shadow-sm" />
                  </div>
                  <div>
                    <h3 className="text-sm sm:text-base font-bold text-slate-900 font-display tracking-tight">My Today&apos;s Schedule</h3>
                    <p className="text-xs text-slate-500 font-medium mt-0.5">{todaySessionsCount} consultations assigned today &bull; Full Clinical Feed</p>
                  </div>
                </div>
                <div className="flex items-center gap-3 self-start sm:self-auto">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-teal-50 text-teal-800 border border-teal-200/80 text-xs font-bold font-mono shadow-2xs shrink-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-teal-500 animate-pulse" />
                    <span>{todaySessionsCount} Assigned Today</span>
                  </span>
                  <Link
                    to="/admin/my-appointments"
                    className="w-9 h-9 rounded-xl bg-teal-50 hover:bg-teal-600 text-teal-700 hover:text-white flex items-center justify-center transition-all hover:scale-105 shadow-2xs"
                    title="View Full Queue"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </Link>
                </div>
              </div>

              <div className="mt-4">
                {todayScheduleSessions.length === 0 ? (
                  <div className="py-12 text-center text-xs text-slate-400">
                    <div className="w-14 h-14 rounded-2xl bg-teal-50 border border-teal-100 text-teal-600 flex items-center justify-center shadow-xs mx-auto mb-3 icon-3d">
                      <Calendar className="w-7 h-7 drop-shadow-xs" />
                    </div>
                    <p className="text-sm font-bold text-slate-800">No active consultations scheduled for today.</p>
                    <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">All consultations for today are cleared or awaiting appointment bookings.</p>
                    <Link
                      to="/admin/my-appointments"
                      className="inline-flex items-center gap-2 mt-4 px-4 py-2 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 text-white text-xs font-bold shadow-md shadow-teal-500/20 hover:shadow-lg hover:shadow-teal-500/30 hover:-translate-y-0.5 transition-all duration-300"
                    >
                      <Calendar className="w-3.5 h-3.5" />
                      <span>View My Full Appointments Queue</span>
                    </Link>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                    {todayScheduleSessions.map((ses) => (
                      <div
                        key={ses.id}
                        className="p-3.5 rounded-2xl bg-slate-50/70 hover:bg-white border border-slate-200/70 hover:border-teal-300 hover:shadow-md hover:-translate-y-0.5 transition-all duration-300 flex flex-col justify-between group/sched relative overflow-hidden"
                      >
                        <div className="flex items-start justify-between gap-2 mb-2.5">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-teal-500 to-emerald-600 text-white font-bold flex items-center justify-center text-xs shrink-0 font-display icon-3d shadow-xs group-hover/sched:scale-105 transition-transform">
                              {ses.patient_name ? ses.patient_name.substring(0, 2).toUpperCase() : 'PT'}
                            </div>
                            <div className="min-w-0">
                              <span className="font-bold text-xs text-slate-800 group-hover/sched:text-teal-700 transition-colors block truncate" title={ses.patient_name}>
                                {ses.patient_name}
                              </span>
                              <span className="text-[11px] text-slate-400 block truncate">
                                Service #{ses.session_number || 1} &bull; {ses.appointment_number || '--'}
                              </span>
                            </div>
                          </div>
                          <span className="px-2 py-0.5 rounded-lg bg-indigo-50 text-indigo-700 font-mono font-bold text-[11px] border border-indigo-100 shadow-2xs shrink-0">
                            {ses.time || '--'}
                          </span>
                        </div>

                        <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                          <span className="text-[11px] text-slate-500 font-medium truncate max-w-[170px]" title={ses.treatment_name}>
                            {ses.treatment_name || 'Clinical Service'}
                          </span>
                          <Link
                            to={`/admin/my-appointments/${ses.id}`}
                            className="px-2.5 py-1 rounded-lg text-[10px] font-bold bg-teal-50 text-teal-700 hover:bg-teal-600 hover:text-white transition-all shadow-2xs shrink-0 inline-flex items-center gap-1"
                          >
                            <span>Open File</span>
                            <ArrowUpRight className="w-3 h-3" />
                          </Link>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="mt-5 pt-3.5 border-t border-slate-100 flex items-center justify-between relative z-10 text-xs">
              <span className="text-slate-400 font-medium">{stats?.total_sessions || 0} total services assigned</span>
              <Link to="/admin/my-appointments" className="font-bold text-teal-600 hover:text-teal-700 flex items-center gap-1 font-display group/link">
                <span>Open All Appointments Queue</span>
                <ChevronRight className="w-3.5 h-3.5 group-hover/link:translate-x-1 transition-transform" />
              </Link>
            </div>
          </div>
        )}
      </div>

      {/* ======================================================== */}
      {/* 7. SYSTEM AUDIT FEED & RECENT ACTIVITY LOG (DROPDOWN)    */}
      {/* ======================================================== */}
      <div className="bg-white rounded-3xl border border-slate-200/90 shadow-2xs hover:shadow-xl transition-all duration-300 relative overflow-hidden group">
        {/* Ambient Background Glow */}
        <div className="absolute -top-12 -right-12 w-32 h-32 bg-indigo-500/5 rounded-full blur-2xl group-hover:bg-indigo-500/10 transition-colors pointer-events-none" />

        {/* Dropdown Header Trigger */}
        <button
          type="button"
          onClick={() => setActivityFeedOpen((prev) => !prev)}
          className="w-full p-5 sm:p-6 flex items-center justify-between gap-4 text-left hover:bg-slate-50/70 transition-colors cursor-pointer group/btn"
          aria-expanded={activityFeedOpen}
        >
          <div className="flex items-center gap-3.5 min-w-0">
            {/* 3D Animated Activity Logo */}
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-indigo-600 via-blue-600 to-cyan-500 text-white flex items-center justify-center icon-3d shadow-md shadow-indigo-500/25 ring-4 ring-indigo-500/10 group-hover/btn:scale-110 group-hover/btn:rotate-3 transition-all duration-300 shrink-0">
              <Activity className="w-5 h-5 drop-shadow-sm" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm sm:text-base font-bold text-slate-900 group-hover/btn:text-indigo-600 transition-colors font-display tracking-tight">
                  {isStaff ? 'My Recent Activity Log' : 'System Audit & Clinical Activity Feed'}
                </h3>
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
              </div>
              <p className="text-xs text-slate-500 font-medium mt-0.5 truncate">
                Security event logging and staff interaction logs
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="text-xs font-bold px-3 py-1 rounded-full bg-slate-100 text-slate-700 border border-slate-200/60 shadow-2xs font-mono hidden sm:inline-block">
              {recent_activity.length} Recent Events
            </span>
            <div
              className={`w-9 h-9 rounded-xl bg-slate-100 text-slate-600 group-hover/btn:bg-indigo-50 group-hover/btn:text-indigo-600 flex items-center justify-center transition-all duration-300 ${activityFeedOpen ? 'rotate-180 bg-indigo-50 text-indigo-600' : ''
                }`}
            >
              <ChevronDown className="w-4 h-4 transition-transform duration-300" />
            </div>
          </div>
        </button>

        {/* Dropdown Expandable Content */}
        <div
          className={`transition-all duration-300 ease-in-out ${activityFeedOpen
            ? 'max-h-[600px] opacity-100 border-t border-slate-100'
            : 'max-h-0 opacity-0 pointer-events-none'
            } overflow-hidden`}
        >
          <div className="p-5 sm:p-6 pt-4 space-y-3 relative z-10">
            <div className="flex items-center justify-between text-xs text-slate-400 pb-2 border-b border-slate-100 font-mono">
              <span className="font-semibold uppercase tracking-wider text-[10px]">Recent Activity Stream</span>
              <span>Showing {Math.min(recent_activity.length, 6)} latest events</span>
            </div>

            {recent_activity.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                <Activity className="w-6 h-6 mx-auto text-slate-300 mb-1.5" />
                No security or activity logs recorded yet.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {recent_activity.slice(0, 6).map((act) => (
                  <div
                    key={act.id}
                    className="p-3.5 rounded-2xl bg-slate-50/70 hover:bg-white border border-slate-200/70 hover:border-indigo-200 hover:shadow-sm transition-all duration-200 flex items-start gap-3 group/log"
                  >
                    <div className="w-2 h-2 rounded-full bg-indigo-500 mt-2 shrink-0 shadow-xs shadow-indigo-500/50" />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium text-slate-700 leading-snug break-words group-hover/log:text-slate-900 transition-colors">
                        {act.description}
                      </p>
                      <div className="flex items-center gap-2 mt-1.5 text-[10px] text-slate-400 font-mono">
                        <span className="bg-slate-100/90 px-1.5 py-0.5 rounded border border-slate-200/60 text-slate-500">
                          IP: {act.ip_address || '127.0.0.1'}
                        </span>
                        <span>•</span>
                        <span>
                          {act.created_at
                            ? new Date(act.created_at).toLocaleTimeString('en-IN', {
                              hour: '2-digit',
                              minute: '2-digit',
                              hour12: true,
                            })
                            : 'Recent'}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
