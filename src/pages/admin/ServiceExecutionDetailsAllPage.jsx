import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ClipboardCheck,
  Search,
  RefreshCw,
  RotateCcw,
  Calendar,
  User,
  Phone,
  Users,
  UserCheck,
  Star,
  PenTool,
  MessageSquare,
  CheckCircle2,
  AlertCircle,
  PlayCircle,
  XCircle,
  Eye,
  Plus,
  Building2,
  ArrowDownToLine,
  ArrowUpFromLine,
  ChevronLeft,
  ChevronRight,
  History,
  Download,
  Image as ImageIcon,
  X,
  Briefcase,
} from 'lucide-react';
import serviceExecutionService from '../../services/serviceExecutionService';
import { useAdminAuth } from '../../features/auth/AdminAuthContext';
import { useToast } from '../../context/ToastContext';
import { TableLoadingRows, TableFetchOverlay } from '../../components/TableLoader';

const formatCurrency = (val) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(Number(val || 0));

const renderStatusBadge = (status) => {
  const st = String(status || 'pending').toLowerCase();
  if (st === 'completed') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
        <CheckCircle2 className="w-3 h-3" />
        <span>Completed</span>
      </span>
    );
  }
  if (st === 'cancelled') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
        <XCircle className="w-3 h-3" />
        <span>Cancelled</span>
      </span>
    );
  }
  if (st === 'in_progress') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
        <PlayCircle className="w-3 h-3" />
        <span>In Progress</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
      <AlertCircle className="w-3 h-3" />
      <span>Pending</span>
    </span>
  );
};

const formatTreatyText = (items) => {
  if (!Array.isArray(items) || items.length === 0) return '';
  return items
    .map((item) => {
      const detail = String(item?.detail || '').trim();
      const qty = item?.qty !== undefined && item?.qty !== null && item?.qty !== '' ? ` (${item.qty})` : '';
      return detail ? `${detail}${qty}` : '';
    })
    .filter(Boolean)
    .join(', ');
};

const csvCell = (val) => {
  const s = String(val ?? '').replace(/\r?\n/g, ' ');
  return `"${s.replace(/"/g, '""')}"`;
};

