import React, { useState, useEffect, useCallback } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Boxes,
  Plus,
  Minus,
  MinusCircle,
  Search,
  Filter,
  RefreshCw,
  AlertTriangle,
  Package,
  Layers,
  Building2,
  DollarSign,
  TrendingDown,
  X,
  Lock,
  Edit,
  UserCheck,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  PlusCircle,
  User,
  Calendar,
  MapPin,
  Tag,
} from 'lucide-react';
import DataTable from '../../../components/DataTable';
import adminInventoryService from '../../../services/adminInventoryService';
import { useToast } from '../../../context/ToastContext';
import { useAdminAuth } from '../../../features/auth/AdminAuthContext';
import { getImageUrl } from '../../../utils/imageUrl';

const commonBusinessUnits = [
  'Piece',
  'Box',
  'Packet',
  'Bottle',
  'Vial',
  'Ampoule',
  'Strip',
  'Roll',
  'Tube',
  'Kg',
  'Litre',
  'Set',
];

export default function AdminInventoryStocksPage() {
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
  });
  const [isLoading, setIsLoading] = useState(true);

  const [searchParams] = useSearchParams();

  // Filters
  const [search, setSearch] = useState('');
  const [selectedClinic, setSelectedClinic] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [selectedBrand, setSelectedBrand] = useState('');
  const [stockStatus, setStockStatus] = useState(() => searchParams.get('status') || 'all');
  const [page, setPage] = useState(1);

  // Sync stockStatus if URL parameter changes
  useEffect(() => {
    const paramStatus = searchParams.get('status');
    if (paramStatus && paramStatus !== stockStatus) {
      setStockStatus(paramStatus);
      setPage(1);
    }
  }, [searchParams]);

  // Modal State
  const [stockModal, setStockModal] = useState({
    isOpen: false,
    mode: 'add', // 'add' | 'edit'
    product: null,
    isSubmitting: false,
  });

  // Issue Inventory Modal State
  const [issueModal, setIssueModal] = useState({
    isOpen: false,
    product: null,
    isSubmitting: false,
  });

  const [issueFormData, setIssueFormData] = useState({
    quantity: '',
    inventory_date: new Date().toISOString().split('T')[0],
    notes: '',
  });

  const [issueFormErrors, setIssueFormErrors] = useState({});

  const [formData, setFormData] = useState({
    quantity: '',
    buy_price: '',
    mrp: '',
    average_price: '',
    vendor_id: '',
    business_unit: '',
    inventory_date: new Date().toISOString().split('T')[0],
    notes: '',
  });

  const [formErrors, setFormErrors] = useState({});

  const fetchFiltersData = useCallback(async () => {
    try {
      const [clinsRes, catsRes, brandsRes, vendorsRes] = await Promise.all([
        adminInventoryService.getClinicDropdown(),
        adminInventoryService.getCategoryDropdown(),
        adminInventoryService.getBrandDropdown(),
        adminInventoryService.getVendors(),
      ]);
      setClinics(clinsRes?.clinics || clinsRes || []);
      setCategories(catsRes.data || catsRes || []);
      setBrands(brandsRes.data || brandsRes || []);
      setVendors(vendorsRes.data || vendorsRes || []);
    } catch {
      // ignore
    }
  }, []);

  const fetchStocks = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = {
        page,
        per_page: 10,
      };
      if (search.trim()) params.search = search.trim();
      if (selectedClinic) params.clinic_id = selectedClinic;
      if (selectedCategory) params.category_id = selectedCategory;
      if (selectedBrand) params.brand_id = selectedBrand;
      if (stockStatus && stockStatus !== 'all') params.stock_status = stockStatus;

      const res = await adminInventoryService.getStocks(params);
      setProducts(res.data || []);
      setPagination(res.pagination || null);
      if (res.metrics) {
        setMetrics(res.metrics);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load inventory stock ledger.');
    } finally {
      setIsLoading(false);
    }
  }, [page, search, selectedClinic, selectedCategory, selectedBrand, stockStatus, toast]);

  useEffect(() => {
    fetchFiltersData();
  }, [fetchFiltersData]);

  useEffect(() => {
    fetchStocks();
  }, [fetchStocks]);

  const openAddStockModal = (product) => {
    setFormErrors({});
    const defaultBU = product.business_unit || 'Piece';
    setFormData({
      quantity: '',
      buy_price: '',
      mrp: product.mrp ? String(product.mrp) : '',
      average_price: product.average_price ? String(product.average_price) : '',
      vendor_id: product.vendor_id ? String(product.vendor_id) : '',
      business_unit: defaultBU,
      inventory_date: new Date().toISOString().split('T')[0],
      notes: '',
    });
    setStockModal({
      isOpen: true,
      mode: 'add',
      product,
      isSubmitting: false,
    });
  };

  const openEditStockModal = (product) => {
    setFormErrors({});
    setFormData({
      quantity: product.quantity ?? 0,
      buy_price: product.buy_price ? String(product.buy_price) : '',
      mrp: product.mrp ? String(product.mrp) : '',
      average_price: product.average_price ? String(product.average_price) : '',
      vendor_id: product.vendor_id ? String(product.vendor_id) : '',
      business_unit: product.business_unit || 'Piece',
      inventory_date: product.inventory_updated_at ? new Date(product.inventory_updated_at).toISOString().split('T')[0] : new Date().toISOString().split('T')[0],
      notes: '',
    });
    setStockModal({
      isOpen: true,
      mode: 'edit',
      product,
      isSubmitting: false,
    });
  };

  const handleModalChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => {
      const next = { ...prev, [name]: value };

      // Auto-calculate suggested average price in 'add' mode
      if (stockModal.mode === 'add' && (name === 'buy_price' || name === 'quantity')) {
        const addQty = parseFloat(name === 'quantity' ? value : next.quantity) || 0;
        const addPrice = parseFloat(name === 'buy_price' ? value : next.buy_price) || 0;
        const currentQty = parseFloat(stockModal.product?.quantity) || 0;
        const currentAvg = parseFloat(stockModal.product?.average_price || stockModal.product?.buy_price) || 0;
        const total = currentQty + addQty;

        if (total > 0 && addPrice > 0) {
          const calculatedAvg = ((currentQty * currentAvg) + (addQty * addPrice)) / total;
          next.average_price = calculatedAvg.toFixed(2);
        }
      }

      return next;
    });

    if (formErrors[name]) {
      setFormErrors((prev) => ({ ...prev, [name]: null }));
    }
  };

  const handleModalSubmit = async (e) => {
    e.preventDefault();
    const errs = {};

    if (!formData.quantity || isNaN(formData.quantity) || Number(formData.quantity) < (stockModal.mode === 'add' ? 1 : 0)) {
      errs.quantity = stockModal.mode === 'add' ? 'Quantity must be at least 1 unit.' : 'Quantity cannot be negative.';
    }
    if (!formData.buy_price || isNaN(formData.buy_price) || Number(formData.buy_price) < 0) {
      errs.buy_price = 'Please enter a valid buy price.';
    }
    if (!formData.mrp || isNaN(formData.mrp) || Number(formData.mrp) < 0) {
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
        vendor_id: formData.vendor_id ? parseInt(formData.vendor_id, 10) : null,
        business_unit: formData.business_unit,
        inventory_date: formData.inventory_date || new Date().toISOString().split('T')[0],
        notes: formData.notes?.trim() || null,
      };

      if (stockModal.mode === 'add') {
        await adminInventoryService.addStock(stockModal.product.id, payload);
        toast.success(`Inventory stock added for '${stockModal.product.product_name}'.`);
      } else {
        await adminInventoryService.updateStock(stockModal.product.id, payload);
        toast.success(`Inventory stock updated for '${stockModal.product.product_name}'.`);
      }

      setStockModal({ isOpen: false, mode: 'add', product: null, isSubmitting: false });
      fetchStocks();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save inventory stock.');
      setStockModal((prev) => ({ ...prev, isSubmitting: false }));
    }
  };

  const openIssueStockModal = (product) => {
    setIssueFormErrors({});
    setIssueFormData({
      quantity: '',
      inventory_date: new Date().toISOString().split('T')[0],
      notes: '',
    });
    setIssueModal({
      isOpen: true,
      product,
      isSubmitting: false,
    });
  };

  const handleIssueSubmit = async (e) => {
    e.preventDefault();
    setIssueFormErrors({});

    const qty = parseInt(issueFormData.quantity, 10);
    const available = issueModal.product?.quantity ?? 0;

    const errors = {};
    if (!issueFormData.quantity || isNaN(qty) || qty <= 0) {
      errors.quantity = 'Please enter a valid positive quantity to issue.';
    } else if (qty > available) {
      errors.quantity = `Cannot issue ${qty} units. Only ${available} units are available in stock.`;
    }

    if (!issueFormData.inventory_date) {
      errors.inventory_date = 'Please select the issue date.';
    }

    if (Object.keys(errors).length > 0) {
      setIssueFormErrors(errors);
      return;
    }

    setIssueModal((prev) => ({ ...prev, isSubmitting: true }));

    try {
      const payload = {
        quantity: qty,
        inventory_date: issueFormData.inventory_date,
        notes: issueFormData.notes.trim() || undefined,
      };

      const res = await adminInventoryService.issueStock(issueModal.product.id, payload);
      toast.success(res.message || `Successfully issued ${qty} units from '${issueModal.product.product_name}'.`);
      setIssueModal({ isOpen: false, product: null, isSubmitting: false });
      fetchStocks();
    } catch (err) {
      if (err.response?.data?.errors) {
        setIssueFormErrors(err.response.data.errors);
      } else {
        toast.error(err.response?.data?.message || 'Failed to issue inventory.');
      }
      setIssueModal((prev) => ({ ...prev, isSubmitting: false }));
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
      className: 'w-[21%]',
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
            <div className="flex flex-wrap items-center gap-1.5 mt-1">
              <span
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-blue-50 text-blue-700 border border-blue-200/70 whitespace-nowrap"
                title={`Category: ${p.category?.name || 'General'}`}
              >
                <Tag className="w-2.5 h-2.5 text-blue-600 shrink-0" />
                <span>Category: {p.category?.name || 'General'}</span>
              </span>
              {p.brand?.name && (
                <span
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium bg-indigo-50/70 text-indigo-700 border border-indigo-200/60 whitespace-nowrap"
                  title={`Sub-Category: ${p.brand.name}`}
                >
                  <Layers className="w-2.5 h-2.5 text-indigo-500 shrink-0" />
                  <span>{p.brand.name}</span>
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
      className: 'min-w-[210px] w-[18%]',
      render: (p) => {
        const qty = p.quantity ?? 0;
        const threshold = p.low_stock_threshold ?? 10;
        const isOutOfStock = qty <= 0;
        const isLow = qty > 0 && qty <= threshold;

        return (
          <div className="flex items-center gap-2.5">
            {/* Styled Quantity Metric Chip */}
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

            {/* Semantic Status Badge */}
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
        return avgPrice && Number(avgPrice) > 0 ? (
          <span className="text-xs font-bold font-mono text-slate-800">
            ₹{parseFloat(avgPrice).toFixed(2)}
          </span>
        ) : (
          <span className="text-slate-400 italic text-[11px]">—</span>
        );
      },
    },
    {
      header: 'STOCK VALUE',
      className: 'w-[13%]',
      render: (p) => {
        const qty = Number(p.quantity) || 0;
        const avgPrice = Number(p.calculated_average_price ?? p.average_price ?? p.buy_price ?? 0);
        const stockValue = qty * avgPrice;

        return (
          <div>
            <span className="text-xs font-bold font-mono text-slate-900 block">
              ₹{stockValue.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
            <span className="text-[10px] text-slate-400 font-mono">
              {qty} × ₹{avgPrice.toFixed(2)}
            </span>
          </div>
        );
      },
    },
    {
      header: 'ADD INVENTORY',
      className: 'w-[13%] text-center',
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
      header: 'LESS INVENTORY',
      className: 'w-[13%] text-center',
      render: (p) => {
        const catSlug = (p.category?.slug || '').trim().toLowerCase();
        const catName = (p.category?.name || '').trim().toLowerCase();
        const canLessInventory =
          catSlug === 'consumables' ||
          catSlug === 'consumable' ||
          catName === 'consumables' ||
          catName === 'consumable';

        if (!canLessInventory) {
          return <span className="text-xs text-slate-300 font-medium select-none">—</span>;
        }

        return (
          <button
            onClick={() => openIssueStockModal(p)}
            disabled={(p.quantity ?? 0) <= 0}
            className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold shadow-2xs transition-all whitespace-nowrap ${
              (p.quantity ?? 0) <= 0
                ? 'bg-slate-50 text-slate-400 border border-slate-200 cursor-not-allowed opacity-60'
                : 'bg-amber-50 hover:bg-amber-600 text-amber-700 hover:text-white border border-amber-200/80 cursor-pointer'
            }`}
            title={(p.quantity ?? 0) <= 0 ? 'No stock available to less' : 'Less / Deduct Inventory Stock'}
          >
            <Minus className="w-3.5 h-3.5 shrink-0" />
            <span>Less Inventory</span>
          </button>
        );
      },
    },
    {
      header: 'DETAILS',
      className: 'w-[10%] text-center',
      render: (p) => (
        <Link
          to={`/admin/inventory/stocks/${p.id}`}
          className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-600 text-indigo-700 hover:text-white border border-indigo-200/80 text-xs font-semibold shadow-2xs transition-all whitespace-nowrap"
          title="View Complete Stock History & Details"
        >
          <FileText className="w-3.5 h-3.5 shrink-0" />
          <span>Details</span>
        </Link>
      ),
    },
  ];

  return (
    <div className="w-full space-y-6">
      {/* Top Clinical Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-2 border-b border-slate-200/80">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-50 border border-blue-200/60 text-blue-700 text-xs font-semibold">
              <Boxes className="w-3.5 h-3.5 text-blue-600" />
              <span>Pharmacy &amp; Clinic Supply Logistics</span>
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold font-display text-slate-900 tracking-tight mt-1.5">
            Inventory Stock Ledger &amp; Updates
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 font-normal mt-0.5 max-w-2xl leading-relaxed">
            Monitor real-time product quantities, supplier buy prices, retail MRPs, weighted average costs, and reorder levels.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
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

      {/* Filter and Search Bar (2-Row Layout to prevent squishing) */}
      <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-2xs space-y-3.5">
        {/* Row 1: Search, Clinic, Category, Brand */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-center">
          {/* Search */}
          <div className="lg:col-span-4 relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Search product, category, vendor..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-blue-500 focus:outline-hidden transition-all text-slate-800"
            />
          </div>

          {/* Clinic Branch Filter */}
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

          {/* Category Filter */}
          <div className="lg:col-span-3">
            <select
              value={selectedCategory}
              onChange={(e) => {
                setSelectedCategory(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-blue-500 focus:outline-hidden transition-all text-slate-700 font-medium"
            >
              <option value="">All Categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          {/* Brand Filter */}
          <div className="lg:col-span-2">
            <select
              value={selectedBrand}
              onChange={(e) => {
                setSelectedBrand(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-blue-500 focus:outline-hidden transition-all text-slate-700 font-medium"
            >
              <option value="">All Sub-Categories</option>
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

            {(search || selectedClinic || selectedCategory || selectedBrand || stockStatus !== 'all') && (
              <button
                onClick={() => {
                  setSearch('');
                  setSelectedClinic('');
                  setSelectedCategory('');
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
        isLoading={isLoading}
        emptyMessage="No inventory products found matching your criteria."
        onPageChange={(newPage) => setPage(newPage)}
        pagination={{
          current_page: pagination?.current_page || page,
          last_page: pagination?.last_page || 1,
          total: pagination?.total || 0,
          from: pagination?.from || 0,
          to: pagination?.to || 0,
        }}
      />

      {/* Add / Edit Inventory Modal */}
      {stockModal.isOpen && stockModal.product && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-xl w-full p-6 shadow-2xl border border-slate-200 relative my-8 animate-in fade-in zoom-in-95 duration-200">
            {/* Modal Header */}
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-600 text-white flex items-center justify-center shadow-xs">
                  <Boxes className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold font-display text-slate-900">
                    {stockModal.mode === 'add' ? 'Add Inventory Stock' : 'Edit Inventory Details'}
                  </h3>
                  <p className="text-xs text-slate-500 font-normal mt-0.5">
                    {stockModal.mode === 'add'
                      ? 'Record new supplier procurement quantity and prices.'
                      : 'Update existing stock balance, prices, and vendor.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setStockModal({ isOpen: false, mode: 'add', product: null, isSubmitting: false })}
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
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                    }}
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

            {/* Form */}
            <form onSubmit={handleModalSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Quantity */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {stockModal.mode === 'add' ? 'Quantity to Add *' : 'Total Stock Quantity *'}
                  </label>
                  <input
                    type="number"
                    name="quantity"
                    min={stockModal.mode === 'add' ? '1' : '0'}
                    placeholder={stockModal.mode === 'add' ? 'e.g. 50' : '0'}
                    value={formData.quantity}
                    onChange={handleModalChange}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 font-mono"
                    required
                  />
                  {formErrors.quantity && (
                    <p className="text-[11px] text-rose-500 mt-1">{formErrors.quantity}</p>
                  )}
                </div>

                {/* Business Unit Dropdown */}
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
                    <option value="">Select Unit (Piece, Box...)</option>
                    {commonBusinessUnits.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                    {formData.business_unit && !commonBusinessUnits.includes(formData.business_unit) && (
                      <option value={formData.business_unit}>{formData.business_unit}</option>
                    )}
                  </select>
                </div>

                {/* Buy Price */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Buy / Purchase Price (₹) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    name="buy_price"
                    placeholder="Enter buy price (e.g. 1200.00)"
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

                {/* MRP */}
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
                    {stockModal.product?.mrp !== null && stockModal.product?.mrp !== undefined && (
                      <>Previous Retail: <strong className="text-slate-700">₹{Number(stockModal.product.mrp).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong> &bull; </>
                    )}
                    <span className="font-sans text-slate-400">Before GST (GST added at billing)</span>
                  </p>
                  {formErrors.mrp && (
                    <p className="text-[11px] text-rose-500 mt-1">{formErrors.mrp}</p>
                  )}
                </div>
              </div>

              {/* Vendor Selection */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Procured From Vendor (Supplier)
                </label>
                <select
                  name="vendor_id"
                  value={formData.vendor_id}
                  onChange={handleModalChange}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 bg-white"
                >
                  <option value="">-- Select Vendor / Supplier (Optional) --</option>
                  {vendors.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.vendor_name} ({v.company_name || v.vendor_code})
                    </option>
                  ))}
                </select>
              </div>

              {/* Inventory Addition Date */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Inventory Date (Stock Addition Date) *
                </label>
                <input
                  type="date"
                  name="inventory_date"
                  value={formData.inventory_date}
                  onChange={handleModalChange}
                  className={`w-full px-3 py-2 text-xs rounded-xl border ${
                    formErrors.inventory_date ? 'border-rose-400 bg-rose-50' : 'border-slate-200 bg-white'
                  } focus:border-blue-500 focus:ring-2 focus:ring-blue-100 font-mono`}
                  required
                />
                {formErrors.inventory_date && (
                  <p className="text-[11px] text-rose-500 mt-1">{formErrors.inventory_date}</p>
                )}
                <p className="text-[10px] text-slate-400 mt-1">Date of stock procurement / addition (past or current date allowed).</p>
              </div>

              {/* Notes */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Procurement Notes / Batch / Supplier Bill No (Optional)
                </label>
                <textarea
                  name="notes"
                  rows="2"
                  placeholder="e.g. Invoice #INV-2026-889, Expiry Oct 2028"
                  value={formData.notes}
                  onChange={handleModalChange}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                />
              </div>

              {/* Modal Actions */}
              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setStockModal({ isOpen: false, mode: 'add', product: null, isSubmitting: false })}
                  disabled={stockModal.isSubmitting}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={stockModal.isSubmitting}
                  className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs transition-all cursor-pointer disabled:opacity-60"
                >
                  {stockModal.isSubmitting ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      <span>{stockModal.mode === 'add' ? 'Confirm & Add Stock' : 'Update Inventory'}</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* Issue / Less Inventory Modal                             */}
      {/* ======================================================== */}
      {issueModal.isOpen && issueModal.product && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200/80 w-full max-w-lg overflow-hidden animate-scale-in">
            {/* Modal Header */}
            <div className="flex items-center justify-between p-5 border-b border-slate-100 bg-gradient-to-r from-amber-50 via-rose-50/30 to-amber-50">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-amber-500 text-white flex items-center justify-center shadow-xs">
                  <Minus className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold font-display text-slate-900">
                    Less / Issue Inventory Stock
                  </h3>
                  <p className="text-xs text-slate-500 font-normal mt-0.5">
                    Deduct / less stock quantity for clinical use, dispensary, or department.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIssueModal({ isOpen: false, product: null, isSubmitting: false })}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Product Summary Box */}
            <div className="m-5 p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 flex items-center justify-center shrink-0 overflow-hidden relative">
                <Package className="w-5 h-5 text-slate-400" />
                {(issueModal.product.product_image || issueModal.product.image_url) && (
                  <img
                    src={getImageUrl(issueModal.product.image_url || issueModal.product.product_image)}
                    alt={issueModal.product.product_name}
                    className="absolute inset-0 w-full h-full object-cover rounded-xl"
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                    }}
                  />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <h4 className="text-xs font-bold text-slate-900 truncate">
                  {issueModal.product.product_name}
                </h4>
                <div className="flex flex-wrap items-center gap-2 mt-0.5 text-[11px] text-slate-500 font-normal">
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded bg-indigo-50 border border-indigo-100 text-indigo-700 font-mono text-[10px] font-bold">
                    <Lock className="w-2.5 h-2.5 text-indigo-500" />
                    {issueModal.product.clinic?.clinic_code || (issueModal.product.clinic?.id ? `CLN-${String(issueModal.product.clinic.id).padStart(4, '0')}` : 'CLN-0001')}
                  </span>
                  <span className="font-semibold text-slate-700 truncate">
                    {issueModal.product.clinic?.name || 'Iniya Clinic'}
                  </span>
                  <span>•</span>
                  <span>Category: {issueModal.product.category?.name || 'General'}</span>
                  <span>•</span>
                  <span>Unit: {issueModal.product.business_unit || 'Piece'}</span>
                  <span>•</span>
                  <span>
                    Available Stock:{' '}
                    <strong className="text-emerald-700 font-mono font-bold">
                      {issueModal.product.quantity ?? 0} {issueModal.product.business_unit || 'Units'}
                    </strong>
                  </span>
                </div>
              </div>
            </div>

            {/* Form */}
            <form onSubmit={handleIssueSubmit} className="p-5 pt-0 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Quantity to Issue / Less */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Quantity to Issue (Less) *
                  </label>
                  <input
                    type="number"
                    min="1"
                    max={issueModal.product.quantity ?? 0}
                    placeholder="e.g. 10"
                    value={issueFormData.quantity}
                    onChange={(e) => setIssueFormData({ ...issueFormData, quantity: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:border-amber-500 focus:ring-2 focus:ring-amber-100 font-mono"
                    required
                  />
                  <p className="text-[10px] text-slate-400 mt-1">
                    Max deductible: {issueModal.product.quantity ?? 0} {issueModal.product.business_unit || 'Units'}
                  </p>
                  {issueFormErrors.quantity && (
                    <p className="text-[11px] text-rose-500 mt-1">{issueFormErrors.quantity}</p>
                  )}
                </div>

                {/* Issue Date */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Issue Date *
                  </label>
                  <input
                    type="date"
                    value={issueFormData.inventory_date}
                    onChange={(e) => setIssueFormData({ ...issueFormData, inventory_date: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:border-amber-500 focus:ring-2 focus:ring-amber-100 font-mono"
                    required
                  />
                  <p className="text-[10px] text-slate-400 mt-1">
                    Date when stock is issued / deducted.
                  </p>
                  {issueFormErrors.inventory_date && (
                    <p className="text-[11px] text-rose-500 mt-1">{issueFormErrors.inventory_date}</p>
                  )}
                </div>
              </div>

              {/* Admin Performing Issuance */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Issued By (Admin)
                </label>
                <div className="flex items-center gap-2 px-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50 text-slate-700">
                  <UserCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span className="font-semibold">{user?.name || 'Admin User'}</span>
                  <span className="text-slate-400 font-normal">({user?.email || 'admin@clinic.com'})</span>
                </div>
              </div>

              {/* Notes / Purpose */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Issue Purpose / Clinical Notes (Optional)
                </label>
                <textarea
                  rows="2"
                  placeholder="e.g. Dispensed to ICU Ward 3, Prescription #RX-2026-88, or Clinical use"
                  value={issueFormData.notes}
                  onChange={(e) => setIssueFormData({ ...issueFormData, notes: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:border-amber-500 focus:ring-2 focus:ring-amber-100 resize-none"
                />
              </div>

              {/* Modal Buttons */}
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIssueModal({ isOpen: false, product: null, isSubmitting: false })}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={issueModal.isSubmitting}
                  className="inline-flex items-center gap-1.5 px-5 py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold rounded-xl shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                >
                  {issueModal.isSubmitting ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Issuing Stock...</span>
                    </>
                  ) : (
                    <>
                      <Minus className="w-3.5 h-3.5" />
                      <span>Confirm &amp; Less Stock</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
