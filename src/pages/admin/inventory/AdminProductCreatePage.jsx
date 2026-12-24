import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import {
  ArrowLeft,
  Package,
  Boxes,
  Plus,
  Tag,
  Bookmark,
  UploadCloud,
  Trash2,
  AlertCircle,
  CheckCircle2,
  Sparkles,
  Layers,
  HelpCircle,
  Info,
  Building2,
  Lock,
  Compass,
  Globe,
  MapPin,
  Phone,
  IndianRupee,
} from 'lucide-react';
import adminInventoryService from '../../../services/adminInventoryService';
import { useToast } from '../../../context/ToastContext';
import { useAdminAuth } from '../../../features/auth/AdminAuthContext';

export default function AdminProductCreatePage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const toast = useToast();
  const { user } = useAdminAuth();
  const fileInputRef = useRef(null);

  const [clinics, setClinics] = useState([]);
  const [categories, setCategories] = useState([]);
  const [brands, setBrands] = useState([]);
  const [isLoadingDropdowns, setIsLoadingDropdowns] = useState(true);

  // Form State in EXACT requested order
  const [formData, setFormData] = useState({
    clinic_id: '',
    category_id: '',
    brand_id: '',
    product_name: '',
    business_unit: 'Piece',
    product_unit: 1,
    selling_price: '',
    mrp: '',
    gst_percentage: '',
    low_stock_threshold: 10,
    product_type: 'Consumable',
    custom_product_type: '',
    status: 'active',
  });

  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isCloudAnimating, setIsCloudAnimating] = useState(false);
  const [errors, setErrors] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Standard business unit presets
  const commonBusinessUnits = [
    'Ml',
    'Gm',
    'Units',
    'Cm',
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

  // Load Clinics, Categories & Brands
  useEffect(() => {
    async function fetchDropdownData() {
      setIsLoadingDropdowns(true);
      try {
        const [clinsRes, cats, brs] = await Promise.all([
          adminInventoryService.getClinicDropdown(),
          adminInventoryService.getCategoryDropdown(),
          adminInventoryService.getBrandDropdown(),
        ]);
        const clins = clinsRes?.clinics || clinsRes || [];
        setClinics(clins);
        setCategories(cats || []);
        setBrands(brs || []);

        // Pre-select clinic for assigned admin or if only 1 clinic exists
        if (user?.clinic_id) {
          setFormData((prev) => ({ ...prev, clinic_id: String(user.clinic_id) }));
        } else if (clins.length === 1) {
          setFormData((prev) => ({ ...prev, clinic_id: String(clins[0].id) }));
        }

        // Restore draft from sessionStorage if returning from category or brand creation
        const draft = sessionStorage.getItem('product_create_draft');
        if (draft) {
          try {
            const parsed = JSON.parse(draft);
            setFormData((prev) => ({ ...prev, ...parsed }));
            sessionStorage.removeItem('product_create_draft');
          } catch {
            // ignore
          }
        }

        // Auto-select newly created category or brand if URL params present
        const newCatId = searchParams.get('new_category_id') || searchParams.get('category_id');
        if (newCatId) {
          setFormData((prev) => ({ ...prev, category_id: String(newCatId) }));
        }

        const newBrandId = searchParams.get('new_brand_id');
        if (newBrandId) {
          setFormData((prev) => ({ ...prev, brand_id: String(newBrandId) }));
        }
      } catch {
        toast.error('Failed to load clinics, categories or sub-categories.');
      } finally {
        setIsLoadingDropdowns(false);
      }
    }
    fetchDropdownData();
  }, [searchParams, toast]);

  // Selected clinic object for showing location/address
  const selectedClinic = clinics.find(
    (c) => String(c.id) === String(formData.clinic_id)
  ) || null;

  const selectedCategory = categories.find(
    (c) => String(c.id) === String(formData.category_id)
  ) || null;
  const isRetailCategory =
    (selectedCategory?.slug || '').toLowerCase().includes('retail') ||
    (selectedCategory?.name || '').toLowerCase().includes('retail');

  const filteredBrands = formData.category_id
    ? brands.filter((b) => String(b.category_id) === String(formData.category_id))
    : [];

  const handleChange = (e) => {
    const { name, value } = e.target;
    if (name === 'category_id') {
      const nextCat = categories.find((c) => String(c.id) === String(value));
      const nextIsRetail =
        (nextCat?.slug || '').toLowerCase().includes('retail') ||
        (nextCat?.name || '').toLowerCase().includes('retail');

      setFormData((prev) => {
        const currentBrand = brands.find((b) => String(b.id) === String(prev.brand_id));
        const shouldResetBrand =
          !value || !currentBrand || String(currentBrand.category_id) !== String(value);
        return {
          ...prev,
          category_id: value,
          brand_id: shouldResetBrand ? '' : prev.brand_id,
          mrp: nextIsRetail ? prev.mrp : '',
        };
      });
      setErrors((prev) => ({ ...prev, category_id: null, buy_price: null, mrp: null }));
      return;
    } else {
      setFormData((prev) => ({ ...prev, [name]: value }));
    }
    if (errors[name]) {
      setErrors((prev) => ({ ...prev, [name]: null }));
    }
  };

  // Image upload handling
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
    if (errors.product_image) {
      setErrors((prev) => ({ ...prev, product_image: null }));
    }
  };

  const handleCloudClick = () => {
    setIsCloudAnimating(true);
    if (fileInputRef.current) {
      fileInputRef.current.click();
    }
    setTimeout(() => {
      setIsCloudAnimating(false);
    }, 700);
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    const files = e.dataTransfer.files;
    if (files?.length) {
      handleImageFile(files[0]);
    }
  };

  const handleRemoveImage = () => {
    setImageFile(null);
    setImagePreview(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  // Quick navigation to Sub-Category creation with state saving
  const handleRedirectCreateBrand = () => {
    sessionStorage.setItem('product_create_draft', JSON.stringify(formData));
    const categoryQuery = formData.category_id ? `&category_id=${formData.category_id}` : '';
    navigate(`/admin/inventory/brands/create?from=product_create${categoryQuery}`);
  };

  // Save product
  const handleSubmit = async (e, addAnother = false) => {
    if (e) e.preventDefault();
    setErrors({});
    setIsSubmitting(true);

    // Frontend validation
    const errs = {};
    if (!formData.clinic_id) errs.clinic_id = 'Please select a clinic branch for this product.';
    if (!formData.category_id) errs.category_id = 'Category is required.';
    if (!formData.product_name?.trim()) errs.product_name = 'Product name is required.';
    if (!formData.business_unit?.trim()) errs.business_unit = 'Please select a business unit.';
    if (formData.product_unit === '' || formData.product_unit === null || isNaN(formData.product_unit) || parseInt(formData.product_unit, 10) < 1) {
      errs.product_unit = 'Please enter a valid positive integer unit (e.g. 1, 10).';
    }
    if (formData.low_stock_threshold !== '' && formData.low_stock_threshold !== null && (isNaN(formData.low_stock_threshold) || parseInt(formData.low_stock_threshold, 10) < 1)) {
      errs.low_stock_threshold = 'Please enter a valid alert threshold (minimum 1).';
    }
    if (formData.gst_percentage === '' || !['0', '5', '18'].includes(String(formData.gst_percentage))) {
      errs.gst_percentage = 'Please select a GST Rate (0%, 5%, or 18%).';
    }
    if (isRetailCategory) {
      if (formData.selling_price === '' || formData.selling_price === null || isNaN(formData.selling_price) || Number(formData.selling_price) < 0) {
        errs.selling_price = 'Selling Price is required for Retail Products.';
      }
      if (formData.mrp === '' || formData.mrp === null || isNaN(formData.mrp) || Number(formData.mrp) < 0) {
        errs.mrp = 'Final Selling Price / MRP is required for Retail Products.';
      }
    } else if (formData.selling_price !== '' && formData.selling_price !== null && (isNaN(formData.selling_price) || Number(formData.selling_price) < 0)) {
      errs.selling_price = 'Please enter a valid selling price.';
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
      if (formData.brand_id) payload.append('brand_id', formData.brand_id);
      payload.append('product_name', formData.product_name.trim());
      payload.append('business_unit', formData.business_unit.trim());
      payload.append('product_unit', parseInt(formData.product_unit, 10) || 1);
      if (formData.selling_price !== '' && formData.selling_price !== null) {
        payload.append('selling_price', formData.selling_price);
      }
      if (formData.mrp !== '' && formData.mrp !== null) {
        payload.append('mrp', formData.mrp);
      }
      if (formData.gst_percentage !== '' && formData.gst_percentage !== null) {
        payload.append('gst_percentage', formData.gst_percentage);
      }
      payload.append('low_stock_threshold', parseInt(formData.low_stock_threshold, 10) || 10);
      payload.append('product_type', formData.product_type || 'Consumable');
      payload.append('status', formData.status);
      if (imageFile) {
        payload.append('product_image', imageFile);
      }

      const res = await adminInventoryService.createProduct(payload);
      toast.success(res.message || `Product '${formData.product_name}' enrolled successfully.`);

      if (addAnother) {
        // Reset form for next entry
        setFormData({
          clinic_id: formData.clinic_id,
          category_id: formData.category_id,
          brand_id: formData.brand_id,
          product_name: '',
          business_unit: formData.business_unit,
          product_unit: 1,
          selling_price: '',
          mrp: '',
          gst_percentage: '',
          low_stock_threshold: 10,
          product_type: formData.product_type,
          custom_product_type: '',
          status: 'active',
        });
        handleRemoveImage();
      } else {
        navigate('/admin/inventory/products');
      }
    } catch (err) {
      if (err.response?.data?.errors) {
        setErrors(err.response.data.errors);
      } else {
        toast.error(err.response?.data?.message || 'Failed to enroll product.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="w-full space-y-7 animate-in fade-in duration-300">
      {/* Top Clinical Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-2 border-b border-slate-200/80">
        <div>
          <Link
            to="/admin/inventory/products"
            className="inline-flex items-center gap-1.5 text-xs font-semibold font-display text-slate-500 hover:text-blue-600 transition-colors mb-2"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Products Directory</span>
          </Link>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-50 border border-blue-200/60 text-blue-700 text-xs font-semibold font-display">
              <Boxes className="w-3.5 h-3.5 text-blue-600" />
              <span>Inventory Enrollment Desk</span>
            </span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-semibold font-display">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              Stock Intake
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold font-display text-slate-900 tracking-tight mt-1.5">
            Add New Inventory Product
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 font-normal mt-0.5 max-w-2xl leading-relaxed">
            Enroll medical supplies, pharmaceuticals, clinic consumables, and surgical equipment with designated categorization.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            to="/admin/inventory/products"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white text-xs font-semibold font-display shadow-md shadow-blue-500/20 hover:shadow-lg transition-all active:scale-98"
          >
            <Package className="w-4 h-4" />
            <span>View Products</span>
          </Link>
        </div>
      </div>

      {/* Main Full-Width Form Card (col-12) */}
      <div className="w-full bg-white rounded-3xl border border-slate-200/90 p-5 sm:p-8 lg:p-9 shadow-xs relative overflow-hidden">
        <div className="absolute top-0 right-0 w-96 h-96 bg-gradient-to-br from-blue-50/60 via-indigo-50/30 to-transparent rounded-full blur-3xl pointer-events-none -mr-20 -mt-20" />

        <form onSubmit={(e) => handleSubmit(e, false)} className="relative z-10 space-y-7">
          {/* SECTION 1: CLINIC BRANCH ASSIGNMENT */}
          <div className="p-5 sm:p-7 rounded-2xl bg-white border border-slate-200/80 shadow-2xs space-y-5">
            <div className="flex items-center gap-3 pb-3 border-b border-slate-100">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 text-white flex items-center justify-center shadow-md shadow-indigo-500/20 icon-3d">
                <Building2 className="w-4 h-4 drop-shadow-sm" />
              </div>
              <div>
                <h2 className="text-xs font-bold text-slate-800 tracking-wider uppercase micro-label">
                  1. Clinic Branch Assignment
                </h2>
                <p className="text-[11px] text-slate-400 font-normal">
                  Select the designated healthcare clinic location where this inventory product will be stored and tracked.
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
              <div className="relative">
                <select
                  name="clinic_id"
                  value={formData.clinic_id}
                  onChange={handleChange}
                  disabled={Boolean(user?.clinic_id) || isSubmitting || isLoadingDropdowns}
                  required
                  className={`w-full px-4 py-2.5 text-xs bg-slate-50/80 hover:bg-slate-50 border rounded-2xl focus:outline-none focus:ring-2 transition-all font-normal text-slate-900 ${
                    user?.clinic_id ? 'cursor-not-allowed bg-slate-100/80 text-slate-700 font-semibold' : ''
                  } ${
                    errors.clinic_id
                      ? 'border-rose-400 focus:ring-rose-500/20'
                      : 'border-slate-200 focus:border-indigo-600 focus:ring-indigo-500/20'
                  }`}
                >
                  <option value="">
                    {isLoadingDropdowns ? 'Loading clinic branches...' : 'Choose a clinic branch...'}
                  </option>
                  {clinics.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} {c.branch_name ? `(${c.branch_name})` : ''} - {c.clinic_code || `CLN-${String(c.id).padStart(4, '0')}`}
                    </option>
                  ))}
                </select>
              </div>
              {errors.clinic_id && (
                <p className="text-[11px] text-rose-500 font-normal mt-1.5">{errors.clinic_id}</p>
              )}
            </div>

            {/* Readonly Clinic Info Preview Card */}
            {selectedClinic && (
              <div className="p-4 rounded-xl bg-gradient-to-r from-slate-50 via-indigo-50/20 to-purple-50/20 border border-indigo-100/70 space-y-3 animate-in fade-in duration-200">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-indigo-100/50">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-indigo-100 text-indigo-700 text-[11px] font-bold font-mono">
                      <Lock className="w-3 h-3 text-indigo-500" />
                      {selectedClinic.clinic_code || `CLN-${String(selectedClinic.id).padStart(4, '0')}`}
                    </span>
                    <span className="text-xs font-bold text-slate-800">
                      {selectedClinic.name}
                    </span>
                    {selectedClinic.branch_name && (
                      <span className="text-[11px] text-indigo-600 font-semibold">
                        • {selectedClinic.branch_name}
                      </span>
                    )}
                  </div>
                  <span className="text-[10px] text-slate-400 font-medium">Auto-populated branch info</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="flex items-start gap-2 text-slate-600">
                    <Compass className="w-3.5 h-3.5 text-indigo-500 mt-0.5 shrink-0" />
                    <div>
                      <span className="block text-[10px] uppercase font-bold text-slate-400">Location Area</span>
                      <span className="font-medium text-slate-700">{selectedClinic.location || '—'}</span>
                    </div>
                  </div>
                  <div className="flex items-start gap-2 text-slate-600">
                    <MapPin className="w-3.5 h-3.5 text-indigo-500 mt-0.5 shrink-0" />
                    <div>
                      <span className="block text-[10px] uppercase font-bold text-slate-400">Full Address</span>
                      <span className="font-medium text-slate-700">
                        {[selectedClinic.address, selectedClinic.city, selectedClinic.state, selectedClinic.pincode].filter(Boolean).join(', ') || '—'}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-start gap-2 text-slate-600">
                    <Phone className="w-3.5 h-3.5 text-indigo-500 mt-0.5 shrink-0" />
                    <div>
                      <span className="block text-[10px] uppercase font-bold text-slate-400">Contact Desk</span>
                      <span className="font-medium text-slate-700">{selectedClinic.phone || selectedClinic.email || '—'}</span>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* SECTION 2: CLASSIFICATION (Category & Brand) */}
          <div className="p-5 sm:p-7 rounded-2xl bg-white border border-slate-200/80 shadow-2xs space-y-5">
            <div className="flex items-center gap-3 pb-3 border-b border-slate-100">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 text-white flex items-center justify-center shadow-md shadow-blue-500/20 icon-3d">
                <Layers className="w-4 h-4 drop-shadow-sm" />
              </div>
              <div>
                <h2 className="text-xs font-bold text-slate-800 tracking-wider uppercase micro-label">
                  2. Product Classification
                </h2>
                <p className="text-[11px] text-slate-400 font-normal">
                  Assign clinical category tiers and product sub-category.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              {/* FIELD 1: Select Category */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Select Category <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <select
                    name="category_id"
                    value={formData.category_id}
                    onChange={handleChange}
                    disabled={isSubmitting || isLoadingDropdowns}
                    required
                    className={`w-full px-4 py-2.5 text-xs bg-slate-50/80 hover:bg-slate-50 border rounded-2xl focus:outline-none focus:ring-2 transition-all font-normal text-slate-900 ${
                      errors.category_id
                        ? 'border-rose-400 focus:ring-rose-500/20'
                        : 'border-slate-200 focus:border-blue-600 focus:ring-blue-500/20'
                    }`}
                  >
                    <option value="">
                      {isLoadingDropdowns ? 'Loading categories...' : 'Choose a product category...'}
                    </option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                {errors.category_id && (
                  <p className="text-[11px] text-rose-500 mt-1.5 font-normal flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5" />
                    <span>{Array.isArray(errors.category_id) ? errors.category_id[0] : errors.category_id}</span>
                  </p>
                )}
              </div>

              {/* FIELD 2: Select Sub-Category */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Select Sub-Category <span className="text-slate-400 font-normal">(Optional)</span>
                </label>
                <div className="relative">
                  <select
                    name="brand_id"
                    value={formData.brand_id}
                    onChange={handleChange}
                    disabled={isSubmitting || isLoadingDropdowns || !formData.category_id}
                    className={`w-full px-4 py-2.5 text-xs bg-slate-50/80 hover:bg-slate-50 border rounded-2xl focus:outline-none focus:ring-2 transition-all font-normal text-slate-900 disabled:opacity-60 disabled:cursor-not-allowed ${
                      errors.brand_id
                        ? 'border-rose-400 focus:ring-rose-500/20'
                        : 'border-slate-200 focus:border-blue-600 focus:ring-blue-500/20'
                    }`}
                  >
                    <option value="">
                      {isLoadingDropdowns
                        ? 'Loading sub-categories...'
                        : !formData.category_id
                        ? 'Select a category first...'
                        : filteredBrands.length === 0
                        ? 'No sub-categories in this category'
                        : 'Choose a sub-category (or None)...'}
                    </option>
                    {filteredBrands.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
                {errors.brand_id && (
                  <p className="text-[11px] text-rose-500 mt-1.5 font-normal flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5" />
                    <span>{Array.isArray(errors.brand_id) ? errors.brand_id[0] : errors.brand_id}</span>
                  </p>
                )}

                {/* Button below dropdown: + Create Sub-Category */}
                <div className="mt-2 flex items-center justify-between">
                  <span className="text-[11px] text-slate-400">Sub-category missing?</span>
                  <button
                    type="button"
                    onClick={handleRedirectCreateBrand}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700 hover:underline cursor-pointer font-display"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>+ Create Sub-Category</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* SECTION 3: PRODUCT IMAGE & MEDIA */}
          <div className="p-5 sm:p-7 rounded-2xl bg-white border border-slate-200/80 shadow-2xs space-y-5">
            <div className="flex items-center gap-3 pb-3 border-b border-slate-100">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 text-white flex items-center justify-center shadow-md shadow-indigo-500/20 icon-3d">
                <UploadCloud className="w-4 h-4 drop-shadow-sm" />
              </div>
              <div>
                <h2 className="text-xs font-bold text-slate-800 tracking-wider uppercase micro-label">
                  3. Product Specimen Media
                </h2>
                <p className="text-[11px] text-slate-400 font-normal">
                  Upload high resolution specimen image for visual packaging verification.
                </p>
              </div>
            </div>

            {/* FIELD 3: Product Image */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Product Photo / Specimen Image <span className="text-slate-400 font-normal">(Optional)</span>
              </label>

              <div
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                className={`p-7 rounded-3xl border-2 border-dashed transition-all flex flex-col items-center justify-center text-center ${
                  isDragging
                    ? 'border-blue-500 bg-blue-50/50 shadow-inner'
                    : 'border-slate-200 bg-slate-50/60 hover:bg-slate-50 hover:border-slate-300'
                }`}
              >
                {imagePreview ? (
                  <div className="flex flex-col items-center gap-3.5">
                    <div className="relative w-36 h-36 rounded-2xl overflow-hidden border-2 border-blue-500 shadow-md">
                      <img
                        src={imagePreview}
                        alt="Product preview"
                        className="w-full h-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={handleRemoveImage}
                        className="absolute top-2 right-2 p-1.5 rounded-xl bg-rose-600 text-white hover:bg-rose-700 transition-colors shadow-xs cursor-pointer"
                        title="Remove image"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-50 text-blue-700 text-xs font-semibold font-display border border-blue-200/80 cursor-pointer hover:bg-blue-100 transition-all shadow-2xs">
                      <UploadCloud className="w-4 h-4" />
                      <span>Change Image</span>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/jpg,image/webp"
                        onChange={(e) => handleImageFile(e.target.files?.[0])}
                        className="hidden"
                      />
                    </label>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <button
                      type="button"
                      onClick={handleCloudClick}
                      title="Click to upload product specimen photo"
                      className={`w-16 h-16 rounded-2xl bg-gradient-to-tr from-blue-50 via-indigo-50 to-cyan-50 border-2 border-blue-200/90 text-blue-600 flex items-center justify-center mx-auto shadow-sm hover:shadow-md hover:border-blue-400 hover:bg-blue-100/60 active:scale-95 transition-all duration-300 cursor-pointer group/cloud focus:outline-none focus:ring-4 focus:ring-blue-500/20 ${
                        isCloudAnimating
                          ? 'scale-90 -translate-y-1.5 ring-4 ring-blue-500/40 bg-blue-100 shadow-lg shadow-blue-500/30'
                          : 'hover:scale-105 hover:-translate-y-0.5'
                      }`}
                    >
                      <UploadCloud
                        className={`w-8 h-8 drop-shadow-sm transition-all duration-300 ${
                          isCloudAnimating
                            ? 'animate-bounce text-blue-700 scale-110'
                            : 'group-hover/cloud:scale-110 group-hover/cloud:-translate-y-0.5 group-hover/cloud:text-blue-700'
                        }`}
                      />
                    </button>
                    <div className="text-xs font-semibold text-slate-700">
                      Drag &amp; drop product photo here, or{' '}
                      <button
                        type="button"
                        onClick={handleCloudClick}
                        className="text-blue-600 hover:text-blue-700 hover:underline cursor-pointer font-bold focus:outline-none"
                      >
                        browse files
                      </button>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/jpg,image/webp"
                        onChange={(e) => handleImageFile(e.target.files?.[0])}
                        className="hidden"
                      />
                    </div>
                    <p className="text-[11px] text-slate-400 font-normal">
                      Supports JPG, JPEG, PNG, WEBP. Maximum file size: 5MB.
                    </p>
                  </div>
                )}
              </div>
              {errors.product_image && (
                <p className="text-[11px] text-rose-500 mt-1.5 font-normal flex items-center gap-1">
                  <AlertCircle className="w-3.5 h-3.5" />
                  <span>{Array.isArray(errors.product_image) ? errors.product_image[0] : errors.product_image}</span>
                </p>
              )}
            </div>
          </div>

          {/* SECTION 4: SPECIFICATIONS (Name, Unit, Type, Status) */}
          <div className="p-5 sm:p-7 rounded-2xl bg-white border border-slate-200/80 shadow-2xs space-y-5">
            <div className="flex items-center gap-3 pb-3 border-b border-slate-100">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shadow-md shadow-emerald-500/20 icon-3d">
                <Package className="w-4 h-4 drop-shadow-sm" />
              </div>
              <div>
                <h2 className="text-xs font-bold text-slate-800 tracking-wider uppercase micro-label">
                  4. Specifications &amp; Operational Details
                </h2>
                <p className="text-[11px] text-slate-400 font-normal">
                  Core packaging units, item classification, and inventory status.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              {/* FIELD 4: Product Name */}
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Product Name <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <Package className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    name="product_name"
                    value={formData.product_name}
                    onChange={handleChange}
                    placeholder="e.g. Surgical Gloves, Face Mask, Amoxicillin 500mg, Digital Thermometer"
                    disabled={isSubmitting}
                    required
                    className={`w-full pl-10 pr-4 py-2.5 text-xs bg-slate-50/80 hover:bg-slate-50 border rounded-2xl focus:outline-none focus:ring-2 transition-all font-normal text-slate-900 ${
                      errors.product_name
                        ? 'border-rose-400 focus:ring-rose-500/20'
                        : 'border-slate-200 focus:border-blue-600 focus:ring-blue-500/20'
                    }`}
                  />
                </div>
                {errors.product_name && (
                  <p className="text-[11px] text-rose-500 mt-1.5 font-normal flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5" />
                    <span>{Array.isArray(errors.product_name) ? errors.product_name[0] : errors.product_name}</span>
                  </p>
                )}
              </div>

              {/* FIELD 5: Business Unit & Product Unit (Group Input in col-6) */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-slate-700">
                    Business Unit &amp; Product Unit <span className="text-rose-500">*</span>
                  </label>
                  <span className="text-[11px] text-slate-400 font-mono">Packaging / Count</span>
                </div>

                <div
                  className={`flex items-center rounded-2xl border bg-slate-50/80 transition-all overflow-hidden focus-within:bg-white focus-within:ring-2 ${
                    errors.business_unit || errors.product_unit
                      ? 'border-rose-400 focus-within:ring-rose-500/20'
                      : 'border-slate-200 focus-within:border-blue-600 focus-within:ring-blue-500/20'
                  }`}
                >
                  {/* Select Dropdown for Business Unit */}
                  <div className="w-6/12 min-w-0 border-r border-slate-200/90">
                    <select
                      name="business_unit"
                      value={formData.business_unit}
                      onChange={handleChange}
                      disabled={isSubmitting}
                      required
                      className="w-full px-3.5 py-2.5 text-xs bg-transparent border-0 focus:outline-none focus:ring-0 text-slate-900 cursor-pointer font-medium truncate"
                    >
                      <option value="">Select Unit (Piece, Box...)</option>
                      {commonBusinessUnits.map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Integer Input for Product Unit */}
                  <div className="w-6/12 min-w-0 flex items-center bg-white/70 px-3">
                    <span className="text-[11px] text-slate-400 mr-2 shrink-0 select-none font-mono">Qty:</span>
                    <input
                      type="number"
                      name="product_unit"
                      min="1"
                      step="1"
                      value={formData.product_unit}
                      onChange={handleChange}
                      placeholder="1"
                      disabled={isSubmitting}
                      required
                      className="w-full py-2.5 text-xs bg-transparent border-0 focus:outline-none focus:ring-0 text-slate-900 font-mono font-bold tabular-numbers"
                    />
                  </div>
                </div>

                {(errors.business_unit || errors.product_unit) && (
                  <p className="text-[11px] text-rose-500 mt-1.5 font-normal flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{errors.business_unit || errors.product_unit}</span>
                  </p>
                )}
              </div>

              {/* FIELD 6: Low Stock Threshold (Alert Level) */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-slate-700">
                    Low Stock Threshold (Alert Level)
                  </label>
                  <span className="text-[11px] text-slate-400 font-mono">Alert Trigger</span>
                </div>
                <div className="relative">
                  <input
                    type="number"
                    name="low_stock_threshold"
                    min="1"
                    step="1"
                    value={formData.low_stock_threshold}
                    onChange={handleChange}
                    placeholder="10"
                    disabled={isSubmitting}
                    className={`w-full px-4 py-2.5 text-xs bg-slate-50/80 hover:bg-slate-50 border rounded-2xl focus:outline-none focus:ring-2 transition-all font-mono font-bold text-slate-900 ${
                      errors.low_stock_threshold
                        ? 'border-rose-400 focus:ring-rose-500/20'
                        : 'border-slate-200 focus:border-blue-600 focus:ring-blue-500/20'
                    }`}
                  />
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  Alert triggers when stock reaches &le; this value.
                </p>
                {errors.low_stock_threshold && (
                  <p className="text-[11px] text-rose-500 mt-1 font-normal flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{Array.isArray(errors.low_stock_threshold) ? errors.low_stock_threshold[0] : errors.low_stock_threshold}</span>
                  </p>
                )}
              </div>

              {/* FIELD 6B, 6C, 6D: Selling Price (Before GST), GST (%), Final Selling Price (After GST) */}
              <div className="md:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-semibold text-slate-700">
                      Selling Price (₹){' '}
                      {isRetailCategory ? (
                        <span className="text-rose-500">*</span>
                      ) : (
                        <span className="text-slate-400 font-normal">(Before GST)</span>
                      )}
                    </label>
                    <span className="text-[11px] text-slate-400 font-mono">Unit Price</span>
                  </div>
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
                        if (errors.selling_price) setErrors((prev) => ({ ...prev, selling_price: null }));
                      }}
                      placeholder="0.00"
                      disabled={isSubmitting}
                      required={isRetailCategory}
                      className={`w-full pl-9 pr-4 py-2.5 text-xs bg-slate-50/80 hover:bg-slate-50 border rounded-2xl focus:outline-none focus:ring-2 transition-all font-mono font-bold text-slate-900 ${
                        errors.selling_price
                          ? 'border-rose-400 focus:ring-rose-500/20'
                          : 'border-slate-200 focus:border-blue-600 focus:ring-blue-500/20'
                      }`}
                    />
                  </div>
                  {errors.selling_price && (
                    <p className="text-[11px] text-rose-500 mt-1 font-normal flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{Array.isArray(errors.selling_price) ? errors.selling_price[0] : errors.selling_price}</span>
                    </p>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-semibold text-slate-700">
                      GST (%) <span className="text-rose-500">*</span>
                    </label>
                    <span className="text-[11px] text-slate-500 font-mono">Tax Slab</span>
                  </div>
                  <select
                    name="gst_percentage"
                    value={formData.gst_percentage}
                    onChange={(e) => {
                      const raw = e.target.value;
                      const gst = raw !== '' ? Number(raw) : 0;
                      const base = Number(formData.selling_price);
                      const finalVal = formData.selling_price !== '' && !Number.isNaN(base)
                        ? (base * (1 + gst / 100)).toFixed(2)
                        : formData.mrp;
                      setFormData((prev) => ({
                        ...prev,
                        gst_percentage: raw,
                        mrp: finalVal,
                      }));
                      if (errors.gst_percentage) setErrors((prev) => ({ ...prev, gst_percentage: null }));
                    }}
                    disabled={isSubmitting}
                    required
                    className={`w-full px-4 py-2.5 text-xs bg-slate-50/80 hover:bg-slate-50 border rounded-2xl focus:outline-none focus:ring-2 transition-all font-mono font-bold text-slate-900 cursor-pointer ${
                      errors.gst_percentage
                        ? 'border-rose-400 focus:ring-rose-500/20'
                        : 'border-slate-200 focus:border-blue-600 focus:ring-blue-500/20'
                    }`}
                  >
                    <option value="">-- Select GST Rate --</option>
                    <option value="0">0% GST</option>
                    <option value="5">5% GST</option>
                    <option value="18">18% GST</option>
                  </select>
                  {errors.gst_percentage && (
                    <p className="text-[11px] text-rose-500 mt-1 font-normal flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{Array.isArray(errors.gst_percentage) ? errors.gst_percentage[0] : errors.gst_percentage}</span>
                    </p>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-semibold text-emerald-700">
                      Final Selling Price (₹) {isRetailCategory && <span className="text-rose-500">*</span>}
                    </label>
                    <span className="text-[11px] text-emerald-600 font-mono font-semibold">Incl. GST</span>
                  </div>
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
                        if (errors.mrp) setErrors((prev) => ({ ...prev, mrp: null }));
                      }}
                      placeholder="0.00"
                      disabled={isSubmitting}
                      required={isRetailCategory}
                      className={`w-full pl-9 pr-4 py-2.5 text-xs bg-emerald-50/40 hover:bg-emerald-50/60 border-2 rounded-2xl focus:outline-none focus:ring-2 transition-all font-mono font-extrabold text-emerald-800 ${
                        errors.mrp
                          ? 'border-rose-400 focus:ring-rose-500/20'
                          : 'border-emerald-300 focus:border-emerald-600 focus:ring-emerald-500/20'
                      }`}
                    />
                  </div>
                  {errors.mrp && (
                    <p className="text-[11px] text-rose-500 mt-1 font-normal flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{Array.isArray(errors.mrp) ? errors.mrp[0] : errors.mrp}</span>
                    </p>
                  )}
                </div>
              </div>

              {/* FIELD 7: Status */}
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Product Operational Status <span className="text-rose-500">*</span>
                </label>
                <div className="grid grid-cols-2 gap-3 max-w-sm">
                  <label
                    className={`flex items-center gap-2.5 p-3 rounded-2xl border cursor-pointer transition-all ${
                      formData.status === 'active'
                        ? 'bg-blue-50/70 border-blue-500/80 text-blue-900 font-semibold'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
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
                    <div
                      className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                        formData.status === 'active'
                          ? 'border-blue-600 bg-blue-600'
                          : 'border-slate-300'
                      }`}
                    >
                      {formData.status === 'active' && (
                        <div className="w-1.5 h-1.5 rounded-full bg-white" />
                      )}
                    </div>
                    <span className="text-xs">Active Stock</span>
                  </label>

                  <label
                    className={`flex items-center gap-2.5 p-3 rounded-2xl border cursor-pointer transition-all ${
                      formData.status === 'inactive'
                        ? 'bg-rose-50/70 border-rose-500/80 text-rose-900 font-semibold'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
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
                    <div
                      className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                        formData.status === 'inactive'
                          ? 'border-rose-600 bg-rose-600'
                          : 'border-slate-300'
                      }`}
                    >
                      {formData.status === 'inactive' && (
                        <div className="w-1.5 h-1.5 rounded-full bg-white" />
                      )}
                    </div>
                    <span className="text-xs">Inactive</span>
                  </label>
                </div>
              </div>
            </div>
          </div>

          {/* FORM BUTTONS */}
          <div className="flex flex-col sm:flex-row items-center justify-end gap-3 pt-4 border-t border-slate-100">
            <Link
              to="/admin/inventory/products"
              className="w-full sm:w-auto text-center px-6 py-2.5 rounded-2xl border border-slate-200 bg-white text-xs font-semibold font-display text-slate-600 hover:bg-slate-50 transition-all cursor-pointer shadow-2xs hover:shadow-xs"
            >
              Cancel
            </Link>

            <button
              type="button"
              onClick={(e) => handleSubmit(e, true)}
              disabled={isSubmitting}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-2xl border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 text-xs font-semibold font-display transition-all cursor-pointer disabled:opacity-50 shadow-2xs hover:shadow-xs active:scale-98"
            >
              <Plus className="w-4 h-4" />
              <span>Save &amp; Add Another</span>
            </button>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-2.5 rounded-2xl bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-700 hover:from-blue-700 hover:to-indigo-800 text-white text-xs font-semibold font-display transition-all shadow-md shadow-blue-500/25 hover:shadow-lg disabled:opacity-50 cursor-pointer active:scale-98"
            >
              {isSubmitting ? (
                <>
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>Enrolling Product...</span>
                </>
              ) : (
                <>
                  <Package className="w-4 h-4" />
                  <span>Save Product</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