export default function ServiceExecutionDetailsAllPage({ role = 'admin' }) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const toast = useToast();
  const { hasPermission } = useAdminAuth();

  const isSuperAdmin = role === 'superadmin';
  const baseRoute = isSuperAdmin ? '/superadmin/service-execution' : '/admin/service-execution';
  const canExecute = !isSuperAdmin && hasPermission('service_execution.execute');

  const [clinics, setClinics] = useState([]);
  const [selectedClinicId, setSelectedClinicId] = useState(
    isSuperAdmin ? searchParams.get('clinic_id') || '' : ''
  );

  const [executions, setExecutions] = useState([]);
  const [summary, setSummary] = useState({
    total_executions: 0,
    completed_count: 0,
    in_progress_count: 0,
    pending_count: 0,
    cancelled_count: 0,
    total_commission_pool: 0,
  });
  const [meta, setMeta] = useState({
    current_page: 1,
    last_page: 1,
    per_page: 15,
    total: 0,
    from: 0,
    to: 0,
  });

  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(15);
  const [isLoading, setIsLoading] = useState(true);
  const [previewModal, setPreviewModal] = useState(null);

  const fetchExecutions = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = {
        page,
        per_page: perPage,
        status: statusFilter,
      };
      if (searchQuery.trim()) params.search = searchQuery.trim();
      if (dateFrom) params.date_from = dateFrom;
      if (dateTo) params.date_to = dateTo;
      if (isSuperAdmin && selectedClinicId) params.clinic_id = selectedClinicId;

      const res = await serviceExecutionService.getAllExecutions(params, role);
      if (res?.success) {
        setExecutions(Array.isArray(res.data) ? res.data : []);
        if (res.summary) setSummary(res.summary);
        if (res.meta) setMeta(res.meta);
        if (isSuperAdmin && Array.isArray(res.clinics)) {
          setClinics(res.clinics);
        }
      } else {
        toast.error(res?.message || 'Failed to load service execution details.');
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Unable to load service execution details.');
    } finally {
      setIsLoading(false);
    }
  }, [page, perPage, statusFilter, searchQuery, dateFrom, dateTo, isSuperAdmin, selectedClinicId, role, toast]);

  useEffect(() => {
    fetchExecutions();
  }, [fetchExecutions]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setPage(1);
      setSearchQuery(searchInput);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const handleResetFilters = () => {
    setSearchInput('');
    setSearchQuery('');
    setStatusFilter('all');
    setDateFrom('');
    setDateTo('');
    setPage(1);
    if (isSuperAdmin) {
      setSelectedClinicId('');
      setSearchParams({});
    }
  };

  const handleClinicChange = (val) => {
    setSelectedClinicId(val);
    setPage(1);
    if (val) {
      setSearchParams({ clinic_id: val });
    } else {
      setSearchParams({});
    }
  };

  const handleExportCsv = () => {
    if (executions.length === 0) {
      toast.info('No execution rows on this page to export.');
      return;
    }

    const headers = [
      'Execution ID',
      'Execution #',
      'Booking #',
      'Execution Date',
      'Date of Booking',
      'Client Name',
      'Mobile Phone',
      'Service Name',
      'Service Category',
      'Service Quantity',
      'Service Amount',
      'Executed Service Qty',
      'Executed Amount',
      'Balance Service Qty',
      'Balance Amount',
      'Result IN',
      'Result OUT',
      'Total IN Measurement',
      'Total OUT Measurement',
      'IN Treaty',
      'OUT Treaty',
      'Executor Name',
      'Counselor Name',
      'Sales Manager Name',
      'Rating',
      'Client Feedback',
      'Total Incentive',
      'Center',
      'Status',
    ];

    const csvRows = [headers.map(csvCell).join(',')];

    executions.forEach((exec) => {
      const m = exec.report_metrics || {};
      const executors = Array.isArray(m.executors) ? m.executors.map((e) => e.name).join(' | ') : '';
      const counselors = Array.isArray(exec.counselors) ? exec.counselors.map((c) => c.name).join(' | ') : '';
      const salesMgrs = Array.isArray(m.sales_managers) ? m.sales_managers.map((s) => s.name).join(' | ') : '';
      const ratingLabel = Number(exec.patient_rating || 0) > 0
        ? `${exec.patient_rating} ${Number(exec.patient_rating) === 1 ? 'Star' : 'Stars'}`
        : '';
      const centerName = exec.clinic?.branch_name || exec.clinic?.name || '';

      const row = [
        exec.execution_code || `EXEC-${exec.id}`,
        `Exec #${exec.execution_number || 1}`,
        exec.master_appointment?.appointment_number || '',
        m.execution_date || exec.execution_date || '',
        m.booking_date || exec.master_appointment?.appointment_date || '',
        exec.customer?.name || '',
        exec.customer?.mobile || '',
        exec.service?.name || '',
        exec.service?.category?.name || '',
        m.service_quantity ?? '',
        m.service_amount ?? '',
        m.executed_quantity ?? '',
        m.executed_amount ?? '',
        m.balance_quantity ?? '',
        m.balance_amount ?? '',
        exec.in_result || '',
        exec.out_result || '',
        exec.total_in_measurement || '',
        exec.total_out_measurement || '',
        formatTreatyText(exec.in_treaty),
        formatTreatyText(exec.out_treaty),
        executors,
        counselors,
        salesMgrs,
        ratingLabel,
        exec.patient_feedback || '',
        m.total_incentive ?? 0,
        centerName,
        exec.status || 'pending',
      ];
      csvRows.push(row.map(csvCell).join(','));
    });

    const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `service-executions-report-page-${page}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-full mx-auto px-3 sm:px-6 py-4 space-y-6 pb-12">
      {/* Header Banner */}
      <div className="bg-white rounded-3xl p-5 sm:p-6 border border-slate-200/80 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold uppercase tracking-wider">
              <History className="w-3 h-3" />
              <span>Service Execution Report</span>
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold font-display text-slate-900 tracking-tight mt-1.5">
            All Service Execution Details
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Complete execution report with Client, Service Quantity &amp; Balance Amounts, Booking/Execution Dates, IN/OUT Measurements &amp; Treaties, Staff Roles, Rating, Feedback, Incentive &amp; Center.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap self-start lg:self-auto">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-xl transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            onClick={fetchExecutions}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          {canExecute && (
            <button
              type="button"
              onClick={() => navigate(baseRoute)}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-bold text-white bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 rounded-xl shadow-md shadow-emerald-500/20 transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Execute Service</span>
            </button>
          )}
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3.5">
        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
            Total Executions
          </span>
          <p className="text-2xl font-black font-mono text-slate-900 mt-1">
            {summary.total_executions}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">All performed runs</p>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-emerald-200/80 shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 block">
            Completed
          </span>
          <p className="text-2xl font-black font-mono text-emerald-700 mt-1">
            {summary.completed_count}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Closed executions</p>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-blue-200/80 shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-blue-600 block">
            In Progress
          </span>
          <p className="text-2xl font-black font-mono text-blue-700 mt-1">
            {summary.in_progress_count}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Active sessions</p>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-amber-200/80 shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-amber-600 block">
            Pending
          </span>
          <p className="text-2xl font-black font-mono text-amber-700 mt-1">
            {summary.pending_count}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Awaiting completion</p>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-indigo-200/80 shadow-2xs col-span-2 md:col-span-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-600 block">
            Total Incentive Pool
          </span>
          <p className="text-xl sm:text-2xl font-black font-mono text-indigo-700 mt-1 truncate">
            {formatCurrency(summary.total_commission_pool)}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Total staff incentive</p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white rounded-3xl p-4 sm:p-5 border border-slate-200/80 shadow-xs space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
          <div className={isSuperAdmin ? 'lg:col-span-4' : 'lg:col-span-5'}>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Search Executions
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Exec ID, client name, mobile, service, category, staff, package #..."
                className="w-full pl-10 pr-4 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all"
              />
            </div>
          </div>

          {isSuperAdmin && (
            <div className="lg:col-span-2">
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                Center / Clinic
              </label>
              <select
                value={selectedClinicId}
                onChange={(e) => handleClinicChange(e.target.value)}
                className="w-full px-3 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
              >
                <option value="">All Centers</option>
                {clinics.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.branch_name || c.name} ({c.clinic_code})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="lg:col-span-2">
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Status
            </label>
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
            >
              <option value="all">All Status</option>
              <option value="completed">Completed</option>
              <option value="in_progress">In Progress</option>
              <option value="pending">Pending</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>

          <div className="lg:col-span-2">
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Execution From
            </label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
            />
          </div>

          <div className="lg:col-span-2">
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Execution To
            </label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
            />
          </div>

          <div className={isSuperAdmin ? 'lg:col-span-12 flex justify-end' : 'lg:col-span-1 flex justify-end'}>
            <button
              type="button"
              onClick={handleResetFilters}
              title="Reset Filters"
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer w-full lg:w-auto"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className={isSuperAdmin ? '' : 'lg:hidden'}>Reset</span>
            </button>
          </div>
        </div>
      </div>

      {/* Executions Report Table */}
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Executions Detailed Report</h2>
            <p className="text-[11px] text-slate-500">
              Scroll horizontally to inspect all 20+ execution columns or click View / Image thumbnail to open details.
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 text-[11px] font-bold">
            {meta.total || 0} record{meta.total === 1 ? '' : 's'}
          </span>
        </div>

        <div className="relative overflow-x-auto">
          <TableFetchOverlay
            isLoading={isLoading && executions.length > 0}
            message="Loading execution report..."
            accent="emerald"
          />
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50/90 text-slate-600 border-b border-slate-200/80 uppercase font-bold text-[10px] tracking-wider whitespace-nowrap">
                <th className="py-3 px-3.5">Execution ID &amp; Detail</th>
                <th className="py-3 px-3.5">Client Name</th>
                <th className="py-3 px-3.5">Mobile Phone</th>
                <th className="py-3 px-3.5">Service Name</th>
                <th className="py-3 px-3.5">Service Category</th>
                <th className="py-3 px-3.5 text-center">Service Qty</th>
                <th className="py-3 px-3.5 text-right">Service Amount</th>
                <th className="py-3 px-3.5 text-center">Executed Qty</th>
                <th className="py-3 px-3.5 text-right">Executed Amount</th>
                <th className="py-3 px-3.5 text-center">Balance Qty</th>
                <th className="py-3 px-3.5 text-right">Balance Amount</th>
                <th className="py-3 px-3.5">Date of Booking</th>
                <th className="py-3 px-3.5">Execution Date</th>
                <th className="py-3 px-3.5">Result IN</th>
                <th className="py-3 px-3.5">Result OUT</th>
                <th className="py-3 px-3.5">Total IN Measurement</th>
                <th className="py-3 px-3.5">Total OUT Measurement</th>
                <th className="py-3 px-3.5">IN Treaty</th>
                <th className="py-3 px-3.5">OUT Treaty</th>
                <th className="py-3 px-3.5">Executor Name</th>
                <th className="py-3 px-3.5">Counselor Name</th>
                <th className="py-3 px-3.5">Sales Manager Name</th>
                <th className="py-3 px-3.5">Rating</th>
                <th className="py-3 px-3.5">Client Feedback</th>
                <th className="py-3 px-3.5 text-right">Total Incentive</th>
                <th className="py-3 px-3.5">Center</th>
                <th className="py-3 px-3.5 text-center">Image / Sign</th>
                <th className="py-3 px-3.5 text-center">Status</th>
                <th className="py-3 px-3.5 text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading && executions.length === 0 ? (
                <TableLoadingRows
                  colSpan={29}
                  message="Loading execution report..."
                  rows={6}
                  accent="emerald"
                />
              ) : executions.length === 0 ? (
                <tr>
                  <td colSpan={29} className="py-14 text-center space-y-3">
                    <ClipboardCheck className="w-10 h-10 mx-auto text-slate-300" />
                    <p className="text-sm font-bold text-slate-700">
                      No service executions matched your filters
                    </p>
                    <p className="text-xs text-slate-400">
                      {searchQuery || statusFilter !== 'all' || dateFrom || dateTo
                        ? 'Try adjusting or resetting your search, date range, or status filters.'
                        : 'Service executions performed from Execute Service will appear here automatically.'}
                    </p>
                  </td>
                </tr>
              ) : (
                executions.map((exec) => {
                  const m = exec.report_metrics || {};
                  const executors = Array.isArray(m.executors) ? m.executors : [];
                  const counselors = Array.isArray(exec.counselors) ? exec.counselors : [];
                  const salesManagers = Array.isArray(m.sales_managers) ? m.sales_managers : [];
                  const inTreaties = Array.isArray(exec.in_treaty) ? exec.in_treaty : [];
                  const outTreaties = Array.isArray(exec.out_treaty) ? exec.out_treaty : [];

                  const execCode = exec.execution_code || `EXEC-${exec.id}`;
                  const bookingDate = m.booking_date || exec.master_appointment?.appointment_date || '-';
                  const execDate = m.execution_date || exec.execution_date || '-';
                  const ratingNum = Number(exec.patient_rating || 0);

                  const detailParams = new URLSearchParams();
                  if (exec.customer_id) detailParams.set('customer_id', exec.customer_id);
                  if (isSuperAdmin && selectedClinicId) detailParams.set('clinic_id', selectedClinicId);
                  detailParams.set('from', 'details');
                  const detailUrl = `${baseRoute}/session/${exec.appointment_session_id}/execution/${exec.id}?${detailParams.toString()}`;

                  const signatureUrl = exec.digital_signature_url;
                  const sessionImageUrl = exec.appointment_session?.image_url || exec.customer?.image_url;

                  return (
                    <tr key={exec.id} className="hover:bg-slate-50/70 transition-colors align-top">
                      {/* 1. Execution ID & Detail */}
                      <td className="py-3.5 px-3.5 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 font-mono font-bold text-[11px]">
                            {execCode}
                          </span>
                          <span className="text-[10px] font-mono text-slate-500 font-semibold">
                            Run #{exec.execution_number || 1}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 mt-1">
                          {exec.master_appointment?.appointment_number && (
                            <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 font-mono text-[10px] font-bold">
                              {exec.master_appointment.appointment_number}
                            </span>
                          )}
                          {exec.appointment_session?.session_number && (
                            <span className="text-[10px] text-slate-500 font-medium">
                              Session #{exec.appointment_session.session_number}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* 2. Client Name */}
                      <td className="py-3.5 px-3.5 min-w-[160px]">
                        <div className="flex items-center gap-2">
                          {exec.customer?.image_url ? (
                            <img
                              src={exec.customer.image_url}
                              alt={exec.customer?.name || 'Client'}
                              className="w-7 h-7 rounded-full object-cover border border-slate-200 shrink-0"
                            />
                          ) : (
                            <div className="w-7 h-7 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center shrink-0">
                              <User className="w-3.5 h-3.5" />
                            </div>
                          )}
                          <span className="font-bold text-slate-800 whitespace-nowrap">
                            {exec.customer?.name || `Client #${exec.customer_id}`}
                          </span>
                        </div>
                      </td>

                      {/* 3. Mobile Phone */}
                      <td className="py-3.5 px-3.5 whitespace-nowrap font-mono text-slate-700">
                        {exec.customer?.mobile ? (
                          <span className="inline-flex items-center gap-1">
                            <Phone className="w-3 h-3 text-slate-400" />
                            {exec.customer.mobile}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>

                      {/* 4. Service Name */}
                      <td className="py-3.5 px-3.5 min-w-[180px] font-semibold text-slate-800">
                        {exec.service?.name || 'Clinical Service'}
                      </td>

                      {/* 5. Service Category */}
                      <td className="py-3.5 px-3.5 whitespace-nowrap">
                        {exec.service?.category?.name ? (
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-semibold">
                            {exec.service.category.name}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>

                      {/* 6. Service Qty */}
                      <td className="py-3.5 px-3.5 text-center font-mono font-bold text-slate-800 whitespace-nowrap">
                        {m.service_quantity ?? (exec.quantity_used || 1)}
                      </td>

                      {/* 7. Service Amount */}
                      <td className="py-3.5 px-3.5 text-right font-mono font-bold text-slate-800 whitespace-nowrap">
                        {formatCurrency(m.service_amount ?? 0)}
                      </td>

                      {/* 8. Executed Qty */}
                      <td className="py-3.5 px-3.5 text-center font-mono font-bold text-emerald-700 whitespace-nowrap">
                        {m.executed_quantity ?? 0}
                      </td>

                      {/* 9. Executed Amount */}
                      <td className="py-3.5 px-3.5 text-right font-mono font-bold text-emerald-700 whitespace-nowrap">
                        {formatCurrency(m.executed_amount ?? 0)}
                      </td>

                      {/* 10. Balance Qty */}
                      <td className="py-3.5 px-3.5 text-center font-mono font-bold text-amber-700 whitespace-nowrap">
                        {m.balance_quantity ?? 0}
                      </td>

                      {/* 11. Balance Amount */}
                      <td className="py-3.5 px-3.5 text-right font-mono font-bold text-amber-700 whitespace-nowrap">
                        {formatCurrency(m.balance_amount ?? 0)}
                      </td>

                      {/* 12. Date of Booking */}
                      <td className="py-3.5 px-3.5 whitespace-nowrap font-mono text-slate-700">
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3 h-3 text-slate-400" />
                          {bookingDate}
                        </span>
                      </td>

                      {/* 13. Execution Date */}
                      <td className="py-3.5 px-3.5 whitespace-nowrap font-mono text-slate-800 font-semibold">
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3 h-3 text-emerald-500" />
                          {execDate}
                        </span>
                      </td>

                      {/* 14. Result IN */}
                      <td className="py-3.5 px-3.5 min-w-[150px] max-w-[220px]">
                        {exec.in_result ? (
                          <div className="flex items-start gap-1 text-slate-700">
                            <ArrowDownToLine className="w-3.5 h-3.5 text-blue-500 shrink-0 mt-0.5" />
                            <span className="line-clamp-2" title={exec.in_result}>
                              {exec.in_result}
                            </span>
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>

                      {/* 15. Result OUT */}
                      <td className="py-3.5 px-3.5 min-w-[150px] max-w-[220px]">
                        {exec.out_result ? (
                          <div className="flex items-start gap-1 text-slate-700">
                            <ArrowUpFromLine className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                            <span className="line-clamp-2" title={exec.out_result}>
                              {exec.out_result}
                            </span>
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>

                      {/* 16. Total IN Measurement */}
                      <td className="py-3.5 px-3.5 min-w-[140px] max-w-[200px]">
                        {exec.total_in_measurement ? (
                          <span className="text-slate-700 font-medium line-clamp-2" title={exec.total_in_measurement}>
                            {exec.total_in_measurement}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>

                      {/* 17. Total OUT Measurement */}
                      <td className="py-3.5 px-3.5 min-w-[140px] max-w-[200px]">
                        {exec.total_out_measurement ? (
                          <span className="text-slate-700 font-medium line-clamp-2" title={exec.total_out_measurement}>
                            {exec.total_out_measurement}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>

                      {/* 18. IN Treaty */}
                      <td className="py-3.5 px-3.5 min-w-[170px] max-w-[240px]">
                        {inTreaties.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {inTreaties.map((t, i) => (
                              <span
                                key={i}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 text-[10px] font-semibold"
                              >
                                <span>{t.detail}</span>
                                {t.qty !== undefined && t.qty !== null && t.qty !== '' && (
                                  <span className="font-mono text-blue-600">({t.qty})</span>
                                )}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>

                      {/* 19. OUT Treaty */}
                      <td className="py-3.5 px-3.5 min-w-[170px] max-w-[240px]">
                        {outTreaties.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {outTreaties.map((t, i) => (
                              <span
                                key={i}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-semibold"
                              >
                                <span>{t.detail}</span>
                                {t.qty !== undefined && t.qty !== null && t.qty !== '' && (
                                  <span className="font-mono text-emerald-600">({t.qty})</span>
                                )}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>

                      {/* 20. Executor Name */}
                      <td className="py-3.5 px-3.5 min-w-[170px]">
                        {executors.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {executors.map((ex, idx) => (
                              <span
                                key={`${ex.id || idx}-${ex.name}`}
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[10px] font-semibold ${
                                  ex.source === 'assigned'
                                    ? 'bg-slate-100 text-slate-700 border-slate-200'
                                    : 'bg-indigo-50 text-indigo-800 border-indigo-200'
                                }`}
                              >
                                <Users className="w-3 h-3 shrink-0" />
                                <span>{ex.name}</span>
                                {ex.commission_amount > 0 && (
                                  <span className="font-mono font-bold text-emerald-700">
                                    {formatCurrency(ex.commission_amount)}
                                  </span>
                                )}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>

                      {/* 21. Counselor Name */}
                      <td className="py-3.5 px-3.5 min-w-[150px]">
                        {counselors.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {counselors.map((c, idx) => (
                              <span
                                key={c.id || idx}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-teal-50 text-teal-800 border border-teal-200 text-[10px] font-semibold"
                              >
                                <UserCheck className="w-3 h-3 text-teal-600 shrink-0" />
                                <span>{c.name}</span>
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>

                      {/* 22. Sales Manager Name */}
                      <td className="py-3.5 px-3.5 min-w-[160px]">
                        {salesManagers.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {salesManagers.map((sm, idx) => (
                              <span
                                key={`${sm.name}-${idx}`}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-violet-50 text-violet-800 border border-violet-200 text-[10px] font-semibold"
                              >
                                <Briefcase className="w-3 h-3 text-violet-600 shrink-0" />
                                <span>{sm.name}</span>
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>

                      {/* 23. Rating (Simple 1 Star, 2 Star...) */}
                      <td className="py-3.5 px-3.5 whitespace-nowrap">
                        {ratingNum > 0 ? (
                          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold">
                            <span className="inline-flex items-center gap-0.5">
                              {Array.from({ length: Math.min(5, ratingNum) }).map((_, i) => (
                                <Star
                                  key={i}
                                  className="w-3 h-3 fill-amber-400 text-amber-500"
                                />
                              ))}
                            </span>
                            <span>
                              {ratingNum} {ratingNum === 1 ? 'Star' : 'Stars'}
                            </span>
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>

                      {/* 24. Client Feedback */}
                      <td className="py-3.5 px-3.5 min-w-[170px] max-w-[240px]">
                        {exec.patient_feedback ? (
                          <p
                            className="text-[11px] text-slate-700 line-clamp-2 flex items-start gap-1"
                            title={exec.patient_feedback}
                          >
                            <MessageSquare className="w-3 h-3 text-slate-400 shrink-0 mt-0.5" />
                            <span>{exec.patient_feedback}</span>
                          </p>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>

                      {/* 25. Total Incentive */}
                      <td className="py-3.5 px-3.5 text-right font-mono font-bold text-indigo-700 whitespace-nowrap">
                        {formatCurrency(m.total_incentive ?? 0)}
                      </td>

                      {/* 26. Center */}
                      <td className="py-3.5 px-3.5 min-w-[150px] whitespace-nowrap">
                        {exec.clinic ? (
                          <div>
                            <div className="font-semibold text-slate-800 flex items-center gap-1">
                              <Building2 className="w-3 h-3 text-slate-400 shrink-0" />
                              <span>{exec.clinic.branch_name || exec.clinic.name}</span>
                            </div>
                            {exec.clinic.clinic_code && (
                              <span className="text-[10px] font-mono text-slate-500">
                                {exec.clinic.clinic_code}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>

                      {/* 27. Image / Sign */}
                      <td className="py-3.5 px-3.5 text-center whitespace-nowrap">
                        {signatureUrl || sessionImageUrl ? (
                          <div className="inline-flex items-center gap-1.5">
                            {signatureUrl && (
                              <button
                                type="button"
                                onClick={() =>
                                  setPreviewModal({
                                    url: signatureUrl,
                                    title: `Patient Signature — ${exec.customer?.name || execCode}`,
                                    subtitle: exec.signed_by_name ? `Signed by: ${exec.signed_by_name}` : execCode,
                                  })
                                }
                                title="Click to view digital signature"
                                className="group relative inline-flex items-center justify-center w-14 h-9 rounded-lg border border-emerald-200 bg-white overflow-hidden hover:ring-2 hover:ring-emerald-400 cursor-pointer"
                              >
                                <img
                                  src={signatureUrl}
                                  alt="Signature"
                                  className="max-w-full max-h-full object-contain"
                                />
                                <span className="sr-only">View Signature</span>
                              </button>
                            )}
                            {sessionImageUrl && (
                              <button
                                type="button"
                                onClick={() =>
                                  setPreviewModal({
                                    url: sessionImageUrl,
                                    title: `Session Photo — ${exec.service?.name || execCode}`,
                                    subtitle: exec.customer?.name || execCode,
                                  })
                                }
                                title="Click to view attached image"
                                className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 bg-slate-50 overflow-hidden hover:ring-2 hover:ring-blue-400 cursor-pointer"
                              >
                                <img
                                  src={sessionImageUrl}
                                  alt="Attachment"
                                  className="w-full h-full object-cover"
                                />
                              </button>
                            )}
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[10px] text-slate-400">
                            <PenTool className="w-3 h-3 opacity-40" />
                            <span>—</span>
                          </span>
                        )}
                      </td>

                      {/* 28. Status */}
                      <td className="py-3.5 px-3.5 text-center whitespace-nowrap">
                        {renderStatusBadge(exec.status)}
                      </td>

                      {/* 29. Action */}
                      <td className="py-3.5 px-3.5 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => navigate(detailUrl)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold shadow-xs transition-colors cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>View</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {meta.total > 0 && (() => {
          const totalPages = Math.max(1, Number(meta.last_page || 1));
          const current = Math.min(totalPages, Math.max(1, Number(meta.current_page || page)));
          const pageNumbers = [];
          const startPage = Math.max(1, current - 2);
          const endPage = Math.min(totalPages, current + 2);
          for (let p = startPage; p <= endPage; p += 1) {
            pageNumbers.push(p);
          }

          return (
            <div className="px-5 py-3.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-slate-50/50 text-xs">
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-slate-500">
                  Showing <strong className="text-slate-700">{meta.from || 0}</strong>–
                  <strong className="text-slate-700">{meta.to || 0}</strong> of{' '}
                  <strong className="text-slate-700">{meta.total || 0}</strong> executions
                </span>
                <label className="inline-flex items-center gap-1.5 text-slate-500">
                  <span>Rows:</span>
                  <select
                    value={perPage}
                    disabled={isLoading}
                    onChange={(e) => {
                      setPerPage(Number(e.target.value));
                      setPage(1);
                    }}
                    className="px-2 py-1 rounded-lg border border-slate-200 bg-white text-slate-700 font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                  >
                    {[10, 15, 25, 50, 100].map((size) => (
                      <option key={size} value={size}>
                        {size}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  disabled={current <= 1 || isLoading}
                  onClick={() => setPage(1)}
                  className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed font-semibold cursor-pointer"
                >
                  First
                </button>
                <button
                  type="button"
                  disabled={current <= 1 || isLoading}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed font-semibold cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Prev</span>
                </button>

                {startPage > 1 && (
                  <>
                    <button
                      type="button"
                      disabled={isLoading}
                      onClick={() => setPage(1)}
                      className="min-w-[32px] px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 font-mono font-semibold cursor-pointer"
                    >
                      1
                    </button>
                    {startPage > 2 && <span className="px-1 text-slate-400">…</span>}
                  </>
                )}

                {pageNumbers.map((p) => (
                  <button
                    key={p}
                    type="button"
                    disabled={isLoading}
                    onClick={() => setPage(p)}
                    className={`min-w-[32px] px-2.5 py-1.5 rounded-xl border font-mono font-bold transition-colors cursor-pointer ${
                      p === current
                        ? 'bg-emerald-600 border-emerald-600 text-white shadow-xs'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {p}
                  </button>
                ))}

                {endPage < totalPages && (
                  <>
                    {endPage < totalPages - 1 && <span className="px-1 text-slate-400">…</span>}
                    <button
                      type="button"
                      disabled={isLoading}
                      onClick={() => setPage(totalPages)}
                      className="min-w-[32px] px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 font-mono font-semibold cursor-pointer"
                    >
                      {totalPages}
                    </button>
                  </>
                )}

                <button
                  type="button"
                  disabled={current >= totalPages || isLoading}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed font-semibold cursor-pointer"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={current >= totalPages || isLoading}
                  onClick={() => setPage(totalPages)}
                  className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed font-semibold cursor-pointer"
                >
                  Last
                </button>
              </div>
            </div>
          );
        })()}
      </div>

      {/* Image / Signature Preview Modal */}
      {previewModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4"
          onClick={() => setPreviewModal(null)}
        >
          <div
            className="bg-white rounded-3xl max-w-lg w-full p-5 shadow-2xl border border-slate-200 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <ImageIcon className="w-4 h-4 text-emerald-600" />
                  <span>{previewModal.title}</span>
                </h3>
                {previewModal.subtitle && (
                  <p className="text-xs text-slate-500 mt-0.5">{previewModal.subtitle}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setPreviewModal(null)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 flex items-center justify-center max-h-[60vh] overflow-auto">
              <img
                src={previewModal.url}
                alt={previewModal.title}
                className="max-w-full max-h-[50vh] object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
