import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import {
  ArrowLeft,
  Package,
  Plus,
  UploadCloud,
  Trash2,
  AlertCircle,
  Layers,
  Building2,
  Lock,
  Compass,
  MapPin,
  Phone,
  ShoppingBag,
  X,
  IndianRupee,
  FolderTree,
  Bookmark,
} from 'lucide-react';
import sellingProductService from '../../../services/sellingProductService';
import LoadingState from '../../../components/LoadingState';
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

export default function SellingProductForm({ mode = 'create', productId = null }) {
  const isEdit = mode === 'edit';
  const navigate = useNavigate();
  const toast = useToast();
  const { user } = useAdminAuth();
  const fileInputRef = useRef(null);

  const [clinics, setClinics] = useState([]);
  const [categories, setCategories] = useState([]);
  const [brands, setBrands] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  const [formData, setFormData] = useState({
    clinic_id: '',
    category_id: '',
    sub_category_id: '',
    brand_id: '',
    product_name: '',
    sku: '',
    description: '',
    business_unit: 'Piece',
    product_unit: 1,
    quantity: '',
    buy_price: '',
    selling_price: '',
    gst_percentage: '18',
    mrp: '',
    low_stock_threshold: 10,
    status: 'active',
  });
  const [existingStockQty, setExistingStockQty] = useState(0);
  const [hasExistingUsage, setHasExistingUsage] = useState(false);

  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState(null);
  const [removeImage, setRemoveImage] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [errors, setErrors] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Quick-Create Inline Modal state ('category' | 'sub_category' | 'brand' | null)
  const [quickModal, setQuickModal] = useState({
    type: null,
    name: '',
    description: '',
    isSaving: false,
    error: '',
  });

  useEffect(() => {
    let active = true;
    async function loadInitialData() {
      setIsLoading(true);
      try {
        const requests = [sellingProductService.getOptions()];
        if (isEdit && productId) {
          requests.push(sellingProductService.getProduct(productId));
        }

        const [optRes, prodRes] = await Promise.all(requests);
        if (!active) return;

        const clins = optRes?.clinics || [];
        setClinics(clins);
        setCategories(optRes?.categories || []);
        setBrands(optRes?.brands || []);

        if (isEdit && prodRes) {
          setFormData({
            clinic_id: String(prodRes.clinic_id || (user?.clinic_id ? user.clinic_id : clins[0]?.id || '')),
            category_id: String(prodRes.category_id || ''),
            sub_category_id: String(prodRes.sub_category_id || ''),
            brand_id: String(prodRes.brand_id || ''),
            product_name: prodRes.product_name || '',
            sku: prodRes.sku || '',
            description: prodRes.description || '',
            business_unit: prodRes.business_unit || 'Piece',
            product_unit: prodRes.product_unit || 1,
            quantity: prodRes.quantity ?? 0,
            buy_price: prodRes.buy_price ?? '',
            selling_price: prodRes.selling_price ?? prodRes.mrp ?? '',
            gst_percentage: prodRes.gst_percentage ?? '0',
            mrp: prodRes.mrp ?? prodRes.selling_price ?? '',
            low_stock_threshold: prodRes.low_stock_threshold ?? 10,
            status: prodRes.status || 'active',
          });
          setExistingStockQty(Number(prodRes.quantity ?? 0));
          setHasExistingUsage(Boolean(prodRes.is_used));
          if (prodRes.image_url || prodRes.product_image) {
            setImagePreview(getImageUrl(prodRes.image_url || prodRes.product_image));
          }
        } else {
          if (user?.clinic_id) {
            setFormData((prev) => ({ ...prev, clinic_id: String(user.clinic_id) }));
          } else if (clins.length === 1) {
            setFormData((prev) => ({ ...prev, clinic_id: String(clins[0].id) }));
          }
        }
      } catch (err) {
        toast.error(err.response?.data?.message || 'Failed to load selling product options.');
        if (isEdit) {
          navigate('/admin/selling-products/products');
        }
      } finally {
        if (active) setIsLoading(false);
      }
    }
    loadInitialData();
    return () => {
      active = false;
    };
  }, [isEdit, productId, user?.clinic_id, navigate, toast]);

  const selectedClinic = useMemo(
    () => clinics.find((c) => String(c.id) === String(formData.clinic_id)) || null,
    [clinics, formData.clinic_id]
  );

  const selectedCategory = useMemo(
    () => categories.find((c) => String(c.id) === String(formData.category_id)) || null,
    [categories, formData.category_id]
  );

  const subCategories = useMemo(
    () => (Array.isArray(selectedCategory?.children) ? selectedCategory.children : []),
    [selectedCategory]
  );

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => {
      const next = { ...prev, [name]: value };
      if (name === 'category_id') {
        next.sub_category_id = '';
      }
      return next;
    });
    if (errors[name]) {
      setErrors((prev) => ({ ...prev, [name]: null }));
    }
  };

  const handleImageFile = (file) => {
    if (!file) return;
    const allowed = ['image/jpeg', 'image/png', 'image/jpg', 'image/webp'];
    if (!allowed.includes(file.type)) {
      setErrors((prev) => ({
        ...prev,
        product_image: 'Please select a valid image file (JPG, JPEG, PNG, or WEBP).',
      }));
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setErrors((prev) => ({
        ...prev,
        product_image: 'Image file size cannot exceed 5MB.',
      }));
      return;
    }

    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
    setRemoveImage(false);
    if (errors.product_image) {
      setErrors((prev) => ({ ...prev, product_image: null }));
    }
  };

  const handleRemoveImage = () => {
    setImageFile(null);
    setImagePreview(null);
    setRemoveImage(true);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const openQuickModal = (type) => {
    if (type === 'sub_category' && !formData.category_id) {
      toast.warning('Please select a main Category first before creating a Sub-Category.');
      return;
    }
    setQuickModal({
      type,
      name: '',
      description: '',
      isSaving: false,
      error: '',
    });
  };

  const handleQuickCreateSubmit = async (e) => {
    e.preventDefault();
    if (!quickModal.name.trim()) {
      setQuickModal((prev) => ({ ...prev, error: 'Name is required.' }));
      return;
    }

    setQuickModal((prev) => ({ ...prev, isSaving: true, error: '' }));
    try {
      if (quickModal.type === 'category') {
        const res = await sellingProductService.createCategory({
          name: quickModal.name.trim(),
          description: quickModal.description.trim() || null,
        });
        const newCat = res.category;
        setCategories((prev) => [...prev, { ...newCat, children: newCat.children || [] }]);
        setFormData((prev) => ({
          ...prev,
          category_id: String(newCat.id),
          sub_category_id: '',
        }));
        toast.success(res.message || 'Selling category created.');
      } else if (quickModal.type === 'sub_category') {
        const res = await sellingProductService.createSubCategory({
          parent_id: Number(formData.category_id),
          name: quickModal.name.trim(),
          description: quickModal.description.trim() || null,
        });
        const newSub = res.sub_category;
        setCategories((prev) =>
          prev.map((cat) =>
            String(cat.id) === String(formData.category_id)
              ? { ...cat, children: [...(cat.children || []), newSub] }
              : cat
          )
        );
        setFormData((prev) => ({
          ...prev,
          sub_category_id: String(newSub.id),
        }));
        toast.success(res.message || 'Sub-category created.');
      } else if (quickModal.type === 'brand') {
        const res = await sellingProductService.createBrand({
          name: quickModal.name.trim(),
          description: quickModal.description.trim() || null,
        });
        const newBrand = res.brand;
        setBrands((prev) => [...prev, newBrand]);
        setFormData((prev) => ({
          ...prev,
          brand_id: String(newBrand.id),
        }));
        toast.success(res.message || 'Selling brand created.');
      }

      setQuickModal({ type: null, name: '', description: '', isSaving: false, error: '' });
    } catch (err) {
      const msg =
        err.response?.data?.errors?.name?.[0] ||
        err.response?.data?.message ||
        'Failed to save.';
      setQuickModal((prev) => ({ ...prev, isSaving: false, error: msg }));
    }
  };

  const handleSubmit = async (e, addAnother = false) => {
    if (e) e.preventDefault();
    setErrors({});
    setIsSubmitting(true);

    const errs = {};
    if (!formData.clinic_id) errs.clinic_id = 'Please select a clinic branch.';
    if (!formData.category_id) errs.category_id = 'Please select a category.';
    if (!formData.product_name?.trim()) errs.product_name = 'Product name is required.';
    if (!formData.business_unit?.trim()) errs.business_unit = 'Please select a business unit.';
    if (!formData.product_unit || Number(formData.product_unit) < 1) {
      errs.product_unit = 'Product unit must be at least 1.';
    }

    if (Object.keys(errs).length > 0) {
      setErrors(errs);
      setIsSubmitting(false);
      return;
    }

    try {
      const payload = new FormData();
      if (formData.clinic_id) payload.append('clinic_id', formData.clinic_id);
      payload.append('category_id', formData.category_id);
      if (formData.sub_category_id) payload.append('sub_category_id', formData.sub_category_id);
      if (formData.brand_id) payload.append('brand_id', formData.brand_id);
      payload.append('product_name', formData.product_name.trim());
      if (formData.sku?.trim()) payload.append('sku', formData.sku.trim());
      if (formData.description?.trim()) payload.append('description', formData.description.trim());
      payload.append('business_unit', formData.business_unit.trim());
      payload.append('product_unit', parseInt(formData.product_unit, 10) || 1);
      if (formData.quantity !== '' && formData.quantity !== null && (!isEdit || (existingStockQty === 0 && !hasExistingUsage))) {
        payload.append('quantity', parseInt(formData.quantity, 10) || 0);
      }
      if (formData.buy_price !== '' && formData.buy_price !== null) {
        payload.append('buy_price', parseFloat(formData.buy_price));
      }
      if (formData.selling_price !== '' && formData.selling_price !== null) {
        payload.append('selling_price', parseFloat(formData.selling_price));
      }
      if (formData.gst_percentage !== '' && formData.gst_percentage !== null) {
        payload.append('gst_percentage', parseFloat(formData.gst_percentage));
      }
      if (formData.mrp !== '' && formData.mrp !== null) {
        payload.append('mrp', parseFloat(formData.mrp));
      } else if (formData.selling_price !== '' && formData.selling_price !== null) {
        payload.append('mrp', parseFloat(formData.selling_price));
      }
      payload.append('low_stock_threshold', parseInt(formData.low_stock_threshold, 10) || 10);
      payload.append('status', formData.status);

      if (imageFile) {
        payload.append('product_image', imageFile);
      } else if (isEdit && removeImage) {
        payload.append('remove_image', '1');
      }

      if (isEdit) {
        const res = await sellingProductService.updateProduct(productId, payload);
        toast.success(res.message || 'Selling product updated successfully.');
        navigate('/admin/selling-products/products');
      } else {
        const res = await sellingProductService.createProduct(payload);
        toast.success(res.message || 'Selling product created successfully.');
        if (addAnother) {
          setFormData((prev) => ({
            ...prev,
            product_name: '',
            sku: '',
            description: '',
            quantity: '',
            buy_price: '',
            selling_price: '',
            gst_percentage: '18',
            mrp: '',
            product_unit: 1,
            low_stock_threshold: 10,
            status: 'active',
          }));
          handleRemoveImage();
        } else {
          navigate('/admin/selling-products/products');
        }
      }
    } catch (err) {
      if (err.response?.data?.errors) {
        setErrors(err.response.data.errors);
      } else {
        toast.error(err.response?.data?.message || 'Failed to save selling product.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading) {
    return <LoadingState message={isEdit ? 'Loading selling product...' : 'Preparing product form...'} />;
  }

  return (
    <div className="w-full space-y-7 animate-in fade-in duration-300">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-2 border-b border-slate-200/80">
        <div>
          <Link
            to="/admin/selling-products/products"
            className="inline-flex items-center gap-1.5 text-xs font-semibold font-display text-slate-500 hover:text-emerald-600 transition-colors mb-2"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Product Details</span>
          </Link>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200/70 text-emerald-700 text-xs font-semibold font-display">
              <ShoppingBag className="w-3.5 h-3.5 text-emerald-600" />
              <span>Selling Product Desk</span>
            </span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-teal-50 border border-teal-200 text-teal-700 text-[11px] font-bold font-mono">
              <Lock className="w-2.5 h-2.5" />
              Type: Selling
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold font-display text-slate-900 tracking-tight mt-1.5">
            {isEdit ? 'Edit Selling Product' : 'Create Selling Product'}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 font-normal mt-0.5 max-w-2xl leading-relaxed">
            Configure retail &amp; patient-sellable products with Category, Sub-Category, Brand, and selling specifications (kept separate from Consumable Inventory).
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            to="/admin/selling-products/products"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white text-xs font-semibold font-display shadow-md shadow-emerald-500/20 transition-all"
          >
            <Package className="w-4 h-4" />
            <span>View Product Details</span>
          </Link>
        </div>
      </div>

      {/* Main Form Card */}
      <div className="w-full bg-white rounded-3xl border border-slate-200/90 p-5 sm:p-8 shadow-xs relative overflow-hidden">
        <form onSubmit={(e) => handleSubmit(e, false)} className="space-y-7">
          {/* 1. Clinic Branch */}
          <div className="p-5 sm:p-6 rounded-2xl bg-white border border-slate-200/80 shadow-2xs space-y-4">
            <div className="flex items-center gap-3 pb-3 border-b border-slate-100">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 text-white flex items-center justify-center shadow-md">
                <Building2 className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-xs font-bold text-slate-800 tracking-wider uppercase">
                  1. Clinic Branch Assignment
                </h2>
                <p className="text-[11px] text-slate-400">
                  Designate the clinic branch where this selling product is stocked and sold.
                </p>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Select Clinic Branch <span className="text-rose-500">*</span>
                </label>
                {user?.clinic_id && (
                  <span className="text-[10px] font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded-full inline-flex items-center gap-1">
                    <Lock className="w-2.5 h-2.5" /> Locked to Your Clinic
                  </span>
                )}
              </div>
              <select
                name="clinic_id"
                value={formData.clinic_id}
                onChange={handleChange}
                disabled={Boolean(user?.clinic_id) || isSubmitting}
                required
                className={`w-full px-4 py-2.5 text-xs bg-slate-50/80 border rounded-2xl focus:outline-none focus:ring-2 transition-all ${
                  user?.clinic_id ? 'cursor-not-allowed bg-slate-100 text-slate-700 font-semibold' : ''
                } ${
                  errors.clinic_id
                    ? 'border-rose-400 focus:ring-rose-500/20'
                    : 'border-slate-200 focus:border-emerald-600 focus:ring-emerald-500/20'
                }`}
              >
                <option value="">Choose a clinic branch...</option>
                {clinics.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.branch_name ? `(${c.branch_name})` : ''} - {c.clinic_code || `CLN-${String(c.id).padStart(4, '0')}`}
                  </option>
                ))}
              </select>
              {errors.clinic_id && (
                <p className="text-[11px] text-rose-500 mt-1">{errors.clinic_id}</p>
              )}
            </div>

            {selectedClinic && (
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="flex items-center gap-2 text-slate-600">
                  <Compass className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                  <span className="truncate">{selectedClinic.location || selectedClinic.city || '—'}</span>
                </div>
                <div className="flex items-center gap-2 text-slate-600">
                  <MapPin className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                  <span className="truncate">{selectedClinic.address || '—'}</span>
                </div>
                <div className="flex items-center gap-2 text-slate-600">
                  <Phone className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                  <span className="truncate">{selectedClinic.phone || selectedClinic.email || '—'}</span>
                </div>
              </div>
            )}
          </div>

          {/* 2. Classification: Category -> Sub-Category -> Brand */}
          <div className="p-5 sm:p-6 rounded-2xl bg-white border border-slate-200/80 shadow-2xs space-y-5">
            <div className="flex items-center gap-3 pb-3 border-b border-slate-100">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shadow-md">
                <Layers className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-xs font-bold text-slate-800 tracking-wider uppercase">
                  2. Category, Sub-Category &amp; Brand Selection
                </h2>
                <p className="text-[11px] text-slate-400">
                  Select Category, Sub-Category, and Brand for this Selling Product (or create them inline).
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {/* Select Category */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Select Category <span className="text-rose-500">*</span>
                </label>
                <select
                  name="category_id"
                  value={formData.category_id}
                  onChange={handleChange}
                  disabled={isSubmitting}
                  required
                  className={`w-full px-4 py-2.5 text-xs bg-slate-50/80 border rounded-2xl focus:outline-none focus:ring-2 transition-all ${
                    errors.category_id
                      ? 'border-rose-400 focus:ring-rose-500/20'
                      : 'border-slate-200 focus:border-emerald-600 focus:ring-emerald-500/20'
                  }`}
                >
                  <option value="">Choose category...</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                {errors.category_id && (
                  <p className="text-[11px] text-rose-500 mt-1 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5" />
                    <span>{Array.isArray(errors.category_id) ? errors.category_id[0] : errors.category_id}</span>
                  </p>
                )}
                <div className="mt-2 flex items-center justify-between">
                  <span className="text-[11px] text-slate-400">Missing category?</span>
                  <button
                    type="button"
                    onClick={() => openQuickModal('category')}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 hover:text-emerald-700 hover:underline cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Create Category</span>
                  </button>
                </div>
              </div>

              {/* Select Sub-Category */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Select Sub-Category <span className="text-slate-400 font-normal">(Optional)</span>
                </label>
                <select
                  name="sub_category_id"
                  value={formData.sub_category_id}
                  onChange={handleChange}
                  disabled={!formData.category_id || isSubmitting}
                  className={`w-full px-4 py-2.5 text-xs bg-slate-50/80 border rounded-2xl focus:outline-none focus:ring-2 transition-all ${
                    !formData.category_id ? 'opacity-60 cursor-not-allowed' : ''
                  } ${
                    errors.sub_category_id
                      ? 'border-rose-400 focus:ring-rose-500/20'
                      : 'border-slate-200 focus:border-emerald-600 focus:ring-emerald-500/20'
                  }`}
                >
                  <option value="">
                    {formData.category_id
                      ? subCategories.length > 0
                        ? 'Choose sub-category...'
                        : 'No sub-categories yet'
                      : 'Select a category first...'}
                  </option>
                  {subCategories.map((sc) => (
                    <option key={sc.id} value={sc.id}>
                      {sc.name}
                    </option>
                  ))}
                </select>
                {errors.sub_category_id && (
                  <p className="text-[11px] text-rose-500 mt-1 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5" />
                    <span>{Array.isArray(errors.sub_category_id) ? errors.sub_category_id[0] : errors.sub_category_id}</span>
                  </p>
                )}
                <div className="mt-2 flex items-center justify-between">
                  <span className="text-[11px] text-slate-400">Missing sub-category?</span>
                  <button
                    type="button"
                    onClick={() => openQuickModal('sub_category')}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-teal-600 hover:text-teal-700 hover:underline cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Create Sub-Category</span>
                  </button>
                </div>
              </div>

              {/* Select Brand */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Select Brand <span className="text-slate-400 font-normal">(Optional)</span>
                </label>
                <select
                  name="brand_id"
                  value={formData.brand_id}
                  onChange={handleChange}
                  disabled={isSubmitting}
                  className={`w-full px-4 py-2.5 text-xs bg-slate-50/80 border rounded-2xl focus:outline-none focus:ring-2 transition-all ${
                    errors.brand_id
                      ? 'border-rose-400 focus:ring-rose-500/20'
                      : 'border-slate-200 focus:border-emerald-600 focus:ring-emerald-500/20'
                  }`}
                >
                  <option value="">Choose brand (or Generic)...</option>
                  {brands.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
                {errors.brand_id && (
                  <p className="text-[11px] text-rose-500 mt-1">{errors.brand_id}</p>
                )}
                <div className="mt-2 flex items-center justify-between">
                  <span className="text-[11px] text-slate-400">Missing brand?</span>
                  <button
                    type="button"
                    onClick={() => openQuickModal('brand')}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700 hover:underline cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Create Brand</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* 3. Product Details & Pricing */}
          <div className="p-5 sm:p-6 rounded-2xl bg-white border border-slate-200/80 shadow-2xs space-y-5">
            <div className="flex items-center gap-3 pb-3 border-b border-slate-100">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 text-white flex items-center justify-center shadow-md">
                <Package className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-xs font-bold text-slate-800 tracking-wider uppercase">
                  3. Product Details &amp; Selling Specifications
                </h2>
                <p className="text-[11px] text-slate-400">
                  Fill product name, SKU, packaging unit, selling price/MRP, and alert threshold.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              {/* Product Name */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Product Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  name="product_name"
                  value={formData.product_name}
                  onChange={handleChange}
                  placeholder="e.g. Vitamin C Serum 30ml, SPF 50 Sunscreen Gel"
                  disabled={isSubmitting}
                  required
                  className={`w-full px-4 py-2.5 text-xs bg-slate-50/80 border rounded-2xl focus:outline-none focus:ring-2 transition-all ${
                    errors.product_name
                      ? 'border-rose-400 focus:ring-rose-500/20'
                      : 'border-slate-200 focus:border-emerald-600 focus:ring-emerald-500/20'
                  }`}
                />
                {errors.product_name && (
                  <p className="text-[11px] text-rose-500 mt-1">{errors.product_name}</p>
                )}
              </div>

              {/* SKU */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  SKU / Product Code <span className="text-slate-400 font-normal">(Optional)</span>
                </label>
                <input
                  type="text"
                  name="sku"
                  value={formData.sku}
                  onChange={handleChange}
                  placeholder="e.g. SELL-VITC-001"
                  disabled={isSubmitting}
                  className="w-full px-4 py-2.5 text-xs bg-slate-50/80 border border-slate-200 rounded-2xl focus:outline-none focus:ring-2 focus:border-emerald-600 focus:ring-emerald-500/20 transition-all font-mono"
                />
              </div>

              {/* Business Unit & Pack Size */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Business Unit &amp; Pack Size <span className="text-rose-500">*</span>
                </label>
                <div className="flex items-center rounded-2xl border border-slate-200 bg-slate-50/80 overflow-hidden focus-within:ring-2 focus-within:border-emerald-600 focus-within:ring-emerald-500/20">
                  <div className="w-6/12 border-r border-slate-200">
                    <select
                      name="business_unit"
                      value={formData.business_unit}
                      onChange={handleChange}
                      disabled={isSubmitting}
                      required
                      className="w-full px-3.5 py-2.5 text-xs bg-transparent border-0 focus:outline-none text-slate-900 font-medium"
                    >
                      {commonBusinessUnits.map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="w-6/12 flex items-center bg-white/70 px-3">
                    <span className="text-[11px] text-slate-400 mr-2 font-mono">Pack:</span>
                    <input
                      type="number"
                      name="product_unit"
                      min="1"
                      step="1"
                      value={formData.product_unit}
                      onChange={handleChange}
                      disabled={isSubmitting}
                      required
                      className="w-full py-2.5 text-xs bg-transparent border-0 focus:outline-none font-mono font-bold text-slate-900"
                    />
                  </div>
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  Packaging unit &amp; items per pack (usually 1). Enter total stock in Opening Stock Quantity.
                </p>
              </div>

              {/* Opening / Available Stock Quantity */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {isEdit && (existingStockQty > 0 || hasExistingUsage)
                    ? 'Current Stock Quantity'
                    : 'Opening Stock Quantity'}{' '}
                  <span className="text-slate-400 font-normal">({formData.business_unit || 'Piece'})</span>
                </label>
                {isEdit && (existingStockQty > 0 || hasExistingUsage) ? (
                  <div className="flex items-center justify-between px-4 py-2.5 text-xs bg-slate-100 border border-slate-200 rounded-2xl">
                    <span className="font-mono font-bold text-slate-800">
                      {existingStockQty} {formData.business_unit}
                    </span>
                    <Link
                      to="/admin/selling-products/stocks"
                      className="text-[11px] font-semibold text-emerald-700 hover:underline"
                    >
                      Add more in Stock Ledger →
                    </Link>
                  </div>
                ) : (
                  <>
                    <input
                      type="number"
                      name="quantity"
                      min="0"
                      step="1"
                      value={formData.quantity}
                      onChange={handleChange}
                      placeholder="e.g. 20"
                      disabled={isSubmitting}
                      className="w-full px-4 py-2.5 text-xs bg-emerald-50/40 border border-emerald-200 rounded-2xl focus:outline-none focus:ring-2 focus:border-emerald-600 focus:ring-emerald-500/20 font-mono font-bold text-slate-900"
                    />
                    <p className="text-[11px] text-slate-400 mt-1">
                      Initial stock pieces/units ready to sell (automatically logged in Stock Ledger).
                    </p>
                  </>
                )}
              </div>

              {/* Buy Price (Optional) */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Purchase / Buy Price (₹) <span className="text-slate-400 font-normal">(Optional)</span>
                </label>
                <div className="relative">
                  <IndianRupee className="w-3.5 h-3.5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="number"
                    name="buy_price"
                    min="0"
                    step="0.01"
                    value={formData.buy_price}
                    onChange={handleChange}
                    placeholder="0.00"
                    disabled={isSubmitting}
                    className="w-full pl-9 pr-4 py-2.5 text-xs bg-slate-50/80 border border-slate-200 rounded-2xl focus:outline-none focus:ring-2 focus:border-emerald-600 focus:ring-emerald-500/20 font-mono font-bold"
                  />
                </div>
              </div>

              {/* Selling Price (Before GST) */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Selling Price (Before GST) (₹) <span className="text-slate-400 font-normal">(Optional)</span>
                </label>
                <div className="relative">
                  <IndianRupee className="w-3.5 h-3.5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="number"
                    name="selling_price"
                    min="0"
                    step="0.01"
                    value={formData.selling_price}
                    onChange={(e) => {
                      const raw = e.target.value;
                      const gst = Number(formData.gst_percentage || 0);
                      const base = Number(raw);
                      const finalVal = raw !== '' && !Number.isNaN(base)
                        ? (base * (1 + gst / 100)).toFixed(2)
                        : '';
                      setFormData((prev) => ({
                        ...prev,
                        selling_price: raw,
                        mrp: finalVal,
                      }));
                    }}
                    placeholder="0.00"
                    disabled={isSubmitting}
                    className="w-full pl-9 pr-4 py-2.5 text-xs bg-slate-50/80 border border-slate-200 rounded-2xl focus:outline-none focus:ring-2 focus:border-emerald-600 focus:ring-emerald-500/20 font-mono font-bold"
                  />
                </div>
              </div>

              {/* GST (%) */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  GST (%)
                </label>
                <input
                  type="number"
                  name="gst_percentage"
                  min="0"
                  max="100"
                  step="0.01"
                  value={formData.gst_percentage}
                  onChange={(e) => {
                    const raw = e.target.value;
                    const gst = Number(raw || 0);
                    const base = Number(formData.selling_price);
                    const finalVal = formData.selling_price !== '' && !Number.isNaN(base)
                      ? (base * (1 + gst / 100)).toFixed(2)
                      : formData.mrp;
                    setFormData((prev) => ({
                      ...prev,
                      gst_percentage: raw,
                      mrp: finalVal,
                    }));
                  }}
                  placeholder="18"
                  disabled={isSubmitting}
                  className="w-full px-4 py-2.5 text-xs bg-slate-50/80 border border-slate-200 rounded-2xl focus:outline-none focus:ring-2 focus:border-emerald-600 focus:ring-emerald-500/20 font-mono font-bold"
                />
              </div>

              {/* Final Price (After GST) */}
              <div>
                <label className="block text-xs font-semibold text-emerald-700 mb-1.5">
                  Final Price (After GST) (₹)
                </label>
                <div className="relative">
                  <IndianRupee className="w-3.5 h-3.5 text-emerald-600 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="number"
                    name="mrp"
                    min="0"
                    step="0.01"
                    value={formData.mrp}
                    onChange={(e) => {
                      const raw = e.target.value;
                      const gst = Number(formData.gst_percentage || 0);
                      const finalNum = Number(raw);
                      const baseVal = raw !== '' && !Number.isNaN(finalNum)
                        ? (gst > 0 ? finalNum / (1 + gst / 100) : finalNum).toFixed(2)
                        : '';
                      setFormData((prev) => ({
                        ...prev,
                        mrp: raw,
                        selling_price: baseVal,
                      }));
                    }}
                    placeholder="0.00"
                    disabled={isSubmitting}
                    className="w-full pl-9 pr-4 py-2.5 text-xs bg-emerald-50/40 border-2 border-emerald-300 rounded-2xl focus:outline-none focus:ring-2 focus:border-emerald-600 focus:ring-emerald-500/20 font-mono font-extrabold text-emerald-800"
                  />
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  Auto-syncs with Selling Price &amp; GST.
                </p>
              </div>

              {/* Low Stock Threshold */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Low Stock Threshold
                </label>
                <input
                  type="number"
                  name="low_stock_threshold"
                  min="1"
                  step="1"
                  value={formData.low_stock_threshold}
                  onChange={handleChange}
                  disabled={isSubmitting}
                  className="w-full px-4 py-2.5 text-xs bg-slate-50/80 border border-slate-200 rounded-2xl focus:outline-none focus:ring-2 focus:border-emerald-600 focus:ring-emerald-500/20 font-mono font-bold"
                />
              </div>

              {/* Status */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Operational Status <span className="text-rose-500">*</span>
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <label
                    className={`flex items-center gap-2 p-2.5 rounded-2xl border cursor-pointer transition-all ${
                      formData.status === 'active'
                        ? 'bg-emerald-50 border-emerald-500 text-emerald-900 font-semibold'
                        : 'bg-white border-slate-200 text-slate-600'
                    }`}
                  >
                    <input
                      type="radio"
                      name="status"
                      value="active"
                      checked={formData.status === 'active'}
                      onChange={handleChange}
                      className="sr-only"
                    />
                    <span className="text-xs">Active</span>
                  </label>
                  <label
                    className={`flex items-center gap-2 p-2.5 rounded-2xl border cursor-pointer transition-all ${
                      formData.status === 'inactive'
                        ? 'bg-rose-50 border-rose-500 text-rose-900 font-semibold'
                        : 'bg-white border-slate-200 text-slate-600'
                    }`}
                  >
                    <input
                      type="radio"
                      name="status"
                      value="inactive"
                      checked={formData.status === 'inactive'}
                      onChange={handleChange}
                      className="sr-only"
                    />
                    <span className="text-xs">Inactive</span>
                  </label>
                </div>
              </div>

              {/* Description */}
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Product Description / Usage Notes <span className="text-slate-400 font-normal">(Optional)</span>
                </label>
                <textarea
                  name="description"
                  rows={3}
                  value={formData.description}
                  onChange={handleChange}
                  placeholder="Enter product description, ingredients, or patient usage instructions..."
                  disabled={isSubmitting}
                  className="w-full px-4 py-2.5 text-xs bg-slate-50/80 border border-slate-200 rounded-2xl focus:outline-none focus:ring-2 focus:border-emerald-600 focus:ring-emerald-500/20 resize-none"
                />
              </div>
            </div>
          </div>

          {/* 4. Image Upload */}
          <div className="p-5 sm:p-6 rounded-2xl bg-white border border-slate-200/80 shadow-2xs space-y-4">
            <label className="block text-xs font-semibold text-slate-700">
              Product Image <span className="text-slate-400 font-normal">(Optional)</span>
            </label>
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                if (e.dataTransfer.files?.length) handleImageFile(e.dataTransfer.files[0]);
              }}
              className={`p-6 rounded-3xl border-2 border-dashed transition-all flex flex-col items-center justify-center text-center ${
                isDragging ? 'border-emerald-500 bg-emerald-50/40' : 'border-slate-200 bg-slate-50/60'
              }`}
            >
              {imagePreview ? (
                <div className="flex flex-col items-center gap-3">
                  <div className="relative w-32 h-32 rounded-2xl overflow-hidden border-2 border-emerald-500 shadow-md">
                    <img src={imagePreview} alt="Product preview" className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={handleRemoveImage}
                      className="absolute top-2 right-2 p-1.5 rounded-xl bg-rose-600 text-white hover:bg-rose-700 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-14 h-14 rounded-2xl bg-emerald-50 border-2 border-emerald-200 text-emerald-600 flex items-center justify-center mx-auto cursor-pointer hover:bg-emerald-100"
                  >
                    <UploadCloud className="w-7 h-7" />
                  </button>
                  <p className="text-xs font-semibold text-slate-700">
                    Drag &amp; drop product photo or{' '}
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="text-emerald-600 hover:underline font-bold cursor-pointer"
                    >
                      browse files
                    </button>
                  </p>
                  <p className="text-[11px] text-slate-400">JPG, JPEG, PNG, WEBP (Max 5MB)</p>
                </div>
              )}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/jpg,image/webp"
                onChange={(e) => handleImageFile(e.target.files?.[0])}
                className="hidden"
              />
            </div>
            {errors.product_image && (
              <p className="text-[11px] text-rose-500">{errors.product_image}</p>
            )}
          </div>

          {/* Form Buttons */}
          <div className="flex flex-col sm:flex-row items-center justify-end gap-3 pt-4 border-t border-slate-100">
            <Link
              to="/admin/selling-products/products"
              className="w-full sm:w-auto text-center px-6 py-2.5 rounded-2xl border border-slate-200 bg-white text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </Link>

            {!isEdit && (
              <button
                type="button"
                onClick={(e) => handleSubmit(e, true)}
                disabled={isSubmitting}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-4 h-4" />
                <span>Save &amp; Add Another</span>
              </button>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-2.5 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white text-xs font-semibold shadow-md shadow-emerald-500/20 cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? (
                <span>Saving...</span>
              ) : (
                <>
                  <Package className="w-4 h-4" />
                  <span>{isEdit ? 'Update Selling Product' : 'Save Selling Product'}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>

      {/* Inline Quick-Create Modal for Category / Sub-Category / Brand */}
      {quickModal.type && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md border border-slate-200 overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                {quickModal.type === 'brand' ? (
                  <Bookmark className="w-4 h-4 text-indigo-400" />
                ) : (
                  <FolderTree className="w-4 h-4 text-emerald-400" />
                )}
                <h3 className="text-sm font-bold">
                  {quickModal.type === 'category'
                    ? 'Create Selling Category'
                    : quickModal.type === 'sub_category'
                    ? `Create Sub-Category under "${selectedCategory?.name || ''}"`
                    : 'Create Selling Brand'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setQuickModal({ type: null, name: '', description: '', isSaving: false, error: '' })}
                className="p-1 text-slate-400 hover:text-white rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleQuickCreateSubmit} className="p-6 space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1.5">
                  Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={quickModal.name}
                  onChange={(e) => setQuickModal((prev) => ({ ...prev, name: e.target.value, error: '' }))}
                  placeholder={
                    quickModal.type === 'category'
                      ? 'e.g. Skin Care, Hair Care'
                      : quickModal.type === 'sub_category'
                      ? 'e.g. Serums, Sunscreens, Cleansers'
                      : 'e.g. Cetaphil, Minimalist, La Roche-Posay'
                  }
                  autoFocus
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:border-emerald-600"
                />
                {quickModal.error && (
                  <p className="text-[11px] text-rose-500 mt-1">{quickModal.error}</p>
                )}
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1.5">
                  Description <span className="text-slate-400 font-normal">(Optional)</span>
                </label>
                <textarea
                  rows={2}
                  value={quickModal.description}
                  onChange={(e) => setQuickModal((prev) => ({ ...prev, description: e.target.value }))}
                  className="w-full px-4 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:border-emerald-600 resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setQuickModal({ type: null, name: '', description: '', isSaving: false, error: '' })}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={quickModal.isSaving}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer disabled:opacity-50"
                >
                  {quickModal.isSaving ? 'Saving...' : 'Create & Select'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
