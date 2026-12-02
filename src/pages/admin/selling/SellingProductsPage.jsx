import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Plus,
  Search,
  RefreshCw,
  Eye,
  Edit,
  Trash2,
  Tag,
  Bookmark,
  ShoppingBag,
  X,
  Boxes,
  FolderTree,
} from 'lucide-react';
import DataTable from '../../../components/DataTable';
import ConfirmDialog from '../../../components/ConfirmDialog';
import sellingProductService from '../../../services/sellingProductService';
import { useToast } from '../../../context/ToastContext';
import { useAdminAuth } from '../../../features/auth/AdminAuthContext';
import { getImageUrl } from '../../../utils/imageUrl';

export default function SellingProductsPage() {
  const toast = useToast();
  const { user } = useAdminAuth();

  const [products, setProducts] = useState([]);
  const [clinics, setClinics] = useState([]);
  const [categories, setCategories] = useState([]);
  const [brands, setBrands] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [selectedClinic, setSelectedClinic] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [selectedSubCategory, setSelectedSubCategory] = useState('');
  const [selectedBrand, setSelectedBrand] = useState('');
  const [selectedStatus, setSelectedStatus] = useState('all');
  const [page, setPage] = useState(1);

  const [viewProduct, setViewProduct] = useState(null);
  const [deleteDialog, setDeleteDialog] = useState({
    isOpen: false,
    product: null,
    isLoading: false,
  });

  useEffect(() => {
    async function loadOptions() {
      try {
        const res = await sellingProductService.getOptions();
        setClinics(res?.clinics || []);
        setCategories(res?.categories || []);
        setBrands(res?.brands || []);
      } catch {
        // non-blocking
      }
    }
    loadOptions();
  }, []);

  const subCategories = useMemo(() => {
    if (!selectedCategory) return [];
    const cat = categories.find((c) => String(c.id) === String(selectedCategory));
    return Array.isArray(cat?.children) ? cat.children : [];
  }, [categories, selectedCategory]);

  const fetchProducts = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = { page, per_page: 10 };
      if (search.trim()) params.search = search.trim();
      if (selectedClinic) params.clinic_id = selectedClinic;
      if (selectedCategory) params.category_id = selectedCategory;
      if (selectedSubCategory) params.sub_category_id = selectedSubCategory;
      if (selectedBrand) params.brand_id = selectedBrand;
      if (selectedStatus !== 'all') params.status = selectedStatus;

      const res = await sellingProductService.getProducts(params);
      setProducts(res.data || []);
      setPagination({
        current_page: res.current_page,
        last_page: res.last_page,
        total: res.total,
        from: res.from,
        to: res.to,
      });
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load selling products.');
    } finally {
      setIsLoading(false);
    }
  }, [page, search, selectedClinic, selectedCategory, selectedSubCategory, selectedBrand, selectedStatus, toast]);

  useEffect(() => {
    fetchProducts();
  }, [fetchProducts]);

  const handleDeleteConfirm = async () => {
    if (!deleteDialog.product) return;
    setDeleteDialog((prev) => ({ ...prev, isLoading: true }));
    try {
      const res = await sellingProductService.deleteProduct(deleteDialog.product.id);
      toast.success(res.message || 'Selling product deleted.');
      setDeleteDialog({ isOpen: false, product: null, isLoading: false });
      fetchProducts();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to delete product.');
      setDeleteDialog((prev) => ({ ...prev, isLoading: false }));
    }
  };

  const handleResetFilters = () => {
    setSearch('');
    setSelectedClinic('');
    setSelectedCategory('');
    setSelectedSubCategory('');
    setSelectedBrand('');
    setSelectedStatus('all');
    setPage(1);
  };

  const columns = [
    {
      header: 'SR. NO.',
      className: 'w-[70px] text-center',
      render: (_, index) => (
        <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-slate-100 text-slate-600 font-mono text-[11px] font-semibold">
          {(pagination?.from || 1) + index}
        </span>
      ),
    },
    {
      header: 'PRODUCT DETAILS',
      className: 'w-[24%]',
      render: (p) => (
        <div className="flex items-center gap-3">
          {p.image_url || p.product_image ? (
            <img
              src={getImageUrl(p.image_url || p.product_image)}
              alt={p.product_name}
              className="w-10 h-10 rounded-xl object-cover border border-slate-200 shrink-0"
            />
          ) : (
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-emerald-500 to-teal-600 text-white flex items-center justify-center shrink-0 shadow-2xs">
              <ShoppingBag className="w-5 h-5" />
            </div>
          )}
          <div className="min-w-0">
            <span className="text-xs font-bold text-slate-900 block truncate">{p.product_name}</span>
            <div className="flex items-center gap-1.5 mt-0.5 text-[11px] text-slate-400">
              <span className="font-mono font-semibold text-slate-600">
                {p.business_unit} ({p.product_unit ?? 1})
              </span>
              {p.sku && (
                <>
                  <span>•</span>
                  <span className="font-mono text-indigo-600">{p.sku}</span>
                </>
              )}
            </div>
          </div>
        </div>
      ),
    },
    {
      header: 'CATEGORY & SUB-CATEGORY',
      className: 'w-[20%]',
      render: (p) => (
        <div className="space-y-1">
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200/70">
            <Tag className="w-3 h-3" />
            <span className="truncate max-w-[130px]">{p.category?.name || 'Uncategorized'}</span>
          </span>
          {(p.sub_category?.name || p.subCategory?.name) && (
            <div className="flex items-center gap-1 text-[11px] text-slate-500 pl-1">
              <FolderTree className="w-3 h-3 text-teal-500 shrink-0" />
              <span className="truncate max-w-[130px]">{p.sub_category?.name || p.subCategory?.name}</span>
            </div>
          )}
        </div>
      ),
    },
    {
      header: 'BRAND',
      className: 'w-[13%]',
      render: (p) => (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium bg-indigo-50 text-indigo-700 border border-indigo-200/60 max-w-full">
          <Bookmark className="w-3 h-3 shrink-0" />
          <span className="truncate">{p.brand?.name || 'Generic'}</span>
        </span>
      ),
    },
    {
      header: 'SELL PRICE / MRP',
      className: 'w-[12%]',
      render: (p) => {
        const price = p.selling_price ?? p.mrp;
        return price !== null && price !== undefined ? (
          <div>
            <span className="text-xs font-bold font-mono text-slate-900">
              ₹{Number(price).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </span>
            {p.buy_price && (
              <span className="block text-[10px] text-slate-400 font-mono">
                Buy: ₹{Number(p.buy_price).toFixed(2)}
              </span>
            )}
          </div>
        ) : (
          <span className="text-[11px] text-slate-400 italic">Not set</span>
        );
      },
    },
    {
      header: 'STOCK & SOLD',
      className: 'w-[14%]',
      render: (p) => {
        const qty = Number(p.quantity ?? 0);
        const sold = Number(p.total_sold_qty ?? 0);
        const isOut = qty <= 0;
        const isLow = qty > 0 && qty <= (p.low_stock_threshold ?? 10);
        return (
          <div className="space-y-1">
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-mono font-bold border ${
                isOut
                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                  : isLow
                  ? 'bg-amber-50 text-amber-700 border-amber-200'
                  : 'bg-emerald-50 text-emerald-700 border-emerald-200'
              }`}
            >
              {qty} {p.business_unit}
            </span>
            <span className="block text-[10px] text-slate-500 font-mono">
              Sold: {sold} {p.business_unit}
            </span>
            {isOut && (
              <Link
                to="/admin/selling-products/stocks"
                className="inline-block text-[10px] font-semibold text-emerald-700 hover:underline"
              >
                + Add Stock
              </Link>
            )}
          </div>
        );
      },
    },
    {
      header: 'STATUS',
      className: 'w-[9%]',
      render: (p) => (
        <span
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold border ${
            p.status === 'active'
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : 'bg-slate-100 text-slate-600 border-slate-200'
          }`}
        >
          <span className="capitalize">{p.status}</span>
        </span>
      ),
    },
    {
      header: 'ACTIONS',
      className: 'w-[12%] text-right',
      render: (p) => {
        const isInUse = Boolean(p.is_used) || Number(p.total_sold_qty || 0) > 0;
        return (
          <div className="flex items-center justify-end gap-1.5">
            <button
              onClick={() => setViewProduct(p)}
              className="p-1.5 rounded-xl border border-slate-200 bg-white text-slate-600 hover:text-blue-600 hover:bg-blue-50 cursor-pointer"
              title="View Full Details"
            >
              <Eye className="w-3.5 h-3.5" />
            </button>
            <Link
              to={`/admin/selling-products/${p.id}/edit`}
              className="p-1.5 rounded-xl border border-slate-200 bg-white text-slate-600 hover:text-emerald-600 hover:bg-emerald-50"
              title="Edit Product"
            >
              <Edit className="w-3.5 h-3.5" />
            </Link>
            {isInUse ? (
              <span
                className="p-1.5 rounded-xl border border-slate-200 bg-white text-slate-300 cursor-not-allowed inline-flex items-center"
                title="Product has stock or sales history and cannot be deleted."
              >
                <Trash2 className="w-3.5 h-3.5 opacity-40" />
              </span>
            ) : (
              <button
                onClick={() => setDeleteDialog({ isOpen: true, product: p, isLoading: false })}
                className="p-1.5 rounded-xl border border-slate-200 bg-white text-slate-600 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                title="Delete Product"
              >
                <Trash2 className="w-3.5 h-3.5" />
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
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200/70 text-emerald-700 text-xs font-semibold">
            <ShoppingBag className="w-3.5 h-3.5 text-emerald-600" />
            <span>Selling Product Catalog</span>
          </span>
          <h1 className="text-xl sm:text-2xl font-bold font-display text-slate-900 tracking-tight mt-1.5">
            Selling Product Details
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Browse, filter, and manage all retail / patient-selling products separately from consumable supplies.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <Link
            to="/admin/selling-products/stocks"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 shadow-2xs"
          >
            <Boxes className="w-4 h-4 text-emerald-600" />
            <span>Stock Ledger</span>
          </Link>
          <Link
            to="/admin/selling-products/create"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white text-xs font-semibold shadow-md shadow-emerald-500/20"
          >
            <Plus className="w-4 h-4" />
            <span>Create Product</span>
          </Link>
        </div>
      </div>

      {/* Filters */}
      <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-2xs space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-center">
          <div className="lg:col-span-3 relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Search name, SKU, brand..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-emerald-500 focus:outline-none"
            />
          </div>

          {!user?.clinic_id && (
            <div className="lg:col-span-2">
              <select
                value={selectedClinic}
                onChange={(e) => {
                  setSelectedClinic(e.target.value);
                  setPage(1);
                }}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50/50"
              >
                <option value="">All Clinics</option>
                {clinics.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.branch_name ? `(${c.branch_name})` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className={user?.clinic_id ? 'lg:col-span-3' : 'lg:col-span-2'}>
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

          <div className="lg:col-span-1 flex items-center gap-1.5">
            <button
              onClick={handleResetFilters}
              className="w-full px-2.5 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
              title="Reset Filters"
            >
              Reset
            </button>
            <button
              onClick={fetchProducts}
              className="p-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
              title="Refresh"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>
      </div>

      {/* Table */}
      <DataTable
        columns={columns}
        data={products}
        pagination={pagination}
        onPageChange={setPage}
        isLoading={isLoading}
        emptyMessage="No selling products found. Click 'Create Product' to add your first selling product."
      />

      {/* View Modal */}
      {viewProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-lg border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <h3 className="text-sm font-bold">{viewProduct.product_name}</h3>
              <button
                onClick={() => setViewProduct(null)}
                className="p-1 text-slate-400 hover:text-white rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-4 text-xs">
              <div className="flex items-center gap-4">
                {viewProduct.image_url || viewProduct.product_image ? (
                  <img
                    src={getImageUrl(viewProduct.image_url || viewProduct.product_image)}
                    alt={viewProduct.product_name}
                    className="w-20 h-20 rounded-2xl object-cover border border-slate-200"
                  />
                ) : (
                  <div className="w-20 h-20 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center border border-emerald-200">
                    <ShoppingBag className="w-8 h-8" />
                  </div>
                )}
                <div className="space-y-1">
                  <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                    Type: {viewProduct.product_type}
                  </span>
                  <p className="font-bold text-base text-slate-900">{viewProduct.product_name}</p>
                  {viewProduct.sku && <p className="font-mono text-indigo-600">SKU: {viewProduct.sku}</p>}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 p-4 rounded-2xl bg-slate-50 border border-slate-200">
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Category</span>
                  <span className="font-semibold text-slate-800">{viewProduct.category?.name || '—'}</span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Sub-Category</span>
                  <span className="font-semibold text-slate-800">
                    {viewProduct.sub_category?.name || viewProduct.subCategory?.name || '—'}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Brand</span>
                  <span className="font-semibold text-slate-800">{viewProduct.brand?.name || 'Generic'}</span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Clinic</span>
                  <span className="font-semibold text-slate-800">
                    {viewProduct.clinic?.name || 'Iniya Clinic'}{' '}
                    {viewProduct.clinic?.branch_name ? `(${viewProduct.clinic.branch_name})` : ''}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Selling Price / MRP</span>
                  <span className="font-mono font-bold text-emerald-700">
                    {viewProduct.selling_price ?? viewProduct.mrp
                      ? `₹${Number(viewProduct.selling_price ?? viewProduct.mrp).toFixed(2)}`
                      : '—'}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Available Stock</span>
                  <span className="font-mono font-bold text-slate-900">
                    {viewProduct.quantity ?? 0} {viewProduct.business_unit}
                  </span>
                </div>
              </div>

              {viewProduct.description && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-slate-600">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block mb-1">Description</span>
                  {viewProduct.description}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        isOpen={deleteDialog.isOpen}
        onClose={() => setDeleteDialog({ isOpen: false, product: null, isLoading: false })}
        onConfirm={handleDeleteConfirm}
        title="Delete Selling Product"
        message={`Are you sure you want to delete "${deleteDialog.product?.product_name}"?`}
        confirmText="Delete Product"
        isLoading={deleteDialog.isLoading}
      />
    </div>
  );
}
