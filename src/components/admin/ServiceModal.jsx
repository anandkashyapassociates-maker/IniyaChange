import React, { useState, useEffect, useMemo } from 'react';
import { X, Sparkles, Loader2, IndianRupee, Lock, Percent, Users } from 'lucide-react';

export default function ServiceModal({
  isOpen,
  onClose,
  onSubmit,
  categories = [],
  subCategories = [],
  service = null, // null for create, object for edit
  defaultCategoryId = null,
  defaultSubCategoryId = null,
  gstPercentage = null,
  loading = false,
}) {
  const [selectedCategoryId, setSelectedCategoryId] = useState('');
  const [selectedSubCategoryId, setSelectedSubCategoryId] = useState('');
  const [name, setName] = useState('');
  const [slots, setSlots] = useState('1');
  const [durationMinutes, setDurationMinutes] = useState('');
  const [gstRate, setGstRate] = useState('');
  const [price, setPrice] = useState('');
  const [hasEditedPrice, setHasEditedPrice] = useState(false);
  const [description, setDescription] = useState('');
  const [executionCommission, setExecutionCommission] = useState('');
  const [error, setError] = useState('');

  const numericGstPct = useMemo(() => {
    if (gstRate === '' || gstRate === null || gstRate === undefined) return 0;
    const g = parseFloat(gstRate);
    return Number.isNaN(g) || g < 0 ? 0 : g;
  }, [gstRate]);

  useEffect(() => {
    setHasEditedPrice(false);
    if (service) {
      const parentCatId = service.category?.parent_id || service.category?.parent?.id || '';
      setSelectedCategoryId(parentCatId ? String(parentCatId) : '');
      setSelectedSubCategoryId(service.service_category_id ? String(service.service_category_id) : '');
      setName(service.name || '');
      const initSlots = service.slots ? Math.max(1, parseInt(service.slots, 10) || 1) : 1;
      setSlots(String(initSlots));
      setDurationMinutes(
        service.duration_minutes !== undefined && service.duration_minutes !== null
          ? String(service.duration_minutes)
          : ''
      );
      const initGstRate =
        service.gst_rate !== undefined && service.gst_rate !== null
          ? String(Number(service.gst_rate))
          : '';
      setGstRate(initGstRate);
      const editGstPct = initGstRate !== '' ? Number(initGstRate) : 0;
      const baseP = service.price !== undefined && service.price !== null ? Number(service.price) : 0;
      const inclP = editGstPct > 0 ? Number((baseP * (1 + editGstPct / 100)).toFixed(2)) : baseP;
      setPrice(service.price !== undefined && service.price !== null ? String(inclP) : '');
      setDescription(service.description || '');
      setExecutionCommission(
        service.execution_commission !== undefined && service.execution_commission !== null && Number(service.execution_commission) > 0
          ? String(Number(service.execution_commission))
          : ''
      );
    } else {
      const catId = defaultCategoryId ? String(defaultCategoryId) : categories[0]?.id ? String(categories[0].id) : '';
      setSelectedCategoryId(catId);

      const subId = defaultSubCategoryId
        ? String(defaultSubCategoryId)
        : '';
      setSelectedSubCategoryId(subId);
      setName('');
      setSlots('1');
      setDurationMinutes('');
      setGstRate('');
      setPrice('');
      setDescription('');
      setExecutionCommission('');
    }
    setError('');
  }, [service, defaultCategoryId, defaultSubCategoryId, categories, isOpen]);

  // Keep Edit price synced if user hasn't manually edited price yet
  useEffect(() => {
    if (!isOpen || !service || hasEditedPrice) return;
    if (service.price === undefined || service.price === null) return;
    const baseP = Number(service.price);
    const inclP = numericGstPct > 0 ? Number((baseP * (1 + numericGstPct / 100)).toFixed(2)) : baseP;
    setPrice(String(inclP));
  }, [isOpen, service, hasEditedPrice, numericGstPct]);

  // User enters Service Price WITH GST -> deduct GST to get Before-GST base price
  const totalInclGst = useMemo(() => {
    const p = parseFloat(price);
    return Number.isNaN(p) || p < 0 ? 0 : Number(p.toFixed(2));
  }, [price]);

  const beforeGstPrice = useMemo(() => {
    if (numericGstPct <= 0) return totalInclGst;
    return Number((totalInclGst / (1 + numericGstPct / 100)).toFixed(2));
  }, [totalInclGst, numericGstPct]);

  const gstAmount = useMemo(
    () => Number(Math.max(0, totalInclGst - beforeGstPrice).toFixed(2)),
    [totalInclGst, beforeGstPrice]
  );

  const numericExecutionCommission = useMemo(() => {
    const val = parseFloat(executionCommission);
    return Number.isNaN(val) || val < 0 ? 0 : Number(val.toFixed(2));
  }, [executionCommission]);

  if (!isOpen) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!selectedCategoryId) {
      setError('Please select a Category.');
      return;
    }
    if (!selectedSubCategoryId) {
      setError('Please select a Sub-Category.');
      return;
    }
    if (!name.trim()) {
      setError('Service Name is required.');
      return;
    }
    const parsedDuration = parseInt(durationMinutes, 10);
    if (!parsedDuration || parsedDuration < 1) {
      setError('Please enter a valid Duration in minutes (minimum 1).');
      return;
    }
    if (gstRate === '' || !['0', '5', '18'].includes(String(gstRate))) {
      setError('Please select a GST Rate (0%, 5%, or 18%).');
      return;
    }
    if (price === '' || isNaN(Number(price)) || Number(price) < 0) {
      setError('Please enter a valid Service Price (0 or higher).');
      return;
    }
    if (executionCommission !== '' && (isNaN(Number(executionCommission)) || Number(executionCommission) < 0)) {
      setError('Please enter a valid Execution Commission (0 or higher).');
      return;
    }
    setError('');
    onSubmit({
      service_category_id: Number(selectedSubCategoryId),
      name: name.trim(),
      price: beforeGstPrice,
      gst_rate: Number(gstRate),
      slots: Math.max(1, parseInt(slots, 10) || 1),
      duration_minutes: parsedDuration,
      execution_commission: numericExecutionCommission,
      description: description.trim() || null,
      status: service?.status || 'active',
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs animate-fadeIn">
      <div className="w-full max-w-lg max-h-[92vh] bg-white rounded-lg shadow-xl border border-slate-200 overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-white shrink-0">
          <div className="flex items-center space-x-2.5">
            <div className="w-9 h-9 rounded-md bg-gradient-to-tr from-teal-500 via-emerald-500 to-teal-700 text-white flex items-center justify-center shrink-0 shadow-xs">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 font-display">
                {service ? 'Edit Clinical Service' : 'Add Clinical Service'}
              </h3>
              <p className="text-xs text-slate-500">Form C • Billable appointment procedure</p>
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={loading}
            className="text-slate-400 hover:text-slate-600 p-1.5 rounded-md border border-slate-200 hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto flex-1">
          {error && (
            <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-md">
              {error}
            </div>
          )}

          {/* 1. Category (Read-only) */}
          <div className="hidden">
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider">
                1. Category <span className="text-rose-500">*</span>
              </label>
              <span className="inline-flex items-center space-x-1 text-[10px] font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200">
                <Lock className="w-2.5 h-2.5 text-slate-400" />
                <span>Read-only</span>
              </span>
            </div>
            <div className="relative">
              <input
                type="text"
                readOnly
                disabled
                value={
                  (() => {
                    const selectedCat = categories.find((c) => String(c.id) === String(selectedCategoryId));
                    if (selectedCat) {
                      return `${selectedCat.name} (${selectedCat.status === 'active' ? 'Active' : 'Inactive'})`;
                    }
                    if (service?.category?.parent?.name) {
                      return service.category.parent.name;
                    }
                    return 'Selected Category';
                  })()
                }
                className="w-full px-3.5 py-2.5 bg-slate-100/80 border border-slate-200 rounded-xl text-sm text-slate-700 font-semibold cursor-not-allowed select-none focus:outline-none shadow-xs"
              />
              <div className="absolute inset-y-0 right-0 pr-3.5 flex items-center pointer-events-none text-slate-400">
                <Lock className="w-4 h-4" />
              </div>
            </div>
          </div>

          {/* 2. Sub-Category (Read-only) */}
          <div className="hidden">
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider">
                2. Sub-Category <span className="text-rose-500">*</span>
              </label>
              <span className="inline-flex items-center space-x-1 text-[10px] font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200">
                <Lock className="w-2.5 h-2.5 text-slate-400" />
                <span>Read-only</span>
              </span>
            </div>
            <div className="relative">
              <input
                type="text"
                readOnly
                disabled
                value={
                  (() => {
                    const selectedSub = subCategories.find((s) => String(s.id) === String(selectedSubCategoryId));
                    if (selectedSub) {
                      return `${selectedSub.name} (${selectedSub.status === 'active' ? 'Active' : 'Inactive'})`;
                    }
                    if (service?.category?.name) {
                      return service.category.name;
                    }
                    return 'Selected Sub-Category';
                  })()
                }
                className="w-full px-3.5 py-2.5 bg-slate-100/80 border border-slate-200 rounded-xl text-sm text-slate-700 font-semibold cursor-not-allowed select-none focus:outline-none shadow-xs"
              />
              <div className="absolute inset-y-0 right-0 pr-3.5 flex items-center pointer-events-none text-slate-400">
                <Lock className="w-4 h-4" />
              </div>
            </div>
          </div>

          {/* 3. Service Name */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Service Name <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Hydra Glow Deep Cleanse, ECG Analysis..."
              disabled={loading}
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-md text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 transition-all font-medium"
            />
          </div>

          {/* Slots & Duration */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Slots <span className="text-rose-500">*</span>
              </label>
              <input
                type="number"
                min="1"
                step="1"
                value={slots}
                onChange={(e) => {
                  const raw = e.target.value;
                  if (raw === '') {
                    setSlots('');
                    return;
                  }
                  const val = Math.max(1, parseInt(raw, 10) || 1);
                  setSlots(String(val));
                }}
                onBlur={() => {
                  if (!slots || parseInt(slots, 10) < 1) setSlots('1');
                }}
                disabled={loading}
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-md text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 transition-all font-semibold"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Duration (Minutes) <span className="text-rose-500">*</span>
              </label>
              <input
                type="number"
                min="1"
                max="1440"
                step="1"
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(e.target.value)}
                placeholder="e.g. 30"
                disabled={loading}
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-md text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 transition-all font-semibold"
              />
            </div>
          </div>

          {/* GST Rate Slab Select */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              GST Rate (%) <span className="text-rose-500">*</span>
            </label>
            <select
              value={gstRate}
              onChange={(e) => setGstRate(e.target.value)}
              disabled={loading}
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-md text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 transition-all font-semibold cursor-pointer"
            >
              <option value="">-- Select GST Rate --</option>
              <option value="0">0% GST</option>
              <option value="5">5% GST</option>
              <option value="18">18% GST</option>
            </select>
          </div>

          {/* Service Price (With GST) (Full Line) */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Service Price (With GST) (₹) <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                <IndianRupee className="w-4 h-4" />
              </div>
              <input
                type="number"
                step="0.01"
                min="0"
                value={price}
                onChange={(e) => {
                  setHasEditedPrice(true);
                  setPrice(e.target.value);
                }}
                placeholder="0.00"
                disabled={loading}
                className="w-full pl-8 pr-3 py-2 bg-white border border-slate-300 rounded-md text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 transition-all font-semibold"
              />
            </div>
          </div>

          {/* Live Reverse-GST Breakdown Preview (Input above is With GST; deduct GST to derive Before-GST price) */}
          <div className="p-3 rounded-md bg-slate-50 border border-slate-200 space-y-1 text-xs">
            <div className="flex items-center justify-between text-slate-600">
              <span>Service Price (Before GST):</span>
              <span className="font-mono font-semibold text-slate-800">
                ₹{beforeGstPrice.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </span>
            </div>
            <div className="flex items-center justify-between text-emerald-700">
              <span className="inline-flex items-center gap-1 font-medium">
                <Percent className="w-3 h-3" />
                <span>
                  Service GST ({gstRate !== '' ? `${numericGstPct}%` : 'Select %'}):
                </span>
              </span>
              <span className="font-mono font-semibold">
                + ₹{gstAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </span>
            </div>
            <div className="pt-1 border-t border-slate-200 flex items-center justify-between font-bold text-slate-900">
              <span>Billing Total (Incl. GST):</span>
              <span className="font-mono">
                ₹{totalInclGst.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </span>
            </div>
          </div>

          {/* Execution Commission (₹) */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-indigo-600" />
              <span>Execution Commission (₹)</span>
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                <IndianRupee className="w-4 h-4" />
              </div>
              <input
                type="number"
                step="0.01"
                min="0"
                value={executionCommission}
                onChange={(e) => setExecutionCommission(e.target.value)}
                placeholder="e.g. 100 (Per unit execution commission)"
                disabled={loading}
                className="w-full pl-8 pr-3 py-2 bg-white border border-slate-300 rounded-md text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all font-semibold"
              />
            </div>
          </div>

          {/* Footer buttons */}
          <div className="pt-3 flex items-center justify-end space-x-2.5 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center space-x-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-md shadow-xs transition-all disabled:opacity-50 cursor-pointer"
            >
              {loading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Saving...</span>
                </>
              ) : (
                <span>{service ? 'Update Service' : 'Create Service'}</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

