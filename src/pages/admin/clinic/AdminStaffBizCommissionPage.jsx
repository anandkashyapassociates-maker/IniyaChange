import React, { useState, useEffect, useCallback } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  Award,
  Building2,
  Search,
  RefreshCw,
  RotateCcw,
  TrendingUp,
  ShoppingBag,
  ChevronLeft,
  ChevronRight,
  Users,
  AlertCircle,
  Calendar,
  Eye,
} from 'lucide-react';
import adminClinicManagementService from '../../../services/adminClinicManagementService';
import { useAdminAuth } from '../../../features/auth/AdminAuthContext';
import StaffAvatar from '../../../components/StaffAvatar';
import StaffRatingBadge, { RATING_FILTER_OPTIONS } from '../../../components/StaffRatingBadge';
import { TableLoadingRows, TableFetchOverlay } from '../../../components/TableLoader';
import ReportExportMenu from '../../../components/ReportExportMenu';
import { useToast } from '../../../context/ToastContext';
import { StaffBizVolumeDetailView } from '../staff/StaffMyBizCommissionPage';

const DATE_PRESETS = [
  { key: 'today', label: 'Today' },
  { key: 'this_month', label: 'This Month' },
  { key: 'all_time', label: 'All Time' },
  { key: 'custom', label: 'Custom Range' },
];

const formatCurrency = (val) => {
  const num = Number(val || 0);
  const hasDecimals = num % 1 !== 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: hasDecimals ? 2 : 0,
    minimumFractionDigits: 0,
  }).format(num);
};

