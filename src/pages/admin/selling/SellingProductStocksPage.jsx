import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Boxes,
  Plus,
  Search,
  RefreshCw,
  AlertTriangle,
  Package,
  X,
  CheckCircle2,
  FileText,
  ShoppingBag,
  Sparkles,
  MapPin,
} from 'lucide-react';
import DataTable from '../../../components/DataTable';
import sellingProductService from '../../../services/sellingProductService';
import { useToast } from '../../../context/ToastContext';
import { useAdminAuth } from '../../../features/auth/AdminAuthContext';
import { getImageUrl } from '../../../utils/imageUrl';

const commonBusinessUnits = [
  'Piece',
  'Bottle',
  'Tube',
  'Box',
  'Packet',
  'Strip',
  'Jar',
  'Vial',
  'Ampoule',
  'Set',
  'Kit',
  'Ml',
  'Gm',
];

export default function SellingProductStocksPage() {
  const toast = useToast();
  const { user } = useAdminAuth();

  const [products, setProducts] = useState([]);
  const [clinics, setClinics] = useState([]);
  const [categories, setCategories] = useState([]);
  const [brands, setBrands] = useState([]);
  const [vendors, setVendors] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [metrics, setMetrics] = useState({
    total_products: 0,
    in_stock_count: 0,
    low_stock_count: 0,
    out_of_stock_count: 0,
    total_alerts: 0,
    total_stock_value: 0,
  });
  const [isLoading, setIsLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [selectedClinic, setSelectedClinic] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [selectedSubCategory, setSelectedSubCategory] = useState('');
  const [selectedBrand, setSelectedBrand] = useState('');
  const [stockStatus, setStockStatus] = useState('all');
  const [page, setPage] = useState(1);

  const [stockModal, setStockModal] = useState({
    isOpen: false,
    product: null,
    isSubmitting: false,
  });

  const [formData, setFormData] = useState({
    quantity: '',
    buy_price: '',
    mrp: '',
    selling_price: '',
    average_price: '',
    vendor_id: '',
    business_unit: '',
    inventory_date: new Date().toISOString().split('T')[0],
    notes: '',
  });
  const [formErrors, setFormErrors] = useState({});

  useEffect(() => {
    async function fetchOptions() {
      try {
        const res = await sellingProductService.getOptions();
        setClinics(res?.clinics || []);
        setCategories(res?.categories || []);
        setBrands(res?.brands || []);
        setVendors(res?.vendors || []);
      } catch {
        // non-blocking
      }
    }
    fetchOptions();
  }, []);

  const subCategories = useMemo(() => {
    if (!selectedCategory) return [];
    const cat = categories.find((c) => String(c.id) === String(selectedCategory));
    return Array.isArray(cat?.children) ? cat.children : [];
  }, [categories, selectedCategory]);

  const fetchStocks = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = { page, per_page: 10 };
      if (search.trim()) params.search = search.trim();
      if (selectedClinic) params.clinic_id = selectedClinic;
      if (selectedCategory) params.category_id = selectedCategory;
      if (selectedSubCategory) params.sub_category_id = selectedSubCategory;
      if (selectedBrand) params.brand_id = selectedBrand;
      if (stockStatus && stockStatus !== 'all') params.stock_status = stockStatus;

      const res = await sellingProductService.getStocks(params);
      setProducts(res.data || []);
      setPagination(res.pagination || null);
      if (res.metrics) setMetrics(res.metrics);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load selling product stock ledger.');
    } finally {
      setIsLoading(false);
    }
  }, [page, search, selectedClinic, selectedCategory, selectedSubCategory, selectedBrand, stockStatus, toast]);

  useEffect(() => {
    fetchStocks();
  }, [fetchStocks]);

  const openAddStockModal = (product) => {
    setFormErrors({});
    setFormData({
      quantity: '',
      buy_price: product.buy_price ? String(product.buy_price) : '',
      mrp: product.mrp ? String(product.mrp) : (product.selling_price ? String(product.selling_price) : ''),
      selling_price: product.selling_price ? String(product.selling_price) : (product.mrp ? String(product.mrp) : ''),
      average_price: product.average_price ? String(product.average_price) : '',
      vendor_id: product.vendor_id ? String(product.vendor_id) : '',
      business_unit: product.business_unit || 'Piece',
      inventory_date: new Date().toISOString().split('T')[0],
      notes: '',
    });
    setStockModal({ isOpen: true, product, isSubmitting: false });
  };

  const handleModalChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => {
      const next = { ...prev, [name]: value };
      if (name === 'buy_price' || name === 'quantity') {
        const addQty = parseFloat(name === 'quantity' ? value : next.quantity) || 0;
        const addPrice = parseFloat(name === 'buy_price' ? value : next.buy_price) || 0;
        const currentQty = parseFloat(stockModal.product?.quantity) || 0;
        const currentAvg = parseFloat(stockModal.product?.average_price || stockModal.product?.buy_price) || 0;
        const total = currentQty + addQty;
        if (total > 0 && addPrice > 0) {
          next.average_price = (((currentQty * currentAvg) + (addQty * addPrice)) / total).toFixed(2);
        }
      }
      return next;
    });
    if (formErrors[name]) setFormErrors((prev) => ({ ...prev, [name]: null }));
  };

  const handleModalSubmit = async (e) => {
    e.preventDefault();
    const errs = {};
    if (!formData.quantity || Number(formData.quantity) < 1) {
      errs.quantity = 'Quantity must be at least 1.';
    }
    if (formData.buy_price === '' || Number(formData.buy_price) < 0) {
      errs.buy_price = 'Please enter a valid buy price.';
    }
    if (formData.mrp === '' || Number(formData.mrp) < 0) {
      errs.mrp = 'Please enter a valid MRP.';
    }
    if (Object.keys(errs).length > 0) {
      setFormErrors(errs);
      return;
    }

    setStockModal((prev) => ({ ...prev, isSubmitting: true }));
    try {
      const payload = {
        quantity: parseInt(formData.quantity, 10),
        buy_price: parseFloat(formData.buy_price),
        mrp: parseFloat(formData.mrp),
        selling_price: formData.selling_price !== '' ? parseFloat(formData.selling_price) : parseFloat(formData.mrp),
        average_price: formData.average_price !== '' ? parseFloat(formData.average_price) : undefined,
        vendor_id: formData.vendor_id ? parseInt(formData.vendor_id, 10) : null,
        business_unit: formData.business_unit,
        inventory_date: formData.inventory_date || new Date().toISOString().split('T')[0],
        notes: formData.notes?.trim() || null,
      };
      const res = await sellingProductService.addStock(stockModal.product.id, payload);
      toast.success(res.message || 'Stock added successfully.');
      setStockModal({ isOpen: false, product: null, isSubmitting: false });
      fetchStocks();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to add stock.');
      setStockModal((prev) => ({ ...prev, isSubmitting: false }));
    }
  };

  const columns = [
    {
      header: 'SR. NO.',
      className: 'w-[70px] text-center',
      render: (_, index) => (
        <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-slate-100 text-slate-600 font-mono text-[11px] font-medium">
          {(pagination?.from || 1) + index}
        </span>
      ),
    },
    {
      header: 'SELLING PRODUCT',
      className: 'w-[22%]',
      render: (p) => (
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200/80 flex items-center justify-center shrink-0 overflow-hidden relative">
            <Package className="w-5 h-5 text-emerald-500" />
            {(p.product_image || p.image_url) && (
              <img
                src={getImageUrl(p.image_url || p.product_image)}
                alt={p.product_name}
                className="absolute inset-0 w-full h-full object-cover"
              />
            )}
          </div>
          <div className="min-w-0">
            <span className="text-xs font-bold text-slate-900 block truncate">{p.product_name}</span>
            <div className="flex items-center gap-1.5 mt-0.5 text-[10px] text-slate-500">
              <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200/60 truncate max-w-[100px]">
                {p.category?.name || 'General'}
              </span>
              {(p.sub_category?.name || p.subCategory?.name) && (
                <span className="truncate max-w-[90px]">› {p.sub_category?.name || p.subCategory?.name}</span>
              )}
            </div>
          </div>
        </div>
      ),
    },
    {
      header: 'CLINIC BRANCH',
      className: 'w-[14%]',
      render: (p) => (
        <div className="min-w-0">
          <span className="text-xs font-semibold text-slate-900 block truncate">
            {p.clinic?.name || 'Iniya Clinic'}
          </span>
          {p.clinic?.branch_name && (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-purple-50 text-purple-700 border border-purple-200/80 mt-0.5">
              <MapPin className="w-2.5 h-2.5" />
              {p.clinic.branch_name}
            </span>
          )}
        </div>
      ),
    },
    {
      header: 'AVAILABLE STOCK',
      className: 'w-[18%]',
      render: (p) => {
        const qty = p.quantity ?? 0;
        const threshold = p.low_stock_threshold ?? 10;
        const isOut = qty <= 0;
        const isLow = qty > 0 && qty <= threshold;

        return (
          <div className="flex items-center gap-2">
            <div
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-mono text-xs font-black ${
                isOut
                  ? 'bg-rose-50 border-rose-200 text-rose-700'
                  : isLow
                  ? 'bg-amber-50 border-amber-200 text-amber-700'
                  : 'bg-slate-50 border-slate-200 text-slate-900'
              }`}
            >
              <span>{qty.toLocaleString()}</span>
              <span className="text-[10px] font-bold uppercase text-slate-400">{p.business_unit}</span>
            </div>

            {isOut ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                Out of Stock
              </span>
            ) : isLow ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                <AlertTriangle className="w-3 h-3" /> Low
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                <CheckCircle2 className="w-3 h-3" /> In Stock
              </span>
            )}
          </div>
        );
      },
    },
    {
      header: 'PRICING',
      className: 'w-[13%]',
      render: (p) => {
        const sellPrice = p.selling_price ?? p.mrp;
        const avgPrice = p.calculated_average_price ?? p.average_price ?? p.buy_price;
        return (
          <div className="font-mono text-[11px]">
            <div className="font-bold text-emerald-700">
              Sell: {sellPrice ? `₹${Number(sellPrice).toFixed(2)}` : '—'}
            </div>
            <div className="text-slate-500">
              Avg Buy: {avgPrice ? `₹${Number(avgPrice).toFixed(2)}` : '—'}
            </div>
          </div>
        );
      },
    },
    {
      header: 'ADD INVENTORY',
      className: 'w-[12%] text-center',
      render: (p) => (
        <button
          onClick={() => openAddStockModal(p)}
          className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white border border-emerald-200/80 text-xs font-semibold transition-all cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add Inventory</span>
        </button>
      ),
    },
    {
      header: 'AUTO LESS (SOLD)',
      className: 'w-[14%] text-center',
      render: (p) => {
        const soldQty = Number(p.total_sold_qty ?? 0);
        return (
          <div className="inline-flex flex-col items-center gap-0.5">
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200/80 text-[11px] font-mono font-bold">
              -{soldQty} {p.business_unit}
            </span>
            <span className="text-[10px] text-slate-400 flex items-center gap-0.5">
              <Sparkles className="w-2.5 h-2.5 text-amber-500" />
              Auto on Sell Receipt
            </span>
          </div>
        );
      },
    },
    {
      header: 'LEDGER',
      className: 'w-[10%] text-center',
      render: (p) => (
        <Link
          to={`/admin/selling-products/stocks/${p.id}`}
          className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-600 text-indigo-700 hover:text-white border border-indigo-200/80 text-xs font-semibold transition-all whitespace-nowrap"
        >
          <FileText className="w-3.5 h-3.5" />
          <span>Passbook</span>
        </Link>
      ),
    },
  ];

  return (
    <div className="w-full space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-2 border-b border-slate-200/80">
        <div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200/70 text-emerald-700 text-xs font-semibold">
            <Boxes className="w-3.5 h-3.5 text-emerald-600" />
            <span>Selling Product Inventory</span>
          </span>
          <h1 className="text-xl sm:text-2xl font-bold font-display text-slate-900 tracking-tight mt-1.5">
            Selling Product Stock Ledger
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Add inventory stock manually here. Stock deduction (Less Inventory) runs automatically whenever a Patient Product Sell receipt is finalized.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <Link
            to="/admin/selling-products/sell"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white text-xs font-semibold shadow-md shadow-emerald-500/20"
          >
            <ShoppingBag className="w-4 h-4" />
            <span>Go to Product Sell</span>
          </Link>
          <button
            onClick={fetchStocks}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Metrics Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
        <div className="p-4 rounded-2xl bg-white border border-slate-200/80 shadow-2xs">
          <span className="text-[10px] font-bold uppercase text-slate-400">Total Products</span>
          <p className="text-xl font-black font-mono text-slate-900 mt-1">{metrics.total_products}</p>
        </div>
        <div className="p-4 rounded-2xl bg-white border border-emerald-200/80 shadow-2xs">
          <span className="text-[10px] font-bold uppercase text-emerald-600">In Stock</span>
          <p className="text-xl font-black font-mono text-emerald-700 mt-1">{metrics.in_stock_count}</p>
        </div>
        <div className="p-4 rounded-2xl bg-white border border-amber-200/80 shadow-2xs">
          <span className="text-[10px] font-bold uppercase text-amber-600">Low Stock</span>
          <p className="text-xl font-black font-mono text-amber-700 mt-1">{metrics.low_stock_count}</p>
        </div>
        <div className="p-4 rounded-2xl bg-white border border-rose-200/80 shadow-2xs">
          <span className="text-[10px] font-bold uppercase text-rose-600">Out of Stock</span>
          <p className="text-xl font-black font-mono text-rose-700 mt-1">{metrics.out_of_stock_count}</p>
        </div>
        <div className="p-4 rounded-2xl bg-white border border-indigo-200/80 shadow-2xs col-span-2 lg:col-span-1">
          <span className="text-[10px] font-bold uppercase text-indigo-600">Stock Valuation</span>
          <p className="text-xl font-black font-mono text-indigo-700 mt-1">
            ₹{Number(metrics.total_stock_value || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-2xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-center">
          <div className="lg:col-span-3 relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search product, SKU, vendor..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div className="lg:col-span-2">
            <select
              value={selectedCategory}
              onChange={(e) => {
                setSelectedCategory(e.target.value);
                setSelectedSubCategory('');
                setPage(1);
              }}
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50/50"
            >
              <option value="">All Categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <select
              value={selectedSubCategory}
              onChange={(e) => {
                setSelectedSubCategory(e.target.value);
                setPage(1);
              }}
              disabled={!selectedCategory}
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50/50 disabled:opacity-50"
            >
              <option value="">All Sub-Categories</option>
              {subCategories.map((sc) => (
                <option key={sc.id} value={sc.id}>
                  {sc.name}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <select
              value={selectedBrand}
              onChange={(e) => {
                setSelectedBrand(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50/50"
            >
              <option value="">All Brands</option>
              {brands.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <select
              value={stockStatus}
              onChange={(e) => {
                setStockStatus(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50/50"
            >
              <option value="all">All Stock Status</option>
              <option value="in_stock">In Stock</option>
              <option value="low_stock">Low Stock</option>
              <option value="out_of_stock">Out of Stock</option>
            </select>
          </div>

          {!user?.clinic_id && (
            <div className="lg:col-span-1">
              <select
                value={selectedClinic}
                onChange={(e) => {
                  setSelectedClinic(e.target.value);
                  setPage(1);
                }}
                className="w-full px-2 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50/50"
              >
                <option value="">All</option>
                {clinics.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {/* Table */}
      <DataTable
        columns={columns}
        data={products}
        pagination={pagination}
        onPageChange={setPage}
        isLoading={isLoading}
        emptyMessage="No selling products in Stock Ledger yet. Create a selling product first."
      />

      {/* Add Inventory Stock Modal */}
      {stockModal.isOpen && stockModal.product && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Plus className="w-5 h-5 text-emerald-400" />
                <div>
                  <h3 className="text-sm font-bold">Add Inventory • {stockModal.product.product_name}</h3>
                  <p className="text-[11px] text-slate-400">
                    Current Stock: {stockModal.product.quantity ?? 0} {stockModal.product.business_unit}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setStockModal({ isOpen: false, product: null, isSubmitting: false })}
                className="p-1 text-slate-400 hover:text-white rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleModalSubmit} className="p-6 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Quantity to Add <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    name="quantity"
                    min="1"
                    value={formData.quantity}
                    onChange={handleModalChange}
                    required
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 font-mono font-bold"
                  />
                  {formErrors.quantity && <p className="text-[11px] text-rose-500 mt-1">{formErrors.quantity}</p>}
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Business Unit
                  </label>
                  <select
                    name="business_unit"
                    value={formData.business_unit}
                    onChange={handleModalChange}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50"
                  >
                    {commonBusinessUnits.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Buy Price (₹) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    name="buy_price"
                    min="0"
                    step="0.01"
                    value={formData.buy_price}
                    onChange={handleModalChange}
                    required
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 font-mono font-bold"
                  />
                  {formErrors.buy_price && <p className="text-[11px] text-rose-500 mt-1">{formErrors.buy_price}</p>}
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    MRP (₹) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    name="mrp"
                    min="0"
                    step="0.01"
                    value={formData.mrp}
                    onChange={handleModalChange}
                    required
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 font-mono font-bold"
                  />
                  {formErrors.mrp && <p className="text-[11px] text-rose-500 mt-1">{formErrors.mrp}</p>}
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Selling Price (₹)
                  </label>
                  <input
                    type="number"
                    name="selling_price"
                    min="0"
                    step="0.01"
                    value={formData.selling_price}
                    onChange={handleModalChange}
                    placeholder="Defaults to MRP"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 font-mono font-bold"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Average Price (₹)
                  </label>
                  <input
                    type="number"
                    name="average_price"
                    min="0"
                    step="0.01"
                    value={formData.average_price}
                    onChange={handleModalChange}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 font-mono font-bold"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Vendor (Supplier)
                  </label>
                  <select
                    name="vendor_id"
                    value={formData.vendor_id}
                    onChange={handleModalChange}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50"
                  >
                    <option value="">Select vendor (Optional)</option>
                    {vendors.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.vendor_name} {v.company_name ? `(${v.company_name})` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Stock Intake Date
                  </label>
                  <input
                    type="date"
                    name="inventory_date"
                    value={formData.inventory_date}
                    onChange={handleModalChange}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">
                    Notes (Optional)
                  </label>
                  <input
                    type="text"
                    name="notes"
                    value={formData.notes}
                    onChange={handleModalChange}
                    placeholder="Batch no., invoice reference, etc."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setStockModal({ isOpen: false, product: null, isSubmitting: false })}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={stockModal.isSubmitting}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer disabled:opacity-50"
                >
                  {stockModal.isSubmitting ? 'Adding Stock...' : 'Add to Stock Ledger'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
