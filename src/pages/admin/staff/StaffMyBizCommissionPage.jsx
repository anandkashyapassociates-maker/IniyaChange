import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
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
  CheckCircle2,
  AlertCircle,
  Calendar,
  ArrowLeft,
  Printer,
  Package,
  Eye,
} from 'lucide-react';
import adminClinicManagementService from '../../../services/adminClinicManagementService';
import adminMasterAppointmentService from '../../../services/adminMasterAppointmentService';
import staffAppointmentService from '../../../services/staffAppointmentService';
import { useAdminAuth } from '../../../features/auth/AdminAuthContext';
import StaffAvatar from '../../../components/StaffAvatar';
import StaffRatingBadge from '../../../components/StaffRatingBadge';
import AppointmentReceiptModal from '../../../components/admin/AppointmentReceiptModal';
import { TableLoadingRows, TableFetchOverlay } from '../../../components/TableLoader';
import ReportExportMenu from '../../../components/ReportExportMenu';
import { useToast } from '../../../context/ToastContext';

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

const formatDate = (dateStr) => {
  if (!dateStr) return '—';
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

export function StaffBizVolumeDetailView({
  fetchDetails,
  fetchPackageReceipt = null,
  isSelfView = false,
  backTo = null,
  initialType = 'all',
  initialPreset = 'this_month',
  initialFromDate = '',
  initialToDate = '',
}) {
  const { user } = useAdminAuth();
  const toast = useToast();
  const normalizeType = (t) => (t === 'service' ? 'package' : (t || 'all'));

  const [staffData, setStaffData] = useState(null);
  const [records, setRecords] = useState([]);
  const [pagination, setPagination] = useState({
    current_page: 1,
    last_page: 1,
    total: 0,
    per_page: 15,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [receiptModal, setReceiptModal] = useState({ isOpen: false, appointment: null, payment: null });
  const [loadingReceiptKey, setLoadingReceiptKey] = useState(null);

  // Filters
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState(normalizeType(initialType)); // all | package | retail
  const [datePreset, setDatePreset] = useState(initialPreset || 'this_month');
  const [fromDate, setFromDate] = useState(initialFromDate || '');
  const [toDate, setToDate] = useState(initialToDate || '');
  const [page, setPage] = useState(1);

  useEffect(() => {
    setTypeFilter(normalizeType(initialType));
    setDatePreset(initialPreset || 'this_month');
    setFromDate(initialFromDate || '');
    setToDate(initialToDate || '');
    setPage(1);
  }, [initialType, initialPreset, initialFromDate, initialToDate]);

  const loadBizDetails = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetchDetails({
        search: search.trim() || undefined,
        type: typeFilter,
        preset: datePreset,
        from_date: datePreset === 'custom' && fromDate ? fromDate : undefined,
        to_date: datePreset === 'custom' && toDate ? toDate : undefined,
        page,
        per_page: 15,
      });

      setStaffData(res?.staff || null);
      const list = res?.records?.data || [];
      setRecords(list);
      setPagination({
        current_page: res?.records?.current_page || 1,
        last_page: res?.records?.last_page || 1,
        total: res?.records?.total || list.length,
        per_page: res?.records?.per_page || 15,
      });
    } catch (err) {
      console.error('Failed to load staff biz volume details:', err);
      toast.error(
        isSelfView
          ? 'Failed to load your Staff Biz Volume details.'
          : 'Failed to load Staff Biz Volume breakdown.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [fetchDetails, search, typeFilter, datePreset, fromDate, toDate, page, isSelfView, toast]);

  useEffect(() => {
    loadBizDetails();
  }, [loadBizDetails]);

  const handleResetFilters = () => {
    setSearch('');
    setTypeFilter('all');
    setDatePreset('this_month');
    setFromDate('');
    setToDate('');
    setPage(1);
  };

  const handleOpenInvoice = async (masterId, paymentId = null, rowId = null) => {
    const busyKey = rowId || paymentId || masterId;
    if (!masterId || loadingReceiptKey) return;
    setLoadingReceiptKey(busyKey);
    try {
      const res = fetchPackageReceipt
        ? await fetchPackageReceipt(masterId, paymentId)
        : isSelfView
          ? await staffAppointmentService.getReceipt(masterId, paymentId)
          : await adminMasterAppointmentService.getMasterReceipt(masterId, paymentId);
      const appt = res?.data?.appointment || res?.appointment || null;
      const pmt = res?.data?.payment || res?.payment || null;
      if (appt) {
        setReceiptModal({ isOpen: true, appointment: appt, payment: pmt });
      } else {
        toast.error('Invoice details could not be loaded.');
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load package invoice.');
    } finally {
      setLoadingReceiptKey(null);
    }
  };

  const displayStaff = staffData || (isSelfView ? user : null) || {};
  const clinicInfo = staffData?.clinic || (isSelfView ? user?.clinic : null) || null;

  const getExportPayload = () => {
    const headers = [
      'Sr.',
      'Reference #',
      'Category',
      'Title',
      'Details',
      'Patient',
      'Mobile',
      'Date',
      'Amount (INR)',
    ];
    const rows = records.map((item, idx) => [
      (pagination.current_page - 1) * pagination.per_page + idx + 1,
      item.reference_number || '',
      item.record_type === 'commission'
        ? 'Staff Commission'
        : item.record_type === 'retail'
          ? 'Retail Product'
          : item.booking_type === 'counselling'
            ? 'Counselling Payment'
            : 'Package Payment',
      item.title || '',
      item.subtitle || '',
      item.patient_name || '',
      item.patient_mobile || '',
      item.record_date || '',
      Number(item.biz_volume || 0).toFixed(2),
    ]);
    return {
      title: `${displayStaff.name || 'Staff'} - Staff Report`,
      subtitle: `Period: ${datePreset.replace(/_/g, ' ')} | Type: ${typeFilter}`,
      filename: `staff_report_${displayStaff.staff_code || displayStaff.name || 'staff'}_${datePreset}`,
      headers,
      rows,
      kpis: [
        { label: 'Staff Commission', value: formatCurrency(staffData?.execution_commission ?? 0) },
        { label: 'Total Biz Volume', value: formatCurrency(staffData?.total_biz_volume ?? 0) },
        { label: 'Retail Volume', value: formatCurrency(staffData?.retail_product_volume ?? 0) },
      ],
    };
  };

  return (
    <div className="space-y-6">
      {/* Header Card */}
      <div className="bg-white rounded-3xl p-6 sm:p-7 border border-slate-200/80 shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <StaffAvatar staff={displayStaff} size="lg" />
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
                {isSelfView ? 'My Reports' : 'Staff Report Breakdown'}
              </h1>
              {displayStaff.staff_code && (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-purple-50 text-purple-700 border border-purple-200 font-mono">
                  {displayStaff.staff_code}
                </span>
              )}
              {staffData && (
                <StaffRatingBadge
                  avgRating={staffData.avg_rating}
                  ratingCount={staffData.rating_count}
                  size="md"
                />
              )}
            </div>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5 flex items-center gap-1.5 flex-wrap">
              <Building2 className="w-3.5 h-3.5 text-purple-600 shrink-0" />
              <span className="font-semibold text-slate-700">{displayStaff.name || 'Staff Practitioner'}</span>
              {clinicInfo?.name && (
                <span>
                  &bull; {clinicInfo.name} {clinicInfo.clinic_code ? `(${clinicInfo.clinic_code})` : ''}
                </span>
              )}
              <span>
                &bull; {isSelfView ? 'Personal Package Payments & Retail Volume' : 'Package-Wise Paid Biz Volume & Retail Volume'}
              </span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap self-start sm:self-auto">
          <ReportExportMenu
            getExportPayload={getExportPayload}
            disabled={isLoading || records.length === 0}
          />
          {backTo && (
            <Link
              to={backTo}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-300 rounded-xl shadow-xs transition-all"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Staff Reports</span>
            </Link>
          )}
          <button
            type="button"
            onClick={() => loadBizDetails()}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-xl shadow-xs transition-all cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* 4-Card Single-Row KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              {isSelfView ? 'My Paid Packages' : 'Paid Packages'}
            </span>
            <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />
          </div>
          <p className="text-xl sm:text-2xl font-black text-slate-900 mt-1.5 tabular-numbers break-words">
            {staffData?.paid_packages_count ?? staffData?.completed_slots_count ?? 0}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {displayStaff.department || 'Clinical Desk'} &bull; {staffData?.pending_slots_count ?? 0} pending slots
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-purple-200/80 p-5 shadow-xs min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-purple-700">
              {isSelfView ? 'My Commission' : 'Staff Commission'}
            </span>
            <Award className="w-4 h-4 text-purple-600 shrink-0" />
          </div>
          <p className="text-lg sm:text-xl lg:text-2xl font-black text-purple-700 mt-1.5 tabular-numbers break-words leading-snug">
            {formatCurrency(staffData?.execution_commission ?? 0)}
          </p>
          <p className="text-xs text-purple-600 mt-1 font-medium">
            {staffData?.execution_commission_count ?? 0} execution commission entr{(staffData?.execution_commission_count ?? 0) === 1 ? 'y' : 'ies'}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-emerald-200/80 p-5 shadow-xs min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
              {isSelfView ? 'My Total Biz Volume' : 'Total Biz Volume'}
            </span>
            <TrendingUp className="w-4 h-4 text-emerald-600 shrink-0" />
          </div>
          <p className="text-lg sm:text-xl lg:text-2xl font-black text-emerald-700 mt-1.5 tabular-numbers break-words leading-snug">
            {formatCurrency(staffData?.total_biz_volume ?? 0)}
          </p>
          <p className="text-xs text-emerald-600 mt-1 font-medium">
            {formatCurrency(staffData?.today_biz_volume ?? 0)} generated today (package payments)
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-indigo-200/80 p-5 shadow-xs min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-700">
              {isSelfView ? 'My Retail Product Volume Biz' : 'Retail Product Volume Biz'}
            </span>
            <ShoppingBag className="w-4 h-4 text-indigo-600 shrink-0" />
          </div>
          <p className="text-lg sm:text-xl lg:text-2xl font-black text-indigo-700 mt-1.5 tabular-numbers break-words leading-snug">
            {formatCurrency(staffData?.retail_product_volume ?? 0)}
          </p>
          <p className="text-xs text-indigo-600 mt-1 font-medium">
            {staffData?.retail_sales_count ?? 0} retail product sale{(staffData?.retail_sales_count ?? 0) === 1 ? '' : 's'}
          </p>
        </div>
      </div>

      {/* Individual Staff Biz Volume Summary Row (mirrors /superadmin/reports/staff-biz-volume for this staff member) */}
      {isSelfView && (
        <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 bg-slate-50/50">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
              Individual Performance Overview
            </span>
            <span className="text-[11px] text-slate-500">
              Matches active period filter below ({DATE_PRESETS.find((d) => d.key === datePreset)?.label || 'Selected Period'})
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-200 text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4">Staff Details</th>
                  <th className="py-3 px-4 text-right">My Commission</th>
                  <th className="py-3 px-4 text-right">Total Biz Volume</th>
                  <th className="py-3 px-4 text-right">Retail Product Volume</th>
                </tr>
              </thead>
              <tbody className="text-xs">
                <tr className="hover:bg-purple-50/20">
                  <td className="py-3.5 px-4">
                    <div className="flex items-center gap-3 min-w-[220px]">
                      <StaffAvatar staff={displayStaff} size="md" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-bold text-slate-900">{displayStaff.name || 'Staff Practitioner'}</span>
                          {displayStaff.staff_code && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-mono text-[10px] font-semibold">
                              {displayStaff.staff_code}
                            </span>
                          )}
                          {staffData && (
                            <StaffRatingBadge avgRating={staffData.avg_rating} ratingCount={staffData.rating_count} />
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {displayStaff.department || 'Clinical Staff'}
                          {displayStaff.designation ? ` • ${displayStaff.designation}` : ''}
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                          {displayStaff.mobile || displayStaff.email || '—'}
                        </div>
                      </div>
                    </div>
                  </td>

                  <td className="py-3.5 px-4 text-right whitespace-nowrap tabular-numbers">
                    <div className="flex flex-col items-end gap-1.5">
                      <div className="font-mono font-black text-purple-700 text-sm">
                        {formatCurrency(staffData?.execution_commission ?? 0)}
                      </div>
                      <Link
                        to="/admin/my-commissions"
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
                        {formatCurrency(staffData?.total_biz_volume ?? 0)}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setTypeFilter('package');
                          setPage(1);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-bold bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 transition-colors cursor-pointer"
                      >
                        <Eye className="w-3 h-3" />
                        <span>Detailed View</span>
                      </button>
                    </div>
                  </td>

                  <td className="py-3.5 px-4 text-right whitespace-nowrap tabular-numbers">
                    <div className="flex flex-col items-end gap-1.5">
                      <div className="font-mono font-black text-indigo-700 text-sm">
                        {formatCurrency(staffData?.retail_product_volume ?? 0)}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setTypeFilter('retail');
                          setPage(1);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-bold bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200 transition-colors cursor-pointer"
                      >
                        <Eye className="w-3 h-3" />
                        <span>Detailed View</span>
                      </button>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Filters & Open Date Strip */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-xs space-y-3.5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="relative flex-1 min-w-0">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search by package #, receipt #, service, product, or patient..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 text-slate-800"
            />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <select
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-700 font-medium"
            >
              <option value="all">All Types</option>
              <option value="commission">{isSelfView ? 'My Commission (Execution)' : 'Staff Commission (Execution)'}</option>
              <option value="package">Package Payments</option>
              <option value="retail">Retail Products</option>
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

      {/* Staff Personal Volume Entries Table */}
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="relative overflow-x-auto">
          <TableFetchOverlay
            isLoading={isLoading && records.length > 0}
            message="Fetching Biz Volume breakdown..."
            accent="purple"
          />
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-200 text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                <th className="py-3.5 px-4">#</th>
                <th className="py-3.5 px-4">Reference &amp; Type</th>
                <th className="py-3.5 px-4">Package / Retail Product</th>
                <th className="py-3.5 px-4">Patient</th>
                <th className="py-3.5 px-4">Date</th>
                <th className="py-3.5 px-4 text-right">{isSelfView ? 'My Commission / Biz Vol' : 'Staff Commission / Biz Vol'}</th>
                <th className="py-3.5 px-4 text-center">Invoice</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {isLoading && records.length === 0 ? (
                <TableLoadingRows
                  colSpan={7}
                  message="Fetching Biz Volume breakdown..."
                  rows={5}
                  accent="purple"
                />
              ) : records.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400">
                    <AlertCircle className="w-7 h-7 mx-auto mb-2 text-slate-300" />
                    No paid packages or retail product sales found for this period.
                  </td>
                </tr>
              ) : (
                records.map((item, idx) => {
                  const rowNum = (pagination.current_page - 1) * pagination.per_page + idx + 1;
                  const isRetail = item.record_type === 'retail';
                  const isExecCommission = item.record_type === 'commission';
                  const isCounsellingRow = item.booking_type === 'counselling' || String(item.reference_number || '').startsWith('CNS-');

                  return (
                    <tr key={item.id} className="hover:bg-purple-50/30 transition-colors">
                      <td className="py-3.5 px-4 font-mono text-slate-400">{rowNum}</td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="font-mono font-bold text-slate-800">{item.reference_number}</div>
                        <span
                          className={`inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            isExecCommission
                              ? 'bg-purple-50 text-purple-700 border border-purple-200'
                              : isRetail
                                ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                                : isCounsellingRow
                                  ? 'bg-sky-50 text-sky-700 border border-sky-200'
                                  : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          }`}
                        >
                          {isRetail ? (
                            <ShoppingBag className="w-3 h-3" />
                          ) : isExecCommission || isCounsellingRow ? (
                            <Award className="w-3 h-3" />
                          ) : (
                            <Package className="w-3 h-3" />
                          )}
                          <span>
                            {isExecCommission
                              ? (isSelfView ? 'My Commission' : 'Staff Commission')
                              : isRetail
                                ? 'Retail Product'
                                : isCounsellingRow
                                  ? 'Counselling Payment'
                                  : 'Package Payment'}
                          </span>
                        </span>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-slate-900">{item.title}</div>
                        {item.subtitle && (
                          <div className="text-[11px] text-slate-500 font-mono mt-0.5">{item.subtitle}</div>
                        )}
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="font-medium text-slate-800">{item.patient_name}</div>
                        {item.patient_mobile && (
                          <div className="text-[10px] text-slate-400 font-mono">{item.patient_mobile}</div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 font-mono text-slate-600 whitespace-nowrap">
                        <div>{formatDate(item.record_date)}</div>
                        {item.session_time && (
                          <div className="text-[10px] text-slate-400">{item.session_time}</div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-right whitespace-nowrap tabular-numbers">
                        <span
                          className={`font-mono font-black text-sm ${
                            isExecCommission
                              ? 'text-purple-700'
                              : isRetail
                                ? 'text-indigo-700'
                                : 'text-emerald-700'
                          }`}
                        >
                          {formatCurrency(item.biz_volume)}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 text-center whitespace-nowrap">
                        {item.master_appointment_id ? (
                          <button
                            type="button"
                            disabled={loadingReceiptKey === item.id}
                            onClick={() => handleOpenInvoice(item.master_appointment_id, item.payment_id, item.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200 transition-colors cursor-pointer disabled:opacity-50"
                            title="View / Print Payment Invoice"
                          >
                            <Printer className="w-3 h-3" />
                            <span>{loadingReceiptKey === item.id ? 'Loading...' : 'Invoice'}</span>
                          </button>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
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
              <strong className="text-slate-800">{pagination.last_page}</strong> ({pagination.total} entries)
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

      {/* Package Invoice / Receipt Modal */}
      <AppointmentReceiptModal
        isOpen={receiptModal.isOpen}
        onClose={() => setReceiptModal({ isOpen: false, appointment: null, payment: null })}
        appointment={receiptModal.appointment}
        payment={receiptModal.payment}
        type={receiptModal.payment ? 'payment' : 'master'}
      />
    </div>
  );
}

export default function StaffMyBizCommissionPage() {
  return (
    <StaffBizVolumeDetailView
      fetchDetails={adminClinicManagementService.getMyBizCommission}
      isSelfView
      initialType="all"
      initialPreset="this_month"
    />
  );
}
