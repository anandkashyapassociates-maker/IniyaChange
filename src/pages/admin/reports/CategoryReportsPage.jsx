import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Layers,
  Calendar,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Search,
  RefreshCw,
  IndianRupee,
  TrendingUp,
  CheckCircle2,
  Clock,
  Building2,
  Sparkles,
  Loader2,
} from 'lucide-react';
import appointmentReportService from '../../../services/appointmentReportService';
import TablePagination, { paginateRows } from '../../../components/TablePagination';
import ReportExportMenu from '../../../components/ReportExportMenu';
import { useToast } from '../../../context/ToastContext';

function getCurrentMonthStr() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function shiftMonth(monthStr, delta) {
  const [y, m] = monthStr.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export default function CategoryReportsPage({ role = 'admin' }) {
  const isSuperAdmin = role === 'superadmin';
  const toast = useToast();
  const currentMonthStr = useMemo(() => getCurrentMonthStr(), []);

  const [selectedMonth, setSelectedMonth] = useState(currentMonthStr);
  const [clinicId, setClinicId] = useState('all');
  const [clinics, setClinics] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(10);

  const [loading, setLoading] = useState(true);
  const [reportData, setReportData] = useState({
    month: currentMonthStr,
    month_label: '',
    kpis: {
      total_categories: 0,
      total_sales_volume: 0,
      total_business: 0,
      total_received: 0,
      total_pending: 0,
    },
    categories: [],
  });
  const [expandedCategories, setExpandedCategories] = useState({});

  useEffect(() => {
    if (!isSuperAdmin) return;
    appointmentReportService
      .getFilterOptions('superadmin')
      .then((res) => {
        if (res?.success && Array.isArray(res?.data?.clinics)) {
          setClinics(res.data.clinics);
        }
      })
      .catch(() => {});
  }, [isSuperAdmin]);

  const fetchReport = useCallback(
    async (showLoader = true) => {
      if (showLoader) setLoading(true);
      try {
        const params = {
          month: selectedMonth > currentMonthStr ? currentMonthStr : selectedMonth,
        };
        if (isSuperAdmin && clinicId !== 'all') {
          params.clinic_id = clinicId;
        }
        const res = await appointmentReportService.getCategoriesReport(params, role);
        if (res?.success && res?.data) {
          setReportData(res.data);
        }
      } catch (err) {
        console.error('Failed to load category reports:', err);
        toast.error(err.response?.data?.message || 'Failed to load category report.');
      } finally {
        setLoading(false);
      }
    },
    [selectedMonth, currentMonthStr, isSuperAdmin, clinicId, role, toast]
  );

  useEffect(() => {
    fetchReport(true);
  }, [fetchReport]);

  const handleMonthInputChange = (val) => {
    if (!val) return;
    if (val > currentMonthStr) {
      setSelectedMonth(currentMonthStr);
      return;
    }
    setSelectedMonth(val);
  };

  const handlePrevMonth = () => {
    setSelectedMonth((prev) => shiftMonth(prev, -1));
  };

  const handleNextMonth = () => {
    setSelectedMonth((prev) => {
      const next = shiftMonth(prev, 1);
      return next > currentMonthStr ? currentMonthStr : next;
    });
  };

  const toggleExpand = (catId) => {
    setExpandedCategories((prev) => ({
      ...prev,
      [catId]: !prev[catId],
    }));
  };

  const filteredCategories = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const list = Array.isArray(reportData?.categories) ? reportData.categories : [];
    if (!q) return list;
    return list.filter((cat) => {
      if ((cat.category_name || '').toLowerCase().includes(q)) return true;
      return (cat.services || []).some(
        (s) =>
          (s.service_name || '').toLowerCase().includes(q) ||
          (s.sub_category_name || '').toLowerCase().includes(q)
      );
    });
  }, [reportData?.categories, searchTerm]);

  useEffect(() => {
    setPage(1);
  }, [searchTerm, selectedMonth, clinicId]);

  const { rows: paginatedCategories } = useMemo(
    () => paginateRows(filteredCategories, page, perPage),
    [filteredCategories, page, perPage]
  );

  const kpis = reportData?.kpis || {
    total_categories: 0,
    total_sales_volume: 0,
    total_business: 0,
    total_received: 0,
    total_pending: 0,
  };

  const formatINR = (val) =>
    Number(val || 0).toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });

  const getExportPayload = () => {
    const headers = [
      'Service Category',
      'Sub-Categories',
      'Bookings',
      'Services',
      'Sales Volume (Qty)',
      'Total Business (INR)',
      'Received (INR)',
      'Pending (INR)',
      'Share (%)',
    ];
    const rows = filteredCategories.map((cat) => [
      cat.category_name || '',
      cat.sub_categories_count ?? 0,
      cat.bookings_count ?? 0,
      cat.services_count ?? 0,
      cat.sales_volume ?? 0,
      Number(cat.total_business || 0).toFixed(2),
      Number(cat.received_amount || 0).toFixed(2),
      Number(cat.pending_amount || 0).toFixed(2),
      Number(cat.share_percentage || 0).toFixed(1),
    ]);
    return {
      title: 'Category Reports',
      subtitle: `Month: ${reportData?.month_label || selectedMonth}`,
      filename: `category_reports_${selectedMonth}`,
      headers,
      rows,
      footerRow: [
        `Monthly Total (${reportData?.month_label || selectedMonth})`,
        '',
        '',
        '',
        Number(kpis.total_sales_volume || 0),
        Number(kpis.total_business || 0).toFixed(2),
        Number(kpis.total_received || 0).toFixed(2),
        Number(kpis.total_pending || 0).toFixed(2),
        kpis.total_business > 0 ? '100.0' : '0.0',
      ],
      kpis: [
        { label: 'Total Business', value: `₹${formatINR(kpis.total_business)}` },
        { label: 'Received', value: `₹${formatINR(kpis.total_received)}` },
        { label: 'Pending', value: `₹${formatINR(kpis.total_pending)}` },
        { label: 'Sales Volume', value: `${Number(kpis.total_sales_volume || 0)} Qty` },
      ],
    };
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-xl bg-gradient-to-tr from-indigo-600 via-blue-600 to-cyan-500 text-white flex items-center justify-center shrink-0 shadow-sm">
            <Layers className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-lg font-bold text-slate-900 font-display">
                Category Reports
              </h1>
              {reportData?.month_label && (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                  {reportData.month_label}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Monthly service category sales volume, total business, received payments, and pending balance
            </p>
          </div>
        </div>

        {/* Month Picker & Controls (No Future Months) */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center bg-slate-50 border border-slate-200 rounded-xl p-1 gap-1">
            <button
              type="button"
              onClick={handlePrevMonth}
              className="p-1.5 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-white transition-colors cursor-pointer"
              title="Previous Month"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <div className="relative flex items-center">
              <Calendar className="w-3.5 h-3.5 text-indigo-600 ml-2 pointer-events-none" />
              <input
                type="month"
                value={selectedMonth}
                max={currentMonthStr}
                onChange={(e) => handleMonthInputChange(e.target.value)}
                className="bg-transparent px-2 py-1 text-xs font-bold text-slate-800 focus:outline-none cursor-pointer"
              />
            </div>

            <button
              type="button"
              onClick={handleNextMonth}
              disabled={selectedMonth >= currentMonthStr}
              className="p-1.5 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-white transition-colors disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
              title="Next Month (Future months disabled)"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {selectedMonth !== currentMonthStr && (
            <button
              type="button"
              onClick={() => setSelectedMonth(currentMonthStr)}
              className="px-3 py-2 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-xl transition-colors cursor-pointer"
            >
              Current Month
            </button>
          )}

          <ReportExportMenu
            getExportPayload={getExportPayload}
            disabled={loading || filteredCategories.length === 0}
          />

          <button
            type="button"
            onClick={() => fetchReport(true)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-xl transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-indigo-600' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Total Business
            </span>
            <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-extrabold text-slate-900 font-mono mt-2">
            ₹{formatINR(kpis.total_business)}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            Across {kpis.total_categories} service {kpis.total_categories === 1 ? 'category' : 'categories'}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-600">
              Received Amount
            </span>
            <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-extrabold text-emerald-700 font-mono mt-2">
            ₹{formatINR(kpis.total_received)}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            Collected in selected month
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-rose-600">
              Pending Amount
            </span>
            <div className="w-8 h-8 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center">
              <Clock className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-extrabold text-rose-700 font-mono mt-2">
            ₹{formatINR(kpis.total_pending)}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            Outstanding balance due
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-blue-600">
              Sales Volume
            </span>
            <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
              <Sparkles className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-extrabold text-blue-700 font-mono mt-2">
            {Number(kpis.total_sales_volume || 0).toLocaleString('en-IN')}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            Total service quantities sold
          </div>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search category, sub-category, or service..."
            className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
          />
        </div>

        {isSuperAdmin && (
          <div className="flex items-center gap-2">
            <Building2 className="w-4 h-4 text-slate-400 shrink-0" />
            <select
              value={clinicId}
              onChange={(e) => setClinicId(e.target.value)}
              className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 cursor-pointer"
            >
              <option value="all">All Clinics</option>
              {clinics.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.branch_name ? `(${c.branch_name})` : ''}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Categories Table with Expandable Per-Service Breakdown */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        {loading ? (
          <div className="py-16 flex flex-col items-center justify-center text-slate-400">
            <Loader2 className="w-7 h-7 animate-spin text-indigo-600 mb-2" />
            <span className="text-xs font-medium">Calculating category report...</span>
          </div>
        ) : filteredCategories.length === 0 ? (
          <div className="py-16 text-center text-slate-400 text-xs">
            No service categories found.
          </div>
        ) : (
          <>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs min-w-[880px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-3 w-10 text-center"></th>
                  <th className="py-3 px-3">Service Category</th>
                  <th className="py-3 px-3 text-center">Services</th>
                  <th className="py-3 px-3 text-center">Sales Volume (Qty)</th>
                  <th className="py-3 px-3 text-right">Total Business</th>
                  <th className="py-3 px-3 text-right">Received</th>
                  <th className="py-3 px-3 text-right">Pending</th>
                  <th className="py-3 px-3 w-40">Share (%)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginatedCategories.map((cat) => {
                  const isExpanded = Boolean(expandedCategories[cat.category_id]);
                  const servicesList = Array.isArray(cat.services) ? cat.services : [];

                  return (
                    <React.Fragment key={cat.category_id}>
                      <tr
                        onClick={() => toggleExpand(cat.category_id)}
                        className="hover:bg-slate-50/90 transition-colors cursor-pointer"
                      >
                        <td className="py-3 px-3 text-center text-slate-400">
                          {servicesList.length > 0 ? (
                            isExpanded ? (
                              <ChevronDown className="w-4 h-4 text-indigo-600 mx-auto" />
                            ) : (
                              <ChevronRight className="w-4 h-4 mx-auto" />
                            )
                          ) : null}
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-bold text-slate-900 text-sm">{cat.category_name}</div>
                          <div className="text-[11px] text-slate-400">
                            {cat.sub_categories_count} Sub-Categories • {cat.bookings_count} {cat.bookings_count === 1 ? 'Booking' : 'Bookings'}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-center font-mono font-semibold text-slate-700">
                          {cat.services_count}
                        </td>
                        <td className="py-3 px-3 text-center">
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold font-mono bg-blue-50 text-blue-700 border border-blue-200">
                            {cat.sales_volume}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-extrabold text-slate-900 whitespace-nowrap">
                          ₹{formatINR(cat.total_business)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-bold text-emerald-700 whitespace-nowrap">
                          ₹{formatINR(cat.received_amount)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-bold text-rose-700 whitespace-nowrap">
                          ₹{formatINR(cat.pending_amount)}
                        </td>
                        <td className="py-3 px-3">
                          <div className="flex items-center gap-2">
                            <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className="h-full bg-indigo-600 rounded-full transition-all"
                                style={{ width: `${Math.min(100, Number(cat.share_percentage || 0))}%` }}
                              />
                            </div>
                            <span className="font-mono font-bold text-slate-700 w-12 text-right">
                              {Number(cat.share_percentage || 0).toFixed(1)}%
                            </span>
                          </div>
                        </td>
                      </tr>

                      {/* Expandable Per-Service Breakdown */}
                      {isExpanded && servicesList.length > 0 && (
                        <tr className="bg-slate-50/70">
                          <td colSpan={8} className="px-6 py-3">
                            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                              <table className="w-full text-left border-collapse text-[11px]">
                                <thead>
                                  <tr className="bg-slate-50/80 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                                    <th className="py-2 px-3">Service Name</th>
                                    <th className="py-2 px-3">Sub-Category</th>
                                    <th className="py-2 px-3 text-center">GST</th>
                                    <th className="py-2 px-3 text-center">Sales Volume (Qty)</th>
                                    <th className="py-2 px-3 text-right">Business</th>
                                    <th className="py-2 px-3 text-right">Received</th>
                                    <th className="py-2 px-3 text-right">Pending</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                  {servicesList.map((svc) => (
                                    <tr key={svc.service_id} className="hover:bg-slate-50/60">
                                      <td className="py-2 px-3 font-semibold text-slate-800">{svc.service_name}</td>
                                      <td className="py-2 px-3 text-slate-500">{svc.sub_category_name}</td>
                                      <td className="py-2 px-3 text-center font-mono text-slate-600">
                                        {svc.gst_rate !== null && svc.gst_rate !== undefined ? `${svc.gst_rate}%` : '—'}
                                      </td>
                                      <td className="py-2 px-3 text-center font-mono font-bold text-blue-700">
                                        {svc.sales_volume}
                                      </td>
                                      <td className="py-2 px-3 text-right font-mono font-bold text-slate-900">
                                        ₹{formatINR(svc.total_business)}
                                      </td>
                                      <td className="py-2 px-3 text-right font-mono font-semibold text-emerald-700">
                                        ₹{formatINR(svc.received_amount)}
                                      </td>
                                      <td className="py-2 px-3 text-right font-mono font-semibold text-rose-700">
                                        ₹{formatINR(svc.pending_amount)}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-slate-50 border-t-2 border-slate-200 font-bold text-slate-900">
                  <td colSpan={3} className="py-3 px-3 text-right uppercase tracking-wider text-[11px] text-slate-600">
                    Monthly Total ({reportData?.month_label || selectedMonth})
                  </td>
                  <td className="py-3 px-3 text-center font-mono text-blue-700">
                    {Number(kpis.total_sales_volume || 0).toLocaleString('en-IN')}
                  </td>
                  <td className="py-3 px-3 text-right font-mono">
                    ₹{formatINR(kpis.total_business)}
                  </td>
                  <td className="py-3 px-3 text-right font-mono text-emerald-700">
                    ₹{formatINR(kpis.total_received)}
                  </td>
                  <td className="py-3 px-3 text-right font-mono text-rose-700">
                    ₹{formatINR(kpis.total_pending)}
                  </td>
                  <td className="py-3 px-3 text-right font-mono text-slate-700">
                    {kpis.total_business > 0 ? '100.0%' : '0.0%'}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
          <TablePagination
            totalItems={filteredCategories.length}
            page={page}
            perPage={perPage}
            onPageChange={setPage}
            onPerPageChange={setPerPage}
            itemLabel="categories"
          />
          </>
        )}
      </div>
    </div>
  );
}
