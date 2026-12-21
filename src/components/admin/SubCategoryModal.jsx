import React, { useState, useEffect } from 'react';
import { X, FolderTree, Loader2, Lock } from 'lucide-react';

export default function SubCategoryModal({
  isOpen,
  onClose,
  onSubmit,
  categories = [],
  subCategory = null, // null for create, object for edit
  defaultCategoryId = null,
  loading = false,
}) {
  const [parentId, setParentId] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState('active');
  const [error, setError] = useState('');

  useEffect(() => {
    if (subCategory) {
      setParentId(subCategory.parent_id || subCategory.parent?.id || '');
      setName(subCategory.name || '');
      setDescription(subCategory.description || '');
      setStatus(subCategory.status || 'active');
    } else {
      setParentId(defaultCategoryId || (categories[0]?.id ? String(categories[0].id) : ''));
      setName('');
      setDescription('');
      setStatus('active');
    }
    setError('');
  }, [subCategory, defaultCategoryId, categories, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!parentId) {
      setError('Please select a parent Category.');
      return;
    }
    if (!name.trim()) {
      setError('Sub-Category Name is required.');
      return;
    }
    setError('');
    onSubmit({
      parent_id: Number(parentId),
      name: name.trim(),
      description: description.trim() || null,
      status,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs animate-fadeIn">
      <div className="w-full max-w-md bg-white rounded-lg shadow-xl border border-slate-200 overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-white">
          <div className="flex items-center space-x-2.5">
            <div className="w-9 h-9 rounded-md bg-gradient-to-tr from-indigo-500 via-purple-600 to-violet-700 text-white flex items-center justify-center shrink-0 shadow-xs">
              <FolderTree className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 font-display">
                {subCategory ? 'Edit Sub-Category' : 'Add Sub-Category'}
              </h3>
              <p className="text-xs text-slate-500">Form B • 2nd-level specialization</p>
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
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && (
            <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-md">
              {error}
            </div>
          )}

          {/* Parent Category (Read-only) */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                Parent Category <span className="text-rose-500">*</span>
              </label>
              <span className="inline-flex items-center space-x-1 text-[10px] font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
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
                    const selectedCat = categories.find((cat) => String(cat.id) === String(parentId));
                    if (selectedCat) {
                      return `${selectedCat.name} (${selectedCat.status === 'active' ? 'Active' : 'Inactive'})`;
                    }
                    if (subCategory?.parent?.name) {
                      return subCategory.parent.name;
                    }
                    return 'Selected Category';
                  })()
                }
                className="w-full px-3 py-2 bg-slate-100/80 border border-slate-300 rounded-md text-sm text-slate-700 font-semibold cursor-not-allowed select-none focus:outline-none"
              />
              <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none text-slate-400">
                <Lock className="w-4 h-4" />
              </div>
            </div>
            <input type="hidden" name="parent_id" value={parentId} />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Sub-Category Name <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Skin Rejuvenation, Laser Treatments, General OPD..."
              disabled={loading}
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-md text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 transition-all font-medium"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Status <span className="text-rose-500">*</span>
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <label
                className={`flex items-center justify-center space-x-2 p-2 rounded-md border cursor-pointer text-xs font-semibold transition-all ${
                  status === 'active'
                    ? 'bg-emerald-50 border-emerald-400 text-emerald-700 ring-1 ring-emerald-500/20'
                    : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <input
                  type="radio"
                  name="sub_status"
                  value="active"
                  checked={status === 'active'}
                  onChange={() => setStatus('active')}
                  className="sr-only"
                />
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                <span>Active</span>
              </label>

              <label
                className={`flex items-center justify-center space-x-2 p-2 rounded-md border cursor-pointer text-xs font-semibold transition-all ${
                  status === 'inactive'
                    ? 'bg-rose-50 border-rose-400 text-rose-700 ring-1 ring-rose-500/20'
                    : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <input
                  type="radio"
                  name="sub_status"
                  value="inactive"
                  checked={status === 'inactive'}
                  onChange={() => setStatus('inactive')}
                  className="sr-only"
                />
                <span className="w-2 h-2 rounded-full bg-rose-500" />
                <span>Inactive</span>
              </label>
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
              className="inline-flex items-center space-x-2 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-md shadow-xs transition-all disabled:opacity-50 cursor-pointer"
            >
              {loading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Saving...</span>
                </>
              ) : (
                <span>{subCategory ? 'Update Sub-Category' : 'Create Sub-Category'}</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

