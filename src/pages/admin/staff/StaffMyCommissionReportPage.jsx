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
  Calendar,
  Printer,
  AlertCircle,
  Wallet,
} from 'lucide-react';
import adminClinicManagementService from '../../../services/adminClinicManagementService';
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

export default function StaffMyCommissionReportPage() {
  const { user } = useAdminAuth();
  const toast = useToast();

  const [staffData, setStaffData] = useState(null);
  const [records, setRecords] = useState([]);
  const [payouts, setPayouts] = useState([]);
  const [pagination, setPagination] = useState({
    current_page: 1,
    last_page: 1,
    total: 0,
    per_page: 15,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [receiptModal, setReceiptModal] = useState({ isOpen: false, appointment: null, payment: null });
  const [loadingReceiptKey, setLoadingReceiptKey] = useState(null);

  const [search, setSearch] = useState('');
  const [datePreset, setDatePreset] = useState('this_month');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);

  const loadCommissionReport = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await adminClinicManagementService.getMyBizCommission({
        search: search.trim() || undefined,
        type: 'commission',
        preset: datePreset,
        from_date: datePreset === 'custom' && fromDate ? fromDate : undefined,
        to_date: datePreset === 'custom' && toDate ? toDate : undefined,
        page,
        per_page: 15,
      });

      setStaffData(res?.staff || null);
      const list = res?.records?.data || [];
      setRecords(list);
      setPayouts(Array.isArray(res?.payouts) ? res.payouts : []);
      setPagination({
        current_page: res?.records?.current_page || 1,
        last_page: res?.records?.last_page || 1,
        total: res?.records?.total || list.length,
        per_page: res?.records?.per_page || 15,
      });
    } catch (err) {
      console.error('Failed to load staff commission report:', err);
      toast.error('Failed to load your Commission Report.');
    } finally {
      setIsLoading(false);
    }
  }, [search, datePreset, fromDate, toDate, page, toast]);

  useEffect(() => {
    loadCommissionReport();
  }, [loadCommissionReport]);

  const handleResetFilters = () => {
    setSearch('');
    setDatePreset('this_month');
    setFromDate('');
    setToDate('');
    setPage(1);
  };

  const handleOpenInvoice = async (masterId, rowId) => {
    if (!masterId || loadingReceiptKey) return;
    setLoadingReceiptKey(rowId || masterId);
    try {
      const res = await staffAppointmentService.getReceipt(masterId, null);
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

  const displayStaff = staffData || user || {};
  const clinicInfo = staffData?.clinic || user?.clinic || null;

  const getExportPayload = () => {
    const headers = [
      'Sr.',
      'Reference #',
      'Service / Title',
      'Breakdown',
      'Patient',
      'Mobile',
      'Date',
      'Earned Commission (INR)',
    ];
    const rows = records.map((item, idx) => [
      (pagination.current_page - 1) * pagination.per_page + idx + 1,
      item.reference_number || '',
      item.title || '',
      item.subtitle || '',
      item.patient_name || 'Patient',
      item.patient_mobile || '',
      item.record_date || '',
      Number(item.biz_volume || 0).toFixed(2),
    ]);
    return {
      title: `${displayStaff.name || 'Staff'} - Commission Report`,
      subtitle: `Period: ${datePreset.replace(/_/g, ' ')} | Entries: ${staffData?.execution_commission_count ?? records.length}`,
      filename: `my_commission_report_${displayStaff.staff_code || 'staff'}_${datePreset}`,
      headers,
      rows,
      kpis: [
        { label: 'My Staff Commission', value: formatCurrency(staffData?.execution_commission ?? 0) },
        { label: 'Today Commission', value: formatCurrency(staffData?.today_execution_commission ?? 0) },
        { label: 'Paid Payouts', value: formatCurrency(staffData?.paid_commission ?? 0) },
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
                My Commission Report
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
              <span>&bull; Personal Service Execution Commissions &amp; Payouts</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap self-start sm:self-auto">
          <ReportExportMenu
            getExportPayload={getExportPayload}
            disabled={isLoading || records.length === 0}
          />
          <Link
            to="/admin/my-biz-volume"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-xl shadow-xs transition-all"
          >
            <TrendingUp className="w-3.5 h-3.5" />
            <span>Business Volume</span>
          </Link>
          <button
            type="button"
            onClick={() => loadCommissionReport()}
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
        <div className="bg-white rounded-2xl border border-purple-200/80 p-5 shadow-xs min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-purple-700">
              My Staff Commission
            </span>
            <Award className="w-4 h-4 text-purple-600 shrink-0" />
          </div>
          <p className="text-lg sm:text-xl lg:text-2xl font-black text-purple-700 mt-1.5 tabular-numbers break-words leading-snug">
            {formatCurrency(staffData?.execution_commission ?? 0)}
          </p>
          <p className="text-xs text-purple-600 mt-1 font-medium">
            {formatCurrency(staffData?.today_execution_commission ?? 0)} earned today
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Commission Entries
            </span>
            <Wallet className="w-4 h-4 text-blue-600 shrink-0" />
          </div>
          <p className="text-xl sm:text-2xl font-black text-slate-900 mt-1.5 tabular-numbers break-words">
            {staffData?.execution_commission_count ?? 0}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Paid Payouts: <strong className="text-slate-700">{formatCurrency(staffData?.paid_commission ?? 0)}</strong>
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-emerald-200/80 p-5 shadow-xs min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
              Total Biz Volume
            </span>
            <TrendingUp className="w-4 h-4 text-emerald-600 shrink-0" />
          </div>
          <p className="text-lg sm:text-xl lg:text-2xl font-black text-emerald-700 mt-1.5 tabular-numbers break-words leading-snug">
            {formatCurrency(staffData?.total_biz_volume ?? 0)}
          </p>
          <p className="text-xs text-emerald-600 mt-1 font-medium">
            {staffData?.paid_packages_count ?? 0} paid package{(staffData?.paid_packages_count ?? 0) === 1 ? '' : 's'}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-indigo-200/80 p-5 shadow-xs min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-700">
              Retail Product Volume
            </span>
            <ShoppingBag className="w-4 h-4 text-indigo-600 shrink-0" />
          </div>
          <p className="text-lg sm:text-xl lg:text-2xl font-black text-indigo-700 mt-1.5 tabular-numbers break-words leading-snug">
            {formatCurrency(staffData?.retail_product_volume ?? 0)}
          </p>
          <p className="text-xs text-indigo-600 mt-1 font-medium">
            {staffData?.retail_sales_count ?? 0} retail sale{(staffData?.retail_sales_count ?? 0) === 1 ? '' : 's'}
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
              placeholder="Search by package #, service name, or patient..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 text-slate-800"
            />
          </div>

          <button
            type="button"
            onClick={handleResetFilters}
            title="Reset Filters"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl cursor-pointer shrink-0 transition-colors self-start md:self-auto"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        </div>

        {/* Date Preset Strip */}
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

      {/* Commission Records Table */}
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="relative overflow-x-auto">
          <TableFetchOverlay
            isLoading={isLoading && records.length > 0}
            message="Fetching Commission entries..."
            accent="purple"
          />
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-200 text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                <th className="py-3.5 px-4">#</th>
                <th className="py-3.5 px-4">Reference</th>
                <th className="py-3.5 px-4">Service &amp; Commission Calculation</th>
                <th className="py-3.5 px-4">Patient</th>
                <th className="py-3.5 px-4">Date</th>
                <th className="py-3.5 px-4 text-right">Earned Commission</th>
                <th className="py-3.5 px-4 text-center">Invoice</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {isLoading && records.length === 0 ? (
                <TableLoadingRows colSpan={7} message="Loading commission records..." rows={5} accent="purple" />
              ) : records.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400">
                    <AlertCircle className="w-7 h-7 mx-auto mb-2 text-slate-300" />
                    No execution commission entries found for this period.
                  </td>
                </tr>
              ) : (
                records.map((item, idx) => {
                  const rowNum = (pagination.current_page - 1) * pagination.per_page + idx + 1;
                  return (
                    <tr key={item.id} className="hover:bg-purple-50/30 transition-colors">
                      <td className="py-3.5 px-4 font-mono text-slate-400">{rowNum}</td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="font-mono font-bold text-slate-800">{item.reference_number}</div>
                        <span className="inline-flex items-center px-2 py-0.5 mt-1 rounded-md text-[10px] font-bold bg-purple-50 text-purple-700 border border-purple-200">
                          Execution Commission
                        </span>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="font-bold text-slate-900">{item.title}</div>
                        {item.subtitle && (
                          <div className="text-[11px] text-slate-500 mt-0.5 font-mono">{item.subtitle}</div>
                        )}
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-slate-800">{item.patient_name || 'Patient'}</div>
                        {item.patient_mobile && (
                          <div className="text-[11px] text-slate-400 font-mono">{item.patient_mobile}</div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 font-mono text-slate-600 whitespace-nowrap">
                        {formatDate(item.record_date)}
                      </td>

                      <td className="py-3.5 px-4 text-right whitespace-nowrap tabular-numbers">
                        <span className="font-mono font-black text-sm text-purple-700">
                          {formatCurrency(item.biz_volume)}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 text-center whitespace-nowrap">
                        {item.master_appointment_id ? (
                          <button
                            type="button"
                            disabled={loadingReceiptKey === item.id}
                            onClick={() => handleOpenInvoice(item.master_appointment_id, item.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200 transition-colors cursor-pointer disabled:opacity-50"
                            title="View / Print Invoice"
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

      {/* Commission Payout Vouchers History (if any) */}
      {payouts.length > 0 && (
        <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">Commission Payout Vouchers</h2>
            <span className="text-[11px] font-semibold text-slate-500">{payouts.length} voucher{payouts.length === 1 ? '' : 's'}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-200 text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4">Voucher #</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Account</th>
                  <th className="py-3 px-4 text-right">Paid Amount</th>
                  <th className="py-3 px-4 text-right">Balance</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payouts.map((po) => (
                  <tr key={po.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono font-bold text-slate-800">{po.payout_number}</td>
                    <td className="py-3 px-4 font-mono text-slate-600">{formatDate(po.payout_date)}</td>
                    <td className="py-3 px-4 uppercase font-semibold text-slate-700">{po.account_type || '—'}</td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-emerald-700">
                      {formatCurrency(po.paid_amount > 0 ? po.paid_amount : po.amount)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-slate-600">
                      {formatCurrency(po.balance_amount ?? 0)}
                    </td>
                    <td className="py-3 px-4">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-emerald-50 text-emerald-700 border border-emerald-200">
                        {po.status || 'completed'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Invoice / Receipt Modal */}
      <AppointmentReceiptModal
        isOpen={receiptModal.isOpen}
        onClose={() => setReceiptModal({ isOpen: false, appointment: null, payment: null })}
        appointment={receiptModal.appointment}
        payment={receiptModal.payment}
        type="master"
      />
    </div>
  );
}
