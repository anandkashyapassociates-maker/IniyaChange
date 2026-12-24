import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Package,
  Stethoscope,
  IndianRupee,
  CheckCircle2,
  Clock,
  Search,
  RefreshCw,
  Download,
  Eye,
  Calendar,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Printer,
} from 'lucide-react';
import appointmentReportService from '../../../services/appointmentReportService';
import AppointmentReceiptModal from '../../../components/admin/AppointmentReceiptModal';
import { TableLoadingRows, TableFetchOverlay } from '../../../components/TableLoader';
import { useToast } from '../../../context/ToastContext';

const DATE_PRESETS = [
  { id: 'all_time', label: 'All Time' },
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: 'this_week', label: 'This Week' },
  { id: 'last_7_days', label: 'Last 7 Days' },
  { id: 'this_month', label: 'This Month' },
  { id: 'last_30_days', label: 'Last 30 Days' },
  { id: 'custom', label: 'Custom Range' },
];

const formatCurrency = (val) =>
  `₹${Number(val || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

export default function PackageReportsPage({ role = 'admin', reportMode = 'packages' }) {
  const toast = useToast();
  const isSuperAdmin = role === 'superadmin';
  const isCounselling = reportMode === 'counselling';
  const entityLabel = isCounselling ? 'Counselling' : 'Package';
  const entityPlural = isCounselling ? 'Counsellings' : 'Packages';
  const detailBasePath = isCounselling ? '/admin/counselling' : '/admin/appointments';

  const [rows, setRows] = useState([]);
  const [summary, setSummary] = useState({
    total_packages: 0,
    total_package_amount: 0,
    total_received_amount: 0,
    total_discount_amount: 0,
    total_pending_amount: 0,
    paid_count: 0,
    partial_count: 0,
    unpaid_count: 0,
  });
  const [isLoading, setIsLoading] = useState(true);

  // Filters
  const [datePreset, setDatePreset] = useState('all_time');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [paymentStatusFilter, setPaymentStatusFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(20);
  const [pagination, setPagination] = useState({ current_page: 1, last_page: 1, total: 0 });
  const [receiptModal, setReceiptModal] = useState({ isOpen: false, appointment: null });
  const [loadingReceiptId, setLoadingReceiptId] = useState(null);

  const handleOpenInvoice = async (masterId) => {
    if (!masterId || loadingReceiptId) return;
    setLoadingReceiptId(masterId);
    try {
      const res = await appointmentReportService.getPackageReceipt(masterId, role);
      const appt = res?.data?.appointment || null;
      if (appt) {
        setReceiptModal({ isOpen: true, appointment: appt });
      } else {
        toast.error('Invoice details could not be loaded.');
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load package invoice.');
    } finally {
      setLoadingReceiptId(null);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const fetchReport = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = {
        preset: datePreset,
        status: statusFilter,
        payment_status: paymentStatusFilter,
        page,
        per_page: perPage,
      };
      if (isCounselling) params.booking_type = 'counselling';
      if (debouncedSearch) params.search = debouncedSearch;
      if (datePreset === 'custom') {
        if (fromDate) params.from_date = fromDate;
        if (toDate) params.to_date = toDate;
      }

      const res = await appointmentReportService.getPackagesReport(params, role);
      if (res?.success) {
        const rep = res.report || {};
        setRows(Array.isArray(rep.data) ? rep.data : []);
        setPagination({
          current_page: rep.current_page || 1,
          last_page: rep.last_page || 1,
          total: rep.total || 0,
        });
        if (res.summary) {
          setSummary(res.summary);
        }
      }
    } catch (err) {
      console.error('Failed to load package reports:', err);
      toast.error(`Failed to load ${entityLabel} Reports.`);
    } finally {
      setIsLoading(false);
    }
  }, [datePreset, fromDate, toDate, debouncedSearch, statusFilter, paymentStatusFilter, page, perPage, role, isCounselling, entityLabel, toast]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  const handleResetFilters = () => {
    setDatePreset('all_time');
    setFromDate('');
    setToDate('');
    setSearch('');
    setDebouncedSearch('');
    setStatusFilter('all');
    setPaymentStatusFilter('all');
    setPage(1);
  };

  const handleExportCSV = () => {
    if (rows.length === 0) return;
    const headers = [
      `${entityLabel} #`,
      ...(!isCounselling ? ['Package Name'] : []),
      'Booking Date',
      'Patient Name',
      'Mobile',
      'Services',
      'Quantity (Done/Total)',
      `Total ${entityLabel} Amount`,
      'Received Amount',
      'Discount',
      'Pending Amount',
      'Payment Status',
      `${entityLabel} Status`,
    ];
    const csvRows = rows.map((r) => [
      r.appointment_number || '',
      ...(!isCounselling ? [r.package_name || r.notes || ''] : []),
      r.appointment_date || '',
      r.customer?.name || 'Walk-in',
      r.customer?.mobile || '',
      (r.services_summary || []).map((s) => `${s.name} (${s.completed_slots}/${s.total_slots})`).join(' | '),
      `${r.completed_slots}/${r.total_slots}`,
      r.package_amount,
      r.received_amount,
      r.discount_amount,
      r.pending_amount,
      (r.payment_status || '').toUpperCase(),
      (r.package_status || '').replace(/_/g, ' ').toUpperCase(),
    ]);
    const csv = [headers, ...csvRows]
      .map((line) => line.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `package-reports-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5 sm:space-y-6 pb-10">
      {/* Header */}
      <div className="bg-white rounded-3xl border border-slate-200/80 p-5 sm:p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className={`inline-flex items-center gap-2 px-3 py-1 rounded-full border text-[10px] font-bold uppercase tracking-wider ${isCounselling ? 'bg-cyan-50 border-cyan-200/70 text-cyan-700' : 'bg-indigo-50 border-indigo-200/70 text-indigo-700'}`}>
            {isCounselling ? <Stethoscope className="w-3.5 h-3.5" /> : <Package className="w-3.5 h-3.5" />}
            <span>{entityLabel} Financials &amp; Progress</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2.5">
            {isCounselling ? <Stethoscope className="w-6 h-6 text-cyan-600" /> : <Package className="w-6 h-6 text-indigo-600" />}
            <span>{entityLabel} Reports</span>
          </h1>
          <p className="text-xs text-slate-500 max-w-2xl">
            {isCounselling
              ? 'Counselling-wise breakdown of total counselling fee, received payments, pending dues, and status.'
              : 'Package-wise breakdown of total package amount, received payments, pending dues, and quantity progress.'}
          </p>
        </div>

        <div className="flex items-center gap-2.5 self-start md:self-auto flex-wrap">
          <button
            type="button"
            onClick={handleExportCSV}
            disabled={isLoading || rows.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-bold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200/90 rounded-2xl transition-all shadow-2xs disabled:opacity-50 cursor-pointer"
          >
            <Download className="w-4 h-4 text-slate-500" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={fetchReport}
            disabled={isLoading}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-bold text-white bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 rounded-2xl transition-all shadow-xs cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between pb-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Total {entityPlural}
            </span>
            <div className="w-9 h-9 rounded-2xl bg-indigo-50 border border-indigo-200/60 flex items-center justify-center text-indigo-600">
              <Package className="w-4 h-4" />
            </div>
          </div>
          <p className="text-xl sm:text-2xl font-black text-slate-900 font-mono tracking-tight mt-1 tabular-numbers break-words">
            {summary.total_packages ?? 0}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {summary.paid_count ?? 0} paid • {summary.partial_count ?? 0} partial • {summary.unpaid_count ?? 0} unpaid
          </p>
        </div>

        <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between pb-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Total {entityLabel} Amount
            </span>
            <div className="w-9 h-9 rounded-2xl bg-blue-50 border border-blue-200/60 flex items-center justify-center text-blue-600">
              <IndianRupee className="w-4 h-4" />
            </div>
          </div>
          <p className="text-base sm:text-lg xl:text-xl font-black text-blue-700 font-mono tracking-tight mt-1 tabular-numbers break-words leading-snug">
            {formatCurrency(summary.total_package_amount)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">Total booked {entityLabel.toLowerCase()} value</p>
        </div>

        <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between pb-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Total Received
            </span>
            <div className="w-9 h-9 rounded-2xl bg-emerald-50 border border-emerald-200/60 flex items-center justify-center text-emerald-600">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>
          <p className="text-base sm:text-lg xl:text-xl font-black text-emerald-700 font-mono tracking-tight mt-1 tabular-numbers break-words leading-snug">
            {formatCurrency(summary.total_received_amount)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {Number(summary.total_discount_amount || 0) > 0
              ? `Discount: ${formatCurrency(summary.total_discount_amount)}`
              : 'Collected from patients'}
          </p>
        </div>

        <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between pb-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Total Pending
            </span>
            <div className="w-9 h-9 rounded-2xl bg-rose-50 border border-rose-200/60 flex items-center justify-center text-rose-600">
              <AlertCircle className="w-4 h-4" />
            </div>
          </div>
          <p className="text-base sm:text-lg xl:text-xl font-black text-rose-700 font-mono tracking-tight mt-1 tabular-numbers break-words leading-snug">
            {formatCurrency(summary.total_pending_amount)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">Balance yet to receive</p>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-3xl border border-slate-200/80 p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1 mr-1">
            <Calendar className="w-3.5 h-3.5" />
            <span>Date Preset:</span>
          </span>
          {DATE_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                setDatePreset(p.id);
                setPage(1);
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                datePreset === p.id
                  ? 'bg-gradient-to-r from-indigo-600 to-purple-600 text-white shadow-xs'
                  : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200/70'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        {datePreset === 'custom' && (
          <div className="flex items-center gap-3 flex-wrap bg-indigo-50/50 p-3 rounded-2xl border border-indigo-100">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-bold text-slate-600">From:</span>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => {
                  setFromDate(e.target.value);
                  setPage(1);
                }}
                className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-xl"
              />
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-bold text-slate-600">To:</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => {
                  setToDate(e.target.value);
                  setPage(1);
                }}
                className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-xl"
              />
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative lg:col-span-2">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isCounselling ? 'Search patient name, mobile, counselling #...' : 'Search patient name, mobile, package #, package name, service...'}
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          <select
            value={paymentStatusFilter}
            onChange={(e) => {
              setPaymentStatusFilter(e.target.value);
              setPage(1);
            }}
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-700 font-medium"
          >
            <option value="all">All Payment Status</option>
            <option value="paid">Paid</option>
            <option value="partial">Partial Paid</option>
            <option value="unpaid">Unpaid</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-700 font-medium"
          >
            <option value="all">All Package Status</option>
            <option value="pending">Pending</option>
            <option value="in_progress">In Progress</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>

        <div className="flex items-center justify-between text-xs text-slate-500">
          <span>
            Showing <strong className="text-slate-800">{rows.length}</strong> of{' '}
            <strong className="text-slate-800">{pagination.total}</strong> package(s)
          </span>
          <button
            type="button"
            onClick={handleResetFilters}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-indigo-700 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Filters</span>
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="relative overflow-x-auto">
          <TableFetchOverlay
            isLoading={isLoading && rows.length > 0}
            message={`Fetching ${isCounselling ? 'counselling' : 'package'} reports...`}
            accent="indigo"
          />
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50/90 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3.5 px-4 whitespace-nowrap">{entityLabel} #</th>
                {!isCounselling && (
                  <th className="py-3.5 px-4 whitespace-nowrap">Package Name</th>
                )}
                <th className="py-3.5 px-4 whitespace-nowrap">Date</th>
                <th className="py-3.5 px-4">Patient</th>
                <th className="py-3.5 px-4">{isCounselling ? 'Doctor / Counsellor' : 'Services & Quantity'}</th>
                <th className="py-3.5 px-4 text-right whitespace-nowrap">{entityLabel} Amount</th>
                <th className="py-3.5 px-4 text-right whitespace-nowrap">Received</th>
                <th className="py-3.5 px-4 text-right whitespace-nowrap">Pending</th>
                <th className="py-3.5 px-4 text-center whitespace-nowrap">Payment Status</th>
                <th className="py-3.5 px-4 text-center whitespace-nowrap">Status</th>
                <th className="py-3.5 px-4 text-center whitespace-nowrap">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading && rows.length === 0 ? (
                <TableLoadingRows
                  colSpan={isCounselling ? 10 : 11}
                  message={`Fetching ${isCounselling ? 'counselling' : 'package'} reports...`}
                  rows={5}
                  accent="indigo"
                />
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={isCounselling ? 10 : 11} className="py-12 text-center text-slate-400">
                    No packages found matching the selected filters.
                  </td>
                </tr>
              ) : (
                rows.map((r) => (
                  <tr key={r.id} className="hover:bg-indigo-50/30 transition-colors">
                    <td className="py-3.5 px-4 font-mono font-bold text-slate-900 whitespace-nowrap">
                      {!isSuperAdmin ? (
                        <Link
                          to={`${detailBasePath}/${r.id}`}
                          className="text-indigo-700 hover:underline"
                        >
                          {r.appointment_number}
                        </Link>
                      ) : (
                        r.appointment_number
                      )}
                    </td>
                    {!isCounselling && (
                      <td className="py-3.5 px-4">
                        {r.package_name || r.notes ? (
                          <span className="font-semibold text-slate-800">{r.package_name || r.notes}</span>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                    )}
                    <td className="py-3.5 px-4 font-mono text-slate-600 whitespace-nowrap">
                      {r.appointment_date || '-'}
                    </td>
                    <td className="py-3.5 px-4">
                      <p className="font-bold text-slate-900">{r.customer?.name || 'Walk-in Patient'}</p>
                      <p className="text-[11px] text-slate-500 font-mono">
                        {r.customer?.mobile || '-'}
                        {r.customer?.gender ? ` • ${r.customer.gender}` : ''}
                      </p>
                    </td>
                    <td className="py-3.5 px-4">
                      {isCounselling ? (
                        r.doctor_name ? (
                          <div>
                            <p className="font-semibold text-slate-800">{r.doctor_name}</p>
                            {r.doctor_code && (
                              <p className="text-[10px] text-slate-400 font-mono">{r.doctor_code}</p>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400">--</span>
                        )
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {(r.services_summary || []).length > 0 ? (
                            r.services_summary.map((s, idx) => {
                              const bal = Math.max(0, Number(s.total_slots || 0) - Number(s.completed_slots || 0));
                              return (
                                <span
                                  key={idx}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 text-slate-700 border border-slate-200 whitespace-nowrap"
                                >
                                  {s.name} • Qty: {s.completed_slots}/{s.total_slots} ({bal} Bal)
                                  {s.slots_per_unit > 1 ? ` • Slots: ${s.used_slots_pool}/${s.total_slots_pool}` : ''}
                                </span>
                              );
                            })
                          ) : (
                            <span className="text-slate-400">--</span>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                      {formatCurrency(r.package_amount)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono font-bold text-emerald-700 whitespace-nowrap">
                      {formatCurrency(r.received_amount)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono font-bold text-rose-600 whitespace-nowrap">
                      {formatCurrency(r.pending_amount)}
                    </td>
                    <td className="py-3.5 px-4 text-center whitespace-nowrap">
                      <span
                        className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${
                          r.payment_status === 'paid'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : r.payment_status === 'partial'
                              ? 'bg-amber-50 text-amber-700 border-amber-200'
                              : 'bg-rose-50 text-rose-700 border-rose-200'
                        }`}
                      >
                        {r.payment_status}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center whitespace-nowrap">
                      <span
                        className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${
                          r.package_status === 'completed'
                            ? 'bg-teal-50 text-teal-700 border-teal-200'
                            : r.package_status === 'in_progress'
                              ? 'bg-blue-50 text-blue-700 border-blue-200'
                              : r.package_status === 'cancelled'
                                ? 'bg-rose-50 text-rose-700 border-rose-200'
                                : 'bg-amber-50 text-amber-700 border-amber-200'
                        }`}
                      >
                        {String(r.package_status || 'pending').replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center whitespace-nowrap">
                      <div className="inline-flex items-center justify-center gap-1.5">
                        <button
                          type="button"
                          disabled={loadingReceiptId === r.id}
                          onClick={() => handleOpenInvoice(r.id)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200 transition-colors cursor-pointer disabled:opacity-50"
                          title={`View / Print ${entityLabel} Invoice`}
                        >
                          <Printer className="w-3 h-3" />
                          <span>{loadingReceiptId === r.id ? '...' : 'Invoice'}</span>
                        </button>
                        {!isSuperAdmin && (
                          <Link
                            to={`${detailBasePath}/${r.id}`}
                            className="inline-flex items-center justify-center p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 transition-colors"
                            title={`View ${entityLabel} Details`}
                          >
                            <Eye className="w-4 h-4" />
                          </Link>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="px-4 py-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-600">
          <div className="flex items-center gap-2">
            <span>Rows per page:</span>
            <select
              value={perPage}
              onChange={(e) => {
                setPerPage(Number(e.target.value));
                setPage(1);
              }}
              className="px-2 py-1 border border-slate-200 rounded-lg bg-slate-50 font-semibold"
            >
              <option value={10}>10</option>
              <option value={20}>20</option>
              <option value={50}>50</option>
            </select>
            <span className="ml-2">
              Page {pagination.current_page} of {pagination.last_page} ({pagination.total} total)
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={pagination.current_page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-2 font-mono font-bold">{pagination.current_page}</span>
            <button
              type="button"
              disabled={pagination.current_page >= pagination.last_page}
              onClick={() => setPage((p) => Math.min(pagination.last_page, p + 1))}
              className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
      {/* Package Invoice / Receipt Modal */}
      <AppointmentReceiptModal
        isOpen={receiptModal.isOpen}
        onClose={() => setReceiptModal({ isOpen: false, appointment: null })}
        appointment={receiptModal.appointment}
        type="master"
      />
    </div>
  );
}
