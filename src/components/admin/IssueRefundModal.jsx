import React, { useState, useMemo, useEffect } from 'react';
import { X, RotateCcw, AlertCircle, Loader2, PackageCheck, CheckCircle2 } from 'lucide-react';
import refundService from '../../services/refundService';
import { useToast } from '../../context/ToastContext';

const REFUND_MODES = ['Cash', 'UPI', 'Card', 'Bank Transfer'];

export default function IssueRefundModal({
  isOpen,
  onClose,
  onSuccess,
  mode = 'appointment', // 'appointment' | 'retail_product'
  record = null, // MasterAppointment or ProductSale object
}) {
  const toast = useToast();

  const [refundAmount, setRefundAmount] = useState('');
  const [refundMode, setRefundMode] = useState('Cash');
  const [refundDate, setRefundDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [reason, setReason] = useState('');
  const [notes, setNotes] = useState('');
  const [cancelPendingSessions, setCancelPendingSessions] = useState(true);
  const [restockInventory, setRestockInventory] = useState(true);
  const [returnedQuantities, setReturnedQuantities] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const totalPaid = useMemo(() => {
    if (!record) return 0;
    return mode === 'retail_product'
      ? Number(record.paid_amount || 0)
      : Number(record.total_paid || 0);
  }, [record, mode]);

  const alreadyRefunded = useMemo(() => {
    if (!record) return 0;
    return Number(record.total_refunded || 0);
  }, [record]);

  const maxRefundable = useMemo(() => {
    return Math.max(0, Number((totalPaid - alreadyRefunded).toFixed(2)));
  }, [totalPaid, alreadyRefunded]);

  useEffect(() => {
    if (isOpen && record) {
      setRefundAmount(maxRefundable > 0 ? String(maxRefundable) : '0');
      setRefundMode('Cash');
      setRefundDate(new Date().toISOString().slice(0, 10));
      setReason('');
      setNotes('');
      setCancelPendingSessions(true);
      setRestockInventory(true);
      setError('');

      if (mode === 'retail_product') {
        const initQty = {};
        (record.items || []).forEach((it) => {
          initQty[it.id] = 0;
        });
        setReturnedQuantities(initQty);
      }
    }
  }, [isOpen, record, mode, maxRefundable]);

  const saleItems = mode === 'retail_product' ? (record?.items || []) : [];

  const handleItemQtyChange = (item, rawVal) => {
    const maxQty = Math.max(0, Number(item.quantity || 0));
    const parsed = Math.max(0, Math.min(maxQty, parseInt(rawVal || '0', 10) || 0));
    const nextMap = { ...returnedQuantities, [item.id]: parsed };
    setReturnedQuantities(nextMap);

    // Auto-calculate suggested refund from returned item values
    const suggested = saleItems.reduce((sum, it) => {
      const q = Number(nextMap[it.id] || 0);
      if (q <= 0) return sum;
      const perUnit = Number(it.line_total || it.total_price || 0) / Math.max(1, Number(it.quantity || 1));
      return sum + perUnit * q;
    }, 0);
    if (suggested > 0) {
      setRefundAmount(String(Math.min(maxRefundable, Number(suggested.toFixed(2)))));
    }
  };

  if (!isOpen || !record) return null;

  const refLabel =
    mode === 'retail_product'
      ? record.receipt_number || record.sale_number
      : record.appointment_number;

  const bookingKindLabel =
    mode === 'retail_product'
      ? 'Retail Product Sale'
      : record.booking_type === 'counselling'
        ? 'Counselling'
        : (record.package_services || []).length > 0
          ? 'Package'
          : 'Open Booking';

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const amt = Number(refundAmount || 0);
    if (Number.isNaN(amt) || amt <= 0) {
      setError('Please enter a valid refund amount greater than 0.');
      return;
    }
    if (amt > maxRefundable + 0.01) {
      setError(`Refund amount cannot exceed max refundable (₹${maxRefundable.toFixed(2)}).`);
      return;
    }
    if (!reason.trim()) {
      setError('Please enter a refund reason.');
      return;
    }

    setSubmitting(true);
    try {
      let res;
      if (mode === 'retail_product') {
        const returnedItems = saleItems
          .filter((it) => Number(returnedQuantities[it.id] || 0) > 0)
          .map((it) => {
            const q = Number(returnedQuantities[it.id] || 0);
            const perUnit = Number(it.line_total || it.total_price || 0) / Math.max(1, Number(it.quantity || 1));
            return {
              product_id: it.product_id,
              product_name: it.product_name,
              quantity: q,
              amount: Number((perUnit * q).toFixed(2)),
            };
          });

        res = await refundService.issueProductSaleRefund(record.id, {
          refund_amount: amt,
          refund_mode: refundMode,
          refund_date: refundDate,
          reason: reason.trim(),
          notes: notes.trim() || undefined,
          restock_inventory: restockInventory && returnedItems.length > 0,
          returned_items: returnedItems,
        });
      } else {
        const explicitType =
          record.booking_type === 'counselling'
            ? 'counselling'
            : (record.package_services || []).length > 0
              ? 'package'
              : 'open_booking';

        res = await refundService.issueAppointmentRefund(record.id, {
          refund_amount: amt,
          refund_mode: refundMode,
          refund_date: refundDate,
          reason: reason.trim(),
          notes: notes.trim() || undefined,
          cancel_pending_sessions: cancelPendingSessions,
          refund_type: explicitType,
        });
      }

      toast.success(res?.message || 'Refund issued successfully.');
      onSuccess?.(res?.data);
      onClose?.();
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to issue refund.';
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
      <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-xl overflow-hidden text-xs">
        <div className="px-5 py-4 bg-rose-50/70 border-b border-rose-200/80 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-rose-500 to-red-600 text-white flex items-center justify-center shadow-sm">
              <RotateCcw className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900">
                Issue Standard Refund ({bookingKindLabel})
              </h3>
              <p className="text-[11px] text-slate-600 font-mono">
                Ref: {refLabel} &bull; {record.customer?.name || 'Patient'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-rose-100/70 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
          {/* Paid / Refunded Summary Strip */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200/80">
              <span className="text-[10px] font-bold uppercase text-slate-400 block">Total Paid</span>
              <span className="text-sm font-black text-slate-900 font-mono">
                ₹{totalPaid.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
            </div>
            <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200/80">
              <span className="text-[10px] font-bold uppercase text-slate-400 block">Already Refunded</span>
              <span className="text-sm font-black text-rose-600 font-mono">
                ₹{alreadyRefunded.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
            </div>
            <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200/80">
              <span className="text-[10px] font-bold uppercase text-emerald-700 block">Max Refundable</span>
              <span className="text-sm font-black text-emerald-700 font-mono">
                ₹{maxRefundable.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Retail Item-wise Return (if retail_product) */}
          {mode === 'retail_product' && saleItems.length > 0 && (
            <div className="space-y-2 p-3 rounded-2xl bg-slate-50 border border-slate-200/80">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase text-slate-700 flex items-center gap-1.5">
                  <PackageCheck className="w-3.5 h-3.5 text-indigo-600" />
                  Returned Products (Optional Restock)
                </span>
                <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={restockInventory}
                    onChange={(e) => setRestockInventory(e.target.checked)}
                    className="rounded border-slate-300 text-indigo-600"
                  />
                  <span>Restock to Inventory</span>
                </label>
              </div>
              <div className="space-y-1.5">
                {saleItems.map((it) => (
                  <div
                    key={it.id}
                    className="flex items-center justify-between gap-2 bg-white px-3 py-2 rounded-xl border border-slate-200/70"
                  >
                    <div className="min-w-0">
                      <span className="font-semibold text-slate-800 block truncate">{it.product_name}</span>
                      <span className="text-[10px] text-slate-400">
                        Sold Qty: {it.quantity} &bull; ₹{Number(it.line_total || it.total_price || 0).toFixed(2)}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-[10px] font-bold text-slate-500">Return Qty:</span>
                      <input
                        type="number"
                        min={0}
                        max={it.quantity}
                        value={returnedQuantities[it.id] ?? 0}
                        onChange={(e) => handleItemQtyChange(it, e.target.value)}
                        className="w-16 px-2 py-1 border border-slate-300 rounded-lg text-center font-bold font-mono"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">
                Refund Amount (₹) <span className="text-rose-500">*</span>
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                max={maxRefundable}
                value={refundAmount}
                onChange={(e) => setRefundAmount(e.target.value)}
                required
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-bold font-mono text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-rose-500/20"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">
                Refund Mode <span className="text-rose-500">*</span>
              </label>
              <select
                value={refundMode}
                onChange={(e) => setRefundMode(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-rose-500/20"
              >
                {REFUND_MODES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">
                Refund Date <span className="text-rose-500">*</span>
              </label>
              <input
                type="date"
                value={refundDate}
                onChange={(e) => setRefundDate(e.target.value)}
                required
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-rose-500/20"
              />
            </div>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">
              Refund Reason <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Patient cancelled remaining sessions / Product returned"
              required
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-rose-500/20"
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">Notes (Optional)</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Additional audit remarks..."
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-rose-500/20"
            />
          </div>

          {mode !== 'retail_product' && (
            <label className="flex items-center gap-2 p-3 rounded-xl bg-amber-50/70 border border-amber-200/80 text-[11px] font-semibold text-amber-900 cursor-pointer">
              <input
                type="checkbox"
                checked={cancelPendingSessions}
                onChange={(e) => setCancelPendingSessions(e.target.checked)}
                className="rounded border-amber-400 text-rose-600"
              />
              <span>Cancel remaining pending sessions &amp; reverse proportional staff Biz Volume automatically</span>
            </label>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || maxRefundable <= 0}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold shadow-sm disabled:opacity-50 cursor-pointer"
            >
              {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
              <span>{submitting ? 'Processing...' : 'Confirm & Issue Refund'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
