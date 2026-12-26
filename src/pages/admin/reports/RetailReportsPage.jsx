import React, { useState, useEffect, useCallback } from 'react';
import {
  ShoppingBag,
  Calendar,
  Search,
  RefreshCw,
  Download,
  RotateCcw,
  IndianRupee,
  FileText,
  ChevronLeft,
  ChevronRight,
  Eye,
  X,
  Receipt,
  Wallet,
  Package,
  Building2,
  Printer,
  Users,
  AlertCircle,
} from 'lucide-react';
import retailReportService from '../../../services/retailReportService';
import ProductSaleReceiptModal from '../../../components/admin/ProductSaleReceiptModal';
import TableLoader, { TableFetchOverlay } from '../../../components/TableLoader';
import { useToast } from '../../../context/ToastContext';
import { useAdminAuth } from '../../../features/auth/AdminAuthContext';

export default function RetailReportsPage({ role = 'admin' }) {
  const toast = useToast();
  const { user } = useAdminAuth();
  const isSuperAdmin = role === 'superadmin';

  // Report data & KPIs
  const [reportData, setReportData] = useState([]);
  const [summary, setSummary] = useState({
    total_bills: 0,
    total_units_sold: 0,
    total_bill_amount: 0,
    total_collected: 0,
    total_due_balance: 0,
    total_discount: 0,
    total_staff_commission: 0,
  });
  const [pagination, setPagination] = useState({
    current_page: 1,
    last_page: 1,
    total: 0,
    per_page: 20,
  });
  const [isLoading, setIsLoading] = useState(true);

  // Filter options
  const [filterOptions, setFilterOptions] = useState({
    clinics: [],
    staff: [],
    products: [],
    customers: [],
  });

  // Filters
  const [search, setSearch] = useState('');
  const [selectedClinicId, setSelectedClinicId] = useState('');
  const [datePreset, setDatePreset] = useState('all_time');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [selectedProductId, setSelectedProductId] = useState('');
  const [selectedStaffId, setSelectedStaffId] = useState('');
  const [selectedPaymentStatus, setSelectedPaymentStatus] = useState('all');
  const [selectedPaymentMode, setSelectedPaymentMode] = useState('all');
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(20);

  // Detail & Receipt Modals
  const [selectedSale, setSelectedSale] = useState(null);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [receiptModal, setReceiptModal] = useState({ isOpen: false, sale: null });

  const formatCurrency = (val) =>
    `₹${Number(val || 0).toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;

  const getStaffPartnersFromSale = (sale) => {
    const comms = Array.isArray(sale?.sales_partner_commissions)
      ? sale.sales_partner_commissions
      : [];
    return comms.filter((c) => (c.partner_type || 'staff') === 'staff');
  };

  const getSaleStaffCommissionTotal = (sale) => {
    return getStaffPartnersFromSale(sale).reduce(
      (sum, c) => sum + Number(c.commission_amount ?? c.product_commission_amount ?? 0),
      0
    );
  };

  const getSaleTotalDiscount = (sale) => {
    const itemDisc = Array.isArray(sale?.items)
      ? sale.items.reduce((sum, it) => sum + Number(it.discount || 0), 0)
      : 0;
    return itemDisc + Number(sale?.discount_amount || 0);
  };

  // Load filter options
  useEffect(() => {
    let active = true;
    retailReportService
      .getFilterOptions(role)
      .then((res) => {
        if (!active || !res?.success) return;
        setFilterOptions({
          clinics: res.clinics || [],
          staff: res.staff || [],
          products: res.products || [],
          customers: res.customers || [],
        });
      })
      .catch((err) => {
        console.error('Failed to load retail report filter options:', err);
      });
    return () => {
      active = false;
    };
  }, [role]);

  // Fetch report data
  const fetchReport = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = {
        page,
        per_page: perPage,
        search: search.trim() || undefined,
        clinic_id: selectedClinicId || undefined,
        preset: datePreset,
        from_date: fromDate || undefined,
        to_date: toDate || undefined,
        product_id: selectedProductId || undefined,
        staff_id: selectedStaffId || undefined,
        payment_status: selectedPaymentStatus !== 'all' ? selectedPaymentStatus : undefined,
        payment_mode: selectedPaymentMode !== 'all' ? selectedPaymentMode : undefined,
      };

      const res = await retailReportService.getRetailReport(params, role);
      if (res?.report) {
        setReportData(res.report.data || []);
        setPagination({
          current_page: res.report.current_page || 1,
          last_page: res.report.last_page || 1,
          total: res.report.total || 0,
          per_page: res.report.per_page || 20,
        });
      }
      if (res?.summary) {
        setSummary(res.summary);
      }
    } catch (err) {
      console.error('Failed to load retail reports:', err);
      toast.error(err.response?.data?.message || 'Failed to load retail product report.');
    } finally {
      setIsLoading(false);
    }
  }, [
    page,
    perPage,
    search,
    selectedClinicId,
    datePreset,
    fromDate,
    toDate,
    selectedProductId,
    selectedStaffId,
    selectedPaymentStatus,
    selectedPaymentMode,
    role,
    toast,
  ]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  const handlePresetChange = (preset) => {
    setDatePreset(preset);
    setPage(1);

    const now = new Date();
    const fmt = (d) => d.toISOString().split('T')[0];

    if (preset === 'today') {
      const today = fmt(now);
      setFromDate(today);
      setToDate(today);
    } else if (preset === 'yesterday') {
      const y = new Date(now);
      y.setDate(y.getDate() - 1);
      const yd = fmt(y);
      setFromDate(yd);
      setToDate(yd);
    } else if (preset === 'last_7_days') {
      const past = new Date(now);
      past.setDate(past.getDate() - 6);
      setFromDate(fmt(past));
      setToDate(fmt(now));
    } else if (preset === 'this_week') {
      const first = new Date(now);
      first.setDate(now.getDate() - now.getDay());
      setFromDate(fmt(first));
      setToDate(fmt(now));
    } else if (preset === 'this_month') {
      const first = new Date(now.getFullYear(), now.getMonth(), 1);
      setFromDate(fmt(first));
      setToDate(fmt(now));
    } else if (preset === 'last_30_days') {
      const past = new Date(now);
      past.setDate(past.getDate() - 29);
      setFromDate(fmt(past));
      setToDate(fmt(now));
    } else if (preset === 'all_time') {
      setFromDate('');
      setToDate('');
    }
  };

  const handleResetFilters = () => {
    setSearch('');
    setSelectedClinicId('');
    setDatePreset('all_time');
    setFromDate('');
    setToDate('');
    setSelectedProductId('');
    setSelectedStaffId('');
    setSelectedPaymentStatus('all');
    setSelectedPaymentMode('all');
    setPage(1);
  };

  const handleExportCSV = () => {
    if (!reportData.length) {
      toast.info('No data available to export.');
      return;
    }

    const headers = [
      'Receipt #',
      'Sale Date',
      'Clinic Branch',
      'Patient',
      'Mobile',
      'Products',
      'Units Sold',
      'Discount (INR)',
      'Net Bill (INR)',
      'Paid Amount (INR)',
      'Due Balance (INR)',
      'Payment Mode',
      'Payment Status',
      'Staff Commission (INR)',
    ];

    const rows = reportData.map((s) => {
      const units = Array.isArray(s.items)
        ? s.items.reduce((sum, it) => sum + Number(it.quantity || 0), 0)
        : 0;
      const productsList = Array.isArray(s.items)
        ? s.items.map((it) => `${it.product_name} (${it.quantity})`).join(' | ')
        : '';
      const totalAmt = Number(s.total_amount || 0);
      const paidAmt = Number(s.paid_amount || 0);
      const dueAmt = Math.max(0, totalAmt - paidAmt);

      return [
        s.receipt_number || s.sale_number || '',
        s.sale_date ? String(s.sale_date).slice(0, 10) : '',
        s.clinic?.name || 'Main Clinic',
        s.customer?.name || 'Patient',
        s.customer?.mobile || '',
        productsList,
        units,
        getSaleTotalDiscount(s).toFixed(2),
        totalAmt.toFixed(2),
        paidAmt.toFixed(2),
        dueAmt.toFixed(2),
        s.payment_mode || '',
        s.payment_status || '',
        getSaleStaffCommissionTotal(s).toFixed(2),
      ];
    });

    const csvContent =
      'data:text/csv;charset=utf-8,' +
      [headers, ...rows]
        .map((r) => r.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(','))
        .join('\n');

    const link = document.createElement('a');
    link.setAttribute('href', encodeURI(csvContent));
    link.setAttribute('download', `retail_product_report_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success('Retail Product Report exported to CSV.');
  };

  const hasFilters = Boolean(
    search ||
      selectedClinicId ||
      datePreset !== 'all_time' ||
      fromDate ||
      toDate ||
      selectedProductId ||
      selectedStaffId ||
      selectedPaymentStatus !== 'all' ||
      selectedPaymentMode !== 'all'
  );

  const showClinicCol = isSuperAdmin || (filterOptions.clinics && filterOptions.clinics.length > 1);

  return (
    <div className="space-y-6 pb-12">
      {/* ======================================================== */}
      {/* 1. EXECUTIVE HEADER CARD                                 */}
      {/* ======================================================== */}
      <div className="bg-white rounded-3xl p-6 shadow-xs border border-slate-200/80 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <div className="inline-flex items-center space-x-1.5 text-xs font-bold text-purple-700 bg-purple-50 border border-purple-200 px-3 py-1 rounded-full">
              <ShoppingBag className="w-3.5 h-3.5 text-purple-600" />
              <span>Retail Revenue &amp; Product Billing Analytics</span>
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
            Retail Product Reports
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Comprehensive retail product billing analytics, GST &amp; discount breakdown, collections, due balances, and staff commissions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start lg:self-auto">
          <button
            type="button"
            onClick={handleExportCSV}
            disabled={!reportData.length}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition-all shadow-sm cursor-pointer disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5 text-emerald-400" />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            onClick={fetchReport}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-purple-600' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* ======================================================== */}
      {/* 2. FINANCIAL & OPERATIONAL KPI CARDS                     */}
      {/* ======================================================== */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* KPI 1: Total Retail Bills & Units */}
        <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs relative overflow-hidden">
          <div className="flex items-center justify-between pb-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Total Retail Bills
            </span>
            <div className="w-9 h-9 rounded-2xl bg-purple-50 border border-purple-200/60 flex items-center justify-center text-purple-600">
              <ShoppingBag className="w-4 h-4" />
            </div>
          </div>
          <p className="text-xl sm:text-2xl font-black text-slate-900 font-mono tracking-tight mt-1 tabular-numbers break-words">
            {summary.total_bills || 0}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            <span className="text-indigo-700 font-bold">{summary.total_units_sold || 0} units</span> sold across retail bills
          </p>
        </div>

        {/* KPI 2: Total Retail Billed Value */}
        <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs relative overflow-hidden">
          <div className="flex items-center justify-between pb-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Total Billed Value
            </span>
            <div className="w-9 h-9 rounded-2xl bg-blue-50 border border-blue-200/60 flex items-center justify-center text-blue-600">
              <IndianRupee className="w-4 h-4" />
            </div>
          </div>
          <p className="text-base sm:text-lg xl:text-xl font-black text-slate-900 font-mono tracking-tight mt-1 tabular-numbers break-words leading-snug">
            {formatCurrency(summary.total_bill_amount)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {Number(summary.total_discount || 0) > 0
              ? `Discounts given: ${formatCurrency(summary.total_discount)}`
              : 'Net retail billed revenue'}
          </p>
        </div>

        {/* KPI 3: Collections Received & Due Balance */}
        <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs relative overflow-hidden">
          <div className="flex items-center justify-between pb-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Collections Received
            </span>
            <div className="w-9 h-9 rounded-2xl bg-emerald-50 border border-emerald-200/60 flex items-center justify-center text-emerald-600">
              <Receipt className="w-4 h-4" />
            </div>
          </div>
          <p className="text-base sm:text-lg xl:text-xl font-black text-emerald-700 font-mono tracking-tight mt-1 tabular-numbers break-words leading-snug">
            {formatCurrency(summary.total_collected)}
          </p>
          <p className="text-[11px] mt-1">
            {Number(summary.total_due_balance || 0) > 0 ? (
              <span className="text-rose-600 font-semibold flex items-center gap-1">
                <AlertCircle className="w-3 h-3" />
                Due Balance: {formatCurrency(summary.total_due_balance)}
              </span>
            ) : (
              <span className="text-slate-500">All filtered bills settled in full</span>
            )}
          </p>
        </div>

        {/* KPI 4: Staff Product Commissions */}
        <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs relative overflow-hidden">
          <div className="flex items-center justify-between pb-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Staff Product Commissions
            </span>
            <div className="w-9 h-9 rounded-2xl bg-amber-50 border border-amber-200/60 flex items-center justify-center text-amber-600">
              <Wallet className="w-4 h-4" />
            </div>
          </div>
          <p className="text-base sm:text-lg xl:text-xl font-black text-amber-700 font-mono tracking-tight mt-1 tabular-numbers break-words leading-snug">
            {formatCurrency(summary.total_staff_commission)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            Assigned staff commission on paid retail bills
          </p>
        </div>
      </div>

      {/* ======================================================== */}
      {/* 3. FILTER & SEARCH CONTROL CONSOLE                       */}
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
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          {/* Search */}
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search receipt #, patient, product..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-purple-500/20 focus:bg-white transition-all text-slate-800"
            />
          </div>

          {/* Clinic Branch Filter (SuperAdmin or Multi-Clinic) */}
          {showClinicCol && (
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

          {/* Retail Product Filter */}
          <div>
            <select
              value={selectedProductId}
              onChange={(e) => {
                setSelectedProductId(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-purple-500/20 text-slate-700 font-medium"
            >
              <option value="">All Retail Products</option>
              {(filterOptions.products || []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.product_name}
                </option>
              ))}
            </select>
          </div>

          {/* Staff Filter */}
          <div>
            <select
              value={selectedStaffId}
              onChange={(e) => {
                setSelectedStaffId(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-purple-500/20 text-slate-700 font-medium"
            >
              <option value="">All Staff Members</option>
              {(filterOptions.staff || []).map((st) => (
                <option key={st.id} value={st.id}>
                  {st.name} ({st.staff_code})
                </option>
              ))}
            </select>
          </div>

          {/* Payment Status */}
          <div>
            <select
              value={selectedPaymentStatus}
              onChange={(e) => {
                setSelectedPaymentStatus(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-purple-500/20 text-slate-700 font-medium"
            >
              <option value="all">All Payment Statuses</option>
              <option value="paid">Paid in Full</option>
              <option value="partial">Partial Payment</option>
              <option value="pending">Pending / Unpaid</option>
            </select>
          </div>

          {/* Payment Mode */}
          <div className="flex items-center gap-2">
            <select
              value={selectedPaymentMode}
              onChange={(e) => {
                setSelectedPaymentMode(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-purple-500/20 text-slate-700 font-medium"
            >
              <option value="all">All Payment Modes</option>
              <option value="cash">Cash</option>
              <option value="upi">UPI</option>
              <option value="card">Card</option>
              <option value="bank">Bank</option>
              <option value="bank_transfer">Bank Transfer</option>
              <option value="finance">Finance (All)</option>
              <option value="Finance - Option-1">Finance - Option-1</option>
              <option value="Finance - Option-2">Finance - Option-2</option>
            </select>

            {hasFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                title="Reset all filters"
                className="p-2 text-rose-600 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-xl transition-colors cursor-pointer shrink-0"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Custom Date Range Pickers */}
        {datePreset === 'custom' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100 max-w-md">
            <div>
              <label className="text-[10px] font-bold uppercase text-slate-400 block mb-1">From Date</label>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => {
                  setFromDate(e.target.value);
                  setPage(1);
                }}
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold uppercase text-slate-400 block mb-1">To Date</label>
              <input
                type="date"
                value={toDate}
                onChange={(e) => {
                  setToDate(e.target.value);
                  setPage(1);
                }}
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
              />
            </div>
          </div>
        )}
      </div>

      {/* ======================================================== */}
      {/* 4. REPORT DATA TABLE                                     */}
      {/* ======================================================== */}
      <div className="relative bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
        <TableFetchOverlay
          isLoading={isLoading && reportData.length > 0}
          message="Fetching retail product report..."
          accent="purple"
        />
        {isLoading && reportData.length === 0 ? (
          <TableLoader message="Fetching retail product report..." rows={5} accent="purple" />
        ) : reportData.length === 0 ? (
          <div className="py-16 flex flex-col items-center justify-center text-slate-400 gap-2">
            <ShoppingBag className="w-10 h-10 text-slate-300 stroke-[1.5]" />
            <p className="text-sm font-bold text-slate-700">No retail bills match these filters</p>
            <p className="text-xs text-slate-400">
              {hasFilters ? 'Try modifying or resetting your search filters.' : 'No retail product sales recorded yet.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs min-w-[980px]">
              <thead>
                <tr className="bg-slate-50/90 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="py-3.5 px-4">Receipt # &amp; Date</th>
                  {showClinicCol && <th className="py-3.5 px-4">Clinic Branch</th>}
                  <th className="py-3.5 px-4">Patient</th>
                  <th className="py-3.5 px-4">Products Sold</th>
                  <th className="py-3.5 px-4 text-right">Billed &amp; Disc (₹)</th>
                  <th className="py-3.5 px-4 text-right">Paid / Due (₹)</th>
                  <th className="py-3.5 px-4 text-center">Payment Status</th>
                  <th className="py-3.5 px-4 text-right">Staff Commission</th>
                  <th className="py-3.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {reportData.map((sale) => {
                  const totalAmt = Number(sale.total_amount || 0);
                  const paidAmt = Number(sale.paid_amount || 0);
                  const dueAmt = Math.max(0, totalAmt - paidAmt);
                  const discAmt = getSaleTotalDiscount(sale);
                  const staffPartners = getStaffPartnersFromSale(sale);
                  const staffCommTotal = getSaleStaffCommissionTotal(sale);

                  return (
                    <tr key={sale.id} className="hover:bg-slate-50/70 transition-colors">
                      {/* Receipt & Date */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className="font-mono font-bold text-slate-900 block">
                          {sale.receipt_number || sale.sale_number}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          {sale.sale_date
                            ? new Date(sale.sale_date).toLocaleDateString('en-GB', {
                                day: '2-digit',
                                month: 'short',
                                year: 'numeric',
                              })
                            : '—'}
                        </span>
                      </td>

                      {/* Clinic */}
                      {showClinicCol && (
                        <td className="py-3.5 px-4">
                          {sale.clinic ? (
                            <div>
                              <span className="font-semibold text-slate-800 block">{sale.clinic.name}</span>
                              <span className="text-[10px] text-slate-400">
                                {sale.clinic.branch_name || sale.clinic.clinic_code}
                              </span>
                            </div>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                      )}

                      {/* Patient */}
                      <td className="py-3.5 px-4">
                        <p className="font-bold text-slate-900">{sale.customer?.name || 'Patient'}</p>
                        <p className="text-[10px] text-slate-400 font-mono">{sale.customer?.mobile || '—'}</p>
                      </td>

                      {/* Products Sold */}
                      <td className="py-3.5 px-4 max-w-[260px]">
                        <div className="space-y-1">
                          {(sale.items || []).slice(0, 3).map((it) => (
                            <div key={it.id} className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-semibold text-slate-800">{it.product_name}</span>
                              <span className="px-1.5 py-0.2 rounded bg-slate-100 text-slate-600 font-mono text-[10px]">
                                ×{it.quantity}
                              </span>
                              {(it.gst_percentage ?? it.product?.gst_percentage) != null && (
                                <span className="px-1.5 py-0.2 rounded bg-blue-50 text-blue-700 border border-blue-200/70 font-mono text-[9px] font-bold">
                                  GST {Number(it.gst_percentage ?? it.product?.gst_percentage)}%
                                </span>
                              )}
                            </div>
                          ))}
                          {(sale.items || []).length > 3 && (
                            <span className="text-[10px] text-purple-600 font-semibold">
                              +{sale.items.length - 3} more items
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Billed & Disc */}
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <p className="font-mono font-bold text-slate-900">{formatCurrency(totalAmt)}</p>
                        {discAmt > 0 && (
                          <span className="text-[10px] font-mono text-rose-600">
                            Disc: -{formatCurrency(discAmt)}
                          </span>
                        )}
                      </td>

                      {/* Paid / Due */}
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <p className="font-mono font-bold text-emerald-700">{formatCurrency(paidAmt)}</p>
                        {dueAmt > 0.01 ? (
                          <span className="text-[10px] font-mono text-rose-600 font-semibold">
                            Due: {formatCurrency(dueAmt)}
                          </span>
                        ) : (
                          <span className="text-[10px] text-slate-400">Settled</span>
                        )}
                      </td>

                      {/* Payment Status */}
                      <td className="py-3.5 px-4 text-center whitespace-nowrap">
                        <span
                          className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                            sale.payment_status === 'paid'
                              ? 'bg-teal-50 text-teal-700 border border-teal-200'
                              : sale.payment_status === 'partial'
                                ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                : 'bg-rose-50 text-rose-700 border border-rose-200'
                          }`}
                        >
                          {sale.payment_status || 'paid'}
                        </span>
                        <div className="text-[10px] text-slate-400 uppercase font-mono mt-0.5">
                          {sale.payment_mode || 'cash'}
                        </div>
                      </td>

                      {/* Staff Commission */}
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        {staffPartners.length > 0 ? (
                          <div>
                            <p className="font-mono font-bold text-slate-900">
                              {formatCurrency(staffCommTotal)}
                            </p>
                            <p className="text-[10px] text-slate-500 truncate max-w-[150px] ml-auto">
                              {staffPartners.map((c) => `${c.name} (${c.product_percentage ?? 0}%)`).join(', ')}
                            </p>
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-400">—</span>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedSale(sale);
                              setIsDetailModalOpen(true);
                            }}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-purple-600 hover:bg-purple-50 transition-colors cursor-pointer"
                            title="View Bill Details"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          {paidAmt > 0 && (
                            <button
                              type="button"
                              onClick={() => setReceiptModal({ isOpen: true, sale })}
                              className="p-1.5 rounded-lg text-indigo-600 hover:text-indigo-800 hover:bg-indigo-50 transition-colors cursor-pointer"
                              title="View / Print Receipt"
                            >
                              <Printer className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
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
      {/* 5. DRILL-DOWN RETAIL BILL DETAIL MODAL                   */}
      {/* ======================================================== */}
      {isDetailModalOpen && selectedSale && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/70 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-2xl overflow-hidden border border-slate-200 max-h-[92vh] flex flex-col">
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-purple-500/20 text-purple-400 flex items-center justify-center border border-purple-500/30">
                  <FileText className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-sm tracking-wide">
                    Retail Bill Details • {selectedSale.receipt_number || selectedSale.sale_number}
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Sale Date:{' '}
                    {selectedSale.sale_date
                      ? new Date(selectedSale.sale_date).toLocaleDateString('en-GB', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                        })
                      : '—'}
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

            <div className="p-6 overflow-y-auto space-y-5 text-xs">
              {/* Patient & Clinic Overview */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-1">
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Patient</span>
                  <p className="font-bold text-slate-900 text-sm">{selectedSale.customer?.name || 'Patient'}</p>
                  <p className="text-slate-600 font-mono">{selectedSale.customer?.mobile || '—'}</p>
                </div>
                <div className="p-3.5 rounded-2xl bg-purple-50/50 border border-purple-200/80 space-y-1">
                  <span className="text-[10px] font-bold uppercase text-purple-600 block">Clinic &amp; Billed By</span>
                  <p className="font-bold text-slate-900 text-sm">{selectedSale.clinic?.name || 'Clinic'}</p>
                  <p className="text-slate-600">Billed by: {selectedSale.admin?.name || 'Admin'}</p>
                </div>
              </div>

              {/* Line Items Breakdown */}
              <div className="rounded-2xl border border-slate-200 overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center gap-1.5 font-bold text-slate-700 text-[11px] uppercase tracking-wider">
                  <Package className="w-3.5 h-3.5 text-purple-600" />
                  <span>Retail Products ({(selectedSale.items || []).length})</span>
                </div>
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50/60 border-b border-slate-200 text-[10px] uppercase text-slate-500">
                    <tr>
                      <th className="py-2 px-3">Product</th>
                      <th className="py-2 px-3 text-center">Qty</th>
                      <th className="py-2 px-3 text-right">Price</th>
                      <th className="py-2 px-3 text-center">GST (%)</th>
                      <th className="py-2 px-3 text-right">Discount</th>
                      <th className="py-2 px-3 text-right">Line Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(selectedSale.items || []).map((it) => {
                      const gstVal = it.gst_percentage ?? it.product?.gst_percentage;
                      return (
                        <tr key={it.id}>
                          <td className="py-2.5 px-3 font-semibold text-slate-900">{it.product_name}</td>
                          <td className="py-2.5 px-3 text-center font-mono">
                            {it.quantity} {it.business_unit || ''}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono">{formatCurrency(it.unit_price)}</td>
                          <td className="py-2.5 px-3 text-center font-mono">
                            {gstVal != null ? `${Number(gstVal)}%` : '—'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-rose-600">
                            {Number(it.discount || 0) > 0 ? `-${formatCurrency(it.discount)}` : '—'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900">
                            {formatCurrency(it.total_price)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Staff Commissions Breakdown */}
              {getStaffPartnersFromSale(selectedSale).length > 0 && (
                <div className="p-3.5 rounded-2xl bg-amber-50/60 border border-amber-200/80 space-y-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase text-amber-800">
                    <Users className="w-3.5 h-3.5" />
                    <span>Staff Product Commissions</span>
                  </div>
                  <div className="space-y-1">
                    {getStaffPartnersFromSale(selectedSale).map((sp, i) => (
                      <div key={i} className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-800">
                          {sp.name} {sp.code ? `(${sp.code})` : ''} — {sp.product_percentage ?? 0}%
                        </span>
                        <span className="font-mono font-bold text-emerald-700">
                          {formatCurrency(sp.commission_amount ?? sp.product_commission_amount ?? 0)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Totals Box */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
                <div className="flex justify-between text-slate-600">
                  <span>Net Bill Total</span>
                  <span className="font-mono font-bold text-slate-900">{formatCurrency(selectedSale.total_amount)}</span>
                </div>
                <div className="flex justify-between text-emerald-700 font-bold">
                  <span>Amount Collected</span>
                  <span className="font-mono">{formatCurrency(selectedSale.paid_amount)}</span>
                </div>
                {Math.max(0, Number(selectedSale.total_amount || 0) - Number(selectedSale.paid_amount || 0)) > 0.01 && (
                  <div className="flex justify-between text-rose-700 font-bold">
                    <span>Remaining Due Balance</span>
                    <span className="font-mono">
                      {formatCurrency(Math.max(0, Number(selectedSale.total_amount || 0) - Number(selectedSale.paid_amount || 0)))}
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Printable Receipt Modal */}
      <ProductSaleReceiptModal
        isOpen={receiptModal.isOpen}
        onClose={() => setReceiptModal({ isOpen: false, sale: null })}
        sale={receiptModal.sale}
      />
    </div>
  );
}
