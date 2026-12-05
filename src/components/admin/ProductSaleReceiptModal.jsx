import React, { useRef } from 'react';
import {
  Printer,
  X,
  CheckCircle2,
  Clock,
  User,
  ShieldCheck,
  Phone,
  Mail,
  MapPin,
  Package,
  ShoppingBag,
} from 'lucide-react';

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

export default function ProductSaleReceiptModal({ isOpen, onClose, sale }) {
  const receiptRef = useRef(null);

  if (!isOpen || !sale) return null;

  const customer = sale.customer || {};
  const clinic = sale.clinic || {};
  const admin = sale.admin || {};
  const salesMember = sale.sales_member || sale.salesMember || null;
  const items = Array.isArray(sale.items) ? sale.items : [];

  const clinicName = clinic.name || 'INIYA CLINIC & OPD CARE';
  const clinicBranch = clinic.branch_name ? `${clinic.branch_name} Branch` : 'Aesthetics, Wellness & Pharmacy Care';
  const clinicCode = clinic.clinic_code || 'INIYA-CLN-0001';
  const fullClinicLocation = [
    clinic.address,
    clinic.location,
    clinic.city,
    clinic.state,
    clinic.postal_code,
  ].filter(Boolean).join(', ') || 'Iniya Wellness & Clinical Store';
  const clinicPhone = clinic.phone || clinic.alternate_phone || '+91 9833003300';
  const clinicEmail = clinic.email || 'care@iniyaclinic.com';

  const receiptNumber = sale.receipt_number || `RCP-PRD-${String(sale.id).padStart(5, '0')}`;
  const saleNumber = sale.sale_number || `SL-${String(sale.id).padStart(5, '0')}`;

  const saleDateFormatted = sale.sale_date
    ? new Date(sale.sale_date).toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : new Date().toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });

  const subtotal = Number(sale.subtotal || 0);
  const discountAmount = Number(sale.discount_amount || 0);
  const taxAmount = Number(sale.tax_amount || 0);
  const totalAmount = Number(sale.total_amount || 0);
  const paidAmount = Number(sale.paid_amount ?? totalAmount);
  const balanceDue = Math.max(0, totalAmount - paidAmount);
  const isPaid = balanceDue <= 0.01;

  const handlePrint = () => {
    const printElement = receiptRef.current;
    if (!printElement) return;

    const oldIframe = document.getElementById('product-receipt-print-frame');
    if (oldIframe) oldIframe.remove();

    const iframe = document.createElement('iframe');
    iframe.id = 'product-receipt-print-frame';
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.style.zIndex = '-9999';
    document.body.appendChild(iframe);

    const styles = Array.from(document.querySelectorAll('link[rel="stylesheet"], style'))
      .map((s) => s.outerHTML)
      .join('\n');

    const doc = iframe.contentWindow.document;
    doc.open();
    doc.write(`
      <!DOCTYPE html>
      <html lang="en">
        <head>
          <meta charset="utf-8" />
          <title>${receiptNumber} - ${customer.name || 'Patient'} Product Receipt</title>
          ${styles}
          <style>
            @page { size: A4 portrait; margin: 0 !important; }
            *, *::before, *::after {
              box-sizing: border-box !important;
              -webkit-print-color-adjust: exact !important;
              print-color-adjust: exact !important;
            }
            html, body {
              margin: 0 !important;
              padding: 0 !important;
              width: 210mm !important;
              background: #ffffff !important;
            }
            .receipt-print-canvas {
              width: 210mm !important;
              margin: 0 auto !important;
              padding: 10mm 12mm !important;
              background: #ffffff !important;
            }
          </style>
        </head>
        <body>
          <div class="receipt-print-canvas">
            ${printElement.innerHTML}
          </div>
        </body>
      </html>
    `);
    doc.close();

    setTimeout(() => {
      iframe.contentWindow.focus();
      iframe.contentWindow.print();
    }, 350);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/75 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-4xl overflow-hidden border border-slate-200 max-h-[94vh] flex flex-col">
        {/* Top Modal Controls */}
        <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between shrink-0 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center justify-center">
              <ShoppingBag className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold tracking-wide">
                Patient Product Sale Receipt • {receiptNumber}
              </h3>
              <p className="text-[11px] text-slate-400">
                Stock automatically deducted from Selling Product Stock Ledger
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 text-white text-xs font-bold shadow-md transition-all cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Print Receipt</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Printable Receipt Canvas */}
        <div className="p-4 sm:p-7 overflow-y-auto bg-slate-100/70">
          <div
            ref={receiptRef}
            className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 shadow-sm space-y-6 text-slate-800"
          >
            {/* Clinic Header */}
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b-2 border-slate-900/10">
              <div className="flex items-start gap-3.5">
                <img
                  src="/logo-gold.png"
                  alt={clinicName}
                  className="h-14 w-auto object-contain bg-slate-900 rounded-xl p-1.5 shrink-0"
                />
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-lg font-black font-display text-slate-900 tracking-tight uppercase">
                      {clinicName}
                    </h2>
                    <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-mono font-bold">
                      {clinicCode}
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-teal-700 mt-0.5">{clinicBranch}</p>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 mt-1.5">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3 h-3 text-slate-400" />
                      {fullClinicLocation}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Phone className="w-3 h-3 text-slate-400" />
                      {clinicPhone}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Mail className="w-3 h-3 text-slate-400" />
                      {clinicEmail}
                    </span>
                  </div>
                </div>
              </div>

              <div className="text-left sm:text-right shrink-0">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold uppercase tracking-wider">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Product Sale Receipt
                </span>
                <div className="mt-2 space-y-0.5 text-xs">
                  <p className="font-mono font-bold text-slate-900">Receipt #: {receiptNumber}</p>
                  <p className="font-mono text-slate-500 text-[11px]">Sale #: {saleNumber}</p>
                  <p className="text-slate-600 font-medium">Date: {saleDateFormatted}</p>
                </div>
              </div>
            </div>

            {/* Patient & Billing Metadata */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-2xl bg-slate-50/90 border border-slate-200/80 text-xs">
              <div className="space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                  Billed To (Patient Details)
                </span>
                <div className="flex items-center gap-2 font-bold text-slate-900 text-sm">
                  <User className="w-4 h-4 text-blue-600" />
                  <span>{customer.name || 'Patient'}</span>
                </div>
                <p className="text-slate-600 font-mono">
                  Mobile: {customer.mobile || 'N/A'}
                  {customer.gender ? ` • ${customer.gender}` : ''}
                  {customer.age ? ` • ${customer.age} yrs` : ''}
                </p>
                {customer.address && (
                  <p className="text-slate-500 text-[11px]">{customer.address}</p>
                )}
              </div>

              <div className="space-y-1 sm:text-right">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                  Payment &amp; Fulfillment Details
                </span>
                <p className="text-slate-700">
                  Payment Mode:{' '}
                  <strong className="uppercase font-mono text-slate-900">{sale.payment_mode}</strong>
                </p>
                <p className="text-slate-700">
                  Status:{' '}
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                      isPaid
                        ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                        : 'bg-amber-100 text-amber-800 border border-amber-200'
                    }`}
                  >
                    {isPaid ? <CheckCircle2 className="w-3 h-3" /> : <Clock className="w-3 h-3" />}
                    {sale.payment_status || (isPaid ? 'Paid' : 'Partial')}
                  </span>
                </p>
                <p className="text-slate-500 text-[11px]">
                  Issued By: <strong className="text-slate-700">{admin.name || 'Clinic Admin'}</strong>
                  {salesMember && !(Array.isArray(sale.sales_partner_commissions) && sale.sales_partner_commissions.length > 0)
                    ? ` • Sales: ${salesMember.name}`
                    : ''}
                </p>
                {Array.isArray(sale.sales_partner_commissions) && sale.sales_partner_commissions.length > 0 && (
                  <p className="text-slate-500 text-[11px]">
                    Staff:{' '}
                    <strong className="text-slate-700">
                      {sale.sales_partner_commissions
                        .map((c) => c.name || 'Partner')
                        .join(', ')}
                    </strong>
                  </p>
                )}
              </div>
            </div>

            {/* Line Items Table */}
            <div className="overflow-x-auto rounded-2xl border border-slate-200">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-900 text-white text-[10px] uppercase tracking-wider">
                    <th className="py-3 px-3 text-center w-12">Sr.</th>
                    <th className="py-3 px-3">Product Description</th>
                    <th className="py-3 px-3 text-center">Qty</th>
                    <th className="py-3 px-3 text-right">Unit Price</th>
                    <th className="py-3 px-3 text-center">GST (%)</th>
                    <th className="py-3 px-3 text-right">Discount</th>
                    <th className="py-3 px-3 text-right">Line Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {items.map((item, idx) => {
                    const cat = item.product?.category?.name;
                    const subCat = item.product?.sub_category?.name || item.product?.subCategory?.name;
                    const brand = item.product?.brand?.name;
                    const itemGst = item.gst_percentage ?? item.product?.gst_percentage;

                    return (
                      <tr key={item.id || idx} className="hover:bg-slate-50/70">
                        <td className="py-3 px-3 text-center font-mono text-slate-500">
                          {idx + 1}
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-bold text-slate-900 flex items-center gap-1.5">
                            <Package className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                            <span>{item.product_name}</span>
                          </div>
                          {(cat || subCat || brand || item.product?.sku) && (
                            <p className="text-[10px] text-slate-500 mt-0.5 pl-5">
                              {[cat, subCat, brand].filter(Boolean).join(' • ')}
                              {item.product?.sku ? ` (SKU: ${item.product.sku})` : ''}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-3 text-center font-mono font-bold text-slate-800">
                          {item.quantity} {item.business_unit || item.product?.business_unit || 'Unit'}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-slate-700">
                          ₹{Number(item.unit_price || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </td>
                        <td className="py-3 px-3 text-center font-mono text-slate-600">
                          {itemGst !== null && itemGst !== undefined ? (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200/70 text-[10px] font-bold">
                              {Number(itemGst)}%
                            </span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-slate-500">
                          ₹{Number(item.discount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-bold text-slate-900">
                          ₹{Number(item.total_price || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Totals & Amount in Words */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-start">
              <div className="sm:col-span-7 space-y-2 text-xs">
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                    Amount in Words
                  </span>
                  <p className="font-semibold text-slate-800 mt-0.5">
                    {numberToWords(totalAmount)}
                  </p>
                </div>
                {sale.notes && (
                  <div className="p-3 rounded-xl bg-amber-50/50 border border-amber-200/70 text-[11px] text-slate-600">
                    <strong className="text-slate-700">Remarks:</strong> {sale.notes}
                  </div>
                )}
              </div>

              <div className="sm:col-span-5 p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal</span>
                  <span className="font-mono font-semibold">₹{subtotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                </div>
                {discountAmount > 0 && (
                  <div className="flex justify-between text-rose-600">
                    <span>Overall Discount</span>
                    <span className="font-mono font-semibold">- ₹{discountAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                  </div>
                )}
                {taxAmount > 0 && (
                  <div className="flex justify-between text-slate-600">
                    <span>Tax / GST</span>
                    <span className="font-mono font-semibold">+ ₹{taxAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                  </div>
                )}
                <div className="pt-2 border-t border-slate-200 flex justify-between text-sm font-black text-slate-900">
                  <span>Grand Total</span>
                  <span className="font-mono">₹{totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                </div>
                <div className="flex justify-between text-emerald-700 font-bold">
                  <span>Amount Paid</span>
                  <span className="font-mono">₹{paidAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                </div>
                {balanceDue > 0.01 && (
                  <div className="flex justify-between text-rose-700 font-bold">
                    <span>Balance Due</span>
                    <span className="font-mono">₹{balanceDue.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                  </div>
                )}
              </div>
            </div>

            {/* Footer Signature */}
            {Array.isArray(sale.payments) && sale.payments.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Payment Installments ({sale.payments.length})
                </h4>
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-left border-collapse text-[11px]">
                    <thead>
                      <tr className="bg-slate-100 text-[10px] font-bold uppercase text-slate-600 border-b border-slate-200">
                        <th className="py-2 px-2.5">Installment Receipt #</th>
                        <th className="py-2 px-2.5">Date</th>
                        <th className="py-2 px-2.5">Mode</th>
                        <th className="py-2 px-2.5 text-right">Received</th>
                        <th className="py-2 px-2.5 text-right">Discount</th>
                        <th className="py-2 px-2.5 text-right">Balance After</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {sale.payments.map((pay) => (
                        <tr key={pay.id}>
                          <td className="py-2 px-2.5 font-mono font-bold text-blue-700">{pay.receipt_number}</td>
                          <td className="py-2 px-2.5 text-slate-600">{pay.payment_date}</td>
                          <td className="py-2 px-2.5 uppercase font-mono text-[10px]">{pay.payment_mode}</td>
                          <td className="py-2 px-2.5 text-right font-mono font-bold text-emerald-700">
                            ₹{Number(pay.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </td>
                          <td className="py-2 px-2.5 text-right font-mono text-amber-700">
                            {Number(pay.discount_amount || 0) > 0
                              ? `₹${Number(pay.discount_amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`
                              : '—'}
                          </td>
                          <td className="py-2 px-2.5 text-right font-mono text-slate-600">
                            ₹{Number(pay.balance_remaining || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div className="pt-5 border-t border-slate-200 flex flex-col sm:flex-row items-start sm:items-end justify-between gap-4 text-[11px] text-slate-500">
              <div>
                <p className="font-semibold text-slate-700">Thank you for choosing {clinicName}.</p>
                <p>Computer-generated product sale receipt • Stock ledger synchronized.</p>
              </div>
              <div className="text-right">
                <div className="w-40 border-b border-slate-300 mb-1 h-6" />
                <span className="font-semibold text-slate-700">Authorized Signatory</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
