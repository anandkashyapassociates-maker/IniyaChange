import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Printer,
  Search,
  RefreshCw,
  User,
  Package,
  IndianRupee,
  History,
  Plus,
  RotateCcw,
} from 'lucide-react';
import IssueRefundModal from '../../../components/admin/IssueRefundModal';
import DataTable from '../../../components/DataTable';
import ProductSaleReceiptModal from '../../../components/admin/ProductSaleReceiptModal';
import ProductSaleCollectDueModal from '../../../components/admin/ProductSaleCollectDueModal';
import sellingProductService from '../../../services/sellingProductService';
import { useToast } from '../../../context/ToastContext';
import { useAdminAuth } from '../../../features/auth/AdminAuthContext';

export default function SellingProductBillingHistoryPage() {
  const toast = useToast();
  const { hasPermission } = useAdminAuth();
  const canSellProduct = hasPermission('retail_products.sell');
  const canCollectDue = hasPermission('retail_products.history.collect_due');

  // Filter options
  const [customers, setCustomers] = useState([]);
  const [products, setProducts] = useState([]);

  // Sales History State
  const [sales, setSales] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [metrics, setMetrics] = useState({
    total_sales: 0,
    today_sales: 0,
    total_units_sold: 0,
    total_revenue: 0,
    today_revenue: 0,
  });
  const [isLoadingSales, setIsLoadingSales] = useState(true);
  const [filterSearch, setFilterSearch] = useState('');
  const [filterCustomerId, setFilterCustomerId] = useState('');
  const [filterProductId, setFilterProductId] = useState('');
  const [filterPaymentStatus, setFilterPaymentStatus] = useState('all');
  const [page, setPage] = useState(1);

  // Modals
  const [receiptModal, setReceiptModal] = useState({
    isOpen: false,
    sale: null,
  });
  const [refundModal, setRefundModal] = useState({
    isOpen: false,
    sale: null,
  });
  const [collectModal, setCollectModal] = useState({
    isOpen: false,
    sale: null,
  });

  const fetchFilterOptions = useCallback(async () => {
    try {
      const res = await sellingProductService.getSaleOptions();
      setCustomers(res?.customers || []);
      setProducts(res?.products || []);
    } catch (err) {
      console.error('Failed to load filter options:', err);
    }
  }, []);

  const fetchSalesHistory = useCallback(async () => {
    setIsLoadingSales(true);
    try {
      const params = { page, per_page: 10 };
      if (filterSearch.trim()) params.search = filterSearch.trim();
      if (filterCustomerId) params.customer_id = filterCustomerId;
      if (filterProductId) params.product_id = filterProductId;
      if (filterPaymentStatus !== 'all') params.payment_status = filterPaymentStatus;

      const res = await sellingProductService.getSales(params);
      setSales(res?.data || []);
      setPagination(res?.pagination || null);
      if (res?.metrics) setMetrics(res.metrics);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load billing history.');
    } finally {
      setIsLoadingSales(false);
    }
  }, [page, filterSearch, filterCustomerId, filterProductId, filterPaymentStatus, toast]);

  useEffect(() => {
    fetchFilterOptions();
  }, [fetchFilterOptions]);

  useEffect(() => {
    fetchSalesHistory();
  }, [fetchSalesHistory]);

  const salesColumns = [
    {
      header: 'SR. NO.',
      className: 'w-[65px] text-center',
      render: (_, index) => (
        <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-slate-100 text-slate-600 font-mono text-[11px] font-semibold">
          {(pagination?.from || 1) + index}
        </span>
      ),
    },
    {
      header: 'RECEIPT & DATE',
      className: 'w-[15%]',
      render: (s) => (
        <div>
          <span className="text-xs font-mono font-bold text-emerald-700 block">
            {s.receipt_number}
          </span>
          <span className="text-[10px] text-slate-400 font-mono">
            {s.sale_number} •{' '}
            {s.sale_date
              ? new Date(s.sale_date).toLocaleDateString('en-GB', {
                  day: '2-digit',
                  month: 'short',
                  year: 'numeric',
                })
              : '—'}
          </span>
        </div>
      ),
    },
    {
      header: 'PATIENT DETAILS',
      className: 'w-[16%]',
      render: (s) => (
        <div className="min-w-0">
          <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5 truncate">
            <User className="w-3.5 h-3.5 text-blue-600 shrink-0" />
            <span className="truncate">{s.customer?.name || 'Patient'}</span>
          </span>
          <span className="text-[11px] text-slate-500 font-mono block pl-5">
            {s.customer?.mobile || '—'}
          </span>
        </div>
      ),
    },
    {
      header: 'PRODUCTS SOLD (AUTO LESS)',
      className: 'w-[22%]',
      render: (s) => (
        <div className="flex flex-wrap gap-1.5">
          {(s.items || []).map((item) => {
            const gstVal = item.gst_percentage ?? item.product?.gst_percentage;
            return (
              <span
                key={item.id}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200/80 text-[11px] font-medium"
              >
                <Package className="w-3 h-3 text-emerald-600 shrink-0" />
                <span>{item.product_name}</span>
                <strong className="font-mono text-emerald-900">
                  × {item.quantity} {item.business_unit || ''}
                </strong>
                {gstVal !== null && gstVal !== undefined && (
                  <span className="ml-0.5 px-1.5 py-0.2 rounded bg-blue-50 text-blue-700 border border-blue-200/70 font-mono text-[9px] font-bold">
                    GST {Number(gstVal)}%
                  </span>
                )}
              </span>
            );
          })}
        </div>
      ),
    },
    {
      header: 'TOTAL & PAID',
      className: 'w-[13%]',
      render: (s) => {
        const totalAmt = Number(s.total_amount || 0);
        const paidAmt = Number(s.paid_amount || 0);
        const dueAmt = Math.max(0, totalAmt - paidAmt);
        return (
          <div className="font-mono text-xs">
            <span className="font-black text-slate-900 block">
              ₹{totalAmt.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </span>
            <span className="text-[10px] text-emerald-700 block">
              Paid: ₹{paidAmt.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </span>
            {dueAmt > 0.01 && (
              <span className="text-[10px] font-bold text-rose-600 block">
                Due: ₹{dueAmt.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </span>
            )}
          </div>
        );
      },
    },
    {
      header: 'PAYMENT',
      className: 'w-[10%]',
      render: (s) => (
        <div className="space-y-1">
          <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-mono text-[10px] font-bold uppercase">
            {s.payment_mode}
          </span>
          <span
            className={`block w-fit px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
              s.payment_status === 'paid'
                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                : 'bg-amber-50 text-amber-700 border border-amber-200'
            }`}
          >
            {s.payment_status}
          </span>
        </div>
      ),
    },
    // {
    //   header: 'STAFF & COMM.',
    //   className: 'w-[13%]',
    //   render: (s) => {
    //     const comms = Array.isArray(s.sales_partner_commissions) ? s.sales_partner_commissions : [];
    //     if (comms.length > 0) {
    //       return (
    //         <div className="space-y-0.5">
    //           {comms.map((c, idx) => (
    //             <div key={idx} className="text-[10px] text-slate-600 leading-tight">
    //               <span className="font-semibold text-slate-800">{c.name || 'Partner'}:</span>{' '}
    //               <span className="font-mono font-bold text-emerald-700">
    //                 ₹{Number(c.commission_amount || c.product_commission_amount || 0).toFixed(2)}
    //               </span>{' '}
    //               <span className="text-slate-400">({c.product_percentage ?? 0}%)</span>
    //             </div>
    //           ))}
    //         </div>
    //       );
    //     }
    //     if (s.sales_member || s.salesMember) {
    //       const sm = s.sales_member || s.salesMember;
    //       return <span className="text-[11px] font-medium text-slate-700">{sm.name}</span>;
    //     }
    //     return <span className="text-slate-400 text-xs">—</span>;
    //   },
    // },
    {
      header: 'ACTION',
      className: 'w-[14%] text-right',
      render: (s) => {
        const paidAmt = Number(s.paid_amount || 0);
        const dueAmt = Math.max(0, Number(s.total_amount || 0) - paidAmt);
        return (
          <div className="inline-flex items-center justify-end gap-1.5 flex-wrap">
            {dueAmt > 0.01 && canCollectDue && (
              <button
                type="button"
                onClick={() => setCollectModal({ isOpen: true, sale: s })}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white border border-emerald-200 text-[11px] font-bold transition-all cursor-pointer whitespace-nowrap"
              >
                <IndianRupee className="w-3 h-3" />
                <span>Collect Due</span>
              </button>
            )}
            {paidAmt > 0 && (
              <button
                type="button"
                onClick={() => setReceiptModal({ isOpen: true, sale: s })}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-600 text-indigo-700 hover:text-white border border-indigo-200 text-[11px] font-semibold transition-all cursor-pointer whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Receipt</span>
              </button>
            )}
            {paidAmt - Number(s.total_refunded || 0) > 0.01 && (
              <button
                type="button"
                onClick={() => setRefundModal({ isOpen: true, sale: s })}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 text-[11px] font-bold transition-all cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Refund</span>
              </button>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <div className="w-full space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-2 border-b border-slate-200/80">
        <div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-50 border border-indigo-200/70 text-indigo-700 text-xs font-semibold">
            <History className="w-3.5 h-3.5 text-indigo-600" />
            <span>Retail Products Billing Ledger</span>
          </span>
          <h1 className="text-xl sm:text-2xl font-bold font-display text-slate-900 tracking-tight mt-1.5">
            Product Billing &amp; Receipts
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            View retail product bills, collect pending due payments, and reprint receipts anytime.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={fetchSalesHistory}
            disabled={isLoadingSales}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoadingSales ? 'animate-spin' : ''}`} />
            <span>Refresh History</span>
          </button>

          {canSellProduct && (
            <Link
              to="/admin/selling-products/sell"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 text-white text-xs font-bold shadow-xs"
            >
              <Plus className="w-4 h-4" />
              <span>Product Billing</span>
            </Link>
          )}
        </div>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="p-4 rounded-2xl bg-white border border-slate-200/80 shadow-2xs">
          <span className="text-[10px] font-bold uppercase text-slate-400">Total Receipts</span>
          <p className="text-xl font-black font-mono text-slate-900 mt-1">{metrics.total_sales}</p>
          <p className="text-[11px] font-semibold text-blue-600 mt-0.5">Today: {metrics.today_sales}</p>
        </div>
        <div className="p-4 rounded-2xl bg-white border border-blue-200/80 shadow-2xs">
          <span className="text-[10px] font-bold uppercase text-blue-600">Total Product Value</span>
          <p className="text-xl font-black font-mono text-blue-700 mt-1">
            ₹{Number(metrics.total_revenue || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">{metrics.total_units_sold} units sold</p>
        </div>
        <div className="p-4 rounded-2xl bg-white border border-emerald-200/80 shadow-2xs">
          <span className="text-[10px] font-bold uppercase text-emerald-600">Total Paid</span>
          <p className="text-xl font-black font-mono text-emerald-700 mt-1">
            ₹{Number(metrics.total_paid || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Amount received</p>
        </div>
        <div className="p-4 rounded-2xl bg-white border border-rose-200/80 shadow-2xs">
          <span className="text-[10px] font-bold uppercase text-rose-600">Total Balance</span>
          <p className="text-xl font-black font-mono text-rose-700 mt-1">
            ₹{Number(metrics.total_balance ?? Math.max(0, Number(metrics.total_revenue || 0) - Number(metrics.total_paid || 0))).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Pending due balance</p>
        </div>
      </div>

      {/* History Filters */}
      <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-2xs grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-center">
        <div className="lg:col-span-4 relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search receipt #, patient name, product..."
            value={filterSearch}
            onChange={(e) => {
              setFilterSearch(e.target.value);
              setPage(1);
            }}
            className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-emerald-500 focus:outline-none"
          />
        </div>

        <div className="lg:col-span-3">
          <select
            value={filterCustomerId}
            onChange={(e) => {
              setFilterCustomerId(e.target.value);
              setPage(1);
            }}
            className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50/50"
          >
            <option value="">All Patients</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.mobile})
              </option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-3">
          <select
            value={filterProductId}
            onChange={(e) => {
              setFilterProductId(e.target.value);
              setPage(1);
            }}
            className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50/50"
          >
            <option value="">All Products</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.product_name}
              </option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-2">
          <select
            value={filterPaymentStatus}
            onChange={(e) => {
              setFilterPaymentStatus(e.target.value);
              setPage(1);
            }}
            className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50/50"
          >
            <option value="all">All Payment</option>
            <option value="partial">Half Payment</option>
            <option value="paid">Full Payment</option>
          </select>
        </div>
      </div>

      <DataTable
        columns={salesColumns}
        data={sales}
        pagination={pagination}
        onPageChange={setPage}
        isLoading={isLoadingSales}
        emptyMessage="No product bills recorded yet."
      />

      {/* Receipt Modal */}
      <ProductSaleReceiptModal
        isOpen={receiptModal.isOpen}
        onClose={() => setReceiptModal({ isOpen: false, sale: null })}
        sale={receiptModal.sale}
      />

      {/* Collect Due Payment Modal */}
      {collectModal.isOpen && collectModal.sale && (
        <ProductSaleCollectDueModal
          key={collectModal.sale.id}
          sale={collectModal.sale}
          onClose={() => setCollectModal({ isOpen: false, sale: null })}
          onSuccess={(updatedSale) => {
            fetchSalesHistory();
            if (updatedSale) {
              setReceiptModal({ isOpen: true, sale: updatedSale });
            }
          }}
        />
      )}

      {/* Standard Retail Refund Modal */}
      <IssueRefundModal
        isOpen={refundModal.isOpen}
        onClose={() => setRefundModal({ isOpen: false, sale: null })}
        mode="retail_product"
        record={refundModal.sale}
        onSuccess={() => fetchSalesHistory()}
      />
    </div>
  );
}
