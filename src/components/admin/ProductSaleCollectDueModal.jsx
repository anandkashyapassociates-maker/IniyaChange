import React, { useState, useMemo } from 'react';
import {
  X,
  ReceiptIndianRupee,
  Wallet,
  Users,
  History,
  CheckCircle2,
} from 'lucide-react';
import sellingProductService from '../../services/sellingProductService';
import { useToast } from '../../context/ToastContext';

export default function ProductSaleCollectDueModal({
  sale,
  onClose,
  onSuccess,
}) {
  const toast = useToast();

  const totalAmount = Number(sale?.total_amount || 0);
  const alreadyPaid = Number(sale?.paid_amount || 0);
  const dueBalance = Math.max(0, Number((totalAmount - alreadyPaid).toFixed(2)));

  const [amount, setAmount] = useState(() => (dueBalance > 0 ? String(dueBalance) : ''));
  const [discountAmount, setDiscountAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [paymentMode, setPaymentMode] = useState('cash');
  const [paymentNotes, setPaymentNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const parsedAmount = parseFloat(amount) || 0;
  const parsedDiscount = parseFloat(discountAmount) || 0;
  const totalSettling = Number((parsedAmount + parsedDiscount).toFixed(2));
  const exceedsDue = totalSettling > dueBalance + 0.009;
  const newBalanceAfter = Math.max(0, Number((dueBalance - totalSettling).toFixed(2)));

  const assignedPartners = useMemo(
    () => (Array.isArray(sale?.sales_partner_commissions) ? sale.sales_partner_commissions : []),
    [sale]
  );

  const paymentsHistory = useMemo(
    () => (Array.isArray(sale?.payments) ? sale.payments : []),
    [sale]
  );

  const handleAmountChange = (val) => {
    if (val === '') {
      setAmount('');
      return;
    }
    const num = parseFloat(val);
    if (!Number.isNaN(num)) {
      if (num < 0) {
        setAmount('');
        return;
      }
      const maxAllowed = Math.max(0, Number((dueBalance - parsedDiscount).toFixed(2)));
      if (num > maxAllowed) {
        setAmount(maxAllowed > 0 ? String(maxAllowed) : '');
        return;
      }
    }
    setAmount(val);
  };

  const handleDiscountChange = (val) => {
    if (val === '') {
      setDiscountAmount('');
      return;
    }
    const disc = parseFloat(val);
    if (!Number.isNaN(disc)) {
      if (disc < 0) {
        setDiscountAmount('');
        return;
      }
      const clampedDisc = disc > dueBalance ? dueBalance : disc;
      setDiscountAmount(disc > dueBalance ? String(clampedDisc) : val);
      const currRecv = parseFloat(amount) || 0;
      if (currRecv + clampedDisc > dueBalance) {
        const capped = Math.max(0, Number((dueBalance - clampedDisc).toFixed(2)));
        setAmount(capped > 0 ? String(capped) : '');
      }
      return;
    }
    setDiscountAmount(val);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (parsedAmount < 0 || parsedDiscount < 0) {
      toast.warning('Amount and discount cannot be negative.');
      return;
    }
    if (totalSettling <= 0) {
      toast.warning('Please enter a received amount or discount greater than 0.');
      return;
    }
    if (totalSettling > dueBalance + 0.01) {
      toast.warning(
        `Amount + discount (₹${totalSettling.toLocaleString('en-IN')}) exceeds the remaining balance of ₹${dueBalance.toLocaleString('en-IN')}.`
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        amount: parsedAmount,
        discount_amount: parsedDiscount,
        payment_date: paymentDate || new Date().toISOString().split('T')[0],
        payment_mode: paymentMode,
        payment_notes: paymentNotes.trim() || undefined,
      };

      const res = await sellingProductService.collectSalePayment(sale.id, payload);
      toast.success(res.message || 'Due payment recorded successfully!');
      if (onSuccess) {
        onSuccess(res.sale);
      }
      onClose();
    } catch (err) {
      const firstErr = err.response?.data?.errors
        ? Object.values(err.response.data.errors).flat()[0]
        : null;
      toast.error(firstErr || err.response?.data?.message || 'Failed to record due payment.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!sale) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/75 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-3xl overflow-hidden border border-slate-200 max-h-[94vh] flex flex-col">
        {/* Modal Header */}
        <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between shrink-0 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center justify-center">
              <Wallet className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold tracking-wide">
                Collect Due Payment • {sale.receipt_number}
              </h3>
              <p className="text-[11px] text-slate-400">
                Patient: {sale.customer?.name || 'Patient'} ({sale.customer?.mobile || 'N/A'})
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-5 text-xs">
          {/* Bill Summary Strip */}
          <div className="grid grid-cols-3 gap-3">
            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                Total Bill
              </span>
              <span className="text-base font-black font-mono text-slate-900 mt-0.5 block">
                ₹{totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </span>
            </div>
            <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200">
              <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 block">
                Already Paid
              </span>
              <span className="text-base font-black font-mono text-emerald-700 mt-0.5 block">
                ₹{alreadyPaid.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </span>
            </div>
            <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200">
              <span className="text-[10px] font-bold uppercase tracking-wider text-rose-700 block">
                Remaining Due
              </span>
              <span className="text-base font-black font-mono text-rose-700 mt-0.5 block">
                ₹{dueBalance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </span>
            </div>
          </div>

          {/* Read-only Assigned Sales Partner & Commission (from Creation) */}
          {assignedPartners.length > 0 && (
            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-emerald-600" />
                <span>Assigned Staff &amp; Commission (Locked from Bill Creation)</span>
              </span>
              <div className="flex flex-wrap gap-2 pt-0.5">
                {assignedPartners.map((sp, idx) => {
                  const pct = Number(sp.product_percentage || 0);
                  const thisInstallmentComm = (parsedAmount * pct) / 100;
                  return (
                    <span
                      key={idx}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white border border-slate-200 text-[11px] text-slate-700"
                    >
                      <strong className="text-slate-900">{sp.name || 'Partner'}</strong>
                      <span className="font-mono text-slate-500">({pct}%)</span>
                      <span className="font-mono font-bold text-emerald-700">
                        +₹{thisInstallmentComm.toFixed(2)}
                      </span>
                    </span>
                  );
                })}
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Received Amount & Due Discount */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 p-4 rounded-2xl bg-emerald-50/40 border border-emerald-200/80">
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-slate-700">
                    Received Amount (₹) *
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const maxRecv = Math.max(0, Number((dueBalance - parsedDiscount).toFixed(2)));
                      setAmount(maxRecv > 0 ? String(maxRecv) : '');
                    }}
                    className="text-[10px] font-bold text-emerald-700 hover:underline cursor-pointer"
                  >
                    Fill Max
                  </button>
                </div>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-xs">
                    ₹
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max={Math.max(0, Number((dueBalance - parsedDiscount).toFixed(2)))}
                    value={amount}
                    onChange={(e) => handleAmountChange(e.target.value)}
                    placeholder="0.00"
                    className={`w-full pl-7 pr-3 py-2 text-xs bg-white border rounded-xl focus:outline-hidden focus:ring-2 font-mono font-bold text-slate-900 ${
                      exceedsDue
                        ? 'border-rose-400 focus:ring-rose-500/20'
                        : 'border-slate-300 focus:ring-emerald-500/20'
                    }`}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-bold uppercase tracking-wider text-slate-700 block">
                  Discount on Due (₹) <span className="text-slate-400 font-normal">(Optional)</span>
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-amber-500 font-bold text-xs">
                    ₹
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max={dueBalance}
                    value={discountAmount}
                    onChange={(e) => handleDiscountChange(e.target.value)}
                    placeholder="0.00"
                    className="w-full pl-7 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-amber-500/20 font-mono font-bold text-amber-700"
                  />
                </div>
              </div>

              <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-600 border-t border-emerald-200/70">
                <span>
                  Settling Now: <strong className={`font-mono ${exceedsDue ? 'text-rose-700' : 'text-slate-900'}`}>₹{totalSettling.toFixed(2)}</strong>
                </span>
                <span>
                  Balance After:{' '}
                  <strong
                    className={`font-mono ${
                      newBalanceAfter <= 0.01 ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {newBalanceAfter <= 0.01 ? '₹0.00 (Paid)' : `₹${newBalanceAfter.toFixed(2)}`}
                  </strong>
                </span>
              </div>
              {exceedsDue && (
                <div className="sm:col-span-2 text-[11px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-1.5">
                  Received amount + discount cannot exceed remaining due balance (₹{dueBalance.toFixed(2)}).
                </div>
              )}
            </div>

            {/* Payment Date & Mode */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1">
                <label className="text-[10px] font-bold uppercase tracking-wider text-slate-600 block">
                  Payment Date *
                </label>
                <input
                  type="date"
                  value={paymentDate}
                  onChange={(e) => setPaymentDate(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-bold uppercase tracking-wider text-slate-600 block">
                  Payment Mode *
                </label>
                <div className="grid grid-cols-4 gap-1.5">
                  {[
                    { id: 'cash', label: 'Cash' },
                    { id: 'upi', label: 'UPI' },
                    { id: 'card', label: 'Card' },
                    { id: 'bank_transfer', label: 'Bank' },
                  ].map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setPaymentMode(m.id)}
                      className={`py-2 px-1 rounded-xl border text-[11px] font-bold transition-all cursor-pointer ${
                        paymentMode === m.id
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Notes */}
            <div className="space-y-1">
              <label className="text-[10px] font-bold uppercase tracking-wider text-slate-600 block">
                Payment Remark (Optional)
              </label>
              <input
                type="text"
                value={paymentNotes}
                onChange={(e) => setPaymentNotes(e.target.value)}
                placeholder="e.g. Remaining balance received via UPI"
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20"
              />
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-200 hover:bg-slate-300 rounded-xl cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting || totalSettling <= 0 || exceedsDue}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold text-white bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 rounded-xl shadow-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isSubmitting ? (
                  <span>Recording...</span>
                ) : (
                  <>
                    <ReceiptIndianRupee className="w-4 h-4" />
                    <span>
                      {parsedAmount > 0
                        ? `Record ₹${parsedAmount.toLocaleString('en-IN')}`
                        : `Record Discount ₹${parsedDiscount.toLocaleString('en-IN')}`}
                    </span>
                  </>
                )}
              </button>
            </div>
          </form>

          {/* Existing Installment History */}
          {paymentsHistory.length > 0 && (
            <div className="pt-3 border-t border-slate-200 space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-700">
                <History className="w-3.5 h-3.5 text-blue-600" />
                <span>Previous Installments ({paymentsHistory.length})</span>
              </div>
              <div className="border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead>
                    <tr className="bg-slate-100 text-[10px] font-bold uppercase text-slate-600 border-b border-slate-200">
                      <th className="py-2 px-2.5">Receipt #</th>
                      <th className="py-2 px-2.5">Date</th>
                      <th className="py-2 px-2.5">Mode</th>
                      <th className="py-2 px-2.5 text-right">Paid</th>
                      <th className="py-2 px-2.5 text-right">Balance After</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {paymentsHistory.map((p) => (
                      <tr key={p.id}>
                        <td className="py-2 px-2.5 font-mono font-bold text-blue-700">{p.receipt_number}</td>
                        <td className="py-2 px-2.5 text-slate-600">{p.payment_date}</td>
                        <td className="py-2 px-2.5 uppercase font-mono text-[10px]">{p.payment_mode}</td>
                        <td className="py-2 px-2.5 text-right font-mono font-bold text-emerald-700">
                          ₹{Number(p.amount || 0).toFixed(2)}
                        </td>
                        <td className="py-2 px-2.5 text-right font-mono text-slate-600">
                          {Number(p.balance_remaining || 0) <= 0.01 ? (
                            <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                              <CheckCircle2 className="w-3 h-3" /> ₹0.00
                            </span>
                          ) : (
                            `₹${Number(p.balance_remaining || 0).toFixed(2)}`
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
