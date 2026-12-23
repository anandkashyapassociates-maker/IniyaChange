import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Sparkles,
  Search,
  RefreshCw,
  Plus,
  Edit2,
  Clock,
  Layers,
  Percent,
  IndianRupee,
  Loader2,
  CheckCircle2,
  XCircle,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import adminServiceManagementService from '../../services/adminServiceManagementService';
import ServiceModal from '../../components/admin/ServiceModal';
import { useToast } from '../../context/ToastContext';

export default function SuperAdminServiceDetailsPage() {
  const navigate = useNavigate();
  const toast = useToast();

  const [services, setServices] = useState([]);
  const [categories, setCategories] = useState([]);
  const [subCategories, setSubCategories] = useState([]);
  const [fallbackGstPct, setFallbackGstPct] = useState(0);
  const [loading, setLoading] = useState(true);

  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [gstFilter, setGstFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [perPage, setPerPage] = useState(15);

  const [editingService, setEditingService] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadData = async (showSpinner = false) => {
    if (showSpinner) setLoading(true);
    try {
      const [svcsRes, catsRes, subsRes] = await Promise.all([
        adminServiceManagementService.getServices(),
        adminServiceManagementService.getCategories(),
        adminServiceManagementService.getSubCategories(),
      ]);

      setServices(Array.isArray(svcsRes?.data) ? svcsRes.data : []);
      setCategories(Array.isArray(catsRes?.data) ? catsRes.data : []);
      setSubCategories(Array.isArray(subsRes?.data) ? subsRes.data : []);

      if (svcsRes?.service_gst_percentage !== undefined && svcsRes?.service_gst_percentage !== null) {
        setFallbackGstPct(Number(svcsRes.service_gst_percentage) || 0);
      }
    } catch (err) {
      console.error('Failed to load service details:', err);
      toast.error(err.response?.data?.message || 'Failed to load clinical services.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData(true);
  }, []);

  const getServiceGstPct = (svc) => {
    if (svc?.gst_rate !== null && svc?.gst_rate !== undefined && svc?.gst_rate !== '') {
      return Number(svc.gst_rate);
    }
    return Number(fallbackGstPct || 0);
  };

  const filteredServices = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return services.filter((svc) => {
      const catId = svc.category?.parent_id || svc.category?.parent?.id;
      const catName = svc.category?.parent?.name || '';
      const subName = svc.category?.name || '';
      const gstPct = getServiceGstPct(svc);

      if (categoryFilter !== 'all' && String(catId) !== String(categoryFilter)) {
        return false;
      }
      if (gstFilter !== 'all' && Number(gstPct) !== Number(gstFilter)) {
        return false;
      }
      if (statusFilter !== 'all' && svc.status !== statusFilter) {
        return false;
      }
      if (q) {
        const hay = `${svc.name || ''} ${catName} ${subName} ${svc.description || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [services, searchTerm, categoryFilter, gstFilter, statusFilter, fallbackGstPct]);

  const stats = useMemo(() => {
    const total = services.length;
    const active = services.filter((s) => s.status === 'active').length;
    const gst0 = services.filter((s) => getServiceGstPct(s) === 0).length;
    const gst5 = services.filter((s) => getServiceGstPct(s) === 5).length;
    const gst18 = services.filter((s) => getServiceGstPct(s) === 18).length;
    return { total, active, gst0, gst5, gst18 };
  }, [services, fallbackGstPct]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, categoryFilter, gstFilter, statusFilter, perPage]);

  const totalPages = Math.max(1, Math.ceil(filteredServices.length / perPage));
  const safePage = Math.min(currentPage, totalPages);

  const paginatedServices = useMemo(() => {
    const start = (safePage - 1) * perPage;
    return filteredServices.slice(start, start + perPage);
  }, [filteredServices, safePage, perPage]);

  const pageNumbers = useMemo(() => {
    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    const pages = [1];
    const start = Math.max(2, safePage - 1);
    const end = Math.min(totalPages - 1, safePage + 1);
    if (start > 2) pages.push('...');
    for (let p = start; p <= end; p++) pages.push(p);
    if (end < totalPages - 1) pages.push('...');
    pages.push(totalPages);
    return pages;
  }, [totalPages, safePage]);

  const handleSaveEdit = async (payload) => {
    if (!editingService) return;
    setSaving(true);
    try {
      const res = await adminServiceManagementService.updateService(editingService.id, payload);
      toast.success(res?.message || 'Service updated successfully.');
      setModalOpen(false);
      setEditingService(null);
      await loadData(false);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update service.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5 pb-12">
      {/* Header */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-purple-500 via-indigo-600 to-pink-500 text-white flex items-center justify-center shrink-0 shadow-sm">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900 font-display">
              Service Details Directory
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Complete overview of all clinical services, categories, slots, durations, GST slabs, and total pricing
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => loadData(true)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-indigo-600' : ''}`} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={() => navigate('/superadmin/services')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg shadow-xs transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create Service</span>
          </button>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs">
          <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Total Services</div>
          <div className="text-xl font-extrabold text-slate-900 mt-1 font-mono">{stats.total}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs">
          <div className="text-[11px] font-semibold text-emerald-600 uppercase tracking-wider">Active</div>
          <div className="text-xl font-extrabold text-emerald-700 mt-1 font-mono">{stats.active}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs">
          <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">0% GST Slab</div>
          <div className="text-xl font-extrabold text-slate-800 mt-1 font-mono">{stats.gst0}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs">
          <div className="text-[11px] font-semibold text-blue-600 uppercase tracking-wider">5% GST Slab</div>
          <div className="text-xl font-extrabold text-blue-700 mt-1 font-mono">{stats.gst5}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs">
          <div className="text-[11px] font-semibold text-indigo-600 uppercase tracking-wider">18% GST Slab</div>
          <div className="text-xl font-extrabold text-indigo-700 mt-1 font-mono">{stats.gst18}</div>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs flex flex-col md:flex-row items-stretch md:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search by service name, category, or sub-category..."
            className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
          />
        </div>

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
        >
          <option value="all">All Categories</option>
          {categories.map((cat) => (
            <option key={cat.id} value={cat.id}>
              {cat.name}
            </option>
          ))}
        </select>

        <select
          value={gstFilter}
          onChange={(e) => setGstFilter(e.target.value)}
          className="px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
        >
          <option value="all">All GST Rates</option>
          <option value="0">0% GST</option>
          <option value="5">5% GST</option>
          <option value="18">18% GST</option>
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
        >
          <option value="all">All Status</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        {loading ? (
          <div className="py-16 flex flex-col items-center justify-center text-slate-400">
            <Loader2 className="w-7 h-7 animate-spin text-indigo-600 mb-2" />
            <span className="text-xs font-medium">Loading service details...</span>
          </div>
        ) : filteredServices.length === 0 ? (
          <div className="py-16 text-center text-slate-400 text-xs">
            No clinical services found matching your filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs min-w-[960px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-3 text-center w-12">S.No.</th>
                  <th className="py-3 px-3">Service Name</th>
                  <th className="py-3 px-3">Category</th>
                  <th className="py-3 px-3">Sub-Category</th>
                  <th className="py-3 px-3 text-center">Slots</th>
                  <th className="py-3 px-3 text-center">Duration</th>
                  <th className="py-3 px-3 text-right">Price (Before GST)</th>
                  <th className="py-3 px-3 text-center">GST (%)</th>
                  <th className="py-3 px-3 text-right">GST Amount</th>
                  <th className="py-3 px-3 text-right">Total Price</th>
                  <th className="py-3 px-3 text-center">Status</th>
                  <th className="py-3 px-3 text-center w-16">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginatedServices.map((svc, idx) => {
                  const rowNumber = (safePage - 1) * perPage + idx + 1;
                  const basePrice = Number(svc.price || 0);
                  const gstPct = getServiceGstPct(svc);
                  const gstAmt = Number(((basePrice * gstPct) / 100).toFixed(2));
                  const totalPrice = Number((basePrice + gstAmt).toFixed(2));
                  const catName = svc.category?.parent?.name || '—';
                  const subName = svc.category?.name || '—';

                  return (
                    <tr key={svc.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-3 text-center font-mono font-bold text-slate-500">
                        {rowNumber}
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-bold text-slate-900">{svc.name}</div>
                        {svc.description && (
                          <div className="text-[11px] text-slate-400 line-clamp-1">{svc.description}</div>
                        )}
                        {Array.isArray(svc.machines) && svc.machines.length > 0 && (
                          <div className="mt-1 flex flex-wrap gap-1">
                            {svc.machines.map((m) => (
                              <span
                                key={m.id}
                                className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200"
                              >
                                {m.name}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                          <Layers className="w-3 h-3" />
                          {catName}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
                          {subName}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-center font-mono font-bold text-slate-700">
                        {svc.slots || 1}
                      </td>
                      <td className="py-3 px-3 text-center whitespace-nowrap">
                        {svc.duration_minutes ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold bg-slate-100 text-slate-700">
                            <Clock className="w-3 h-3 text-slate-500" />
                            {svc.duration_minutes} mins
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-semibold text-slate-700 whitespace-nowrap">
                        ₹{basePrice.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-3 px-3 text-center whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                            gstPct === 18
                              ? 'bg-purple-50 text-purple-700 border-purple-200'
                              : gstPct === 5
                                ? 'bg-blue-50 text-blue-700 border-blue-200'
                                : 'bg-slate-100 text-slate-700 border-slate-200'
                          }`}
                        >
                          <Percent className="w-2.5 h-2.5" />
                          {gstPct}%
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-semibold text-indigo-700 whitespace-nowrap">
                        ₹{gstAmt.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-extrabold text-emerald-700 whitespace-nowrap">
                        <span className="inline-flex items-center justify-end gap-0.5">
                          <IndianRupee className="w-3 h-3" />
                          {totalPrice.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-center whitespace-nowrap">
                        {svc.status === 'active' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            <CheckCircle2 className="w-3 h-3" />
                            Active
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-500 border border-slate-200">
                            <XCircle className="w-3 h-3" />
                            Inactive
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-center">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingService(svc);
                            setModalOpen(true);
                          }}
                          className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors cursor-pointer"
                          title="Edit Service"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Footer */}
        {!loading && filteredServices.length > 0 && (
          <div className="px-4 py-3 bg-slate-50/70 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-3 text-slate-600">
              <span>
                Showing{' '}
                <strong className="text-slate-900">
                  {(safePage - 1) * perPage + 1}
                </strong>{' '}
                to{' '}
                <strong className="text-slate-900">
                  {Math.min(safePage * perPage, filteredServices.length)}
                </strong>{' '}
                of <strong className="text-slate-900">{filteredServices.length}</strong> services
              </span>

              <div className="flex items-center gap-1.5">
                <span className="text-slate-500">Rows:</span>
                <select
                  value={perPage}
                  onChange={(e) => setPerPage(Number(e.target.value))}
                  className="px-2 py-1 bg-white border border-slate-300 rounded-md text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 cursor-pointer"
                >
                  <option value={10}>10</option>
                  <option value={15}>15</option>
                  <option value={25}>25</option>
                  <option value={50}>50</option>
                </select>
              </div>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={safePage <= 1}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 font-semibold hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Prev</span>
              </button>

              {pageNumbers.map((page, i) =>
                page === '...' ? (
                  <span key={`ellipsis-${i}`} className="px-2 text-slate-400">
                    ...
                  </span>
                ) : (
                  <button
                    key={page}
                    type="button"
                    onClick={() => setCurrentPage(page)}
                    className={`min-w-[32px] h-8 px-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                      page === safePage
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {page}
                  </button>
                )
              )}

              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={safePage >= totalPages}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 font-semibold hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                <span>Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Edit Service Modal */}
      <ServiceModal
        isOpen={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingService(null);
        }}
        onSubmit={handleSaveEdit}
        categories={categories}
        subCategories={subCategories}
        service={editingService}
        loading={saving}
      />
    </div>
  );
}