export function StaffBizCommissionView({
  fetchBizCommission,
  clinicInfo = null,
  isSuperAdmin = false,
  detailBasePath = null,
}) {
  const toast = useToast();
  const resolvedDetailBase =
    detailBasePath ||
    (isSuperAdmin ? '/superadmin/reports/staff-biz-volume' : '/admin/reports/staff-biz-volume');

  const [staffRows, setStaffRows] = useState([]);
  const [clinics, setClinics] = useState([]);
  const [summary, setSummary] = useState({
    total_staff: 0,
    active_staff: 0,
    total_completed_slots: 0,
    total_biz_volume: 0,
    today_biz_volume: 0,
    total_retail_volume: 0,
    today_retail_volume: 0,
    total_retail_sales: 0,
    total_execution_commission: 0,
    today_execution_commission: 0,
  });
  const [pagination, setPagination] = useState({
    current_page: 1,
    last_page: 1,
    total: 0,
    per_page: 15,
  });
  const [isLoading, setIsLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState('');
  const [clinicFilter, setClinicFilter] = useState('all');
  const [ratingFilter, setRatingFilter] = useState('all');
  const [datePreset, setDatePreset] = useState('this_month');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [sortBy, setSortBy] = useState('total_biz_volume');
  const [page, setPage] = useState(1);

  const buildFilterParams = useCallback(
    () => ({
      search: search.trim() || undefined,
      clinic_id: isSuperAdmin && clinicFilter !== 'all' ? clinicFilter : undefined,
      rating_filter: ratingFilter !== 'all' ? ratingFilter : undefined,
      preset: datePreset,
      from_date: datePreset === 'custom' && fromDate ? fromDate : undefined,
      to_date: datePreset === 'custom' && toDate ? toDate : undefined,
      sort_by: sortBy,
      sort_direction: sortBy === 'name' ? 'asc' : 'desc',
    }),
    [search, isSuperAdmin, clinicFilter, ratingFilter, datePreset, fromDate, toDate, sortBy]
  );

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetchBizCommission({
        ...buildFilterParams(),
        page,
        per_page: 15,
      });

      const listData = res?.staff?.data || [];
      setStaffRows(listData);
      setPagination({
        current_page: res?.staff?.current_page || 1,
        last_page: res?.staff?.last_page || 1,
        total: res?.staff?.total || listData.length,
        per_page: res?.staff?.per_page || 15,
      });
      if (res?.summary) {
        setSummary(res.summary);
      }
      if (Array.isArray(res?.clinics)) {
        setClinics(res.clinics);
      }
    } catch (err) {
      console.error('Failed to load staff reports:', err);
      toast.error('Failed to load Staff Reports. Please try again.');
    } finally {
      setIsLoading(false);
    }
  }, [fetchBizCommission, buildFilterParams, page, toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleResetFilters = () => {
    setSearch('');
    setClinicFilter('all');
    setRatingFilter('all');
    setDatePreset('this_month');
    setFromDate('');
    setToDate('');
    setSortBy('total_biz_volume');
    setPage(1);
  };

  const buildDetailUrl = (staffId, volumeType) => {
    const query = new URLSearchParams();
    query.set('type', volumeType);
    query.set('preset', datePreset);
    if (datePreset === 'custom') {
      if (fromDate) query.set('from_date', fromDate);
      if (toDate) query.set('to_date', toDate);
    }
    if (isSuperAdmin && clinicFilter !== 'all') {
      query.set('clinic_id', clinicFilter);
    }
    return `${resolvedDetailBase}/${staffId}?${query.toString()}`;
  };

  const getExportPayload = () => {
    const headers = [
      'Sr.',
      'Staff Code',
      'Staff Name',
      'Department / Designation',
      ...(isSuperAdmin ? ['Clinic'] : []),
      'Avg Rating',
      'Rating Count',
      'Paid Packages',
      'Staff Commission (INR)',
      'Total Biz Volume (INR)',
      'Retail Product Volume (INR)',
    ];
    const rows = staffRows.map((st, idx) => [
      (pagination.current_page - 1) * pagination.per_page + idx + 1,
      st.staff_code || '',
      st.name || '',
      [st.department, st.designation].filter(Boolean).join(' • ') || '',
      ...(isSuperAdmin ? [st.clinic?.branch_name || st.clinic?.name || ''] : []),
      Number(st.avg_rating || 0).toFixed(1),
      st.rating_count ?? 0,
      st.paid_packages_count ?? 0,
      Number(st.execution_commission || 0).toFixed(2),
      Number(st.total_biz_volume || 0).toFixed(2),
      Number(st.retail_product_volume || 0).toFixed(2),
    ]);
    return {
      title: 'Staff Reports',
      subtitle: `Period: ${datePreset.replace(/_/g, ' ')} | Staff: ${summary.total_staff}`,
      filename: `staff_reports_${datePreset}`,
      headers,
      rows,
      kpis: [
        { label: 'Total Staff Commission', value: formatCurrency(summary.total_execution_commission) },
        { label: 'Total Biz Volume', value: formatCurrency(summary.total_biz_volume) },
        { label: 'Retail Volume', value: formatCurrency(summary.total_retail_volume) },
      ],
    };
  };

  return (
    <div className="space-y-6">
      {/* Header Card */}
      <div className="bg-white rounded-3xl p-6 sm:p-7 border border-slate-200/80 shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-purple-600 via-violet-600 to-indigo-600 text-white flex items-center justify-center shrink-0 shadow-md shadow-purple-500/20">
            <Award className="w-6 h-6 drop-shadow-sm" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
                Staff Reports
              </h1>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-purple-50 text-purple-700 border border-purple-200 font-mono">
                Commission, Packages &amp; Retail
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5 flex items-center gap-1.5 flex-wrap">
              <Building2 className="w-3.5 h-3.5 text-purple-600 shrink-0" />
              <span className="font-semibold text-slate-700">
                {isSuperAdmin ? 'All Clinic Branches' : clinicInfo?.name || 'Assigned Clinic Branch'}
              </span>
              {!isSuperAdmin && clinicInfo?.clinic_code && (
                <span className="font-mono text-xs bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded-md">
                  {clinicInfo.clinic_code}
                </span>
              )}
              <span>&bull; Staff Commission, Package Biz Volume &amp; Retail Product Volume</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap self-start sm:self-auto">
          <ReportExportMenu
            getExportPayload={getExportPayload}
            disabled={isLoading || staffRows.length === 0}
          />
          <button
            type="button"
            onClick={() => loadData()}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-xl shadow-xs transition-all cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* 4-Card KPI Summary Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              {isSuperAdmin ? 'Enterprise Staff Roster' : 'Clinic Staff Roster'}
            </span>
            <Users className="w-4 h-4 text-blue-600 shrink-0" />
          </div>
          <p className="text-xl sm:text-2xl font-black text-slate-900 mt-1.5 tabular-numbers break-words">
            {summary.total_staff}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {summary.active_staff} active staff &bull; {summary.total_paid_packages ?? summary.total_completed_slots} paid package{(summary.total_paid_packages ?? summary.total_completed_slots) === 1 ? '' : 's'}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-purple-200/80 p-5 shadow-xs min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-purple-700">
              Total Staff Commission
            </span>
            <Award className="w-4 h-4 text-purple-600 shrink-0" />
          </div>
          <p className="text-lg sm:text-xl lg:text-2xl font-black text-purple-700 mt-1.5 tabular-numbers break-words leading-snug">
            {formatCurrency(summary.total_execution_commission)}
          </p>
          <p className="text-xs text-purple-600 mt-1 font-medium">
            {formatCurrency(summary.today_execution_commission)} earned today (execution)
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-emerald-200/80 p-5 shadow-xs min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
              Total Staff Biz Volume
            </span>
            <TrendingUp className="w-4 h-4 text-emerald-600 shrink-0" />
          </div>
          <p className="text-lg sm:text-xl lg:text-2xl font-black text-emerald-700 mt-1.5 tabular-numbers break-words leading-snug">
            {formatCurrency(summary.total_biz_volume)}
          </p>
          <p className="text-xs text-emerald-600 mt-1 font-medium">
            {formatCurrency(summary.today_biz_volume)} generated today (package payments)
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-indigo-200/80 p-5 shadow-xs min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-700">
              Retail Product Volume Biz
            </span>
            <ShoppingBag className="w-4 h-4 text-indigo-600 shrink-0" />
          </div>
          <p className="text-lg sm:text-xl lg:text-2xl font-black text-indigo-700 mt-1.5 tabular-numbers break-words leading-snug">
            {formatCurrency(summary.total_retail_volume)}
          </p>
          <p className="text-xs text-indigo-600 mt-1 font-medium">
            {formatCurrency(summary.today_retail_volume)} today &bull; {summary.total_retail_sales || 0} retail bill{(summary.total_retail_sales || 0) === 1 ? '' : 's'}
          </p>
        </div>
      </div>

      {/* Filters & Open Date Strip */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-xs space-y-3.5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="relative flex-1 min-w-0">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search staff by name, code, mobile, email..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 text-slate-800"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isSuperAdmin && (
              <select
                value={clinicFilter}
                onChange={(e) => {
                  setClinicFilter(e.target.value);
                  setPage(1);
                }}
                className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-700 font-medium"
              >
                <option value="all">All Clinics</option>
                {clinics.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.clinic_code})
                  </option>
                ))}
              </select>
            )}

            <select
              value={ratingFilter}
              onChange={(e) => {
                setRatingFilter(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-700 font-medium"
            >
              {RATING_FILTER_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            <span className="text-[11px] font-semibold text-slate-500">Sort by:</span>
            <select
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-700 font-medium"
            >
              <option value="total_biz_volume">Highest Biz Volume</option>
              <option value="execution_commission">Highest Staff Commission</option>
              <option value="avg_rating">Highest Rated</option>
              <option value="retail_product_volume">Highest Retail Volume</option>
              <option value="name">Staff Name (A-Z)</option>
            </select>

            <button
              type="button"
              onClick={handleResetFilters}
              title="Reset Filters"
              className="p-2 text-slate-500 hover:text-slate-800 hover:bg-slate-100 border border-slate-200 rounded-xl cursor-pointer shrink-0 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Open Horizontal Date Preset Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 mr-1">
              <Calendar className="w-3.5 h-3.5 text-purple-600" />
              <span>Period:</span>
            </span>
            {DATE_PRESETS.map((presetItem) => {
              const active = datePreset === presetItem.key;
              return (
                <button
                  key={presetItem.key}
                  type="button"
                  onClick={() => {
                    setDatePreset(presetItem.key);
                    setPage(1);
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                    active
                      ? 'bg-purple-600 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80 hover:text-slate-900'
                  }`}
                >
                  {presetItem.label}
                </button>
              );
            })}
          </div>

          {datePreset === 'custom' && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 text-xs text-slate-600">
                <span>From:</span>
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => {
                    setFromDate(e.target.value);
                    setPage(1);
                  }}
                  className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800"
                />
              </div>
              <div className="flex items-center gap-1.5 text-xs text-slate-600">
                <span>To:</span>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => {
                    setToDate(e.target.value);
                    setPage(1);
                  }}
                  className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800"
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Main Table */}
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="relative overflow-x-auto">
          <TableFetchOverlay isLoading={isLoading && staffRows.length > 0} message="Fetching Staff Reports..." accent="purple" />
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-200 text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                <th className="py-3.5 px-4">#</th>
                <th className="py-3.5 px-4">Staff Details</th>
                <th className="py-3.5 px-4 text-right">Staff Commission</th>
                <th className="py-3.5 px-4 text-right">Total Biz Volume</th>
                <th className="py-3.5 px-4 text-right">Retail Product Volume</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {isLoading && staffRows.length === 0 ? (
                <TableLoadingRows colSpan={5} message="Fetching Staff Reports..." rows={5} accent="purple" />
              ) : staffRows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-slate-400">
                    <AlertCircle className="w-7 h-7 mx-auto mb-2 text-slate-300" />
                    No staff records match the selected filters.
                  </td>
                </tr>
              ) : (
                staffRows.map((row, idx) => {
                  const rowNum = (pagination.current_page - 1) * pagination.per_page + idx + 1;
                  const isActive = row.status === 'active' || row.is_active;

                  return (
                    <tr key={row.id} className="hover:bg-purple-50/30 transition-colors">
                      <td className="py-3.5 px-4 font-mono text-slate-400">{rowNum}</td>

                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3 min-w-[220px]">
                          <StaffAvatar staff={row} size="md" />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-bold text-slate-900 truncate">{row.name}</span>
                              {row.staff_code && (
                                <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-mono text-[10px] font-semibold">
                                  {row.staff_code}
                                </span>
                              )}
                              {isSuperAdmin && row.clinic && (
                                <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 font-mono text-[10px] font-semibold">
                                  {row.clinic.name} ({row.clinic.clinic_code})
                                </span>
                              )}
                              <span
                                className={`px-1.5 py-0.5 rounded-full text-[9px] font-bold uppercase ${
                                  isActive
                                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                    : 'bg-slate-100 text-slate-500 border border-slate-200'
                                }`}
                              >
                                {isActive ? 'Active' : row.status || 'Inactive'}
                              </span>
                              <StaffRatingBadge avgRating={row.avg_rating} ratingCount={row.rating_count} />
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                              {row.department || 'Clinical Staff'}
                              {row.designation ? ` • ${row.designation}` : ''}
                            </div>
                            <div className="text-[10px] text-slate-400 font-mono mt-0.5 truncate">
                              {row.mobile || row.email || '—'}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-right whitespace-nowrap tabular-numbers">
                        <div className="flex flex-col items-end gap-1.5">
                          <div className="font-mono font-black text-purple-700 text-sm">
                            {formatCurrency(row.execution_commission)}
                          </div>
                          <Link
                            to={buildDetailUrl(row.id, 'commission')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-bold bg-purple-50 text-purple-700 hover:bg-purple-100 border border-purple-200 transition-colors"
                          >
                            <Eye className="w-3 h-3" />
                            <span>Detailed View</span>
                          </Link>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-right whitespace-nowrap tabular-numbers">
                        <div className="flex flex-col items-end gap-1.5">
                          <div className="font-mono font-black text-emerald-700 text-sm">
                            {formatCurrency(row.total_biz_volume)}
                          </div>
                          <Link
                            to={buildDetailUrl(row.id, 'package')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-bold bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 transition-colors"
                          >
                            <Eye className="w-3 h-3" />
                            <span>Detailed View</span>
                          </Link>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-right whitespace-nowrap tabular-numbers">
                        <div className="flex flex-col items-end gap-1.5">
                          <div className="font-mono font-black text-indigo-700 text-sm">
                            {formatCurrency(row.retail_product_volume)}
                          </div>
                          <Link
                            to={buildDetailUrl(row.id, 'retail')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-bold bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200 transition-colors"
                          >
                            <Eye className="w-3 h-3" />
                            <span>Detailed View</span>
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {pagination.last_page > 1 && (
          <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50/50 flex items-center justify-between text-xs">
            <span className="text-slate-500">
              Page <strong className="text-slate-800">{pagination.current_page}</strong> of{' '}
              <strong className="text-slate-800">{pagination.last_page}</strong> ({pagination.total} staff)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={pagination.current_page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={pagination.current_page >= pagination.last_page}
                onClick={() => setPage((p) => Math.min(pagination.last_page, p + 1))}
                className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function AdminStaffBizVolumeDetailPage() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();

  const fetchDetails = useCallback(
    (params = {}) => adminClinicManagementService.getStaffBizCommissionDetails(id, params),
    [id]
  );

  return (
    <StaffBizVolumeDetailView
      fetchDetails={fetchDetails}
      isSelfView={false}
      backTo="/admin/reports/staff-biz-volume"
      initialType={searchParams.get('type') || 'all'}
      initialPreset={searchParams.get('preset') || 'this_month'}
      initialFromDate={searchParams.get('from_date') || ''}
      initialToDate={searchParams.get('to_date') || ''}
    />
  );
}

export default function AdminStaffBizCommissionPage() {
  const { user } = useAdminAuth();

  return (
    <StaffBizCommissionView
      fetchBizCommission={adminClinicManagementService.getStaffBizCommission}
      clinicInfo={user?.clinic || null}
      isSuperAdmin={false}
      detailBasePath="/admin/reports/staff-biz-volume"
    />
  );
}
