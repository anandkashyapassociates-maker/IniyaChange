import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useLocation, useNavigate, Link } from 'react-router-dom';
import {
  Calendar,
  Clock,
  Search,
  Filter,
  RefreshCw,
  Download,
  RotateCcw,
  User,
  Users,
  Phone,
  Mail,
  MapPin,
  CheckCircle2,
  AlertCircle,
  PlayCircle,
  XCircle,
  IndianRupee,
  FileText,
  Stethoscope,
  ChevronLeft,
  ChevronRight,
  Eye,
  X,
  CreditCard,
  Receipt,
  Wallet,
  Sparkles,
  Package,
  Layers,
  ZoomIn,
  TrendingUp,
  Building2,
  Image as ImageIcon,
} from 'lucide-react';
import appointmentReportService from '../../../services/appointmentReportService';
import TableLoader, { TableFetchOverlay } from '../../../components/TableLoader';
import { useToast } from '../../../context/ToastContext';
import { useAdminAuth } from '../../../features/auth/AdminAuthContext';
import { getImageUrl } from '../../../utils/imageUrl';
import { getPackageServiceQuantity, getServiceSlotsPerUnit } from '../../../utils/appointmentSlots';

export default function AppointmentReportsPage({
  role = 'admin', // 'admin' | 'superadmin'
  defaultTab = 'appointments', // 'appointments' | 'sessions'
  reportMode = 'default', // 'default' | 'counselling'
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const toast = useToast();
  const { user } = useAdminAuth();

  const isSuperAdmin = role === 'superadmin';
  const isCounsellingReport = reportMode === 'counselling' || location.pathname.includes('/counselling');
  const basePath = isSuperAdmin ? '/superadmin/reports' : '/admin/reports';

  // Determine active tab based on route pathname or prop
  const currentTabFromPath = isCounsellingReport
    ? 'appointments'
    : location.pathname.includes('/sessions')
      ? 'sessions'
      : 'appointments';
  const [activeTab, setActiveTab] = useState(currentTabFromPath || defaultTab);

  useEffect(() => {
    if (isCounsellingReport || location.pathname.includes('/appointments')) {
      setActiveTab('appointments');
    } else if (location.pathname.includes('/sessions')) {
      setActiveTab('sessions');
    }
  }, [location.pathname, isCounsellingReport]);

  // Tab change handler (updates URL)
  const handleTabChange = (newTab) => {
    setActiveTab(newTab);
    navigate(`${basePath}/${newTab}`, { replace: true });
  };

  // Data states
  const [reportData, setReportData] = useState([]);
  const [summary, setSummary] = useState({
    total_appointments: 0,
    total_fees: 0,
    total_sessions: 0,
    completed_sessions: 0,
    in_progress_sessions: 0,
    pending_sessions: 0,
    cancelled_sessions: 0,
    total_patient_paid: 0,
    total_actual_paid: 0,
    total_discount: 0,
    total_due_balance: 0,
    total_staff_commission: 0,
  });
  const [pagination, setPagination] = useState({
    current_page: 1,
    last_page: 1,
    total: 0,
    per_page: 20,
  });
  const [isLoading, setIsLoading] = useState(true);

  // Dropdown filter options
  const [filterOptions, setFilterOptions] = useState({
    clinics: [],
    staff: [],
    sales_team: [],
    services: [],
    customers: [],
    statuses: [],
    payment_statuses: [],
  });

  // Filter States
  const [search, setSearch] = useState('');
  const [selectedClinicId, setSelectedClinicId] = useState('');
  const [datePreset, setDatePreset] = useState('all_time');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [selectedStatus, setSelectedStatus] = useState('all');
  const [selectedStaffId, setSelectedStaffId] = useState('');
  const [selectedSalesTeamId, setSelectedSalesTeamId] = useState('');
  const [selectedServiceId, setSelectedServiceId] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [selectedPaymentStatus, setSelectedPaymentStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(20);

  // Detail Modal State
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [selectedSessionPhotoId, setSelectedSessionPhotoId] = useState(null);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [lightboxImage, setLightboxImage] = useState(null);

  // Load Filter Options
  useEffect(() => {
    const loadOptions = async () => {
      try {
        const res = await appointmentReportService.getFilterOptions(role);
        if (res && res.success) {
          setFilterOptions({
            clinics: res.clinics || [],
            staff: res.staff || [],
            sales_team: res.sales_team || [],
            services: res.services || [],
            customers: res.customers || [],
            statuses: res.statuses || [],
            payment_statuses: res.payment_statuses || [],
          });
        }
      } catch (err) {
        console.error('Failed to load filter options:', err);
      }
    };
    loadOptions();
  }, [role]);

  // Fetch Report Data based on active tab
  const fetchReport = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = {
        page,
        per_page: perPage,
        booking_type: isCounsellingReport ? 'counselling' : 'appointment',
        search: search.trim() || undefined,
        clinic_id: selectedClinicId || undefined,
        preset: datePreset,
        from_date: fromDate || undefined,
        to_date: toDate || undefined,
        status: selectedStatus !== 'all' ? selectedStatus : undefined,
        staff_id: selectedStaffId || undefined,
        customer_id: selectedCustomerId || undefined,
        payment_status: selectedPaymentStatus !== 'all' ? selectedPaymentStatus : undefined,
      };

      if (activeTab === 'appointments' && !isCounsellingReport) {
        params.sales_team_id = selectedSalesTeamId || undefined;
      } else if (activeTab === 'sessions') {
        params.service_id = selectedServiceId || undefined;
      }

      const res =
        activeTab === 'appointments'
          ? await appointmentReportService.getAppointmentsReport(params, role)
          : await appointmentReportService.getSessionsReport(params, role);

      if (res && res.report) {
        setReportData(res.report.data || []);
        setPagination({
          current_page: res.report.current_page || 1,
          last_page: res.report.last_page || 1,
          total: res.report.total || 0,
          per_page: res.report.per_page || 20,
        });
        if (res.summary) {
          setSummary(res.summary);
        }
      }
    } catch (err) {
      console.error('Failed to load report:', err);
      toast.error('Failed to load report data. Please try again.');
    } finally {
      setIsLoading(false);
    }
  }, [
    activeTab,
    page,
    perPage,
    search,
    selectedClinicId,
    datePreset,
    fromDate,
    toDate,
    selectedStatus,
    selectedStaffId,
    selectedSalesTeamId,
    selectedServiceId,
    selectedCustomerId,
    selectedPaymentStatus,
    isCounsellingReport,
    role,
    toast,
  ]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  // Handle Date Presets
  const handlePresetChange = (preset) => {
    setDatePreset(preset);
    setPage(1);

    const now = new Date();
    const formatDate = (d) => d.toISOString().split('T')[0];

    if (preset === 'today') {
      const today = formatDate(now);
      setFromDate(today);
      setToDate(today);
    } else if (preset === 'yesterday') {
      const y = new Date();
      y.setDate(now.getDate() - 1);
      const yStr = formatDate(y);
      setFromDate(yStr);
      setToDate(yStr);
    } else if (preset === 'this_week') {
      const day = now.getDay();
      const diffToMonday = now.getDate() - day + (day === 0 ? -6 : 1);
      const monday = new Date(now.setDate(diffToMonday));
      setFromDate(formatDate(monday));
      setToDate(formatDate(new Date()));
    } else if (preset === 'last_7_days') {
      const p = new Date();
      p.setDate(now.getDate() - 6);
      setFromDate(formatDate(p));
      setToDate(formatDate(now));
    } else if (preset === 'this_month') {
      const firstDay = new Date(now.getFullYear(), now.getMonth(), 1);
      setFromDate(formatDate(firstDay));
      setToDate(formatDate(now));
    } else if (preset === 'last_30_days') {
      const p = new Date();
      p.setDate(now.getDate() - 29);
      setFromDate(formatDate(p));
      setToDate(formatDate(now));
    } else if (preset === 'all_time') {
      setFromDate('');
      setToDate('');
    }
  };

  // Reset all filters
  const handleResetFilters = () => {
    setSearch('');
    setSelectedClinicId('');
    setDatePreset('all_time');
    setFromDate('');
    setToDate('');
    setSelectedStatus('all');
    setSelectedStaffId('');
    setSelectedSalesTeamId('');
    setSelectedServiceId('');
    setSelectedCustomerId('');
    setSelectedPaymentStatus('all');
    setPage(1);
  };

  // Currency Formatter (INR)
  const formatCurrency = (val) => {
    const num = Number(val || 0);
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 2,
    }).format(num);
  };

  // Time Slot Formatter
  const formatTimeSlot = (timeStr) => {
    if (!timeStr) return '-';
    if (timeStr.toLowerCase().includes('am') || timeStr.toLowerCase().includes('pm')) {
      return timeStr;
    }
    const [hh, mm] = timeStr.split(':');
    if (hh !== undefined && mm !== undefined) {
      const hour = parseInt(hh, 10);
      const ampm = hour >= 12 ? 'PM' : 'AM';
      const formattedHour = hour % 12 || 12;
      return `${formattedHour}:${mm} ${ampm}`;
    }
    return timeStr;
  };

  // Export to CSV
  const handleExportCSV = () => {
    if (!reportData || reportData.length === 0) {
      toast.error('No data available to export.');
      return;
    }

    try {
      let headers = [];
      let rows = [];

      if (isCounsellingReport) {
        headers = [
          'Counselling Number',
          'Counselling Date',
          'Clinic',
          'Branch Location',
          'Clinic Code',
          'Patient Name',
          'Patient Mobile',
          'Patient Gender',
          'Patient Age',
          'Assigned Doctor / Counsellor',
          'Scheduled Time',
          'Topic / Notes',
          'Counselling Fee',
          'Paid Amount',
          'Discount',
          'Due Balance',
          'Status',
        ];

        rows = reportData.map((item) => {
          const stats = item.session_stats || {};
          const clinic = item.clinic || {};
          const primarySession = item.sessions?.[0] || {};
          const doc = primarySession.executed_by || primarySession.executedBy || primarySession.staff;
          const noteText = item.notes || primarySession.treatment_details || 'Counselling Consultation';
          return [
            `"${item.appointment_number || ''}"`,
            `"${item.appointment_date || ''}"`,
            `"${(clinic.name || 'Central').replace(/"/g, '""')}"`,
            `"${(clinic.location || clinic.city || clinic.branch_name || '').replace(/"/g, '""')}"`,
            `"${(clinic.clinic_code || '').replace(/"/g, '""')}"`,
            `"${item.customer?.name || 'Walk-in'}"`,
            `"${item.customer?.mobile || ''}"`,
            `"${item.customer?.gender || ''}"`,
            `"${item.customer?.age || ''}"`,
            `"${(doc?.name || 'Unassigned').replace(/"/g, '""')}"`,
            `"${primarySession.session_time || ''}"`,
            `"${String(noteText).replace(/"/g, '""')}"`,
            item.appointment_fees || 0,
            stats.actual_paid ?? stats.total_paid ?? 0,
            stats.total_discount ?? 0,
            stats.due_balance ?? 0,
            `"${stats.overall_status || 'pending'}"`,
          ];
        });
      } else if (activeTab === 'appointments') {
        headers = [
          'Appointment Number',
          'Booking Date',
          'Clinic',
          'Branch Location',
          'Clinic Code',
          'Patient Name',
          'Patient Mobile',
          'Patient Gender',
          'Patient Age',
          'Referred By (Sales)',
          'Sales Team Commission',
          'Consultation Fees',
          'Total Sessions',
          'Completed Sessions',
          'In Progress Sessions',
          'Pending Sessions',
          'Total Patient Paid',
          'Total Staff Commission',
          'Overall Status',
        ];

        rows = reportData.map((item) => {
          const stats = item.session_stats || {};
          const clinic = item.clinic || {};
          return [
            `"${item.appointment_number || ''}"`,
            `"${item.appointment_date || ''}"`,
            `"${(clinic.name || 'Central').replace(/"/g, '""')}"`,
            `"${(clinic.location || clinic.city || clinic.branch_name || '').replace(/"/g, '""')}"`,
            `"${(clinic.clinic_code || '').replace(/"/g, '""')}"`,
            `"${item.customer?.name || 'Walk-in'}"`,
            `"${item.customer?.mobile || ''}"`,
            `"${item.customer?.gender || ''}"`,
            `"${item.customer?.age || ''}"`,
            `"${item.sales_team ? `${item.sales_team.name} (${item.sales_team.sales_code})` : 'Direct'}"`,
            item.sales_commission || 0,
            item.appointment_fees || 0,
            stats.total || 0,
            stats.completed || 0,
            stats.in_progress || 0,
            stats.pending || 0,
            stats.total_paid || 0,
            stats.total_commission || 0,
            `"${stats.overall_status || 'pending'}"`,
          ];
        });
      } else {
        headers = [
          'Session Number',
          'Master Appointment',
          'Session Date',
          'Session Time',
          'Clinic',
          'Branch Location',
          'Clinic Code',
          'Patient Name',
          'Patient Mobile',
          'Service Name',
          'Assigned Staff',
          'Staff Code',
          'Staff Department',
          'Staff Commission',
          'Session Status',
          'Patient Paid Amount',
          'Payment Date',
          'Payment Mode',
          'Payment Notes',
        ];

        rows = reportData.map((s) => {
          const master = s.master_appointment || {};
          const clinic = master.clinic || s.staff?.clinic || {};
          return [
            `"Session #${s.session_number}"`,
            `"${master.appointment_number || ''}"`,
            `"${s.session_date || ''}"`,
            `"${s.session_time || ''}"`,
            `"${(clinic.name || 'Central').replace(/"/g, '""')}"`,
            `"${(clinic.location || clinic.city || clinic.branch_name || '').replace(/"/g, '""')}"`,
            `"${(clinic.clinic_code || '').replace(/"/g, '""')}"`,
            `"${master.customer?.name || 'Walk-in'}"`,
            `"${master.customer?.mobile || ''}"`,
            `"${s.service?.name || s.treatment_details || ''}"`,
            `"${(s.executed_by || s.executedBy || s.staff)?.name || 'Unassigned'}"`,
            `"${(s.executed_by || s.executedBy || s.staff)?.staff_code || ''}"`,
            `"${(s.executed_by || s.executedBy || s.staff)?.department || ''}"`,
            s.staff_commission || 0,
            `"${s.status || 'pending'}"`,
            s.payment_amount || 0,
            `"${s.payment_date || ''}"`,
            `"${s.payment_mode || ''}"`,
            `"${(s.payment_notes || '').replace(/"/g, '""')}"`,
          ];
        });
      }

      const csvContent =
        'data:text/csv;charset=utf-8,' +
        [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');

      const encodedUri = encodeURI(csvContent);
      const link = document.createElement('a');
      link.setAttribute('href', encodedUri);
      link.setAttribute(
        'download',
        `INIYA_${
          isCounsellingReport
            ? 'Counselling_Report'
            : activeTab === 'appointments'
              ? 'Appointments_Report'
              : 'Sessions_Report'
        }_${new Date().toISOString().split('T')[0]}.csv`
      );
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      toast.success('Report successfully exported as CSV!');
    } catch (err) {
      console.error('Failed to export CSV:', err);
      toast.error('Failed to export CSV.');
    }
  };

  // Open Details Modal
  const handleOpenDetailModal = (record) => {
    setSelectedRecord(record);
    if (activeTab === 'appointments' && record?.sessions) {
      const withPhoto = record.sessions.find((s) => Boolean(s.image_url || s.image));
      setSelectedSessionPhotoId(withPhoto ? withPhoto.id : null);
    } else {
      setSelectedSessionPhotoId(null);
    }
    setIsDetailModalOpen(true);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto px-2 sm:px-4 py-4">
      {/* ======================================================== */}
      {/* TOP HEADER & TAB BAR                                     */}
      {/* ======================================================== */}
      <div className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-xs flex flex-col md:flex-row md:items-center md:justify-between gap-5">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2.5 flex-wrap">
            <span
              className={`px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                isSuperAdmin
                  ? 'bg-purple-100 text-purple-800 border border-purple-200'
                  : 'bg-emerald-100 text-emerald-800 border border-emerald-200'
              }`}
            >
              {isSuperAdmin ? 'Superadmin Executive Intelligence' : 'Clinical Desk Intelligence'}
            </span>
            <span className="text-xs text-slate-400 font-mono">
              {isCounsellingReport ? '• Counselling & Consultation Auditing' : '• Clinical & Treatment Auditing'}
            </span>
            {!isSuperAdmin && user?.clinic && (
              <span className="inline-flex items-center gap-1.5 px-3 py-0.5 text-xs font-bold rounded-full bg-teal-50 text-teal-700 border border-teal-200">
                <Building2 className="w-3.5 h-3.5 text-teal-600" />
                <span>{user.clinic.name} ({user.clinic.clinic_code})</span>
              </span>
            )}
          </div>

          <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2.5">
            {isCounsellingReport ? (
              <Stethoscope className="w-6 h-6 text-cyan-600" />
            ) : (
              <FileText className="w-6 h-6 text-purple-600" />
            )}
            <span>
              {isCounsellingReport
                ? 'Counselling Reports'
                : activeTab === 'sessions'
                  ? 'Service Reports'
                  : 'Appointment Reports'}
            </span>
          </h1>

          <p className="text-xs text-slate-500 max-w-2xl leading-relaxed">
            {isCounsellingReport
              ? 'Complete audit trail of patient counselling bookings, assigned doctors/counsellors, consultation fees, discounts, dues, and collections across clinic branches.'
              : activeTab === 'sessions'
                ? 'Service-wise execution report showing every scheduled and completed treatment service, assigned practitioner, quantity & slot status, and patient details.'
                : 'Package/appointment-wise summary report showing total bookings, consultation fees, and patient collections received.'}
          </p>
        </div>

        {/* Action Buttons: Export & Refresh */}
        <div className="flex items-center gap-2.5 self-start md:self-auto flex-wrap">
          <button
            type="button"
            onClick={handleExportCSV}
            disabled={isLoading || reportData.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-bold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200/90 rounded-2xl transition-all shadow-2xs hover:shadow-xs disabled:opacity-50 cursor-pointer"
          >
            <Download className="w-4 h-4 text-slate-500" />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            onClick={fetchReport}
            disabled={isLoading}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-bold text-white rounded-2xl transition-all shadow-xs cursor-pointer ${
              isCounsellingReport
                ? 'bg-gradient-to-r from-teal-600 to-cyan-600 hover:from-teal-700 hover:to-cyan-700'
                : 'bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700'
            }`}
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* ======================================================== */}
      {/* PRIMARY TAB SWITCHER (Commented out)
      {!isCounsellingReport && (
        <div className="flex items-center gap-3 p-1.5 bg-slate-200/70 rounded-2xl w-fit border border-slate-300/60">
          <button
            type="button"
            onClick={() => handleTabChange('appointments')}
            className={`flex items-center gap-2.5 px-5 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'appointments'
                ? 'bg-white text-purple-700 shadow-sm border border-slate-200/80'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Calendar className="w-4 h-4 text-purple-600" />
            <span>Appointments-Wise Report</span>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-purple-50 text-purple-700 border border-purple-200">
              Master
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleTabChange('sessions')}
            className={`flex items-center gap-2.5 px-5 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'sessions'
                ? 'bg-white text-emerald-700 shadow-sm border border-slate-200/80'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Clock className="w-4 h-4 text-emerald-600" />
            <span>Service-Wise Report</span>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
              Services
            </span>
          </button>
        </div>
      )}
      */}

      {/* ======================================================== */}
      {/* SUMMARY KPI CARDS                                        */}
      {/* ======================================================== */}
      <div className={`grid grid-cols-1 sm:grid-cols-2 ${isCounsellingReport ? 'lg:grid-cols-4' : 'lg:grid-cols-3'} gap-4`}>
        {/* KPI 1: Primary Count */}
        <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs relative overflow-hidden group">
          <div className="flex items-center justify-between pb-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              {isCounsellingReport
                ? 'Total Counsellings'
                : activeTab === 'appointments'
                  ? 'Total Appointments'
                  : 'Total Services'}
            </span>
            <div
              className={`w-9 h-9 rounded-2xl border flex items-center justify-center ${
                isCounsellingReport
                  ? 'bg-cyan-50 border-cyan-200/60 text-cyan-600'
                  : 'bg-purple-50 border-purple-200/60 text-purple-600'
              }`}
            >
              {isCounsellingReport ? (
                <Stethoscope className="w-4 h-4" />
              ) : activeTab === 'appointments' ? (
                <Calendar className="w-4 h-4" />
              ) : (
                <Clock className="w-4 h-4" />
              )}
            </div>
          </div>
          <p className="text-xl sm:text-2xl font-black text-slate-900 font-mono tracking-tight mt-1 tabular-numbers break-words">
            {isCounsellingReport
              ? summary.total_appointments
              : activeTab === 'appointments'
                ? (summary.total_sessions || summary.total_appointments)
                : summary.total_sessions}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {isCounsellingReport
              ? `${summary.completed_sessions} completed, ${summary.pending_sessions} pending`
              : activeTab === 'appointments'
                ? `${summary.total_appointments} package(s) booked`
                : `${summary.completed_sessions} successfully completed`}
          </p>
        </div>

        {/* KPI 2: Financial Fee (Counselling) or Total Slots (Service Reports) — hidden on Appointment Reports */}
        {(isCounsellingReport || activeTab === 'sessions') && (
        <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs relative overflow-hidden group">
          <div className="flex items-center justify-between pb-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              {isCounsellingReport
                ? 'Counselling Fees Value'
                : activeTab === 'sessions'
                  ? 'Total Quantity'
                  : 'Consultation Fees'}
            </span>
            <div className="w-9 h-9 rounded-2xl bg-blue-50 border border-blue-200/60 flex items-center justify-center text-blue-600">
              {activeTab === 'sessions' && !isCounsellingReport ? (
                <Calendar className="w-4 h-4" />
              ) : (
                <IndianRupee className="w-4 h-4" />
              )}
            </div>
          </div>
          <p className="text-base sm:text-lg xl:text-xl font-black text-blue-700 font-mono tracking-tight mt-1 tabular-numbers break-words leading-snug">
            {activeTab === 'sessions' && !isCounsellingReport
              ? (summary.total_quantities ?? summary.total_slots ?? 0)
              : formatCurrency(summary.total_fees ?? 0)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {isCounsellingReport
              ? 'Total booked counselling fees'
              : activeTab === 'sessions'
                ? `${summary.completed_quantities ?? summary.completed_slots ?? 0} used • ${summary.due_quantities ?? summary.due_slots ?? 0} balance`
                : 'Total booked consultation value'}
          </p>
        </div>
        )}

        {/* KPI 3: Status Breakdown (Appointments & Service Reports) OR Patient Collections Received (Counselling) */}
        {!isCounsellingReport ? (
          <div className={`bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs relative overflow-hidden group ${activeTab === 'appointments' ? 'sm:col-span-2 lg:col-span-2' : ''}`}>
            <div className="flex items-center justify-between pb-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                {activeTab === 'sessions' ? 'Service Status Breakdown' : 'Appointment Status Breakdown'}
              </span>
              <div className="w-9 h-9 rounded-2xl bg-indigo-50 border border-indigo-200/60 flex items-center justify-center text-indigo-600">
                <Clock className="w-4 h-4" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 mt-1.5">
              <div className="px-2.5 py-1.5 rounded-xl bg-amber-50 border border-amber-200/70 flex items-center justify-between">
                <span className="text-[10px] font-bold text-amber-700">Pending</span>
                <span className="text-xs font-black font-mono text-amber-800">{summary.pending_sessions ?? 0}</span>
              </div>
              <div className="px-2.5 py-1.5 rounded-xl bg-blue-50 border border-blue-200/70 flex items-center justify-between">
                <span className="text-[10px] font-bold text-blue-700">In Progress</span>
                <span className="text-xs font-black font-mono text-blue-800">{summary.in_progress_sessions ?? 0}</span>
              </div>
              <div className="px-2.5 py-1.5 rounded-xl bg-teal-50 border border-teal-200/70 flex items-center justify-between">
                <span className="text-[10px] font-bold text-teal-700">Completed</span>
                <span className="text-xs font-black font-mono text-teal-800">{summary.completed_sessions ?? 0}</span>
              </div>
              <div className="px-2.5 py-1.5 rounded-xl bg-rose-50 border border-rose-200/70 flex items-center justify-between">
                <span className="text-[10px] font-bold text-rose-700">Cancelled</span>
                <span className="text-xs font-black font-mono text-rose-800">{summary.cancelled_sessions ?? 0}</span>
              </div>
            </div>
          </div>
        ) : (
        <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs relative overflow-hidden group">
          <div className="flex items-center justify-between pb-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Patient Collections Received
            </span>
            <div className="w-9 h-9 rounded-2xl bg-emerald-50 border border-emerald-200/60 flex items-center justify-center text-emerald-600">
              <Receipt className="w-4 h-4" />
            </div>
          </div>
          <p className="text-base sm:text-lg xl:text-xl font-black text-emerald-700 font-mono tracking-tight mt-1 tabular-numbers break-words leading-snug">
            {formatCurrency(summary.total_actual_paid ?? summary.total_patient_paid)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {isCounsellingReport && Number(summary.total_discount || 0) > 0
              ? `Discounts granted: ${formatCurrency(summary.total_discount)}`
              : isCounsellingReport
                ? 'Net collected for counselling'
                : 'Paid directly at desk / services'}
          </p>
        </div>
        )}

        {/* KPI 4: Pending Due (Counselling) OR Staff Commission Accrued (Commented out for non-counselling) */}
        {isCounsellingReport ? (
          <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs relative overflow-hidden group">
            <div className="flex items-center justify-between pb-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Pending Due Balance
              </span>
              <div className="w-9 h-9 rounded-2xl bg-rose-50 border border-rose-200/60 flex items-center justify-center text-rose-600">
                <AlertCircle className="w-4 h-4" />
              </div>
            </div>
            <p className="text-base sm:text-lg xl:text-xl font-black text-rose-700 font-mono tracking-tight mt-1 tabular-numbers break-words leading-snug">
              {formatCurrency(summary.total_due_balance ?? 0)}
            </p>
            <p className="text-[11px] text-slate-500 mt-1">
              Uncollected counselling fees after discounts
            </p>
          </div>
        ) : null}
      </div>

      {/* ======================================================== */}
      {/* FILTER & SEARCH CONTROL CONSOLE                          */}
      {/* ======================================================== */}
      <div className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-xs space-y-4">
        {/* Preset Date Range Buttons */}
        <div className="flex items-center gap-1.5 flex-wrap pb-3 border-b border-slate-100 text-xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mr-2 flex items-center gap-1">
            <Calendar className="w-3.5 h-3.5" /> Date Preset:
          </span>
          {[
            { id: 'all_time', label: 'All Time' },
            { id: 'today', label: 'Today' },
            { id: 'yesterday', label: 'Yesterday' },
            { id: 'this_week', label: 'This Week' },
            { id: 'last_7_days', label: 'Last 7 Days' },
            { id: 'this_month', label: 'This Month' },
            { id: 'last_30_days', label: 'Last 30 Days' },
            { id: 'custom', label: 'Custom Range' },
          ].map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => handlePresetChange(preset.id)}
              className={`px-3 py-1.5 rounded-xl font-semibold transition-all cursor-pointer ${
                datePreset === preset.id
                  ? 'bg-purple-600 text-white shadow-xs'
                  : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200/80'
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>

        {/* Filter Inputs Grid */}
        <div className={`grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 ${!isCounsellingReport && activeTab === 'sessions' ? 'xl:grid-cols-6' : 'xl:grid-cols-5'} gap-3`}>
          {/* 1. Search */}
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder={
                isCounsellingReport
                  ? 'Search CNS #, patient, doctor...'
                  : activeTab === 'appointments'
                    ? 'Search Appt #, patient, mobile...'
                    : 'Search service, Appt #, patient...'
              }
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-purple-500/20 focus:bg-white transition-all text-slate-800"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* 2. Clinic Branch Filter (SuperAdmin only) */}
          {isSuperAdmin && (
            <div>
              <select
                value={selectedClinicId}
                onChange={(e) => {
                  setSelectedClinicId(e.target.value);
                  setPage(1);
                }}
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-purple-500/20 text-slate-700 font-medium"
              >
                <option value="">All Clinics (Branches)</option>
                {(filterOptions.clinics || []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.branch_name ? `(${c.branch_name})` : ''} {c.clinic_code ? `[${c.clinic_code}]` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* 3. Status Filter */}
          <div>
            <select
              value={selectedStatus}
              onChange={(e) => {
                setSelectedStatus(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-purple-500/20 text-slate-700 font-medium"
            >
              <option value="all">All Statuses</option>
              <option value="pending">Pending</option>
              <option value="in_progress">In Progress</option>
              <option value="completed">Completed / Closed</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>

          {/* 4. Practitioner / Staff Filter */}
          <div>
            <select
              value={selectedStaffId}
              onChange={(e) => {
                setSelectedStaffId(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-purple-500/20 text-slate-700 font-medium"
            >
              <option value="">{isCounsellingReport ? 'All Doctors / Counsellors' : 'All Practitioners / Staff'}</option>
              {filterOptions.staff.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.name} ({st.staff_code})
                </option>
              ))}
            </select>
          </div>

          {/* 5. Tab Specific Filter: Clinical Service (for Services tab only) */}
          {!isCounsellingReport && activeTab === 'sessions' && (
            <div>
              <select
                value={selectedServiceId}
                onChange={(e) => {
                  setSelectedServiceId(e.target.value);
                  setPage(1);
                }}
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-purple-500/20 text-slate-700 font-medium"
              >
                <option value="">All Clinical Services</option>
                {filterOptions.services.map((serv) => (
                  <option key={serv.id} value={serv.id}>
                    {serv.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* 6. Payment Status Filter (Commented out)
          <div>
            <select
              value={selectedPaymentStatus}
              onChange={(e) => {
                setSelectedPaymentStatus(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-purple-500/20 text-slate-700 font-medium"
            >
              <option value="all">All Payments</option>
              <option value="paid">Payment Received</option>
              <option value="unpaid">Payment Pending / None</option>
              <option value="cash">Cash Mode</option>
              <option value="upi">UPI / QR Mode</option>
              <option value="card">Card Mode</option>
              <option value="bank">Bank Mode</option>
              <option value="finance">Finance Mode</option>
            </select>
          </div>
          */}
        </div>

        {/* Custom Date Range Row (visible if preset is custom) */}
        {datePreset === 'custom' && (
          <div className="pt-2 flex items-center gap-3 flex-wrap bg-purple-50/50 p-3 rounded-2xl border border-purple-100">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-bold text-slate-600">From Date:</span>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => {
                  setFromDate(e.target.value);
                  setPage(1);
                }}
                className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-xl text-slate-800"
              />
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-bold text-slate-600">To Date:</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => {
                  setToDate(e.target.value);
                  setPage(1);
                }}
                className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-xl text-slate-800"
              />
            </div>
          </div>
        )}

        {/* Active Filters Summary & Reset */}
        <div className="flex items-center justify-between text-xs pt-2">
          <p className="text-slate-500">
            Showing <strong>{reportData.length}</strong> of <strong>{pagination.total}</strong> records
          </p>

          <button
            type="button"
            onClick={handleResetFilters}
            className="inline-flex items-center gap-1.5 text-slate-600 hover:text-rose-600 font-semibold cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset All Filters</span>
          </button>
        </div>
      </div>

      {/* ======================================================== */}
      {/* DATA TABLES                                              */}
      {/* ======================================================== */}
      <div className="relative bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
        <TableFetchOverlay
          isLoading={isLoading && reportData.length > 0}
          message={`Fetching ${
            isCounsellingReport
              ? 'Counselling'
              : activeTab === 'appointments'
                ? 'Master Appointments'
                : 'Clinical Services'
          } Report...`}
          accent="purple"
        />
        {isLoading && reportData.length === 0 ? (
          <TableLoader
            message={`Fetching ${
              isCounsellingReport
                ? 'Counselling'
                : activeTab === 'appointments'
                  ? 'Master Appointments'
                  : 'Clinical Services'
            } Report...`}
            rows={5}
            accent="purple"
          />
        ) : reportData.length === 0 ? (
          <div className="py-20 px-4 text-center space-y-3">
            <div className="w-14 h-14 rounded-full bg-slate-100 flex items-center justify-center mx-auto text-slate-400">
              <FileText className="w-7 h-7" />
            </div>
            <h3 className="text-sm font-bold text-slate-800">No Records Found</h3>
            <p className="text-xs text-slate-500 max-w-sm mx-auto">
              No matching records found for the applied filter and date range. Try relaxing your filters.
            </p>
            <button
              type="button"
              onClick={handleResetFilters}
              className="px-4 py-2 text-xs font-bold text-purple-700 bg-purple-50 hover:bg-purple-100 rounded-xl border border-purple-200 cursor-pointer"
            >
              Reset Filters
            </button>
          </div>
        ) : isCounsellingReport ? (
          /* ======================================================== */
          /* 0. COUNSELLING REPORT TABLE                              */
          /* ======================================================== */
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50/90 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="py-3.5 px-4">Counselling #</th>
                  <th className="py-3.5 px-4">Date &amp; Time</th>
                  <th className="py-3.5 px-4">Clinic &amp; Branch</th>
                  <th className="py-3.5 px-4">Patient Profile</th>
                  <th className="py-3.5 px-4">Doctor / Counsellor</th>
                  <th className="py-3.5 px-4">Notes / Topic</th>
                  <th className="py-3.5 px-4 text-right">Fee (₹)</th>
                  <th className="py-3.5 px-4 text-right">Paid (₹)</th>
                  <th className="py-3.5 px-4 text-right">Due (₹)</th>
                  <th className="py-3.5 px-4 text-center">Status</th>
                  <th className="py-3.5 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {reportData.map((item) => {
                  const stats = item.session_stats || {};
                  const primarySession = item.sessions?.[0] || {};
                  const doctor = primarySession.executed_by || primarySession.executedBy || primarySession.staff;
                  const isCompleted = stats.overall_status === 'completed';
                  const isInProgress = stats.overall_status === 'in_progress';
                  const isCancelled = stats.overall_status === 'cancelled';
                  const feeVal = Number(item.appointment_fees || 0);
                  const paidVal = Number(stats.actual_paid ?? stats.total_paid ?? 0);
                  const discVal = Number(stats.total_discount ?? 0);
                  const dueVal = Number(stats.due_balance ?? Math.max(0, feeVal - (paidVal + discVal)));

                  return (
                    <tr key={item.id} className="hover:bg-cyan-50/30 transition-colors">
                      <td className="py-3.5 px-4 font-mono font-bold text-slate-900 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleOpenDetailModal(item)}
                          className="text-cyan-800 hover:text-cyan-600 hover:underline cursor-pointer"
                        >
                          {item.appointment_number}
                        </button>
                      </td>

                      <td className="py-3.5 px-4 font-mono text-slate-600 whitespace-nowrap">
                        <p className="font-semibold text-slate-800">{item.appointment_date || '-'}</p>
                        {primarySession.session_time && (
                          <p className="text-[10px] text-slate-400">{formatTimeSlot(primarySession.session_time)}</p>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-xs">
                        {(() => {
                          const clinic = item.clinic;
                          if (!clinic) return <span className="text-slate-400 font-medium italic">N/A</span>;
                          const locationText = clinic.location || clinic.city || clinic.branch_name || clinic.address || '';
                          return (
                            <div className="space-y-0.5 min-w-[140px]">
                              <div className="flex items-center gap-1.5 font-bold text-slate-900 text-xs">
                                <Building2 className="w-3.5 h-3.5 text-cyan-600 shrink-0" />
                                <span className="truncate max-w-[170px]" title={clinic.name}>{clinic.name}</span>
                              </div>
                              {locationText && (
                                <div className="flex items-center gap-1 text-[11px] text-slate-500 pl-5">
                                  <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                                  <span className="truncate max-w-[160px]" title={locationText}>
                                    {locationText} {clinic.clinic_code && `(${clinic.clinic_code})`}
                                  </span>
                                </div>
                              )}
                            </div>
                          );
                        })()}
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="space-y-0.5">
                          <p className="font-bold text-slate-900">{item.customer?.name || 'Walk-in Patient'}</p>
                          <p className="text-[11px] text-slate-500 font-mono">
                            {item.customer?.mobile || '-'}
                            {item.customer?.gender && ` • ${item.customer.gender}`}
                            {item.customer?.age && ` • ${item.customer.age}y`}
                          </p>
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        {doctor ? (
                          <div>
                            <p className="font-semibold text-slate-800">{doctor.name}</p>
                            <p className="text-[10px] text-slate-400 font-mono">
                              {doctor.staff_code} {doctor.department ? `• ${doctor.department}` : ''}
                            </p>
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-400 italic">Unassigned</span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 max-w-[200px]">
                        <p className="text-slate-700 font-medium truncate" title={item.notes || primarySession.treatment_details || ''}>
                          {item.notes || primarySession.treatment_details || 'Counselling Consultation'}
                        </p>
                      </td>

                      <td className="py-3.5 px-4 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                        {formatCurrency(feeVal)}
                      </td>

                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <p className="font-mono font-bold text-emerald-700">{formatCurrency(paidVal)}</p>
                        {discVal > 0 && (
                          <span className="text-[10px] font-mono text-amber-600 font-semibold">
                            Disc: {formatCurrency(discVal)}
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-right font-mono whitespace-nowrap">
                        {feeVal <= 0 ? (
                          <span className="text-[11px] text-slate-400 font-medium">Free</span>
                        ) : dueVal <= 0 ? (
                          <span className="text-[11px] font-bold text-emerald-600">Cleared ✓</span>
                        ) : (
                          <span className="font-bold text-rose-600">{formatCurrency(dueVal)}</span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-center">
                        <span
                          className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                            isCompleted
                              ? 'bg-teal-50 text-teal-700 border border-teal-200'
                              : isInProgress
                              ? 'bg-blue-50 text-blue-700 border border-blue-200'
                              : isCancelled
                              ? 'bg-rose-50 text-rose-700 border border-rose-200'
                              : 'bg-amber-50 text-amber-700 border border-amber-200'
                          }`}
                        >
                          {stats.overall_status || 'Pending'}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => handleOpenDetailModal(item)}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-cyan-700 hover:bg-cyan-50 transition-colors cursor-pointer"
                          title="View Counselling Details"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : activeTab === 'appointments' ? (
          /* ======================================================== */
          /* 1. APPOINTMENTS-WISE TABLE                               */
          /* ======================================================== */
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50/90 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="py-3.5 px-4">Appointment #</th>
                  <th className="py-3.5 px-4">Booking Date</th>
                  <th className="py-3.5 px-4">Clinic &amp; Branch</th>
                  <th className="py-3.5 px-4">Patient Profile</th>
                  {/* <th className="py-3.5 px-4 text-center">Used Products</th> */}
                  {/* <th className="py-3.5 px-4 text-right">Consultation Fees</th> */}
                  {/* <th className="py-3.5 px-4 text-center">Services Execution</th> */}
                  {/* <th className="py-3.5 px-4 text-right">Patient Paid</th> */}
                  {/* <th className="py-3.5 px-4 text-right">Staff Commission</th> */}
                  <th className="py-3.5 px-4 text-center">Overall Status</th>
                  {/* <th className="py-3.5 px-4 text-right">Action</th> */}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {reportData.flatMap((item) => {
                  const stats = item.session_stats || {};
                  const rawSessions = Array.isArray(item.sessions) ? item.sessions : [];
                  const filteredSessions = rawSessions.filter((ses) => {
                    if (selectedStatus && selectedStatus !== 'all' && ses.status !== selectedStatus) {
                      return false;
                    }
                    if (selectedStaffId) {
                      const sesStaffId = Number(ses.executed_by_staff_id || ses.executed_by?.id || ses.executedBy?.id || ses.staff_id || ses.staff?.id || 0);
                      if (sesStaffId !== Number(selectedStaffId)) {
                        return false;
                      }
                    }
                    return true;
                  });
                  const itemSessions = filteredSessions.length > 0
                    ? filteredSessions
                    : (rawSessions.length === 0 ? [null] : []);

                  return itemSessions.map((ses, sIdx) => {
                    const rowStatus = ses ? (ses.status || 'pending') : (stats.overall_status || 'pending');
                    const isCompleted = rowStatus === 'completed';
                    const isInProgress = rowStatus === 'in_progress';
                    const isCancelled = rowStatus === 'cancelled';
                    const rowUsedProducts = ses
                      ? (Array.isArray(ses.used_products) ? ses.used_products : [])
                      : (Array.isArray(item.used_products) ? item.used_products : []);
                    const rowFee = ses
                      ? Number(ses.consultation_fee ?? ses.service?.price ?? 0)
                      : Number(item.appointment_fees ?? 0);
                    const rowServiceLabel = ses
                      ? `${ses.service?.name || ses.treatment_details || 'Service'}`
                      : `${stats.completed || 0} / ${stats.total || 0} Services`;

                  return (
                    <tr key={ses ? `${item.id}-s-${ses.id || sIdx}` : item.id} className="hover:bg-purple-50/30 transition-colors">
                      {/* Appt Number */}
                      <td className="py-3.5 px-4 font-mono font-bold text-slate-900">
                        <button
                          type="button"
                          onClick={() => handleOpenDetailModal(item)}
                          className="hover:text-purple-600 hover:underline cursor-pointer"
                        >
                          {item.appointment_number}
                        </button>
                      </td>

                      {/* Date */}
                      <td className="py-3.5 px-4 font-mono text-slate-600">
                        {(ses && ses.session_date) ? ses.session_date : (item.appointment_date || '-')}
                      </td>

                      {/* Clinic & Branch */}
                      <td className="py-3.5 px-4 text-xs">
                        {(() => {
                          const clinic = item.clinic;
                          if (!clinic) return <span className="text-slate-400 font-medium italic">N/A</span>;
                          const locationText = clinic.location || clinic.city || clinic.branch_name || clinic.address || '';
                          return (
                            <div className="space-y-0.5 min-w-[140px]">
                              <div className="flex items-center gap-1.5 font-bold text-slate-900 text-xs">
                                <Building2 className="w-3.5 h-3.5 text-purple-600 shrink-0" />
                                <span className="truncate max-w-[170px]" title={clinic.name}>{clinic.name}</span>
                              </div>
                              {locationText && (
                                <div className="flex items-center gap-1 text-[11px] text-slate-500 pl-5">
                                  <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                                  <span className="truncate max-w-[160px]" title={locationText}>
                                    {locationText} {clinic.clinic_code && `(${clinic.clinic_code})`}
                                  </span>
                                </div>
                              )}
                            </div>
                          );
                        })()}
                      </td>

                      {/* Patient */}
                      <td className="py-3.5 px-4">
                        <div className="space-y-0.5">
                          <p className="font-bold text-slate-900">{item.customer?.name || 'Walk-in Patient'}</p>
                          <p className="text-[11px] text-slate-500 font-mono">
                            {item.customer?.mobile || '-'}
                            {item.customer?.gender && ` • ${item.customer.gender}`}
                            {item.customer?.age && ` • ${item.customer.age}y`}
                          </p>
                        </div>
                      </td>

                      {/* Used Products */}
                      {/* <td className="py-3.5 px-4 text-center">
                        {rowUsedProducts.length > 0 ? (
                          <div className="flex flex-col items-center gap-1">
                            {rowUsedProducts.map((up, uIdx) => (
                              <span
                                key={uIdx}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200/70 w-fit whitespace-nowrap"
                              >
                                {up.product_name} ({up.quantity} {up.unit || 'Unit'})
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-slate-400 text-xs font-medium">--</span>
                        )}
                      </td> */}

                      {/* Fees */}
                      {/* <td className="py-3.5 px-4 text-right font-mono font-bold text-slate-900">
                        {formatCurrency(rowFee)}
                      </td> */}

                      {/* Sessions Progress */}
                      {/* <td className="py-3.5 px-4 text-center">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-mono font-bold whitespace-nowrap ${
                            isCompleted
                              ? 'bg-teal-50 text-teal-700 border border-teal-200'
                              : isInProgress
                              ? 'bg-blue-50 text-blue-700 border border-blue-200'
                              : 'bg-amber-50 text-amber-700 border border-amber-200'
                          }`}
                        >
                          {rowServiceLabel}
                        </span>
                      </td> */}

                      {/* Patient Paid (Commented out)
                      <td className="py-3.5 px-4 text-right font-mono font-bold text-emerald-700">
                        {formatCurrency(stats.total_paid)}
                      </td>
                      */}

                      {/* Staff Commission (Commented out)
                      <td className="py-3.5 px-4 text-right font-mono text-slate-700">
                        {formatCurrency(stats.total_commission)}
                      </td>
                      */}

                      {/* Overall Status */}
                      <td className="py-3.5 px-4 text-center">
                        <span
                          className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                            isCompleted
                              ? 'bg-teal-50 text-teal-700 border border-teal-200'
                              : isInProgress
                              ? 'bg-blue-50 text-blue-700 border border-blue-200'
                              : isCancelled
                              ? 'bg-rose-50 text-rose-700 border border-rose-200'
                              : 'bg-amber-50 text-amber-700 border border-amber-200'
                          }`}
                        >
                          {String(rowStatus).replace(/_/g, ' ')}
                        </span>
                      </td>

                      {/* Action (Commented out)
                      <td className="py-3.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => handleOpenDetailModal(item)}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-purple-600 hover:bg-purple-50 transition-colors cursor-pointer"
                          title="View Details"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                      </td>
                      */}
                    </tr>
                  );
                  });
                })}
              </tbody>
            </table>
          </div>
        ) : (
          /* ======================================================== */
          /* 2. SESSIONS-WISE TABLE                                   */
          /* ======================================================== */
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50/90 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="py-3.5 px-4">Service Info</th>
                  {/* <th className="py-3.5 px-4">Schedule Date &amp; Time</th> */}
                  {/* <th className="py-3.5 px-4">Clinic &amp; Branch</th> */}
                  <th className="py-3.5 px-4">Patient Profile</th>
                  <th className="py-3.5 px-4">Clinical Service</th>
                  <th className="py-3.5 px-4">Assigned Practitioner</th>
                  <th className="py-3.5 px-4 text-center">Quantity &amp; Slots</th>
                  <th className="py-3.5 px-4 text-center">Status</th>
                  {/* <th className="py-3.5 px-4 text-right">Patient Payment</th> */}
                  {/* <th className="py-3.5 px-4 text-right">Commission</th> */}
                  {/* <th className="py-3.5 px-4 text-right">Action</th> */}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {reportData.map((s) => {
                  const master = s.master_appointment || {};
                  const cust = master.customer || {};

                  return (
                    <tr key={s.id} className="hover:bg-emerald-50/30 transition-colors">
                      {/* Session Info */}
                      <td className="py-3.5 px-4">
                        <div className="space-y-0.5">
                          <span className="font-bold text-slate-900 font-mono">
                            Service #{s.session_number}
                          </span>
                          <p className="text-[10px] text-slate-400 font-mono">
                            {master.appointment_number}
                          </p>
                        </div>
                      </td>

                      {/* Schedule Date & Time (Commented out)
                      <td className="py-3.5 px-4 font-mono text-slate-700">
                        <p className="font-semibold">{s.session_date || '-'}</p>
                        <p className="text-[10px] text-slate-400">{formatTimeSlot(s.session_time)}</p>
                      </td>
                      */}

                      {/* Clinic & Branch (Commented out)
                      <td className="py-3.5 px-4 text-xs">
                        {(() => {
                          const clinic = master.clinic || s.staff?.clinic;
                          if (!clinic) return <span className="text-slate-400 font-medium italic">N/A</span>;
                          const locationText = clinic.location || clinic.city || clinic.branch_name || clinic.address || '';
                          return (
                            <div className="space-y-0.5 min-w-[140px]">
                              <div className="flex items-center gap-1.5 font-bold text-slate-900 text-xs">
                                <Building2 className="w-3.5 h-3.5 text-purple-600 shrink-0" />
                                <span className="truncate max-w-[170px]" title={clinic.name}>{clinic.name}</span>
                              </div>
                              {locationText && (
                                <div className="flex items-center gap-1 text-[11px] text-slate-500 pl-5">
                                  <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                                  <span className="truncate max-w-[160px]" title={locationText}>
                                    {locationText} {clinic.clinic_code && `(${clinic.clinic_code})`}
                                  </span>
                                </div>
                              )}
                            </div>
                          );
                        })()}
                      </td>
                      */}

                      {/* Patient */}
                      <td className="py-3.5 px-4">
                        <div className="space-y-0.5">
                          <p className="font-bold text-slate-900">{cust.name || 'Walk-in Patient'}</p>
                          <p className="text-[10px] text-slate-400 font-mono">
                            {cust.mobile || '-'}
                            {cust.gender && ` • ${cust.gender}`}
                          </p>
                        </div>
                      </td>

                      {/* Service */}
                      <td className="py-3.5 px-4">
                        <p className="font-semibold text-slate-800">
                          {s.service?.name || s.treatment_details || 'Clinical Service'}
                        </p>
                        {s.service?.category?.name && (
                          <p className="text-[10px] text-slate-400">{s.service.category.name}</p>
                        )}
                      </td>

                      {/* Practitioner */}
                      <td className="py-3.5 px-4">
                        {(() => {
                          const activeStaff = s.executed_by || s.executedBy || s.staff;
                          if (!activeStaff) {
                            return <span className="text-[11px] text-slate-400 italic">Unassigned</span>;
                          }
                          return (
                            <div>
                              <p className="font-semibold text-slate-800">{activeStaff.name}</p>
                              <p className="text-[10px] text-slate-400 font-mono">
                                {activeStaff.staff_code} • {activeStaff.department}
                              </p>
                            </div>
                          );
                        })()}
                      </td>

                      {/* Quantity & Slots Breakdown */}
                      <td className="py-3.5 px-4 text-center whitespace-nowrap">
                        {(() => {
                          const pkg = s.package_service || s.packageService;
                          const svc = s.service;
                          const totalQty = pkg ? getPackageServiceQuantity(pkg) : 1;
                          const slotsPerUnit = getServiceSlotsPerUnit(pkg, s);
                          const isCompleted = s.status === 'completed';

                          const qtyUsed = isCompleted
                            ? (slotsPerUnit > 1
                                ? Number(s.quantity_used ?? Math.floor(Number(s.slots_used || 1) / slotsPerUnit))
                                : Math.max(1, Number(s.quantity_used ?? 1)))
                            : 0;
                          const balQty = Math.max(0, totalQty - qtyUsed);
                          const slotsUsed = isCompleted
                            ? Math.max(1, Number(s.slots_used ?? (slotsPerUnit > 1 ? 1 : qtyUsed)))
                            : 0;
                          const totalSlotsPool = totalQty * slotsPerUnit;

                          return (
                            <div className="inline-flex flex-col items-center gap-1">
                              <div className="inline-flex items-center gap-1 text-[10px] font-mono font-bold">
                                <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200" title="Total Quantity">
                                  Qty: {totalQty}
                                </span>
                                <span className="px-2 py-0.5 rounded-md bg-teal-50 text-teal-700 border border-teal-200" title="Quantity Used">
                                  Used: {qtyUsed}
                                </span>
                                <span className={`px-2 py-0.5 rounded-md border ${balQty > 0 ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-emerald-50 text-emerald-700 border-emerald-200'}`} title="Balance Quantity">
                                  Bal: {balQty}
                                </span>
                              </div>
                              {slotsPerUnit > 1 && (
                                <span className="text-[10px] font-mono text-indigo-700 font-semibold">
                                  Slots Used: {slotsUsed} / {totalSlotsPool}
                                </span>
                              )}
                            </div>
                          );
                        })()}
                      </td>

                      {/* Status */}
                      <td className="py-3.5 px-4 text-center">
                        <span
                          className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                            s.status === 'completed'
                              ? 'bg-teal-50 text-teal-700 border border-teal-200'
                              : s.status === 'in_progress'
                              ? 'bg-blue-50 text-blue-700 border border-blue-200'
                              : s.status === 'cancelled'
                              ? 'bg-rose-50 text-rose-700 border border-rose-200'
                              : 'bg-amber-50 text-amber-700 border border-amber-200'
                          }`}
                        >
                          {s.status === 'completed' ? 'Closed' : String(s.status || 'Pending').replace(/_/g, ' ')}
                        </span>
                      </td>

                      {/* Patient Payment (Commented out)
                      <td className="py-3.5 px-4 text-right">
                        {s.payment_amount && Number(s.payment_amount) > 0 ? (
                          <div>
                            <p className="font-mono font-bold text-emerald-700">
                              {formatCurrency(s.payment_amount)}
                            </p>
                            <span className="text-[9px] font-bold uppercase px-1.5 py-0.2 rounded-md bg-emerald-100 text-emerald-800">
                              {s.payment_mode || 'Paid'}
                            </span>
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-400 italic">Unpaid</span>
                        )}
                      </td>
                      */}

                      {/* Staff Commission (Commented out)
                      <td className="py-3.5 px-4 text-right font-mono text-slate-800 font-semibold">
                        {formatCurrency(s.staff_commission)}
                      </td>
                      */}

                      {/* Action */}
                      {/* <td className="py-3.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => handleOpenDetailModal(s)}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-emerald-600 hover:bg-emerald-50 transition-colors cursor-pointer"
                          title="View Session Details"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                      </td> */}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Toolbar */}
        {!isLoading && reportData.length > 0 && (
          <div className="p-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs text-slate-600 bg-slate-50/50">
            <div className="flex items-center gap-2">
              <span>Rows per page:</span>
              <select
                value={perPage}
                onChange={(e) => {
                  setPerPage(Number(e.target.value));
                  setPage(1);
                }}
                className="px-2 py-1 bg-white border border-slate-300 rounded-lg text-xs font-semibold cursor-pointer"
              >
                <option value={10}>10</option>
                <option value={20}>20</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
              </select>
              <span className="text-slate-400 ml-2">
                Page {pagination.current_page} of {pagination.last_page} ({pagination.total} total)
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={pagination.current_page <= 1}
                className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40 transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <span className="px-3 py-1 font-mono font-bold text-slate-800">
                {pagination.current_page}
              </span>

              <button
                type="button"
                onClick={() => setPage((p) => Math.min(pagination.last_page, p + 1))}
                disabled={pagination.current_page >= pagination.last_page}
                className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40 transition-colors cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ======================================================== */}
      {/* DRILL-DOWN DETAIL VIEW MODAL                             */}
      {/* ======================================================== */}
      {isDetailModalOpen && selectedRecord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/70 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-2xl overflow-hidden border border-slate-200 max-h-[92vh] flex flex-col">
            {/* Modal Header */}
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-purple-500/20 text-purple-400 flex items-center justify-center border border-purple-500/30">
                  <FileText className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-sm tracking-wide">
                    {isCounsellingReport
                      ? `Counselling Details • ${selectedRecord.appointment_number}`
                      : activeTab === 'appointments'
                        ? `Appointment Details • ${selectedRecord.appointment_number}`
                        : `Session #${selectedRecord.session_number} • ${selectedRecord.master_appointment?.appointment_number || ''}`}
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    {isCounsellingReport ? 'Counselling Audit & Payment Breakdown' : 'Clinical Audit & Treatment Breakdown'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsDetailModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Content */}
            <div className="p-6 overflow-y-auto space-y-5 text-xs">
              {/* Clinic Branch Badge Card */}
              {(() => {
                const clinic =
                  activeTab === 'appointments'
                    ? selectedRecord.clinic
                    : selectedRecord.master_appointment?.clinic;

                if (!clinic) return null;

                return (
                  <div className="bg-purple-50/60 p-3.5 rounded-2xl border border-purple-200/80 flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-xl bg-purple-100 border border-purple-200 flex items-center justify-center text-purple-700 shrink-0">
                        <Building2 className="w-4 h-4" />
                      </div>
                      <div>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-purple-600 block">
                          Clinic Branch
                        </span>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-bold text-slate-900 text-sm">{clinic.name}</span>
                          {clinic.branch_name && (
                            <span className="text-slate-500 font-medium">({clinic.branch_name})</span>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="text-right">
                      <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded-md bg-purple-100 text-purple-800 border border-purple-200/60">
                        {clinic.clinic_code || clinic.city || clinic.location || 'Branch'}
                      </span>
                    </div>
                  </div>
                );
              })()}

              {/* Patient Profile Card */}
              {(() => {
                const cust =
                  activeTab === 'appointments'
                    ? selectedRecord.customer || {}
                    : selectedRecord.master_appointment?.customer || {};

                return (
                  <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-2">
                    <div className="flex items-center justify-between pb-1.5 border-b border-slate-200/80">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                        <User className="w-3.5 h-3.5 text-purple-600" /> Patient Profile
                      </span>
                      {cust.gender && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white text-slate-700 border border-slate-200 capitalize">
                          {cust.gender} {cust.age && `(${cust.age}y)`}
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-slate-700">
                      <p>
                        Name: <strong className="text-slate-900">{cust.name || 'Walk-in Patient'}</strong>
                      </p>
                      <p>
                        Mobile:{' '}
                        <a href={`tel:${cust.mobile}`} className="font-mono font-semibold text-purple-700">
                          {cust.mobile || '-'}
                        </a>
                      </p>
                      {cust.email && <p>Email: <span className="font-mono">{cust.email}</span></p>}
                      {cust.address && <p>Address: <span>{cust.address}</span></p>}
                    </div>
                  </div>
                );
              })()}

              {/* Sessions Breakdown if viewing an Appointment / Counselling */}
              {activeTab === 'appointments' && selectedRecord.sessions && (
                <div className="space-y-2.5">
                  {isCounsellingReport && selectedRecord.notes && (
                    <div className="p-3 bg-cyan-50/70 rounded-xl border border-cyan-200 text-xs text-slate-700">
                      <span className="font-bold text-cyan-900 mr-1.5">Counselling Notes:</span>
                      <span>{selectedRecord.notes}</span>
                    </div>
                  )}
                  <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-700">
                    {isCounsellingReport
                      ? `Counselling Schedule & Financial Summary (${selectedRecord.sessions.length}):`
                      : `Services Under this Master Appointment (${selectedRecord.sessions.length}):`}
                  </h4>
                  <div className="space-y-2">
                    {selectedRecord.sessions.map((ses) => (
                      <div
                        key={ses.id}
                        className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-slate-900">
                              {isCounsellingReport ? `Counselling #${ses.session_number}` : `Service #${ses.session_number}`}
                            </span>
                            <span
                              className={`px-2 py-0.2 rounded-full text-[9px] font-bold uppercase ${
                                ses.status === 'completed'
                                  ? 'bg-teal-100 text-teal-800'
                                  : ses.status === 'in_progress'
                                  ? 'bg-blue-100 text-blue-800'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {ses.status}
                            </span>
                            {Boolean(ses.image_url || ses.image) && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedSessionPhotoId(ses.id);
                                  setLightboxImage(getImageUrl(ses.image_url || ses.image));
                                }}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-bold bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 transition-colors cursor-pointer"
                                title="Click to view clinical photo"
                              >
                                <ImageIcon className="w-3 h-3 text-purple-600" />
                                <span>Clinical Photo</span>
                              </button>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-600 mt-0.5">
                            {ses.service?.name || ses.treatment_details || 'Counselling Consultation'} • {ses.session_date} ({formatTimeSlot(ses.session_time)})
                          </p>
                          <p className="text-[10px] text-slate-500">
                            {isCounsellingReport ? 'Doctor / Counsellor' : 'Practitioner'}:{' '}
                            <strong>{(ses.executed_by || ses.executedBy || ses.staff)?.name || 'Unassigned'}</strong>
                            {!isCounsellingReport && (
                              <>
                                {' • Commission: '}
                                <strong className="font-mono">{formatCurrency(ses.staff_commission)}</strong>
                              </>
                            )}
                          </p>
                        </div>

                        <div className="text-right shrink-0">
                          {isCounsellingReport ? (
                            <div className="space-y-0.5 text-[11px]">
                              <p className="text-slate-600">
                                Fee: <strong className="font-mono text-slate-900">{formatCurrency(selectedRecord.appointment_fees)}</strong>
                              </p>
                              <p className="text-emerald-700">
                                Paid: <strong className="font-mono">{formatCurrency(selectedRecord.session_stats?.actual_paid ?? 0)}</strong>
                              </p>
                              {Number(selectedRecord.session_stats?.total_discount || 0) > 0 && (
                                <p className="text-amber-600">
                                  Discount: <strong className="font-mono">{formatCurrency(selectedRecord.session_stats.total_discount)}</strong>
                                </p>
                              )}
                              <p className={Number(selectedRecord.session_stats?.due_balance || 0) > 0 ? 'text-rose-600' : 'text-emerald-700'}>
                                Due: <strong className="font-mono">{formatCurrency(selectedRecord.session_stats?.due_balance ?? 0)}</strong>
                              </p>
                            </div>
                          ) : ses.payment_amount && Number(ses.payment_amount) > 0 ? (
                            <div>
                              <p className="text-[10px] text-slate-500">Payment Received:</p>
                              <strong className="font-mono text-emerald-700 text-xs">
                                {formatCurrency(ses.payment_amount)}
                              </strong>
                              <span className="block text-[9px] text-slate-400 font-mono">
                                {ses.payment_mode || 'Cash'}
                              </span>
                            </div>
                          ) : (
                            <span className="text-[10px] text-slate-400 italic">Payment Pending</span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Single Session Details if viewing a Session */}
              {activeTab === 'sessions' && (
                <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-3">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Service #{selectedRecord.session_number} Execution Overview
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-emerald-100 text-emerald-800">
                      {selectedRecord.status}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <p>
                      Date: <strong className="font-mono">{selectedRecord.session_date}</strong>
                    </p>
                    <p>
                      Time: <strong className="font-mono">{formatTimeSlot(selectedRecord.session_time)}</strong>
                    </p>
                    <p>
                      Service:{' '}
                      <strong className="text-slate-900">
                        {selectedRecord.service?.name || selectedRecord.treatment_details || '-'}
                      </strong>
                    </p>
                    <p>
                      Practitioner: <strong>{(selectedRecord.executed_by || selectedRecord.executedBy || selectedRecord.staff)?.name || 'Unassigned'}</strong>
                    </p>
                    <p>
                      Commission:{' '}
                      <strong className="font-mono text-amber-700">
                        {formatCurrency(selectedRecord.staff_commission)}
                      </strong>
                    </p>
                    <p>
                      Master Appt Ref:{' '}
                      <strong className="font-mono">
                        {selectedRecord.master_appointment?.appointment_number}
                      </strong>
                    </p>
                  </div>

                  {selectedRecord.payment_amount && Number(selectedRecord.payment_amount) > 0 && (
                    <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-800 block mb-1">
                        Patient Payment Collected:
                      </span>
                      <p className="text-xs text-emerald-900">
                        Amount: <strong className="font-mono text-sm">{formatCurrency(selectedRecord.payment_amount)}</strong>
                        {selectedRecord.payment_mode && ` via ${selectedRecord.payment_mode.toUpperCase()}`}
                        {selectedRecord.payment_date && ` on ${selectedRecord.payment_date}`}
                      </p>
                      {selectedRecord.payment_notes && (
                        <p className="text-[11px] text-slate-600 italic mt-1">
                          "{selectedRecord.payment_notes}"
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Master Prescription Photo */}
              <div className="pt-2">
                <div className="border border-slate-200 rounded-2xl p-3 bg-slate-50 space-y-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                    Master Prescription Photo
                  </span>
                  {(() => {
                    const mImg =
                      activeTab === 'appointments'
                        ? getImageUrl(selectedRecord.image_url || selectedRecord.image)
                        : getImageUrl(selectedRecord.master_appointment?.image_url || selectedRecord.master_appointment?.image);

                    return mImg ? (
                      <div className="flex justify-center">
                        <div className="relative group inline-flex rounded-xl overflow-hidden border border-slate-200 bg-white shadow-xs max-h-56">
                          <img src={mImg} alt="Prescription" className="max-h-56 w-auto max-w-full object-contain" />
                          <button
                            type="button"
                            onClick={() => setLightboxImage(mImg)}
                            className="absolute inset-0 bg-slate-950/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white gap-1 text-[11px] font-bold cursor-pointer"
                          >
                            <ZoomIn className="w-4 h-4" /> View Full
                          </button>
                        </div>
                      </div>
                    ) : (
                      <p className="text-[11px] text-slate-400 italic py-6 text-center">
                        No prescription attached
                      </p>
                    );
                  })()}
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end">
              <button
                type="button"
                onClick={() => setIsDetailModalOpen(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-xl transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Lightbox Zoom Modal */}
      {lightboxImage && (
        <div
          onClick={() => setLightboxImage(null)}
          className="fixed inset-0 z-60 bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-4 cursor-pointer"
        >
          <div className="relative max-w-4xl max-h-[90vh] overflow-hidden rounded-2xl">
            <button
              onClick={() => setLightboxImage(null)}
              className="absolute top-3 right-3 p-2 rounded-full bg-slate-900/80 text-white hover:bg-slate-900 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <img
              src={lightboxImage}
              alt="Zoomed"
              className="w-full h-auto max-h-[85vh] object-contain rounded-xl"
            />
          </div>
        </div>
      )}
    </div>
  );
}

