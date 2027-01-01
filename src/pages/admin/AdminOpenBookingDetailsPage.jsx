import React, { useState, useEffect, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  BookmarkCheck,
  Search,
  RefreshCw,
  RotateCcw,
  Plus,
  Receipt,
  PackageCheck,
  Undo2,
  IndianRupee,
  Calendar,
  Building2,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  X,
  Users,
  Trash2,
} from 'lucide-react';
import openBookingService from '../../services/openBookingService';
import OpenBookingReceiptModal from '../../components/admin/OpenBookingReceiptModal';
import TableLoader, { TableFetchOverlay } from '../../components/TableLoader';
import { useToast } from '../../context/ToastContext';
import { useAdminAuth } from '../../features/auth/AdminAuthContext';

const fmtRs = (val) =>
  `₹${Number(val || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

export default function AdminOpenBookingDetailsPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const { user, hasPermission } = useAdminAuth();

  const canCreate = hasPermission('open_bookings.create');
  const canConvert = hasPermission('open_bookings.convert');
  const canRefund = hasPermission('open_bookings.refund');
  const canDelete = hasPermission('open_bookings.delete');

  const [bookings, setBookings] = useState([]);
  const [summary, setSummary] = useState({
    active_count: 0,
    converted_count: 0,
    refunded_count: 0,
    active_paid_total: 0,
    active_package_total: 0,
  });
  const [pagination, setPagination] = useState({
    current_page: 1,
    last_page: 1,
    total: 0,
    per_page: 15,
  });
  const [isLoading, setIsLoading] = useState(true);

  const [statusTab, setStatusTab] = useState('all');
  const [search, setSearch] = useState('');
  const [preset, setPreset] = useState('all_time');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);

  const [receiptModalBooking, setReceiptModalBooking] = useState(null);
  const [refundModalBooking, setRefundModalBooking] = useState(null);
  const [refundNote, setRefundNote] = useState('');
  const [isRefunding, setIsRefunding] = useState(false);

  const fetchOpenBookings = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = {
        status: statusTab,
        preset,
        page,
        per_page: 15,
      };
      if (search.trim()) params.search = search.trim();
      if (preset === 'custom') {
        if (fromDate) params.from_date = fromDate;
        if (toDate) params.to_date = toDate;
      }

      const res = await openBookingService.list(params);
      if (res?.success) {
        setBookings(res.data?.data || []);
        setPagination({
          current_page: res.data?.current_page || 1,
          last_page: res.data?.last_page || 1,
          total: res.data?.total || 0,
          per_page: res.data?.per_page || 15,
        });
        if (res.summary) setSummary(res.summary);
      }
    } catch (err) {
      console.error('Failed to fetch open bookings:', err);
      toast.error(err.response?.data?.message || 'Failed to load open bookings.');
    } finally {
      setIsLoading(false);
    }
  }, [statusTab, preset, fromDate, toDate, search, page, toast]);

  useEffect(() => {
    fetchOpenBookings();
  }, [fetchOpenBookings]);

  const handleResetFilters = () => {
    setSearch('');
    setPreset('all_time');
    setFromDate('');
    setToDate('');
    setPage(1);
  };

  const handleConvertToPackage = (row) => {
    navigate(`/admin/package/create?open_booking_id=${row.id}`, {
      state: { openBooking: row },
    });
  };

  const handleConfirmRefund = async (e) => {
    e.preventDefault();
    if (!refundModalBooking) return;
    setIsRefunding(true);
    try {
      const res = await openBookingService.refund(refundModalBooking.id, {
        refund_note: refundNote.trim() || undefined,
      });
      if (res?.success) {
        toast.success(res.message || 'Open Booking refunded.');
        setRefundModalBooking(null);
        setRefundNote('');
        fetchOpenBookings();
      } else {
        toast.error(res?.message || 'Refund failed.');
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to refund Open Booking.');
    } finally {
      setIsRefunding(false);
    }
  };

  const handleDeleteRefunded = async (row) => {
    if (!window.confirm(`Delete refunded record ${row.open_booking_number}?`)) return;
    try {
      const res = await openBookingService.delete(row.id);
      if (res?.success) {
        toast.success(res.message || 'Deleted.');
        fetchOpenBookings();
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to delete record.');
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="bg-white rounded-3xl p-6 shadow-xs border border-slate-200/80 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-indigo-500 via-blue-600 to-cyan-600 shadow-lg shadow-indigo-500/25 flex items-center justify-center text-white shrink-0">
            <BookmarkCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight font-display">
                Openbooking Details
              </h1>
              {user?.clinic && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 text-xs font-semibold rounded-full bg-teal-50 text-teal-700 border border-teal-200">
                  <Building2 className="w-3 h-3 text-teal-600" />
                  <span>{user.clinic.name}</span>
                </span>
              )}
            </div>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              View advance open package receipts, refund (excluded from all reports), or convert into a real Package Booking &amp; Invoice
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {canCreate && (
            <Link
              to="/admin/open-bookings/create"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 text-white text-xs font-bold shadow-xs transition-all"
            >
              <Plus className="w-4 h-4" />
              <span>Create Openbooking</span>
            </Link>
          )}
          <button
            type="button"
            onClick={fetchOpenBookings}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Active Open Bookings
            </span>
            <BookmarkCheck className="w-4 h-4 text-indigo-600" />
          </div>
          <p className="text-2xl font-black text-slate-900 font-display">{summary.active_count}</p>
          <p className="text-[11px] text-slate-500 mt-1">
            {summary.converted_count} converted &bull; {summary.refunded_count} refunded
          </p>
        </div>

        <div className="bg-white rounded-3xl p-5 border border-emerald-200/80 shadow-xs">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
              Total Advance Paid (With GST)
            </span>
            <IndianRupee className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-black text-emerald-700 font-display">
            {fmtRs(summary.active_paid_total)}
          </p>
          <p className="text-[11px] text-emerald-600 mt-1 font-medium">Counted in Sales Report only</p>
        </div>

        <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Total Agreed Package Value
            </span>
            <PackageCheck className="w-4 h-4 text-blue-600" />
          </div>
          <p className="text-2xl font-black text-slate-900 font-display">
            {fmtRs(summary.active_package_total)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">Pending conversion to real packages</p>
        </div>
      </div>

      {/* Filters & Status Tabs */}
      <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setStatusTab('active');
                setPage(1);
              }}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                statusTab === 'active'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              Active Openbookings ({summary.active_count})
            </button>
            <button
              type="button"
              onClick={() => {
                setStatusTab('converted');
                setPage(1);
              }}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                statusTab === 'converted'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              Converted to Package ({summary.converted_count})
            </button>
            <button
              type="button"
              onClick={() => {
                setStatusTab('refunded');
                setPage(1);
              }}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                statusTab === 'refunded'
                  ? 'bg-rose-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              Refunded ({summary.refunded_count})
            </button>
            <button
              type="button"
              onClick={() => {
                setStatusTab('all');
                setPage(1);
              }}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                statusTab === 'all'
                  ? 'bg-slate-800 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              All ({summary.active_count + summary.converted_count + summary.refunded_count})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 mr-1">
              <Calendar className="w-3.5 h-3.5 text-indigo-600" /> Date:
            </span>
            {[
              { id: 'all_time', label: 'All Time' },
              { id: 'today', label: 'Today' },
              { id: 'this_week', label: 'This Week' },
              { id: 'this_month', label: 'This Month' },
              { id: 'custom', label: 'Custom' },
            ].map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setPreset(p.id);
                  setPage(1);
                }}
                className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer transition-colors ${
                  preset === p.id
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {preset === 'custom' && (
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <div className="flex items-center gap-1.5">
              <span className="text-slate-500 font-semibold">From:</span>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => {
                  setFromDate(e.target.value);
                  setPage(1);
                }}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50"
              />
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-slate-500 font-semibold">To:</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => {
                  setToDate(e.target.value);
                  setPage(1);
                }}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50"
              />
            </div>
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search Open Booking #, Receipt #, package name, patient name or mobile..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20 focus:bg-white text-slate-800"
            />
          </div>
          <button
            type="button"
            onClick={handleResetFilters}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden relative">
        {isLoading && bookings.length > 0 && <TableFetchOverlay />}
        {isLoading && bookings.length === 0 ? (
          <TableLoader />
        ) : bookings.length === 0 ? (
          <div className="p-12 text-center">
            <BookmarkCheck className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <h3 className="text-sm font-bold text-slate-800">
              {statusTab === 'refunded'
                ? 'No Refunded Openbookings'
                : statusTab === 'converted'
                  ? 'No Converted Openbookings'
                  : statusTab === 'active'
                    ? 'No Active Openbookings'
                    : 'No Openbookings Found'}
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              {statusTab === 'converted'
                ? 'Openbookings converted to Package Bookings will remain recorded here.'
                : statusTab === 'refunded'
                  ? 'No open bookings have been refunded yet.'
                  : 'Create an advance Openbooking to generate a receipt and convert it later.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/90 border-b border-slate-200 text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                  <th className="py-3.5 px-4">Booking &amp; Receipt #</th>
                  <th className="py-3.5 px-3">Patient</th>
                  <th className="py-3.5 px-3">Package Name</th>
                  <th className="py-3.5 px-3">Staff Commission</th>
                  <th className="py-3.5 px-3 text-right">Amount (With GST)</th>
                  <th className="py-3.5 px-3 text-center">Receipt</th>
                  <th className="py-3.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {bookings.map((row) => {
                  const partners = Array.isArray(row.sales_partners) ? row.sales_partners : [];
                  return (
                    <tr key={row.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-bold text-slate-900">{row.open_booking_number}</span>
                          <span
                            className={`px-1.5 py-0.5 rounded-full text-[9px] font-bold uppercase border ${
                              row.status === 'converted'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : row.status === 'refunded'
                                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                                  : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                            }`}
                          >
                            {row.status === 'converted' ? 'Converted' : row.status === 'refunded' ? 'Refunded' : 'Active'}
                          </span>
                        </div>
                        <div className="font-mono text-[11px] text-indigo-700 font-semibold mt-0.5">
                          {row.receipt_number}
                        </div>
                        <div className="text-[10px] text-slate-500 mt-0.5">{row.booking_date}</div>
                      </td>

                      <td className="py-3.5 px-3">
                        <div className="font-bold text-slate-900">{row.customer?.name || 'Patient'}</div>
                        {row.customer?.mobile && (
                          <div className="text-[11px] text-slate-500 font-mono">{row.customer.mobile}</div>
                        )}
                      </td>

                      <td className="py-3.5 px-3 max-w-[220px]">
                        <div className="font-bold text-slate-800">{row.package_name}</div>
                        <div className="text-[10px] text-slate-500 uppercase font-semibold mt-0.5">
                          Mode: {row.payment_mode}
                        </div>
                        {row.notes && (
                          <div className="text-[11px] text-slate-500 truncate mt-0.5" title={row.notes}>
                            {row.notes}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-3">
                        {partners.length === 0 ? (
                          <span className="text-slate-400 text-[11px]">No Commission</span>
                        ) : (
                          <div className="space-y-1">
                            {partners.map((sp, i) => (
                              <div
                                key={i}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-purple-50 text-purple-700 border border-purple-200 text-[10px] font-bold mr-1"
                              >
                                <Users className="w-3 h-3" />
                                <span>
                                  {sp.name}: {sp.service_percentage}% ({fmtRs(sp.commission_amount)})
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-3 text-right whitespace-nowrap font-mono">
                        <div className="font-black text-emerald-700 text-sm">{fmtRs(row.paid_amount)}</div>
                        <div className="text-[10px] text-slate-500">
                          Pkg: {fmtRs(row.package_amount)} • GST: {Number(row.gst_percentage || 0)}%
                        </div>
                        {Number(row.balance_amount || 0) > 0 && (
                          <div className="text-[10px] text-amber-700 font-semibold">
                            Bal: {fmtRs(row.balance_amount)}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-3 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setReceiptModalBooking(row)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200 cursor-pointer"
                        >
                          <Receipt className="w-3.5 h-3.5" />
                          <span>View Receipt</span>
                        </button>
                      </td>

                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        {row.status === 'active' ? (
                          <div className="inline-flex items-center justify-end gap-2">
                            {canConvert && (
                              <button
                                type="button"
                                onClick={() => handleConvertToPackage(row)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-bold bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white shadow-xs cursor-pointer"
                              >
                                <PackageCheck className="w-3.5 h-3.5" />
                                <span>Book Package</span>
                              </button>
                            )}
                            {canRefund && (
                              <button
                                type="button"
                                onClick={() => {
                                  setRefundModalBooking(row);
                                  setRefundNote('');
                                }}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-[11px] font-bold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 cursor-pointer"
                              >
                                <Undo2 className="w-3.5 h-3.5" />
                                <span>Refund</span>
                              </button>
                            )}
                          </div>
                        ) : row.status === 'converted' ? (
                          <div className="inline-flex items-center justify-end gap-2">
                            <span className="px-2.5 py-1 rounded-full text-[10px] font-bold uppercase bg-emerald-50 text-emerald-700 border border-emerald-200">
                              Converted{row.converted_master_appointment?.appointment_number ? ` • ${row.converted_master_appointment.appointment_number}` : ''}
                            </span>
                            {row.converted_master_appointment_id && (
                              <Link
                                to={`/admin/appointments/${row.converted_master_appointment_id}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200"
                              >
                                <PackageCheck className="w-3.5 h-3.5" />
                                <span>View Package</span>
                              </Link>
                            )}
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-2">
                            <span className="px-2.5 py-1 rounded-full text-[10px] font-bold uppercase bg-rose-50 text-rose-700 border border-rose-200">
                              Refunded
                            </span>
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => handleDeleteRefunded(row)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                                title="Delete Record"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {pagination.last_page > 1 && (
          <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50/50 flex items-center justify-between text-xs">
            <span className="text-slate-500">
              Page <strong className="text-slate-800">{pagination.current_page}</strong> of{' '}
              <strong className="text-slate-800">{pagination.last_page}</strong> ({pagination.total} records)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={pagination.current_page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={pagination.current_page >= pagination.last_page}
                onClick={() => setPage((p) => Math.min(pagination.last_page, p + 1))}
                className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Advance Receipt Modal */}
      <OpenBookingReceiptModal
        isOpen={Boolean(receiptModalBooking)}
        openBooking={receiptModalBooking}
        onClose={() => setReceiptModalBooking(null)}
      />

      {/* Refund Confirmation Modal */}
      {refundModalBooking && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmRefund}
            className="bg-white rounded-3xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden"
          >
            <div className="px-6 py-4 bg-rose-50 border-b border-rose-200/80 flex items-center justify-between">
              <div className="flex items-center gap-2 text-rose-800 font-bold text-sm">
                <AlertTriangle className="w-4 h-4 text-rose-600" />
                <span>Refund Open Booking</span>
              </div>
              <button
                type="button"
                onClick={() => setRefundModalBooking(null)}
                className="p-1.5 rounded-xl text-rose-600 hover:bg-rose-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs">
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
                <p>
                  <span className="text-slate-500">Booking #:</span>{' '}
                  <strong className="font-mono text-slate-900">{refundModalBooking.open_booking_number}</strong>
                </p>
                <p>
                  <span className="text-slate-500">Patient:</span>{' '}
                  <strong className="text-slate-900">{refundModalBooking.customer?.name}</strong>
                </p>
                <p>
                  <span className="text-slate-500">Package:</span>{' '}
                  <strong className="text-slate-900">{refundModalBooking.package_name}</strong>
                </p>
                <p>
                  <span className="text-slate-500">Refund Advance Amount:</span>{' '}
                  <strong className="font-mono text-rose-700 text-sm">
                    {fmtRs(refundModalBooking.paid_amount)}
                  </strong>
                </p>
              </div>

              <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3 font-medium">
                Refunding this Open Booking will exclude it completely from Sales Report and every other report.
              </p>

              <div>
                <label className="block font-semibold text-slate-700 mb-1.5">
                  Refund Reason / Note (Optional)
                </label>
                <input
                  type="text"
                  value={refundNote}
                  onChange={(e) => setRefundNote(e.target.value)}
                  placeholder="e.g. Patient cancelled advance booking"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-rose-500/20"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRefundModalBooking(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 font-semibold text-slate-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isRefunding}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold shadow-xs disabled:opacity-50 cursor-pointer"
                >
                  {isRefunding ? 'Refunding...' : 'Confirm Refund'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
