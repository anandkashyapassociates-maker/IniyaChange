import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Boxes,
  Plus,
  Search,
  RefreshCw,
  AlertTriangle,
  Package,
  Building2,
  X,
  Lock,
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
  'Ml',
  'Gm',
  'Units',
  'Cm',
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
];

export default function SellingProductStocksPage() {
  const toast = useToast();
  const { user } = useAdminAuth();
  const [searchParams] = useSearchParams();

  const [products, setProducts] = useState([]);
  const [clinics, setClinics] = useState([]);
  const [categories, setCategories] = useState([]);
  const [brands, setBrands] = useState([]);
  const [vendors, setVendors] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState('');
  const [selectedClinic, setSelectedClinic] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [selectedSubCategory, setSelectedSubCategory] = useState('');
  const [selectedBrand, setSelectedBrand] = useState('');
  const [stockStatus, setStockStatus] = useState(() => searchParams.get('status') || 'all');
  const [page, setPage] = useState(1);

  // Add Inventory Modal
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
      buy_price: '',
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
      errs.quantity = 'Quantity must be at least 1 unit.';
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
      toast.success(res.message || `Inventory stock added for '${stockModal.product.product_name}'.`);
      setStockModal({ isOpen: false, product: null, isSubmitting: false });
      fetchStocks();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to add inventory stock.');
      setStockModal((prev) => ({ ...prev, isSubmitting: false }));
    }
  };

  const columns = [
    {
      header: 'SR. NO.',
      className: 'w-[70px] text-center',
      render: (_, index) => {
        const srNo = (pagination?.from || 1) + index;
        return (
          <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-slate-100 text-slate-600 font-mono text-[11px] font-medium">
            {srNo}
          </span>
        );
      },
    },
    {
      header: 'PRODUCT DETAILS',
      className: 'w-[22%]',
      render: (p) => (
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-slate-100 border border-slate-200/80 flex items-center justify-center shrink-0 overflow-hidden shadow-2xs relative">
            <Package className="w-5 h-5 text-slate-400" />
            {(p.product_image || p.image_url) && (
              <img
                src={getImageUrl(p.image_url || p.product_image)}
                alt={p.product_name}
                className="absolute inset-0 w-full h-full object-cover rounded-xl"
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
              />
            )}
          </div>
          <div className="min-w-0">
            <span className="text-xs font-bold text-slate-900 block truncate" title={p.product_name}>
              {p.product_name}
            </span>
            <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200/60 truncate max-w-[120px]">
                {p.category?.name || 'General'}
              </span>
              {(p.sub_category?.name || p.subCategory?.name) && (
                <span className="text-[10px] text-slate-500 truncate max-w-[100px]">
                  › {p.sub_category?.name || p.subCategory?.name}
                </span>
              )}
              {p.brand?.name && (
                <span className="text-[10px] text-slate-500 font-normal truncate max-w-[100px]">
                  • {p.brand.name}
                </span>
              )}
            </div>
          </div>
        </div>
      ),
    },
    {
      header: 'CLINIC BRANCH',
      className: 'w-[14%]',
      render: (p) => {
        const clinic = p.clinic;
        return (
          <div className="min-w-0">
            <span className="text-xs font-semibold text-slate-900 block truncate">
              {clinic?.name || 'Iniya Clinic'}
            </span>
            <div className="flex items-center gap-1.5 mt-0.5">
              {clinic?.branch_name ? (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-purple-50 text-purple-700 border border-purple-200/90 shadow-2xs w-fit">
                  <MapPin className="w-2.5 h-2.5 text-purple-600 shrink-0" />
                  <span>{clinic.branch_name}</span>
                </span>
              ) : null}
              {(clinic?.location || clinic?.city) && (
                <span className="text-[10px] text-slate-400 truncate max-w-[90px]" title={clinic.location || clinic.city}>
                  {clinic.location || clinic.city}
                </span>
              )}
            </div>
          </div>
        );
      },
    },
    {
      header: 'AVAILABLE STOCK',
      className: 'min-w-[200px] w-[17%]',
      render: (p) => {
        const qty = p.quantity ?? 0;
        const threshold = p.low_stock_threshold ?? 10;
        const isOutOfStock = qty <= 0;
        const isLow = qty > 0 && qty <= threshold;

        return (
          <div className="flex items-center gap-2.5">
            <div
              className={`inline-flex items-center justify-between gap-2 px-2.5 py-1 rounded-lg border font-mono min-w-[86px] shadow-2xs ${
                isOutOfStock
                  ? 'bg-rose-50/60 border-rose-200/90 text-rose-700'
                  : isLow
                  ? 'bg-amber-50/60 border-amber-200/90 text-amber-700'
                  : 'bg-slate-50 border-slate-200/90 text-slate-800'
              }`}
            >
              <span
                className={`text-[13px] font-black tabular-numbers tracking-tight ${
                  isOutOfStock
                    ? 'text-rose-600'
                    : isLow
                    ? 'text-amber-600'
                    : 'text-slate-900'
                }`}
              >
                {qty.toLocaleString()}
              </span>
              <span
                className={`text-[10px] font-bold uppercase tracking-wider ${
                  isOutOfStock
                    ? 'text-rose-400'
                    : isLow
                    ? 'text-amber-500'
                    : 'text-slate-400'
                }`}
              >
                {p.business_unit || 'Units'}
              </span>
            </div>

            {isOutOfStock ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200/90 shadow-2xs shrink-0">
                <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
                <span>Out of Stock</span>
              </span>
            ) : isLow ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200/90 shadow-2xs shrink-0">
                <AlertTriangle className="w-3 h-3 text-amber-600 animate-pulse" />
                <span>Low Stock</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200/90 shadow-2xs shrink-0">
                <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                <span>In Stock</span>
              </span>
            )}
          </div>
        );
      },
    },
    {
      header: 'AVG. PRICE',
      className: 'w-[10%]',
      render: (p) => {
        const avgPrice = p.calculated_average_price ?? p.average_price ?? p.buy_price;
        const sellPrice = p.selling_price ?? p.mrp;
        return (
          <div>
            {avgPrice && Number(avgPrice) > 0 ? (
              <span className="text-xs font-bold font-mono text-slate-800 block">
                ₹{parseFloat(avgPrice).toFixed(2)}
              </span>
            ) : (
              <span className="text-slate-400 italic text-[11px] block">—</span>
            )}
            {sellPrice && Number(sellPrice) > 0 && (
              <span className="text-[10px] text-emerald-700 font-mono font-semibold">
                Sell: ₹{parseFloat(sellPrice).toFixed(2)}
              </span>
            )}
          </div>
        );
      },
    },
    {
      header: 'STOCK VALUE',
      className: 'w-[13%]',
      render: (p) => {
        const qty = Number(p.quantity) || 0;
        const avgPrice = Number(p.calculated_average_price ?? p.average_price ?? p.buy_price ?? 0);
        const unitRate = avgPrice > 0 ? avgPrice : Number(p.selling_price ?? p.mrp ?? 0);
        const stockValue = qty * unitRate;

        return (
          <div>
            <span className="text-xs font-bold font-mono text-slate-900 block">
              ₹{stockValue.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
            <span className="text-[10px] text-slate-400 font-mono">
              {qty} × ₹{unitRate.toFixed(2)}
            </span>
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
          className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-600 text-blue-700 hover:text-white border border-blue-200/80 text-xs font-semibold shadow-2xs transition-all cursor-pointer whitespace-nowrap"
          title="Add Inventory Stock"
        >
          <Plus className="w-3.5 h-3.5 shrink-0" />
          <span>Add Inventory</span>
        </button>
      ),
    },
    {
      header: 'AUTO LESS (SOLD)',
      className: 'w-[13%] text-center',
      render: (p) => {
        const soldQty = Number(p.total_sold_qty ?? 0);
        return (
          <div className="inline-flex flex-col items-center gap-0.5">
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200/80 text-[11px] font-mono font-bold whitespace-nowrap">
              -{soldQty} {p.business_unit || 'Units'}
            </span>
            <span className="text-[10px] text-slate-400 flex items-center gap-0.5 whitespace-nowrap">
              <Sparkles className="w-2.5 h-2.5 text-amber-500" />
              Auto on Sell Receipt
            </span>
          </div>
        );
      },
    },
    {
      header: 'DETAILS',
      className: 'w-[10%] text-center',
      render: (p) => (
        <Link
          to={`/admin/selling-products/stocks/${p.id}`}
          className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-600 text-indigo-700 hover:text-white border border-indigo-200/80 text-xs font-semibold shadow-2xs transition-all whitespace-nowrap"
          title="View Complete Stock History & Details"
        >
          <FileText className="w-3.5 h-3.5 shrink-0" />
          <span>Details</span>
        </Link>
      ),
    },
  ];

  const hasActiveFilters =
    search || selectedClinic || selectedCategory || selectedSubCategory || selectedBrand || stockStatus !== 'all';

  return (
    <div className="w-full space-y-6">
      {/* Top Clinical Header (Matching Inventory Management Stock Ledger) */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-2 border-b border-slate-200/80">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200/70 text-emerald-700 text-xs font-semibold">
              <Boxes className="w-3.5 h-3.5 text-emerald-600" />
              <span>Retail &amp; Patient Selling Supply Logistics</span>
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold font-display text-slate-900 tracking-tight mt-1.5">
            Selling Product Stock Ledger &amp; Updates
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 font-normal mt-0.5 max-w-2xl leading-relaxed">
            Monitor real-time selling product quantities, supplier buy prices, retail MRPs, weighted average costs, and auto-deductions from patient sale receipts.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <Link
            to="/admin/selling-products/sell"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white text-xs font-semibold shadow-md shadow-emerald-500/20"
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span>Product Sell</span>
          </Link>
          <button
            onClick={fetchStocks}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-100 transition-all shadow-2xs cursor-pointer"
            title="Refresh List"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        </div>
      </div>

      {/* Filter and Search Bar (2-Row Layout matching Inventory Management) */}
      <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-2xs space-y-3.5">
        {/* Row 1: Search, Clinic, Category, Sub-Category, Brand */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-center">
          <div className="lg:col-span-3 relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Search product, category, vendor..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-emerald-500 focus:outline-hidden transition-all text-slate-800"
            />
          </div>

          <div className="lg:col-span-3">
            {user?.clinic_id ? (
              <div className="flex items-center gap-2 px-3 py-2 text-xs rounded-xl border border-indigo-200 bg-indigo-50/70 text-indigo-900 font-semibold shadow-xs">
                <Building2 className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                <span className="truncate">{user.clinic?.name || 'Assigned Clinic'}</span>
                <span className="ml-auto inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-700 border border-indigo-200 shrink-0">
                  <Lock className="w-2.5 h-2.5" />
                  {user.clinic?.clinic_code || `CLN-${String(user.clinic_id).padStart(4, '0')}`}
                </span>
              </div>
            ) : (
              <div className="relative">
                <Building2 className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  value={selectedClinic}
                  onChange={(e) => {
                    setSelectedClinic(e.target.value);
                    setPage(1);
                  }}
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-indigo-500 focus:outline-hidden transition-all text-slate-700 font-medium"
                >
                  <option value="">All Clinics (Branches)</option>
                  {clinics.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} {c.branch_name ? `(${c.branch_name})` : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="lg:col-span-2">
            <select
              value={selectedCategory}
              onChange={(e) => {
                setSelectedCategory(e.target.value);
                setSelectedSubCategory('');
                setPage(1);
              }}
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-emerald-500 focus:outline-hidden transition-all text-slate-700 font-medium"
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
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-emerald-500 focus:outline-hidden transition-all text-slate-700 font-medium disabled:opacity-50"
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
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-emerald-500 focus:outline-hidden transition-all text-slate-700 font-medium"
            >
              <option value="">All Brands</option>
              {brands.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Row 2: Stock Status & Reset */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2.5 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider micro-label">
              Stock Status:
            </span>

            <div className="inline-flex rounded-xl p-0.5 bg-slate-100 border border-slate-200/80">
              <button
                type="button"
                onClick={() => {
                  setStockStatus('all');
                  setPage(1);
                }}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  stockStatus === 'all'
                    ? 'bg-white text-slate-800 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                All Status
              </button>
              <button
                type="button"
                onClick={() => {
                  setStockStatus('in_stock');
                  setPage(1);
                }}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 ${
                  stockStatus === 'in_stock'
                    ? 'bg-white text-emerald-700 shadow-xs'
                    : 'text-slate-500 hover:text-emerald-700'
                }`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                In Stock
              </button>
              <button
                type="button"
                onClick={() => {
                  setStockStatus('low_stock');
                  setPage(1);
                }}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 ${
                  stockStatus === 'low_stock'
                    ? 'bg-white text-amber-700 shadow-xs'
                    : 'text-slate-500 hover:text-amber-700'
                }`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                Low Stock
              </button>
              <button
                type="button"
                onClick={() => {
                  setStockStatus('out_of_stock');
                  setPage(1);
                }}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 ${
                  stockStatus === 'out_of_stock'
                    ? 'bg-white text-rose-700 shadow-xs'
                    : 'text-slate-500 hover:text-rose-700'
                }`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
                Out of Stock
              </button>
            </div>

            {hasActiveFilters && (
              <button
                onClick={() => {
                  setSearch('');
                  setSelectedClinic('');
                  setSelectedCategory('');
                  setSelectedSubCategory('');
                  setSelectedBrand('');
                  setStockStatus('all');
                  setPage(1);
                }}
                className="text-xs font-semibold text-rose-600 hover:text-rose-700 hover:underline px-2 cursor-pointer"
              >
                Reset All Filters
              </button>
            )}
          </div>

          {pagination?.total !== undefined && (
            <span className="text-[11px] font-mono text-slate-400">
              Total: <strong className="text-slate-700 font-semibold">{pagination.total}</strong> products
            </span>
          )}
        </div>
      </div>

      {/* Main Stock Table */}
      <DataTable
        columns={columns}
        data={products}
        pagination={pagination}
        onPageChange={setPage}
        isLoading={isLoading}
        emptyTitle="No selling products found"
        emptyDescription="Create a selling product first or adjust your filters."
      />

      {/* Add Inventory Modal (Matching Inventory Management Modal) */}
      {stockModal.isOpen && stockModal.product && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-xl w-full p-6 shadow-2xl border border-slate-200 relative my-8 animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-600 text-white flex items-center justify-center shadow-xs">
                  <Boxes className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold font-display text-slate-900">
                    Add Selling Product Stock
                  </h3>
                  <p className="text-xs text-slate-500 font-normal mt-0.5">
                    Record new supplier procurement quantity, buy price, MRP, and selling price.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setStockModal({ isOpen: false, product: null, isSubmitting: false })}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Product Summary Box */}
            <div className="my-4 p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 flex items-center justify-center shrink-0 overflow-hidden relative">
                <Package className="w-5 h-5 text-slate-400" />
                {(stockModal.product.product_image || stockModal.product.image_url) && (
                  <img
                    src={getImageUrl(stockModal.product.image_url || stockModal.product.product_image)}
                    alt={stockModal.product.product_name}
                    className="absolute inset-0 w-full h-full object-cover rounded-xl"
                  />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <h4 className="text-xs font-bold text-slate-900 truncate">
                  {stockModal.product.product_name}
                </h4>
                <div className="flex flex-wrap items-center gap-2 mt-0.5 text-[11px] text-slate-500 font-normal">
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded bg-indigo-50 border border-indigo-100 text-indigo-700 font-mono text-[10px] font-bold">
                    <Lock className="w-2.5 h-2.5 text-indigo-500" />
                    {stockModal.product.clinic?.clinic_code || (stockModal.product.clinic?.id ? `CLN-${String(stockModal.product.clinic.id).padStart(4, '0')}` : 'CLN-0001')}
                  </span>
                  <span className="font-semibold text-slate-700 truncate">
                    {stockModal.product.clinic?.name || 'Iniya Clinic'}
                  </span>
                  <span>•</span>
                  <span>Category: {stockModal.product.category?.name || 'General'}</span>
                  <span>•</span>
                  <span>
                    Current Stock:{' '}
                    <strong className="text-slate-800 font-mono">
                      {stockModal.product.quantity ?? 0} {stockModal.product.business_unit || 'Units'}
                    </strong>
                  </span>
                </div>
              </div>
            </div>

            <form onSubmit={handleModalSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Quantity to Add *
                  </label>
                  <input
                    type="number"
                    name="quantity"
                    min="1"
                    placeholder="e.g. 50"
                    value={formData.quantity}
                    onChange={handleModalChange}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 font-mono"
                    required
                  />
                  {formErrors.quantity && (
                    <p className="text-[11px] text-rose-500 mt-1">{formErrors.quantity}</p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Business Unit *
                  </label>
                  <select
                    name="business_unit"
                    value={formData.business_unit}
                    onChange={handleModalChange}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white text-slate-900 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 cursor-pointer"
                    required
                  >
                    {commonBusinessUnits.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Buy / Purchase Price (₹) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    name="buy_price"
                    placeholder="Enter buy price"
                    value={formData.buy_price}
                    onChange={handleModalChange}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 font-mono"
                    required
                  />
                  {stockModal.product?.buy_price !== null && stockModal.product?.buy_price !== undefined && (
                    <p className="text-[10px] text-slate-500 font-mono mt-1">
                      Previous Buy Price: <strong className="text-slate-700">₹{Number(stockModal.product.buy_price).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong>
                    </p>
                  )}
                  {formErrors.buy_price && (
                    <p className="text-[11px] text-rose-500 mt-1">{formErrors.buy_price}</p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    MRP / Retail Price (₹) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    name="mrp"
                    placeholder="0.00"
                    value={formData.mrp}
                    onChange={handleModalChange}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 font-mono"
                    required
                  />
                  <p className="text-[10px] text-slate-500 font-mono mt-1">
                    {(stockModal.product?.mrp ?? stockModal.product?.selling_price) !== null && (stockModal.product?.mrp ?? stockModal.product?.selling_price) !== undefined && (
                      <>Previous Retail: <strong className="text-slate-700">₹{Number(stockModal.product.mrp ?? stockModal.product.selling_price).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong> &bull; </>
                    )}
                    <span className="font-sans text-slate-400">Before GST (GST added at billing)</span>
                  </p>
                  {formErrors.mrp && (
                    <p className="text-[11px] text-rose-500 mt-1">{formErrors.mrp}</p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Selling Price (₹)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    name="selling_price"
                    placeholder="Defaults to MRP"
                    value={formData.selling_price}
                    onChange={handleModalChange}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Weighted Average Cost (₹)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    name="average_price"
                    value={formData.average_price}
                    onChange={handleModalChange}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50 font-mono font-semibold text-slate-800"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Supplier / Vendor
                  </label>
                  <select
                    name="vendor_id"
                    value={formData.vendor_id}
                    onChange={handleModalChange}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white text-slate-900"
                  >
                    <option value="">Select Vendor (Optional)</option>
                    {vendors.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.vendor_name} {v.company_name ? `(${v.company_name})` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Stock Intake Date
                  </label>
                  <input
                    type="date"
                    name="inventory_date"
                    value={formData.inventory_date}
                    onChange={handleModalChange}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Notes / Invoice Reference (Optional)
                  </label>
                  <input
                    type="text"
                    name="notes"
                    value={formData.notes}
                    onChange={handleModalChange}
                    placeholder="Batch no., supplier invoice #, etc."
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setStockModal({ isOpen: false, product: null, isSubmitting: false })}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={stockModal.isSubmitting}
                  className="px-5 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white text-xs font-semibold shadow-sm cursor-pointer disabled:opacity-50"
                >
                  {stockModal.isSubmitting ? 'Adding Stock...' : 'Add Inventory'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
