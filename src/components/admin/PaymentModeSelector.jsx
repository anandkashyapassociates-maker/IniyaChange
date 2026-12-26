import React from 'react';
import { CreditCard } from 'lucide-react';

const FINANCE_OPTIONS = [
  { value: 'Finance - Option-1', label: 'Option-1' },
  { value: 'Finance - Option-2', label: 'Option-2' },
];

const isFinancePaymentMode = (mode) =>
  String(mode || '').trim().toLowerCase().startsWith('finance');

/**
 * Shared 5-channel Payment Mode selector (Cash, UPI, Card, Bank, Finance)
 * with Option-1 / Option-2 dropdown when Finance is selected.
 */
export default function PaymentModeSelector({
  value,
  onChange,
  bankId = 'bank',
  upiLabel = 'UPI / QR',
  variant = 'buttons', // 'buttons' | 'select'
  showIconInSelect = true,
}) {
  const isFinance = isFinancePaymentMode(value);
  const currentFinanceValue = FINANCE_OPTIONS.some((o) => o.value === value)
    ? value
    : '';

  const buttons = [
    { id: 'cash', label: 'Cash' },
    { id: 'upi', label: upiLabel },
    { id: 'card', label: 'Card' },
    { id: bankId, label: 'Bank' },
    { id: 'finance', label: 'Finance' },
  ];

  const handleFinancePick = () => onChange(currentFinanceValue || 'finance');

  return (
    <div className="space-y-2">
      {variant === 'select' ? (
        <div className="relative">
          {showIconInSelect && (
            <CreditCard className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          )}
          <select
            value={isFinance ? 'finance' : value}
            onChange={(e) => {
              const next = e.target.value;
              if (next === 'finance') {
                handleFinancePick();
              } else {
                onChange(next);
              }
            }}
            className={`w-full ${showIconInSelect ? 'pl-9' : 'pl-3'} pr-3 py-2.5 text-xs rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-emerald-500 focus:outline-none`}
          >
            <option value="cash">Cash</option>
            <option value="upi">UPI</option>
            <option value="card">Card</option>
            <option value="bank_transfer">Bank Transfer</option>
            <option value="finance">Finance</option>
            <option value="other">Other</option>
          </select>
        </div>
      ) : (
        <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
          {buttons.map((m) => {
            const active = m.id === 'finance' ? isFinance : value === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => (m.id === 'finance' ? handleFinancePick() : onChange(m.id))}
                className={`py-2 px-1 text-center rounded-xl border text-[11px] font-bold transition-all cursor-pointer ${
                  active
                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {m.label}
              </button>
            );
          })}
        </div>
      )}

      {isFinance && (
        <select
          required
          value={currentFinanceValue}
          onChange={(e) => onChange(e.target.value || 'finance')}
          className="w-full px-3 py-2 text-xs font-semibold rounded-xl border border-amber-300 bg-amber-50/70 text-slate-800 focus:bg-white focus:border-amber-500 focus:outline-hidden focus:ring-2 focus:ring-amber-500/20 cursor-pointer"
        >
          <option value="">Select Option</option>
          {FINANCE_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}

