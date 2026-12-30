import React, { useRef } from 'react';
import { Printer, X, Receipt, Building2, User, CheckCircle2, Users } from 'lucide-react';
import { printElementInIframe } from '../../utils/printDocument';

function numberToWords(amount) {
  const num = Math.floor(Number(amount) || 0);
  if (num === 0) return 'Zero Rupees Only';

  const a = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
    'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen',
  ];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  function inWords(n) {
    if (n < 20) return a[n];
    const digit = n % 10;
    return b[Math.floor(n / 10)] + (digit ? ' ' + a[digit] : '');
  }

  let words = '';
  const crore = Math.floor(num / 10000000);
  const lakh = Math.floor((num % 10000000) / 100000);
  const thousand = Math.floor((num % 100000) / 1000);
  const hundred = Math.floor((num % 1000) / 100);
  const rem = num % 100;

  if (crore) words += inWords(crore) + ' Crore ';
  if (lakh) words += inWords(lakh) + ' Lakh ';
  if (thousand) words += inWords(thousand) + ' Thousand ';
  if (hundred) words += inWords(hundred) + ' Hundred ';
  if (rem) {
    if (words !== '') words += 'and ';
    words += inWords(rem) + ' ';
  }

  return words.trim() + ' Rupees Only';
}

const fmtRs = (val) =>
  `₹${Number(val || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

export default function OpenBookingReceiptModal({ isOpen, onClose, openBooking }) {
  const receiptRef = useRef(null);

  if (!isOpen || !openBooking) return null;

  const clinic = openBooking.clinic || {};
  const customer = openBooking.customer || {};
  const partners = Array.isArray(openBooking.sales_partners) ? openBooking.sales_partners : [];
  const isRefunded = openBooking.status === 'refunded';
  const isConverted = openBooking.status === 'converted';
  const convertedPkgNumber = openBooking.converted_master_appointment?.appointment_number || null;

  const clinicName = clinic.name || 'INIYA CLINIC & OPD CARE';
  const clinicBranch = clinic.branch_name ? `${clinic.branch_name} Branch` : 'Aesthetics & Wellness';
  const clinicCode = clinic.clinic_code || 'INIYA-CLN';
  const clinicLocation =
    [clinic.address, clinic.location, clinic.city, clinic.state, clinic.postal_code].filter(Boolean).join(', ') ||
    '78, Connaught Place, New Delhi';
  const clinicPhone = clinic.phone || '+91 9833003300';
  const clinicEmail = clinic.email || 'care@iniyaclinic.com';

  const bookingDateFormatted = openBooking.booking_date
    ? new Date(openBooking.booking_date).toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : '—';

  const handlePrint = () => {
    printElementInIframe({
      element: receiptRef.current,
      iframeId: 'open-booking-receipt-print-frame',
      title: `Open Booking Receipt - ${openBooking.receipt_number || openBooking.open_booking_number}`,
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-3xl max-w-2xl w-full shadow-2xl border border-slate-200 overflow-hidden my-4">
        {/* Top Modal Controls */}
        <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Receipt className="w-4 h-4 text-emerald-400" />
            <span className="text-xs sm:text-sm font-bold tracking-wide">
              Advance Booking Receipt ({openBooking.receipt_number})
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-bold transition-colors cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print Receipt</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Receipt Sheet */}
        <div className="p-5 sm:p-7 max-h-[80vh] overflow-y-auto bg-white">
          <div ref={receiptRef} className="space-y-5 text-slate-900 text-xs">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b-2 border-slate-900">
              <div>
                <div className="flex items-center gap-2">
                  <Building2 className="w-5 h-5 text-indigo-700 shrink-0" />
                  <h2 className="text-lg font-black uppercase tracking-tight text-slate-900">
                    {clinicName}
                  </h2>
                </div>
                <p className="text-[11px] font-semibold text-indigo-700 mt-0.5">
                  {clinicBranch} • {clinicCode}
                </p>
                <p className="text-[11px] text-slate-500 mt-1 max-w-md">{clinicLocation}</p>
                <p className="text-[11px] text-slate-500">
                  Tel: {clinicPhone} • {clinicEmail}
                </p>
              </div>

              <div className="sm:text-right shrink-0">
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-indigo-50 text-indigo-700 border border-indigo-200">
                  Advance Booking Receipt
                </span>
                <p className="text-[10px] font-bold text-amber-700 mt-1 uppercase tracking-wider">
                  Not a Tax Invoice
                </p>
                <p className="font-mono font-bold text-slate-900 mt-1.5">{openBooking.receipt_number}</p>
                <p className="font-mono text-[11px] text-slate-500">{openBooking.open_booking_number}</p>
                <p className="text-[11px] text-slate-600 mt-0.5">Date: {bookingDateFormatted}</p>
              </div>
            </div>

            {isRefunded && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-bold text-center uppercase tracking-wider text-xs">
                STATUS: REFUNDED {openBooking.refund_note ? `• ${openBooking.refund_note}` : ''}
              </div>
            )}

            {isConverted && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold text-center uppercase tracking-wider text-xs">
                STATUS: CONVERTED TO PACKAGE {convertedPkgNumber ? `(${convertedPkgNumber})` : ''} • INVOICE GENERATED
              </div>
            )}

            {/* Patient & Booking Info */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50/90 p-4 rounded-2xl border border-slate-200/80">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1 mb-1">
                  <User className="w-3 h-3" /> Patient Details
                </p>
                <p className="font-bold text-sm text-slate-900">{customer.name || 'Patient'}</p>
                {customer.mobile && <p className="text-slate-600 font-mono mt-0.5">Mobile: {customer.mobile}</p>}
                {customer.email && <p className="text-slate-500 mt-0.5">{customer.email}</p>}
              </div>
              <div className="sm:text-right">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                  Booking Summary
                </p>
                <p className="font-bold text-slate-900 text-sm">{openBooking.package_name}</p>
                <p className="text-slate-600 mt-0.5">
                  Payment Mode:{' '}
                  <strong className="uppercase text-slate-900">{openBooking.payment_mode}</strong>
                </p>
                {openBooking.admin?.name && (
                  <p className="text-[11px] text-slate-500 mt-0.5">Recorded By: {openBooking.admin.name}</p>
                )}
              </div>
            </div>

            {/* Financial Table */}
            <div className="border border-slate-200 rounded-2xl overflow-hidden">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-100/90 border-b border-slate-200 text-[10px] font-extrabold uppercase tracking-wider text-slate-600">
                    <th className="py-2.5 px-3.5">Description</th>
                    <th className="py-2.5 px-3.5 text-right">Agreed Package Value</th>
                    <th className="py-2.5 px-3.5 text-right">Advance Paid (Incl. GST)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  <tr>
                    <td className="py-3 px-3.5">
                      <p className="font-bold text-slate-900">{openBooking.package_name}</p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Advance Open Package Booking • Services to be finalized upon Package Conversion
                      </p>
                    </td>
                    <td className="py-3 px-3.5 text-right font-mono font-semibold text-slate-700 whitespace-nowrap">
                      {fmtRs(openBooking.package_amount)}
                    </td>
                    <td className="py-3 px-3.5 text-right font-mono font-black text-emerald-700 text-sm whitespace-nowrap">
                      {fmtRs(openBooking.paid_amount)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* GST & Balance Breakdown */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
              <div className="space-y-2">
                <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                    Advance Amount in Words
                  </p>
                  <p className="font-bold text-slate-900 mt-0.5">{numberToWords(openBooking.paid_amount)}</p>
                </div>

                {partners.length > 0 && (
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1 mb-1">
                      <Users className="w-3 h-3" /> Assigned Staff Commission
                    </p>
                    <div className="space-y-1">
                      {partners.map((sp, i) => (
                        <div key={i} className="flex items-center justify-between text-[11px]">
                          <span className="font-semibold text-slate-800">
                            {sp.name} {sp.code ? `(${sp.code})` : ''}
                          </span>
                          <span className="font-mono font-bold text-indigo-700">
                            {Number(sp.service_percentage || 0)}% ({fmtRs(sp.commission_amount)})
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5 font-mono">
                <div className="flex justify-between text-slate-600">
                  <span>Taxable (Before GST):</span>
                  <span className="font-semibold text-slate-800">{fmtRs(openBooking.subtotal_amount)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>GST ({Number(openBooking.gst_percentage || 0)}%):</span>
                  <span className="font-semibold text-indigo-700">{fmtRs(openBooking.gst_amount)}</span>
                </div>
                <div className="flex justify-between pt-1.5 border-t border-slate-200 text-slate-900 font-black text-sm">
                  <span>Total Advance Received:</span>
                  <span className="text-emerald-700">{fmtRs(openBooking.paid_amount)}</span>
                </div>
                <div className="flex justify-between text-[11px] text-amber-700 font-bold pt-1">
                  <span>Remaining vs Package Value:</span>
                  <span>{fmtRs(openBooking.balance_amount)}</span>
                </div>
              </div>
            </div>

            {openBooking.notes && (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-600">
                <strong className="text-slate-800">Notes:</strong> {openBooking.notes}
              </div>
            )}

            {/* Footer Disclaimer */}
            <div className="pt-3 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[10px] text-slate-500">
              <div className="flex items-center gap-1.5 text-emerald-700 font-semibold">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Advance Open Booking Receipt — Final Tax Invoice will be issued upon Package Booking.</span>
              </div>
              <span>Computer generated receipt</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
