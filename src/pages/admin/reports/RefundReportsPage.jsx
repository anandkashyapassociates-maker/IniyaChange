import React, { useState, useEffect, useCallback } from 'react';
import {
  RotateCcw,
  Search,
  RefreshCw,
  Printer,
  X,
  FileText,
  Building2,
} from 'lucide-react';
import refundService from '../../../services/refundService';
import ReportExportMenu from '../../../components/ReportExportMenu';
import { useToast } from '../../../context/ToastContext';
import TableLoader from '../../../components/TableLoader';

const TYPE_LABELS = {
  package: 'Package',
  counselling: 'Counselling',
  retail_product: 'Retail Product',
  open_booking: 'Open Booking',
};

const TYPE_BADGE_CLASSES = {
  package: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  counselling: 'bg-purple-50 text-purple-700 border-purple-200',
  retail_product: 'bg-amber-50 text-amber-800 border-amber-200',
  open_booking: 'bg-teal-50 text-teal-700 border-teal-200',
};

export default function RefundReportsPage({ role = 'admin' }) {
  const toast = useToast();
  const isSuperAdmin = role === 'superadmin';
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState([]);
  const [clinics, setClinics] = useState([]);
  const [summary, setSummary] = useState({
    total_refunds: 0,
    total_refund_amount: 0,
    today_refund_amount: 0,
    by_type: { package: 0, counselling: 0, retail_product: 0, open_booking: 0 },
  });
  const [pagination, setPagination] = useState({ current_page: 1, last_page: 1, total: 0 });

  const [search, setSearch] = useState('');
  const [refundType, setRefundType] = useState('');
  const [refundMode, setRefundMode] = useState('all');
  const [selectedClinicId, setSelectedClinicId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [page, setPage] = useState(1);

  const [receiptModal, setReceiptModal] = useState(null);

  const fetchRefunds = useCallback(async () => {
    setLoading(true);
    try {
      const res = await refundService.getRefunds(
        {
          page,
          per_page: 20,
          search: search.trim() || undefined,
          refund_type: refundType || undefined,
          refund_mode: refundMode !== 'all' ? refundMode : undefined,
          clinic_id: selectedClinicId || undefined,
          start_date: startDate || undefined,
          end_date: endDate || undefined,
        },
        role
      );
      if (res?.success) {
        const paginated = res.data || {};
        setRows(paginated.data || []);
        setPagination({
          current_page: paginated.current_page || 1,
          last_page: paginated.last_page || 1,
          total: paginated.total || 0,
        });
        if (res.summary) setSummary(res.summary);
        if (Array.isArray(res.clinics)) setClinics(res.clinics);
      }
    } catch (err) {
      console.error(err);
      toast.error('Failed to load refund reports.');
    } finally {
      setLoading(false);
    }
  }, [page, search, refundType, refundMode, selectedClinicId, startDate, endDate, role, toast]);

  useEffect(() => {
    fetchRefunds();
  }, [fetchRefunds]);

  const formatCurrency = (val) =>
    `₹${Number(val || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const getExportPayload = () => {
    const headers = [
      'Refund #',
      'Refund Date',
      'Type',
      'Center',
      'Source Reference',
      'Patient Name',
      'Patient Mobile',
      'Refund Mode',
      'Refund Amount (INR)',
      'Reason',
    ];
    const exportRows = rows.map((r) => {
      const refNum =
        r.master_appointment?.appointment_number ||
        r.open_booking?.open_booking_number ||
        r.open_booking?.receipt_number ||
        r.product_sale?.receipt_number ||
        r.product_sale?.sale_number ||
        (r.notes && r.notes.match(/OBK-[\d-]+/)?.[0]) ||
        '—';
      return [
        r.refund_number || '',
        r.refund_date || '',
        TYPE_LABELS[r.refund_type] || r.refund_type || '',
        r.clinic?.branch_name || r.clinic?.name || 'Clinic',
        refNum,
        r.customer?.name || 'Walk-in',
        r.customer?.mobile || '',
        r.refund_mode || '',
        Number(r.refund_amount || 0).toFixed(2),
        r.reason || '',
      ];
    });
    return {
      title: 'Refund Reports',
      subtitle: `Total Refunds: ${summary.total_refunds} | Total Refunded: ${formatCurrency(summary.total_refund_amount)}`,
      filename: `refund_reports_${new Date().toISOString().slice(0, 10)}`,
      headers,
      rows: exportRows,
      kpis: [
        { label: 'Total Refunds', value: summary.total_refunds },
        { label: 'Total Refunded', value: formatCurrency(summary.total_refund_amount) },
        { label: 'Today Refunded', value: formatCurrency(summary.today_refund_amount) },
      ],
    };
  };

  return (
    <div className="w-full space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-200/80">
        <div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-50 border border-rose-200/70 text-rose-700 text-xs font-semibold">
            <RotateCcw className="w-3.5 h-3.5 text-rose-600" />
            <span>Standard Refund &amp; Credit Note Ledger</span>
          </span>
          <h1 className="text-xl sm:text-2xl font-bold font-display text-slate-900 tracking-tight mt-1.5">
            Refund Reports
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Audit-safe refund records across Packages, Counselling, Retail Products, and Open Bookings.
          </p>
        </div>

        <div className="flex items-center gap-2.5 self-start flex-wrap">
          <ReportExportMenu
            getExportPayload={getExportPayload}
            disabled={loading || rows.length === 0}
          />
          <button
            type="button"
            onClick={fetchRefunds}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-bold shadow-2xs cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
        <div className="bg-white rounded-2xl p-4 border border-slate-200/90 shadow-2xs">
          <span className="text-[11px] font-bold uppercase text-slate-400">Total Refunds Issued</span>
          <div className="text-2xl font-black text-slate-900 mt-1 tabular-numbers">{summary.total_refunds}</div>
          <span className="text-[11px] text-slate-500 mt-1 block">Processed credit notes</span>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-slate-200/90 shadow-2xs">
          <span className="text-[11px] font-bold uppercase text-slate-400">Total Refunded Amount</span>
          <div className="text-2xl font-black text-rose-600 mt-1 font-mono tabular-numbers">
            {formatCurrency(summary.total_refund_amount)}
          </div>
          <span className="text-[11px] text-slate-500 mt-1 block">
            Today: <strong className="text-rose-700">{formatCurrency(summary.today_refund_amount)}</strong>
          </span>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-slate-200/90 shadow-2xs">
          <span className="text-[11px] font-bold uppercase text-slate-400">Packages &amp; Open Bookings</span>
          <div className="text-xl font-black text-indigo-700 mt-1 font-mono tabular-numbers">
            {formatCurrency((summary.by_type?.package || 0) + (summary.by_type?.open_booking || 0))}
          </div>
          <span className="text-[11px] text-slate-500 mt-1 block">
            Pkg: <strong className="text-indigo-700">{formatCurrency(summary.by_type?.package || 0)}</strong> &bull; Open:{' '}
            <strong className="text-teal-700">{formatCurrency(summary.by_type?.open_booking || 0)}</strong>
          </span>
          <span className="text-[11px] text-slate-500 mt-0.5 block">
            Counselling: <strong className="text-purple-700">{formatCurrency(summary.by_type?.counselling || 0)}</strong>
          </span>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-slate-200/90 shadow-2xs">
          <span className="text-[11px] font-bold uppercase text-slate-400">Retail Product Refunds</span>
          <div className="text-xl font-black text-amber-700 mt-1 font-mono tabular-numbers">
            {formatCurrency(summary.by_type?.retail_product || 0)}
          </div>
          <span className="text-[11px] text-slate-500 mt-1 block">With stock return tracking</span>
        </div>
      </div>

      {/* Filters */}
      <div className={`bg-white rounded-2xl p-4 border border-slate-200/90 shadow-2xs grid grid-cols-1 sm:grid-cols-2 ${isSuperAdmin || clinics.length > 1 ? 'lg:grid-cols-6' : 'lg:grid-cols-5'} gap-3`}>
        <div className="relative lg:col-span-2">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            placeholder="Search REF #, patient, MAPT/OBK/RCP #, reason..."
            className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:bg-white focus:outline-hidden"
          />
        </div>

        {(isSuperAdmin || clinics.length > 1) && (
          <select
            value={selectedClinicId}
            onChange={(e) => {
              setPage(1);
              setSelectedClinicId(e.target.value);
            }}
            className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700"
          >
            <option value="">All Centers</option>
            {clinics.map((c) => (
              <option key={c.id} value={c.id}>
                {c.branch_name || c.name} ({c.clinic_code})
              </option>
            ))}
          </select>
        )}

        <select
          value={refundType}
          onChange={(e) => {
            setPage(1);
            setRefundType(e.target.value);
          }}
          className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700"
        >
          <option value="">All Types</option>
          <option value="package">Package</option>
          <option value="counselling">Counselling</option>
          <option value="retail_product">Retail Product</option>
          <option value="open_booking">Open Booking</option>
        </select>

        <select
          value={refundMode}
          onChange={(e) => {
            setPage(1);
            setRefundMode(e.target.value);
          }}
          className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700"
        >
          <option value="all">All Modes</option>
          <option value="Cash">Cash</option>
          <option value="UPI">UPI</option>
          <option value="Card">Card</option>
          <option value="Bank Transfer">Bank Transfer</option>
        </select>

        <div className="flex items-center gap-2">
          <input
            type="date"
            value={startDate}
            onChange={(e) => {
              setPage(1);
              setStartDate(e.target.value);
            }}
            className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs"
            title="Start Date"
          />
          <input
            type="date"
            value={endDate}
            onChange={(e) => {
              setPage(1);
              setEndDate(e.target.value);
            }}
            className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs"
            title="End Date"
          />
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-x-auto">
        {loading ? (
          <TableLoader message="Loading refund records..." />
        ) : rows.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-400">No refunds recorded for the selected filters.</div>
        ) : (
          <table className="w-full text-left border-collapse min-w-[820px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">Refund # &amp; Date</th>
                <th className="py-3 px-4">Type</th>
                {(isSuperAdmin || clinics.length > 1) && <th className="py-3 px-4">Center</th>}
                <th className="py-3 px-4">Source Reference</th>
                <th className="py-3 px-4">Patient</th>
                <th className="py-3 px-4">Mode &amp; Reason</th>
                <th className="py-3 px-4 text-right">Refund Amount</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {rows.map((r) => {
                const refNum =
                  r.master_appointment?.appointment_number ||
                  r.open_booking?.open_booking_number ||
                  r.open_booking?.receipt_number ||
                  r.product_sale?.receipt_number ||
                  r.product_sale?.sale_number ||
                  (r.notes && r.notes.match(/OBK-[\d-]+/)?.[0]) ||
                  '—';
                const totalRevBiz = (r.reversed_staff_biz || []).reduce(
                  (s, x) => s + Number(x.reversed_amount || 0),
                  0
                );
                return (
                  <tr key={r.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-4">
                      <div className="font-mono font-bold text-rose-700">{r.refund_number}</div>
                      <div className="text-[11px] text-slate-400">{r.refund_date}</div>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                          TYPE_BADGE_CLASSES[r.refund_type] || 'bg-slate-100 text-slate-700 border-slate-200'
                        }`}
                      >
                        {TYPE_LABELS[r.refund_type] || r.refund_type}
                      </span>
                      {r.restock_inventory && (
                        <span className="block text-[10px] text-emerald-700 font-semibold mt-0.5">
                          + Stock Restocked
                        </span>
                      )}
                    </td>
                    {(isSuperAdmin || clinics.length > 1) && (
                      <td className="py-3 px-4 whitespace-nowrap text-slate-700 font-medium">
                        <span className="inline-flex items-center gap-1">
                          <Building2 className="w-3 h-3 text-slate-400" />
                          <span>{r.clinic?.branch_name || r.clinic?.name || 'Clinic'}</span>
                        </span>
                      </td>
                    )}
                    <td className="py-3 px-4 font-mono font-semibold text-slate-800">{refNum}</td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{r.customer?.name || 'Walk-in'}</div>
                      {r.customer?.mobile && <div className="text-[11px] text-slate-400 font-mono">{r.customer.mobile}</div>}
                    </td>
                    <td className="py-3 px-4">
                      <span className="inline-flex px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-bold uppercase mr-1.5">
                        {r.refund_mode}
                      </span>
                      <span className="text-slate-600">{r.reason}</span>
                      {totalRevBiz > 0 && (
                        <div className="text-[10px] text-amber-700 font-semibold mt-0.5">
                          Staff Biz Reversed: {formatCurrency(totalRevBiz)}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-black text-rose-600">
                      -{formatCurrency(r.refund_amount)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => setReceiptModal(r)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-800 text-slate-700 hover:text-white text-[11px] font-semibold transition-colors cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>Credit Note</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Pagination */}
      {pagination.last_page > 1 && (
        <div className="flex items-center justify-between text-xs text-slate-500">
          <span>
            Page {pagination.current_page} of {pagination.last_page} ({pagination.total} records)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={pagination.current_page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 disabled:opacity-40 cursor-pointer"
            >
              Prev
            </button>
            <button
              type="button"
              disabled={pagination.current_page >= pagination.last_page}
              onClick={() => setPage((p) => p + 1)}
              className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 disabled:opacity-40 cursor-pointer"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {/* Printable Refund Credit Note Modal */}
      {receiptModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden text-xs">
            <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-rose-600" />
                <h3 className="font-bold text-slate-900 uppercase tracking-wider">
                  Refund Credit Note &bull; {receiptModal.refund_number}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setReceiptModal(null)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div className="flex justify-between items-start border-b border-slate-100 pb-3">
                <div>
                  <div className="font-bold text-sm text-slate-900">{receiptModal.clinic?.name || 'Iniya Clinic'}</div>
                  <div className="text-[11px] text-slate-500">{receiptModal.clinic?.branch_name}</div>
                </div>
                <div className="text-right">
                  <div className="font-mono font-bold text-rose-700">{receiptModal.refund_number}</div>
                  <div className="text-[11px] text-slate-500">{receiptModal.refund_date}</div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 bg-slate-50 p-3.5 rounded-2xl border border-slate-100">
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Patient</span>
                  <span className="font-bold text-slate-900">{receiptModal.customer?.name || 'Walk-in'}</span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Refund Mode</span>
                  <span className="font-bold text-slate-900">{receiptModal.refund_mode}</span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Type</span>
                  <span className="font-bold text-slate-900">{TYPE_LABELS[receiptModal.refund_type] || receiptModal.refund_type}</span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Refunded Amount</span>
                  <span className="font-black text-rose-600 font-mono text-sm">{formatCurrency(receiptModal.refund_amount)}</span>
                </div>
              </div>

              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Reason</span>
                <p className="text-slate-800 mt-0.5">{receiptModal.reason}</p>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 text-white font-bold cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Credit Note</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
