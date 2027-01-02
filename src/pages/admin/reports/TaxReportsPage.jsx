import React, { useState, useEffect, useCallback } from 'react';
import {
  Percent,
  Calendar,
  Search,
  RefreshCw,
  Download,
  RotateCcw,
  IndianRupee,
  ShoppingBag,
  Package,
  Building2,
  Eye,
  X,
  ChevronLeft,
  ChevronRight,
  Receipt,
  Layers,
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
  { id: 'this_month', label: 'This Month' },
  { id: 'today', label: 'Today' },
  { id: 'this_week', label: 'This Week' },
  { id: 'last_month', label: 'Last Month' },
  { id: 'all_time', label: 'All Time' },
  { id: 'custom', label: 'Custom Date' },
];

const SOURCE_TYPES = [
  { id: 'all', label: 'All (Package + Open Booking + Counselling + Retail)' },
  { id: 'package', label: 'Package' },
  { id: 'open_booking', label: 'Open Booking' },
  { id: 'counselling', label: 'Counselling' },
  { id: 'retail', label: 'Retail' },
];

export default function TaxReportsPage({ role = 'admin' }) {
  const toast = useToast();
  const { user } = useAdminAuth();
  const isSuperAdmin = role === 'superadmin';

  const [reportData, setReportData] = useState([]);
  const [gstSlabs, setGstSlabs] = useState([]);
  const [availableRates, setAvailableRates] = useState([]);
  const [clinics, setClinics] = useState([]);
  const [summary, setSummary] = useState({
    total_invoices: 0,
    taxable_invoices: 0,
    zero_tax_invoices: 0,
    total_taxable_amount: 0,
    total_gst_amount: 0,
    total_cgst_amount: 0,
    total_sgst_amount: 0,
    total_gross_amount: 0,
    total_discount_amount: 0,
    package_taxable: 0,
    package_gst: 0,
    counselling_taxable: 0,
    counselling_gst: 0,
    open_booking_bills: 0,
    open_booking_taxable: 0,
    open_booking_gst: 0,
    retail_taxable: 0,
    retail_gst: 0,
  });
  const [pagination, setPagination] = useState({
    current_page: 1,
    last_page: 1,
    total: 0,
    per_page: 20,
  });
  const [isLoading, setIsLoading] = useState(true);

  // Filters
  const [datePreset, setDatePreset] = useState('this_month');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [saleType, setSaleType] = useState('all');
  const [gstRateFilter, setGstRateFilter] = useState('all');
  const [selectedClinicId, setSelectedClinicId] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(20);

  const [detailRow, setDetailRow] = useState(null);

  const fetchTaxReport = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = {
        preset: datePreset,
        sale_type: saleType,
        gst_rate: gstRateFilter,
        page,
        per_page: perPage,
      };
      if (selectedClinicId) params.clinic_id = selectedClinicId;
      if (search.trim()) params.search = search.trim();
      if (datePreset === 'custom') {
        if (fromDate) params.from_date = fromDate;
        if (toDate) params.to_date = toDate;
      }

      const res = await salesTaxReportService.getTaxReport(params, role);
      if (res?.success) {
        setReportData(res.report?.data || []);
        setPagination({
          current_page: res.report?.current_page || 1,
          last_page: res.report?.last_page || 1,
          total: res.report?.total || 0,
          per_page: res.report?.per_page || perPage,
        });
        if (res.summary) setSummary(res.summary);
        setGstSlabs(Array.isArray(res.gst_slabs) ? res.gst_slabs : []);
        setAvailableRates(Array.isArray(res.available_gst_rates) ? res.available_gst_rates : []);
        if (Array.isArray(res.clinics)) setClinics(res.clinics);
      }
    } catch (err) {
      console.error('Failed to load tax report:', err);
      toast.error(err.response?.data?.message || 'Failed to load GST / tax report.');
    } finally {
      setIsLoading(false);
    }
  }, [datePreset, fromDate, toDate, saleType, gstRateFilter, selectedClinicId, search, page, perPage, role, toast]);

  useEffect(() => {
    fetchTaxReport();
  }, [fetchTaxReport]);

  const handleResetFilters = () => {
    setDatePreset('this_month');
    setFromDate('');
    setToDate('');
    setSaleType('all');
    setGstRateFilter('all');
    setSelectedClinicId('');
    setSearch('');
    setPage(1);
  };

  const handleExportCSV = () => {
    if (!reportData.length) {
      toast.info('No tax records on this page to export.');
      return;
    }

    const headers = [
      'Invoice Date',
      'Invoice #',
      'Source Type',
      'Clinic',
      'Patient',
      'Mobile',
      'Taxable Value (INR)',
      'GST Rate (%)',
      'CGST (INR)',
      'SGST (INR)',
      'Total GST (INR)',
      'Gross Total (INR)',
    ];

    const rows = reportData.map((r) => [
      r.sale_date || '',
      r.invoice_number || '',
      r.sale_type_label || r.sale_type || '',
      r.clinic_name || '',
      r.customer_name || '',
      r.customer_mobile || '',
      Number(r.subtotal || 0).toFixed(2),
      Number(r.gst_percentage || 0).toFixed(2),
      Number(r.cgst_amount || 0).toFixed(2),
      Number(r.sgst_amount || 0).toFixed(2),
      Number(r.gst_amount || 0).toFixed(2),
      Number(r.total_amount || 0).toFixed(2),
    ]);

    const csvContent =
      'data:text/csv;charset=utf-8,' +
      [headers, ...rows]
        .map((row) => row.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(','))
        .join('\n');

    const link = document.createElement('a');
    link.setAttribute('href', encodeURI(csvContent));
    link.setAttribute('download', `gst_tax_report_${datePreset}_${saleType}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success('GST & Tax Report exported to CSV.');
  };

  const showClinicCol = isSuperAdmin || clinics.length > 1;

  return (
    <div className="space-y-6 pb-12">
      {/* 1. EXECUTIVE HEADER */}
      <div className="bg-white rounded-3xl p-6 shadow-xs border border-slate-200/80 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <div className="inline-flex items-center space-x-1.5 text-xs font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-3 py-1 rounded-full">
              <Percent className="w-3.5 h-3.5 text-indigo-600" />
              <span>GST &amp; Tax Compliance Ledger</span>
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
            Tax Report (GST)
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Taxable value, CGST / SGST breakup, GST slab summary, and invoice-level tax register across Packages, Open Bookings, Counselling &amp; Retail Products.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start lg:self-auto">
          <button
            type="button"
            onClick={handleExportCSV}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 transition-colors cursor-pointer shadow-xs"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={fetchTaxReport}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold bg-slate-900 text-white hover:bg-slate-800 transition-colors cursor-pointer shadow-xs disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* 2. TAX KPI CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Taxable Value</span>
            <div className="w-8 h-8 rounded-xl bg-slate-100 flex items-center justify-center text-slate-700">
              <IndianRupee className="w-4 h-4" />
            </div>
          </div>
          <p className={`${getAmountFontClass(summary.total_taxable_amount)} font-black text-slate-900 font-display break-words`}>
            {formatCurrency(summary.total_taxable_amount)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">{summary.total_invoices} total invoices</p>
        </div>

        <div className="bg-gradient-to-br from-indigo-600 to-purple-700 text-white rounded-3xl p-5 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-100">Total GST</span>
            <div className="w-8 h-8 rounded-xl bg-white/15 flex items-center justify-center text-white">
              <Percent className="w-4 h-4" />
            </div>
          </div>
          <p className={`${getAmountFontClass(summary.total_gst_amount)} font-black font-display break-words`}>
            {formatCurrency(summary.total_gst_amount)}
          </p>
          <p className="text-[11px] text-indigo-100 mt-1">
            CGST {formatCurrency(summary.total_cgst_amount)} • SGST {formatCurrency(summary.total_sgst_amount)}
          </p>
        </div>

        <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Package GST</span>
            <div className="w-8 h-8 rounded-xl bg-purple-50 flex items-center justify-center text-purple-600">
              <Package className="w-4 h-4" />
            </div>
          </div>
          <p className={`${getAmountFontClass(summary.package_gst)} font-black text-purple-700 font-display break-words`}>
            {formatCurrency(summary.package_gst)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            Taxable: {formatCurrency(summary.package_taxable)}
            {Number(summary.open_booking_gst) > 0 ? ` • Open Booking GST: ${formatCurrency(summary.open_booking_gst)}` : ''}
            {Number(summary.counselling_gst) > 0 ? ` • Counselling GST: ${formatCurrency(summary.counselling_gst)}` : ''}
          </p>
        </div>

        <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Retail GST</span>
            <div className="w-8 h-8 rounded-xl bg-amber-50 flex items-center justify-center text-amber-600">
              <ShoppingBag className="w-4 h-4" />
            </div>
          </div>
          <p className={`${getAmountFontClass(summary.retail_gst)} font-black text-amber-700 font-display break-words`}>
            {formatCurrency(summary.retail_gst)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            Taxable: {formatCurrency(summary.retail_taxable)}
          </p>
        </div>

        <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Gross Invoice Total</span>
            <div className="w-8 h-8 rounded-xl bg-emerald-50 flex items-center justify-center text-emerald-600">
              <Receipt className="w-4 h-4" />
            </div>
          </div>
          <p className={`${getAmountFontClass(summary.total_gross_amount)} font-black text-emerald-700 font-display break-words`}>
            {formatCurrency(summary.total_gross_amount)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            Taxable ({summary.taxable_invoices}) • 0% ({summary.zero_tax_invoices})
          </p>
        </div>
      </div>

      {/* 3. GST SLAB BREAKDOWN */}
      {gstSlabs.length > 0 && (
        <div className="bg-white rounded-3xl p-5 sm:p-6 border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-indigo-600" />
              <h2 className="text-sm font-black text-slate-900 uppercase tracking-wider">
                GST Slab-Wise Summary
              </h2>
            </div>
            <span className="text-[11px] font-semibold text-slate-500">CGST (50%) + SGST (50%)</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-y border-slate-200/80 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 px-3">GST Slab</th>
                  <th className="py-2.5 px-3 text-center">Invoices</th>
                  <th className="py-2.5 px-3 text-right">Taxable Value</th>
                  <th className="py-2.5 px-3 text-right">CGST</th>
                  <th className="py-2.5 px-3 text-right">SGST</th>
                  <th className="py-2.5 px-3 text-right">Total GST</th>
                  <th className="py-2.5 px-3 text-right">Gross Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {gstSlabs.map((slab) => (
                  <tr key={slab.gst_rate} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-3 font-bold text-indigo-700">{slab.label}</td>
                    <td className="py-2.5 px-3 text-center font-semibold text-slate-700">{slab.invoice_count}</td>
                    <td className="py-2.5 px-3 text-right font-mono text-slate-800">{formatCurrency(slab.taxable_amount)}</td>
                    <td className="py-2.5 px-3 text-right font-mono text-slate-700">{formatCurrency(slab.cgst_amount)}</td>
                    <td className="py-2.5 px-3 text-right font-mono text-slate-700">{formatCurrency(slab.sgst_amount)}</td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold text-indigo-700">{formatCurrency(slab.gst_amount)}</td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900">{formatCurrency(slab.gross_amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 4. FILTER CONSOLE */}
      <div className="bg-white rounded-3xl p-5 sm:p-6 border border-slate-200/80 shadow-xs space-y-4">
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
              placeholder="Search invoice #, patient name, mobile, item..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20 focus:bg-white text-slate-800"
            />
          </div>

          <select
            value={saleType}
            onChange={(e) => {
              setSaleType(e.target.value);
              setPage(1);
            }}
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20 text-slate-700 font-medium cursor-pointer"
          >
            {SOURCE_TYPES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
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
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20 text-slate-700 font-medium cursor-pointer"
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
            value={gstRateFilter}
            onChange={(e) => {
              setGstRateFilter(e.target.value);
              setPage(1);
            }}
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20 text-slate-700 font-medium cursor-pointer"
          >
            <option value="all">All GST Rates</option>
            {availableRates.map((rate) => (
              <option key={rate} value={rate}>
                {rate}% GST
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleResetFilters}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {/* 5. TAX LEDGER TABLE */}
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden relative">
        {isLoading && reportData.length > 0 && <TableFetchOverlay />}

        {isLoading && reportData.length === 0 ? (
          <TableLoader />
        ) : reportData.length === 0 ? (
          <div className="p-12 text-center">
            <Percent className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <h3 className="text-sm font-bold text-slate-800">No Tax Records Found</h3>
            <p className="text-xs text-slate-500 mt-1">
              No taxable or exempt invoices matched your selected filters.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/90 border-b border-slate-200/80 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="py-3.5 px-4">Date &amp; Invoice #</th>
                  <th className="py-3.5 px-3">Source</th>
                  {showClinicCol && <th className="py-3.5 px-3">Clinic</th>}
                  <th className="py-3.5 px-3">Patient</th>
                  <th className="py-3.5 px-3 text-right">Taxable Value</th>
                  <th className="py-3.5 px-3 text-center">GST %</th>
                  <th className="py-3.5 px-3 text-right">CGST</th>
                  <th className="py-3.5 px-3 text-right">SGST</th>
                  <th className="py-3.5 px-3 text-right">Total GST</th>
                  <th className="py-3.5 px-3 text-right">Gross Total</th>
                  <th className="py-3.5 px-3 text-center">Items</th>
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
                    <td className="py-3 px-3 text-right font-mono text-slate-800 whitespace-nowrap">
                      {formatCurrency(row.subtotal)}
                    </td>
                    <td className="py-3 px-3 text-center whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded-lg bg-indigo-50 text-indigo-700 font-bold text-[11px]">
                        {Number(row.gst_percentage || 0)}%
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-slate-700 whitespace-nowrap">
                      {formatCurrency(row.cgst_amount)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-slate-700 whitespace-nowrap">
                      {formatCurrency(row.sgst_amount)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-bold text-indigo-700 whitespace-nowrap">
                      {formatCurrency(row.gst_amount)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                      {formatCurrency(row.total_amount)}
                    </td>
                    <td className="py-3 px-3 text-center">
                      <button
                        type="button"
                        onClick={() => setDetailRow(row)}
                        className="p-1.5 rounded-lg bg-slate-100 hover:bg-indigo-100 text-slate-600 hover:text-indigo-700 transition-colors cursor-pointer"
                        title="View Tax Breakdown"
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

        {pagination.total > 0 && (
          <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div className="text-slate-600 font-medium">
              Showing page <span className="font-bold text-slate-900">{pagination.current_page}</span> of{' '}
              <span className="font-bold text-slate-900">{pagination.last_page}</span> ({pagination.total} invoices)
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

      {/* TAX ITEM BREAKDOWN MODAL */}
      {detailRow && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-2xl w-full shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <div>
                <h3 className="text-base font-black text-slate-900">
                  {detailRow.invoice_number} — GST Breakdown
                </h3>
                <p className="text-xs text-slate-500">
                  {detailRow.customer_name} • {detailRow.sale_date} • {detailRow.sale_type_label}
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
                      <th className="py-2.5 px-3 text-right">Gross</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(detailRow.line_items || []).map((li, idx) => (
                      <tr key={idx}>
                        <td className="py-2.5 px-3 font-semibold text-slate-800">{li.name}</td>
                        <td className="py-2.5 px-3 text-center">{li.qty}</td>
                        <td className="py-2.5 px-3 text-right font-mono">{formatCurrency(li.taxable)}</td>
                        <td className="py-2.5 px-3 text-right">{li.gst_rate}%</td>
                        <td className="py-2.5 px-3 text-right font-mono text-indigo-700">{formatCurrency(li.gst_amount)}</td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold">{formatCurrency(li.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 bg-indigo-50/70 p-4 rounded-2xl border border-indigo-200/70">
                <div>
                  <p className="text-[10px] font-bold uppercase text-indigo-700">Taxable</p>
                  <p className="text-sm font-bold text-slate-900">{formatCurrency(detailRow.subtotal)}</p>
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase text-indigo-700">CGST</p>
                  <p className="text-sm font-bold text-slate-900">{formatCurrency(detailRow.cgst_amount)}</p>
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase text-indigo-700">SGST</p>
                  <p className="text-sm font-bold text-slate-900">{formatCurrency(detailRow.sgst_amount)}</p>
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase text-indigo-700">Total GST</p>
                  <p className="text-sm font-black text-indigo-700">{formatCurrency(detailRow.gst_amount)}</p>
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase text-indigo-700">Gross Total</p>
                  <p className="text-sm font-black text-slate-900">{formatCurrency(detailRow.total_amount)}</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
