import React, { useState, useEffect, useCallback } from 'react';
import {
  TrendingUp,
  Calendar,
  Search,
  RefreshCw,
  Download,
  RotateCcw,
  IndianRupee,
  ShoppingBag,
  Package,
  Wallet,
  Building2,
  Eye,
  X,
  ChevronLeft,
  ChevronRight,
  Receipt,
} from 'lucide-react';
import salesTaxReportService from '../../../services/salesTaxReportService';
import TableLoader, { TableFetchOverlay } from '../../../components/TableLoader';
import { useToast } from '../../../context/ToastContext';
import { useAdminAuth } from '../../../features/auth/AdminAuthContext';

const formatCurrency = (val) =>
  `₹${Number(val || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const getAmountFontClass = (val) => {
  const len = formatCurrency(val).length;
  if (len >= 14) return 'text-lg sm:text-xl';
  if (len >= 11) return 'text-xl sm:text-2xl';
  return 'text-2xl';
};

const DATE_PRESETS = [
  { id: 'today', label: 'Today' },
  { id: 'this_week', label: 'This Week' },
  { id: 'this_month', label: 'This Month' },
  { id: 'last_7_days', label: 'Last 7 Days' },
  { id: 'last_month', label: 'Last Month' },
  { id: 'all_time', label: 'All Time' },
  { id: 'custom', label: 'Custom Date' },
];

const SALE_TYPE_OPTIONS = [
  { id: 'all', label: 'All (Package + Open Booking + Counselling + Retail)' },
  { id: 'package', label: 'Package' },
  { id: 'open_booking', label: 'Open Booking' },
  { id: 'counselling', label: 'Counselling' },
  { id: 'retail', label: 'Retail' },
];

export default function SalesReportsPage({ role = 'admin' }) {
  const toast = useToast();
  const { user } = useAdminAuth();
  const isSuperAdmin = role === 'superadmin';

  const [reportData, setReportData] = useState([]);
  const [todaySummary, setTodaySummary] = useState({
    today_date: '',
    total_sales: 0,
    package_sales: 0,
    open_booking_sales: 0,
    open_booking_bills: 0,
    counselling_sales: 0,
    retail_sales: 0,
    total_bills: 0,
    package_bills: 0,
    retail_bills: 0,
    total_collected_today: 0,
  });
  const [summary, setSummary] = useState({
    total_bills: 0,
    package_bills: 0,
    counselling_bills: 0,
    open_booking_bills: 0,
    retail_bills: 0,
    total_sales: 0,
    package_sales: 0,
    counselling_sales: 0,
    open_booking_sales: 0,
    retail_sales: 0,
    total_subtotal: 0,
    total_gst: 0,
    total_discount: 0,
    total_collected: 0,
    total_due: 0,
  });
  const [clinics, setClinics] = useState([]);
  const [pagination, setPagination] = useState({
    current_page: 1,
    last_page: 1,
    total: 0,
    per_page: 20,
  });
  const [isLoading, setIsLoading] = useState(true);

  // Filters (Default: today, all sales)
  const [datePreset, setDatePreset] = useState('today');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [saleType, setSaleType] = useState('all');
  const [selectedClinicId, setSelectedClinicId] = useState('');
  const [paymentMode, setPaymentMode] = useState('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(20);

  const [detailRow, setDetailRow] = useState(null);

  const fetchSalesReport = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = {
        preset: datePreset,
        sale_type: saleType,
        payment_mode: paymentMode,
        page,
        per_page: perPage,
      };
      if (selectedClinicId) params.clinic_id = selectedClinicId;
      if (search.trim()) params.search = search.trim();
      if (datePreset === 'custom') {
        if (fromDate) params.from_date = fromDate;
        if (toDate) params.to_date = toDate;
      }

      const res = await salesTaxReportService.getSalesReport(params, role);
      if (res?.success) {
        setReportData(res.report?.data || []);
        setPagination({
          current_page: res.report?.current_page || 1,
          last_page: res.report?.last_page || 1,
          total: res.report?.total || 0,
          per_page: res.report?.per_page || perPage,
        });
        if (res.today_summary) setTodaySummary(res.today_summary);
        if (res.summary) setSummary(res.summary);
        if (Array.isArray(res.clinics)) setClinics(res.clinics);
      }
    } catch (err) {
      console.error('Failed to load sales report:', err);
      toast.error(err.response?.data?.message || 'Failed to load sales report.');
    } finally {
      setIsLoading(false);
    }
  }, [datePreset, fromDate, toDate, saleType, selectedClinicId, paymentMode, search, page, perPage, role, toast]);

  useEffect(() => {
    fetchSalesReport();
  }, [fetchSalesReport]);

  const handleResetFilters = () => {
    setDatePreset('today');
    setFromDate('');
    setToDate('');
    setSaleType('all');
    setSelectedClinicId('');
    setPaymentMode('all');
    setSearch('');
    setPage(1);
  };

  const handleExportCSV = () => {
    if (!reportData.length) {
      toast.info('No sales records on this page to export.');
      return;
    }

    const headers = [
      'Sale Date',
      'Invoice #',
      'Type',
      'Clinic',
      'Patient',
      'Mobile',
      'Items / Services',
      'Subtotal (INR)',
      'Discount (INR)',
      'GST (INR)',
      'Total Sale (INR)',
      'Paid (INR)',
      'Due (INR)',
      'Payment Mode',
      'Status',
    ];

    const rows = reportData.map((r) => [
      r.sale_date || '',
      r.invoice_number || '',
      r.sale_type_label || r.sale_type || '',
      r.clinic_name || '',
      r.customer_name || '',
      r.customer_mobile || '',
      r.items_summary || '',
      Number(r.subtotal || 0).toFixed(2),
      Number(r.discount_amount || 0).toFixed(2),
      Number(r.gst_amount || 0).toFixed(2),
      Number(r.total_amount || 0).toFixed(2),
      Number(r.paid_amount || 0).toFixed(2),
      Number(r.due_amount || 0).toFixed(2),
      r.payment_mode || '',
      r.payment_status || '',
    ]);

    const csvContent =
      'data:text/csv;charset=utf-8,' +
      [headers, ...rows]
        .map((row) => row.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(','))
        .join('\n');

    const link = document.createElement('a');
    link.setAttribute('href', encodeURI(csvContent));
    link.setAttribute('download', `sales_report_${datePreset}_${saleType}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success('Sales Report exported to CSV.');
  };

  const showClinicCol = isSuperAdmin || clinics.length > 1;
  const activePresetLabel = DATE_PRESETS.find((p) => p.id === datePreset)?.label || 'Selected Period';

  return (
    <div className="space-y-6 pb-12">
      {/* 1. HEADER CARD */}
      <div className="bg-white rounded-3xl p-6 shadow-xs border border-slate-200/80 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <div className="inline-flex items-center space-x-1.5 text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full">
              <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
              <span>Unified Package, Open Booking, Counselling &amp; Retail Revenue</span>
            </div>
            {user?.clinic && !isSuperAdmin && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-bold rounded-full bg-teal-50 text-teal-700 border border-teal-200">
                <Building2 className="w-3 h-3 text-teal-600" />
                <span>
                  {user.clinic.name} ({user.clinic.branch_name || user.clinic.clinic_code})
                </span>
              </span>
            )}
          </div>
          <h1 className="text-2xl font-black text-slate-900 tracking-tight font-display">
            Sales Report
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Track today&apos;s live sales and analyze period-wise revenue across Packages, Open Bookings, Counselling, and Retail Products.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start lg:self-auto">
          <button
            type="button"
            onClick={handleExportCSV}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 transition-colors cursor-pointer shadow-xs"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={fetchSalesReport}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold bg-slate-900 text-white hover:bg-slate-800 transition-colors cursor-pointer shadow-xs disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* 2. TODAY'S SALES LIVE SPOTLIGHT */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-emerald-950 rounded-3xl p-5 sm:p-6 text-white shadow-sm border border-slate-700/80 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-emerald-300 text-[11px] font-bold uppercase tracking-wider mb-1">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span>Today&apos;s Live Sales ({todaySummary.today_date || 'Today'})</span>
          </div>
          <div className="flex flex-wrap items-baseline gap-3">
            <p className="text-3xl font-black tracking-tight font-display">
              {formatCurrency(todaySummary.total_sales)}
            </p>
            <span className="text-xs font-semibold text-slate-300">
              across {todaySummary.total_bills} invoice{todaySummary.total_bills === 1 ? '' : 's'}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 w-full lg:w-auto">
          <div className="bg-white/10 backdrop-blur-xs rounded-2xl px-3.5 py-2.5 border border-white/10">
            <p className="text-[10px] font-bold uppercase tracking-wider text-purple-200">Today Package</p>
            <p className="text-sm sm:text-base font-extrabold text-white mt-0.5">
              {formatCurrency(todaySummary.package_sales)}
            </p>
            <p className="text-[10px] text-slate-300">{todaySummary.package_bills} bills</p>
          </div>
          <div className="bg-white/10 backdrop-blur-xs rounded-2xl px-3.5 py-2.5 border border-white/10">
            <p className="text-[10px] font-bold uppercase tracking-wider text-indigo-200">Today Open Booking</p>
            <p className="text-sm sm:text-base font-extrabold text-white mt-0.5">
              {formatCurrency(todaySummary.open_booking_sales)}
            </p>
            <p className="text-[10px] text-slate-300">{todaySummary.open_booking_bills || 0} bills</p>
          </div>
          <div className="bg-white/10 backdrop-blur-xs rounded-2xl px-3.5 py-2.5 border border-white/10">
            <p className="text-[10px] font-bold uppercase tracking-wider text-cyan-200">Today Counselling</p>
            <p className="text-sm sm:text-base font-extrabold text-white mt-0.5">
              {formatCurrency(todaySummary.counselling_sales)}
            </p>
          </div>
          <div className="bg-white/10 backdrop-blur-xs rounded-2xl px-3.5 py-2.5 border border-white/10">
            <p className="text-[10px] font-bold uppercase tracking-wider text-amber-200">Today Retail</p>
            <p className="text-sm sm:text-base font-extrabold text-white mt-0.5">
              {formatCurrency(todaySummary.retail_sales)}
            </p>
            <p className="text-[10px] text-slate-300">{todaySummary.retail_bills} bills</p>
          </div>
          <div className="bg-emerald-500/20 backdrop-blur-xs rounded-2xl px-3.5 py-2.5 border border-emerald-400/30 col-span-2 sm:col-span-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-200">Collected Today</p>
            <p className="text-sm sm:text-base font-extrabold text-emerald-300 mt-0.5">
              {formatCurrency(todaySummary.total_collected_today)}
            </p>
          </div>
        </div>
      </div>

      {/* 3. FILTERED PERIOD KPI CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Total Sales ({activePresetLabel})
            </span>
            <div className="w-8 h-8 rounded-xl bg-emerald-50 flex items-center justify-center text-emerald-600">
              <IndianRupee className="w-4 h-4" />
            </div>
          </div>
          <p className={`${getAmountFontClass(summary.total_sales)} font-black text-slate-900 font-display break-words`}>
            {formatCurrency(summary.total_sales)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {summary.total_bills} total bills (incl. {formatCurrency(summary.total_gst)} GST)
          </p>
        </div>

        <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Package Sales</span>
            <div className="w-8 h-8 rounded-xl bg-purple-50 flex items-center justify-center text-purple-600">
              <Package className="w-4 h-4" />
            </div>
          </div>
          <p className={`${getAmountFontClass(summary.package_sales)} font-black text-purple-700 font-display break-words`}>
            {formatCurrency(summary.package_sales)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {summary.package_bills} packages
            {Number(summary.open_booking_sales) > 0 ? ` • Open Booking: ${formatCurrency(summary.open_booking_sales)}` : ''}
            {Number(summary.counselling_sales) > 0 ? ` • Counselling: ${formatCurrency(summary.counselling_sales)}` : ''}
          </p>
        </div>

        <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Retail Sales</span>
            <div className="w-8 h-8 rounded-xl bg-amber-50 flex items-center justify-center text-amber-600">
              <ShoppingBag className="w-4 h-4" />
            </div>
          </div>
          <p className={`${getAmountFontClass(summary.retail_sales)} font-black text-amber-700 font-display break-words`}>
            {formatCurrency(summary.retail_sales)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">{summary.retail_bills} retail bills</p>
        </div>

        <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Collected vs Due</span>
            <div className="w-8 h-8 rounded-xl bg-blue-50 flex items-center justify-center text-blue-600">
              <Wallet className="w-4 h-4" />
            </div>
          </div>
          <p className={`${getAmountFontClass(summary.total_collected)} font-black text-emerald-700 font-display break-words`}>
            {formatCurrency(summary.total_collected)}
          </p>
          <p className="text-[11px] text-rose-600 font-semibold mt-1">
            Balance Due: {formatCurrency(summary.total_due)}
          </p>
        </div>
      </div>

      {/* 4. FILTER CONSOLE */}
      <div className="bg-white rounded-3xl p-5 sm:p-6 border border-slate-200/80 shadow-xs space-y-4">
        {/* Date Presets */}
        <div className="flex items-center gap-1.5 flex-wrap pb-3 border-b border-slate-100 text-xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mr-1 flex items-center gap-1">
            <Calendar className="w-3.5 h-3.5" /> Period:
          </span>
          {DATE_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                setDatePreset(p.id);
                setPage(1);
              }}
              className={`px-3 py-1.5 rounded-xl font-semibold transition-all cursor-pointer ${
                datePreset === p.id
                  ? 'bg-purple-600 text-white shadow-xs'
                  : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200/80'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        {/* Custom Range Row (visible only when Custom Date selected) */}
        {datePreset === 'custom' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-purple-50/60 border border-purple-200/70 rounded-2xl p-3">
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-purple-800 mb-1">
                From Date
              </label>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => {
                  setFromDate(e.target.value);
                  setPage(1);
                }}
                className="w-full px-3 py-2 text-xs bg-white border border-purple-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-purple-500/20"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-purple-800 mb-1">
                To Date
              </label>
              <input
                type="date"
                value={toDate}
                onChange={(e) => {
                  setToDate(e.target.value);
                  setPage(1);
                }}
                className="w-full px-3 py-2 text-xs bg-white border border-purple-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-purple-500/20"
              />
            </div>
          </div>
        )}

        {/* Search & Filter Dropdowns */}
        <div className={`grid grid-cols-1 sm:grid-cols-2 ${showClinicCol ? 'lg:grid-cols-6' : 'lg:grid-cols-5'} gap-3`}>
          <div className="relative lg:col-span-2">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search invoice #, patient name, mobile, service/product..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-purple-500/20 focus:bg-white text-slate-800"
            />
          </div>

          <select
            value={saleType}
            onChange={(e) => {
              setSaleType(e.target.value);
              setPage(1);
            }}
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-purple-500/20 text-slate-700 font-medium cursor-pointer"
          >
            {SALE_TYPE_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>

          {showClinicCol && (
            <select
              value={selectedClinicId}
              onChange={(e) => {
                setSelectedClinicId(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-purple-500/20 text-slate-700 font-medium cursor-pointer"
            >
              <option value="">All Clinics (Branches)</option>
              {clinics.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.branch_name ? `(${c.branch_name})` : ''}
                </option>
              ))}
            </select>
          )}

          <select
            value={paymentMode}
            onChange={(e) => {
              setPaymentMode(e.target.value);
              setPage(1);
            }}
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-purple-500/20 text-slate-700 font-medium cursor-pointer"
          >
            <option value="all">All Payment Modes</option>
            <option value="cash">Cash</option>
            <option value="upi">UPI / QR</option>
            <option value="card">Card</option>
            <option value="bank">Bank Transfer</option>
            <option value="finance">Finance (Option-1 / 2)</option>
          </select>

          <button
            type="button"
            onClick={handleResetFilters}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Filters</span>
          </button>
        </div>
      </div>

      {/* 5. SALES LEDGER TABLE */}
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden relative">
        {isLoading && reportData.length > 0 && <TableFetchOverlay />}

        {isLoading && reportData.length === 0 ? (
          <TableLoader />
        ) : reportData.length === 0 ? (
          <div className="p-12 text-center">
            <Receipt className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <h3 className="text-sm font-bold text-slate-800">No Sales Found</h3>
            <p className="text-xs text-slate-500 mt-1">
              No package or retail sales matched your selected period and filters.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/90 border-b border-slate-200/80 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="py-3.5 px-4">Date &amp; Invoice #</th>
                  <th className="py-3.5 px-3">Type</th>
                  {showClinicCol && <th className="py-3.5 px-3">Clinic</th>}
                  <th className="py-3.5 px-3">Patient</th>
                  <th className="py-3.5 px-3">Items / Services</th>
                  <th className="py-3.5 px-3 text-right">Subtotal</th>
                  <th className="py-3.5 px-3 text-right">GST</th>
                  <th className="py-3.5 px-3 text-right">Total Sale</th>
                  <th className="py-3.5 px-3 text-right">Paid</th>
                  <th className="py-3.5 px-3 text-right">Due</th>
                  <th className="py-3.5 px-3">Mode</th>
                  <th className="py-3.5 px-3 text-center">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {reportData.map((row) => (
                  <tr key={row.uid} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4 whitespace-nowrap">
                      <p className="font-bold text-slate-900">{row.invoice_number}</p>
                      <p className="text-[11px] text-slate-500">{row.sale_date}</p>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase border ${
                          row.sale_type === 'retail'
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : row.sale_type === 'open_booking'
                              ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                              : row.sale_type === 'counselling'
                                ? 'bg-cyan-50 text-cyan-800 border-cyan-200'
                                : 'bg-purple-50 text-purple-800 border-purple-200'
                        }`}
                      >
                        {row.sale_type_label}
                      </span>
                    </td>
                    {showClinicCol && (
                      <td className="py-3 px-3 text-slate-700 font-medium whitespace-nowrap">
                        {row.clinic_name}
                      </td>
                    )}
                    <td className="py-3 px-3">
                      <p className="font-semibold text-slate-800">{row.customer_name}</p>
                      {row.customer_mobile && (
                        <p className="text-[11px] text-slate-500">{row.customer_mobile}</p>
                      )}
                    </td>
                    <td className="py-3 px-3 max-w-[220px]">
                      <p className="text-slate-700 truncate" title={row.items_summary}>
                        {row.items_summary}
                      </p>
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-slate-700 whitespace-nowrap">
                      {formatCurrency(row.subtotal)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-slate-700 whitespace-nowrap">
                      {formatCurrency(row.gst_amount)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                      {formatCurrency(row.total_amount)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-bold text-emerald-700 whitespace-nowrap">
                      {formatCurrency(row.paid_amount)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono whitespace-nowrap">
                      <span className={row.due_amount > 0 ? 'font-bold text-rose-600' : 'text-slate-400'}>
                        {formatCurrency(row.due_amount)}
                      </span>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap text-[11px] font-semibold text-slate-700">
                      {row.payment_mode}
                    </td>
                    <td className="py-3 px-3 text-center">
                      <button
                        type="button"
                        onClick={() => setDetailRow(row)}
                        className="p-1.5 rounded-lg bg-slate-100 hover:bg-purple-100 text-slate-600 hover:text-purple-700 transition-colors cursor-pointer"
                        title="View Item Breakdown"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Footer */}
        {pagination.total > 0 && (
          <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div className="text-slate-600 font-medium">
              Showing page <span className="font-bold text-slate-900">{pagination.current_page}</span> of{' '}
              <span className="font-bold text-slate-900">{pagination.last_page}</span> ({pagination.total} sales)
            </div>
            <div className="flex items-center gap-2">
              <select
                value={perPage}
                onChange={(e) => {
                  setPerPage(Number(e.target.value));
                  setPage(1);
                }}
                className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
              >
                <option value={20}>20 / page</option>
                <option value={50}>50 / page</option>
                <option value={100}>100 / page</option>
              </select>
              <button
                type="button"
                disabled={pagination.current_page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="p-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={pagination.current_page >= pagination.last_page}
                onClick={() => setPage((p) => Math.min(pagination.last_page, p + 1))}
                className="p-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ITEM BREAKDOWN MODAL */}
      {detailRow && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-2xl w-full shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <div>
                <h3 className="text-base font-black text-slate-900">
                  {detailRow.invoice_number} — {detailRow.sale_type_label} Breakdown
                </h3>
                <p className="text-xs text-slate-500">
                  {detailRow.customer_name} • {detailRow.sale_date} • {detailRow.clinic_name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailRow(null)}
                className="p-2 rounded-xl hover:bg-slate-200/70 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-4 max-h-[70vh] overflow-y-auto text-xs">
              <div className="border border-slate-200 rounded-2xl overflow-hidden">
                <table className="w-full text-left">
                  <thead className="bg-slate-50 text-[10px] uppercase font-bold text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-3">Item / Service</th>
                      <th className="py-2.5 px-3 text-center">Qty</th>
                      <th className="py-2.5 px-3 text-right">Taxable</th>
                      <th className="py-2.5 px-3 text-right">GST %</th>
                      <th className="py-2.5 px-3 text-right">GST Amt</th>
                      <th className="py-2.5 px-3 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(detailRow.line_items || []).map((li, idx) => (
                      <tr key={idx}>
                        <td className="py-2.5 px-3 font-semibold text-slate-800">{li.name}</td>
                        <td className="py-2.5 px-3 text-center">{li.qty}</td>
                        <td className="py-2.5 px-3 text-right font-mono">{formatCurrency(li.taxable)}</td>
                        <td className="py-2.5 px-3 text-right">{li.gst_rate}%</td>
                        <td className="py-2.5 px-3 text-right font-mono">{formatCurrency(li.gst_amount)}</td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold">{formatCurrency(li.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 p-4 rounded-2xl border border-slate-200/80">
                <div>
                  <p className="text-[10px] font-bold uppercase text-slate-400">Subtotal</p>
                  <p className="text-sm font-bold text-slate-800">{formatCurrency(detailRow.subtotal)}</p>
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase text-slate-400">GST</p>
                  <p className="text-sm font-bold text-slate-800">{formatCurrency(detailRow.gst_amount)}</p>
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase text-slate-400">Total Sale</p>
                  <p className="text-sm font-black text-slate-900">{formatCurrency(detailRow.total_amount)}</p>
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase text-slate-400">Paid / Due</p>
                  <p className="text-sm font-bold text-emerald-700">
                    {formatCurrency(detailRow.paid_amount)}{' '}
                    {detailRow.due_amount > 0 && (
                      <span className="text-rose-600 text-xs">(Due: {formatCurrency(detailRow.due_amount)})</span>
                    )}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
