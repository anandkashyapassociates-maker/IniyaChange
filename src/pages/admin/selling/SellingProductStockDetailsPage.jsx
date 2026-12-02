import React, { useState, useEffect, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  ArrowLeft,
  Boxes,
  RefreshCw,
  AlertTriangle,
  Package,
  FileText,
  TrendingDown,
  TrendingUp,
  Tag,
  CheckCircle2,
  User,
  Receipt,
} from 'lucide-react';
import sellingProductService from '../../../services/sellingProductService';
import { useToast } from '../../../context/ToastContext';

export default function SellingProductStockDetailsPage() {
  const { id } = useParams();
  const toast = useToast();

  const [product, setProduct] = useState(null);
  const [logs, setLogs] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const fetchDetails = useCallback(async (isRefresh = false) => {
    if (isRefresh) setIsRefreshing(true);
    else setIsLoading(true);

    try {
      const res = await sellingProductService.getStockLogs(id);
      if (res.product) setProduct(res.product);
      setLogs(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load selling product stock statement.');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [id, toast]);

  useEffect(() => {
    fetchDetails();
  }, [fetchDetails]);

  if (isLoading) {
    return (
      <div className="w-full py-24 flex flex-col items-center justify-center gap-3">
        <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 shadow-xl flex items-center justify-center text-white animate-pulse">
          <Boxes className="w-7 h-7" />
        </div>
        <p className="text-base font-bold text-slate-800 mt-2">Loading Selling Stock Passbook...</p>
      </div>
    );
  }

  if (!product) {
    return (
      <div className="w-full py-16 text-center space-y-4">
        <AlertTriangle className="w-10 h-10 text-rose-500 mx-auto" />
        <h3 className="text-lg font-bold text-slate-800">Selling Product Not Found</h3>
        <Link
          to="/admin/selling-products/stocks"
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-emerald-600 text-white rounded-2xl text-xs font-semibold"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Selling Stock Ledger</span>
        </Link>
      </div>
    );
  }

  const currentStock = product.quantity ?? 0;
  const unit = product.business_unit || 'Units';
  const isOutOfStock = currentStock <= 0;
  const isLowStock = !isOutOfStock && currentStock <= (product.low_stock_threshold || 10);

  const sortedChronological = [...logs].sort((a, b) => {
    const timeA = new Date(a.created_at || 0).getTime();
    const timeB = new Date(b.created_at || 0).getTime();
    return timeA !== timeB ? timeA - timeB : (a.id || 0) - (b.id || 0);
  });

  const netLogChange = sortedChronological.reduce((acc, curr) => {
    const isDebit = curr.type === 'issue' || curr.type === 'sale' || Number(curr.quantity) < 0;
    const qty = Math.abs(Number(curr.quantity) || 0);
    return isDebit ? acc - qty : acc + qty;
  }, 0);

  const initialOpeningBalance = Math.max(0, currentStock - netLogChange);
  const { items: enrichedLogs } = sortedChronological.reduce(
    (acc, l) => {
      const isDebit = l.type === 'issue' || l.type === 'sale' || Number(l.quantity) < 0;
      const qty = Math.abs(Number(l.quantity) || 0);
      const nextRunning = isDebit ? acc.running - qty : acc.running + qty;
      acc.items.push({
        ...l,
        isDebit,
        credit: isDebit ? 0 : qty,
        debit: isDebit ? qty : 0,
        balance: Math.max(0, nextRunning),
      });
      acc.running = nextRunning;
      return acc;
    },
    { running: initialOpeningBalance, items: [] }
  );

  const totalAdded = enrichedLogs.reduce((acc, l) => acc + l.credit, 0);
  const totalSold = enrichedLogs.reduce((acc, l) => acc + l.debit, 0);
  const displayLogs = [...enrichedLogs].reverse();

  return (
    <div className="w-full space-y-6 pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <Link
            to="/admin/selling-products/stocks"
            className="p-2.5 rounded-2xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 shadow-xs"
          >
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div>
            <div className="flex items-center gap-2 text-xs">
              <Link to="/admin/selling-products/stocks" className="font-semibold text-slate-500 hover:text-emerald-600">
                Selling Stock Ledger
              </Link>
              <span className="text-slate-300">/</span>
              <span className="font-mono font-bold text-emerald-700">
                {product.sku || `SELL-${String(product.id).padStart(4, '0')}`}
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold font-display text-slate-900 mt-0.5">
              {product.product_name}
            </h1>
          </div>
        </div>

        <button
          onClick={() => fetchDetails(true)}
          disabled={isRefreshing}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-2xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
          <span>Refresh Statement</span>
        </button>
      </div>

      {/* Product Summary */}
      <div className="bg-white rounded-3xl border border-slate-200/80 p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-4">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shrink-0">
            <Boxes className="w-7 h-7" />
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 flex-wrap">
              {product.category?.name && (
                <span className="px-2.5 py-1 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold">
                  {product.category.name}
                  {(product.sub_category?.name || product.subCategory?.name)
                    ? ` › ${product.sub_category?.name || product.subCategory?.name}`
                    : ''}
                </span>
              )}
              {product.brand?.name && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-slate-50 text-slate-700 border border-slate-200 text-xs">
                  <Tag className="w-3 h-3" />
                  {product.brand.name}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500">
              Unit: <strong className="text-slate-800">{unit}</strong> • Selling Price:{' '}
              <strong className="font-mono text-emerald-700">
                {product.selling_price ?? product.mrp ? `₹${Number(product.selling_price ?? product.mrp).toFixed(2)}` : '—'}
              </strong>
            </p>
          </div>
        </div>

        <div>
          {isOutOfStock ? (
            <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200">
              Out of Stock
            </span>
          ) : isLowStock ? (
            <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200">
              Low Stock Alert
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Healthy In Stock
            </span>
          )}
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-3xl border border-slate-200/80 p-5 flex items-center justify-between">
          <div>
            <span className="text-xs font-semibold text-slate-500 uppercase">Current Available</span>
            <p className="text-2xl font-extrabold font-mono text-slate-900 mt-1">
              {currentStock} <span className="text-xs font-semibold text-slate-500">{unit}</span>
            </p>
          </div>
          <Boxes className="w-8 h-8 text-blue-500" />
        </div>
        <div className="bg-white rounded-3xl border border-slate-200/80 p-5 flex items-center justify-between">
          <div>
            <span className="text-xs font-semibold text-emerald-600 uppercase">Total Added (+ In)</span>
            <p className="text-2xl font-extrabold font-mono text-emerald-700 mt-1">
              +{totalAdded} <span className="text-xs font-semibold">{unit}</span>
            </p>
          </div>
          <TrendingUp className="w-8 h-8 text-emerald-500" />
        </div>
        <div className="bg-white rounded-3xl border border-slate-200/80 p-5 flex items-center justify-between">
          <div>
            <span className="text-xs font-semibold text-rose-600 uppercase">Auto Sold (- Out)</span>
            <p className="text-2xl font-extrabold font-mono text-rose-700 mt-1">
              -{totalSold} <span className="text-xs font-semibold">{unit}</span>
            </p>
          </div>
          <TrendingDown className="w-8 h-8 text-rose-500" />
        </div>
      </div>

      {/* Passbook Table */}
      <div className="bg-white rounded-3xl border border-slate-200/80 p-6 shadow-xs space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <FileText className="w-5 h-5 text-indigo-600" />
            <div>
              <h2 className="text-base font-bold text-slate-900">Selling Stock Passbook Statement</h2>
              <p className="text-xs text-slate-500">
                Credits from manual Add Inventory &amp; Auto-Debits from Patient Product Sell receipts.
              </p>
            </div>
          </div>
          <span className="px-3 py-1 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono font-semibold">
            {displayLogs.length} Transactions
          </span>
        </div>

        {displayLogs.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-500">
            <Package className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            No stock transactions recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-200">
            <table className="w-full text-left border-collapse text-xs min-w-[850px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase text-slate-500">
                  <th className="py-3 px-4">Date &amp; Time</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Party (Vendor / Patient &amp; Receipt)</th>
                  <th className="py-3 px-4 text-right">Credit (+ In)</th>
                  <th className="py-3 px-4 text-right">Debit (- Out)</th>
                  <th className="py-3 px-4 text-right">Balance</th>
                  <th className="py-3 px-4">Rate / Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {displayLogs.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono text-[11px] text-slate-600">
                      {l.created_at ? new Date(l.created_at).toLocaleString() : '—'}
                    </td>
                    <td className="py-3 px-4">
                      {l.type === 'sale' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-bold">
                          <Receipt className="w-3 h-3" /> Auto Sale Less
                        </span>
                      ) : l.isDebit ? (
                        <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 text-[10px] font-bold">
                          Issued
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                          Stock Added
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      {l.customer ? (
                        <div>
                          <span className="font-bold text-slate-900 inline-flex items-center gap-1">
                            <User className="w-3 h-3 text-blue-600" />
                            {l.customer.name}
                          </span>
                          <span className="block text-[10px] font-mono text-indigo-600">
                            {l.product_sale?.receipt_number || l.productSale?.receipt_number || ''}
                          </span>
                        </div>
                      ) : l.vendor ? (
                        <span className="font-semibold text-slate-700">{l.vendor.vendor_name}</span>
                      ) : (
                        <span className="text-slate-400">Admin: {l.admin?.name || '—'}</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-emerald-700">
                      {l.credit > 0 ? `+${l.credit}` : '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-rose-700">
                      {l.debit > 0 ? `-${l.debit}` : '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-black text-slate-900">
                      {l.balance} {unit}
                    </td>
                    <td className="py-3 px-4 text-slate-600">
                      <div className="font-mono text-[11px]">
                        {l.isDebit
                          ? (l.mrp ? `Sell: ₹${Number(l.mrp).toFixed(2)}` : '')
                          : (l.buy_price ? `Buy: ₹${Number(l.buy_price).toFixed(2)}` : '')}
                      </div>
                      {l.notes && <p className="text-[11px] text-slate-500 mt-0.5">{l.notes}</p>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
