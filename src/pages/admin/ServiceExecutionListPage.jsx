import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ClipboardCheck,
  Search,
  RefreshCw,
  User,
  Phone,
  Mail,
  Calendar,
  Clock,
  CheckCircle2,
  AlertCircle,
  PlayCircle,
  XCircle,
  Users,
  ArrowRight,
  ArrowLeft,
  Eye,
  Sparkles,
  Package,
  Building2,
} from 'lucide-react';
import serviceExecutionService from '../../services/serviceExecutionService';
import { useAdminAuth } from '../../features/auth/AdminAuthContext';
import { useToast } from '../../context/ToastContext';
import { TableLoadingRows, TableFetchOverlay } from '../../components/TableLoader';

const formatTime12h = (timeStr) => {
  const t = String(timeStr || '').trim();
  const m = t.match(/^(\d{1,2}):(\d{2})/);
  if (!m) return t || '-';
  let h = parseInt(m[1], 10);
  const min = m[2];
  const ampm = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${String(h).padStart(2, '0')}:${min} ${ampm}`;
};

const formatCurrency = (val) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(Number(val || 0));

export default function ServiceExecutionListPage({ role = 'admin' }) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const toast = useToast();
  const { hasPermission } = useAdminAuth();
  const isSuperAdmin = role === 'superadmin';
  const baseRoute = isSuperAdmin ? '/superadmin/service-execution' : '/admin/service-execution';
  const canExecute = !isSuperAdmin && hasPermission('service_execution.execute');

  const initialCustomerId = searchParams.get('customer_id') || '';
  const initialClinicId = isSuperAdmin ? searchParams.get('clinic_id') || '' : '';

  const [clinics, setClinics] = useState([]);
  const [selectedClinicId, setSelectedClinicId] = useState(initialClinicId);
  const [customers, setCustomers] = useState([]);
  const [isLoadingCustomers, setIsLoadingCustomers] = useState(true);
  const [patientSearch, setPatientSearch] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState(initialCustomerId);

  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [services, setServices] = useState([]);
  const [summary, setSummary] = useState({
    total_services: 0,
    pending_count: 0,
    in_progress_count: 0,
    completed_count: 0,
    cancelled_count: 0,
    unscheduled_count: 0,
  });
  const [isLoadingServices, setIsLoadingServices] = useState(false);
  const [preparingId, setPreparingId] = useState(null);

  const [serviceSearch, setServiceSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [perPage, setPerPage] = useState(10);

  const fetchCustomers = useCallback(async () => {
    setIsLoadingCustomers(true);
    try {
      const params = {};
      if (isSuperAdmin && selectedClinicId) {
        params.clinic_id = selectedClinicId;
      }
      const res = await serviceExecutionService.getCustomers(params, role);
      setCustomers(Array.isArray(res?.data) ? res.data : []);
      if (isSuperAdmin && Array.isArray(res?.clinics)) {
        setClinics(res.clinics);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load patients list.');
    } finally {
      setIsLoadingCustomers(false);
    }
  }, [isSuperAdmin, role, selectedClinicId, toast]);

  useEffect(() => {
    fetchCustomers();
  }, [fetchCustomers]);

  const fetchPatientServices = useCallback(
    async (customerId) => {
      if (!customerId) {
        setSelectedCustomer(null);
        setServices([]);
        setSummary({
          total_services: 0,
          pending_count: 0,
          in_progress_count: 0,
          completed_count: 0,
          cancelled_count: 0,
          unscheduled_count: 0,
        });
        return;
      }
      setIsLoadingServices(true);
      try {
        const params = {};
        if (isSuperAdmin && selectedClinicId) {
          params.clinic_id = selectedClinicId;
        }
        const res = await serviceExecutionService.getPatientServices(customerId, params, role);
        setSelectedCustomer(res?.customer || null);
        setServices(Array.isArray(res?.services) ? res.services : []);
        setSummary(
          res?.summary || {
            total_services: 0,
            pending_count: 0,
            in_progress_count: 0,
            completed_count: 0,
            cancelled_count: 0,
            unscheduled_count: 0,
          }
        );
      } catch (err) {
        toast.error(err.response?.data?.message || 'Failed to load services for selected patient.');
      } finally {
        setIsLoadingServices(false);
      }
    },
    [isSuperAdmin, role, selectedClinicId, toast]
  );

  useEffect(() => {
    if (selectedCustomerId) {
      fetchPatientServices(selectedCustomerId);
    } else {
      setSelectedCustomer(null);
      setServices([]);
    }
  }, [selectedCustomerId, fetchPatientServices]);

  const syncUrlParams = (custId, clinicIdVal) => {
    const next = {};
    if (isSuperAdmin && clinicIdVal) next.clinic_id = String(clinicIdVal);
    if (custId) next.customer_id = String(custId);
    setSearchParams(next);
  };

  const handleSelectClinic = (clinicIdVal) => {
    const cleanClinic = clinicIdVal ? String(clinicIdVal) : '';
    setSelectedClinicId(cleanClinic);
    setSelectedCustomerId('');
    setSelectedCustomer(null);
    setServices([]);
    setPatientSearch('');
    syncUrlParams('', cleanClinic);
  };

  const handleSelectCustomer = (custId) => {
    const cleanId = custId ? String(custId) : '';
    setSelectedCustomerId(cleanId);
    syncUrlParams(cleanId, selectedClinicId);
  };

  const filteredCustomers = useMemo(() => {
    const q = patientSearch.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter((c) => {
      const hay = [c.name, c.mobile, c.email].filter(Boolean).join(' ').toLowerCase();
      return hay.includes(q);
    });
  }, [customers, patientSearch]);

  const filteredServices = useMemo(() => {
    const q = serviceSearch.trim().toLowerCase();
    return services.filter((row) => {
      if (statusFilter !== 'all' && row.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      const hay = [
        row.appointment_number,
        row.service_name,
        row.treatment_details,
        row.category_name,
        row.sub_category_name,
        row.staff?.name,
        row.executed_by?.name,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [services, statusFilter, serviceSearch]);

  useEffect(() => {
    setCurrentPage(1);
  }, [selectedCustomerId, statusFilter, serviceSearch, perPage]);

  const totalPages = Math.max(1, Math.ceil(filteredServices.length / perPage));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const paginatedServices = useMemo(() => {
    const start = (safeCurrentPage - 1) * perPage;
    return filteredServices.slice(start, start + perPage);
  }, [filteredServices, safeCurrentPage, perPage]);

  const buildSessionQuery = () => {
    const qs = new URLSearchParams();
    if (selectedCustomerId) qs.set('customer_id', selectedCustomerId);
    if (isSuperAdmin && selectedClinicId) qs.set('clinic_id', selectedClinicId);
    const str = qs.toString();
    return str ? `?${str}` : '';
  };

  const handleExecuteRow = async (row) => {
    const custQuery = buildSessionQuery();
    if (isSuperAdmin) {
      if (row.session_id && row.latest_execution?.id) {
        navigate(`${baseRoute}/session/${row.session_id}/execution/${row.latest_execution.id}${custQuery}`);
      } else if (row.session_id) {
        navigate(`${baseRoute}/details${selectedClinicId ? `?clinic_id=${selectedClinicId}` : ''}`);
      } else {
        toast.info('No executions recorded for this service yet. Create executions from the Clinic Admin panel.');
      }
      return;
    }

    if (row.session_id) {
      const openExecId =
        row.latest_execution?.id &&
        row.latest_execution.status !== 'completed' &&
        row.latest_execution.status !== 'cancelled'
          ? row.latest_execution.id
          : 'new';
      navigate(`${baseRoute}/session/${row.session_id}/execution/${openExecId}${custQuery}`);
      return;
    }

    if (row.master_appointment_service_id) {
      if (!canExecute) {
        toast.error('You do not have permission to start service execution.');
        return;
      }
      setPreparingId(row.master_appointment_service_id);
      try {
        const res = await serviceExecutionService.prepareSession({
          master_appointment_service_id: row.master_appointment_service_id,
        });
        if (res?.session_id) {
          navigate(`${baseRoute}/session/${res.session_id}/execution/new${custQuery}`);
        } else {
          toast.error('Could not prepare execution session.');
        }
      } catch (err) {
        toast.error(err.response?.data?.message || 'Failed to prepare service execution.');
      } finally {
        setPreparingId(null);
      }
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-6 py-4 space-y-6">
      {/* Header */}
      <div className="bg-white rounded-3xl p-5 sm:p-6 border border-slate-200/80 shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-emerald-500 via-teal-500 to-cyan-500 text-white flex items-center justify-center shadow-md shadow-emerald-500/20 shrink-0">
            <ClipboardCheck className="w-6 h-6" />
          </div>
          <div>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold uppercase tracking-wider">
              {isSuperAdmin ? 'Clinic Execution Oversight (Read-Only)' : 'Clinical Execution Workspace'}
            </span>
            <h1 className="text-xl sm:text-2xl font-bold font-display text-slate-900 tracking-tight mt-1">
              Service Execution
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              {isSuperAdmin
                ? 'Select a clinic and patient/client to view all attached services and recorded executions (read-only).'
                : 'Select a patient/client to view all attached services and execute each service individually with Staff Commission, Rating, Feedback & Digital Signature.'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            fetchCustomers();
            if (selectedCustomerId) fetchPatientServices(selectedCustomerId);
          }}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl transition-colors cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoadingCustomers || isLoadingServices ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Patient Selection Card */}
      <div className="bg-white rounded-3xl p-5 sm:p-6 border border-slate-200/80 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 border border-blue-200 flex items-center justify-center">
              <User className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                {isSuperAdmin ? '1. Select Clinic & Client / Patient' : '1. Select Client / Patient'}
              </h2>
              <p className="text-[11px] text-slate-500">
                {isSuperAdmin
                  ? 'Filter by clinic branch, search by name, phone, or email, and select a patient to inspect service executions.'
                  : 'Search by name, phone, or email and select a patient to load all their services.'}
              </p>
            </div>
          </div>
          <span className="text-[11px] font-semibold text-slate-500 bg-slate-100 px-2.5 py-1 rounded-full">
            {customers.length} Patients Available
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-end">
          {isSuperAdmin && (
            <div className="lg:col-span-4">
              <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1.5">
                Select Clinic / Branch
              </label>
              <select
                value={selectedClinicId}
                onChange={(e) => handleSelectClinic(e.target.value)}
                className="w-full px-3.5 py-2.5 text-xs font-semibold bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 cursor-pointer"
              >
                <option value="">All Clinics ({clinics.length})</option>
                {clinics.map((cl) => (
                  <option key={cl.id} value={cl.id}>
                    {cl.name} {cl.clinic_code ? `(${cl.clinic_code})` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className={`${isSuperAdmin ? 'lg:col-span-4' : 'lg:col-span-5'} relative`}>
            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1.5">
              Quick Filter Patient
            </label>
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 bottom-2.5 pointer-events-none" />
            <input
              type="text"
              value={patientSearch}
              onChange={(e) => setPatientSearch(e.target.value)}
              placeholder="Search patient name, mobile, email..."
              className="w-full pl-10 pr-4 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 text-slate-800"
            />
          </div>

          <div className={isSuperAdmin ? 'lg:col-span-4' : 'lg:col-span-7'}>
            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1.5">
              Select Client / Patient *
            </label>
            <select
              value={selectedCustomerId}
              onChange={(e) => handleSelectCustomer(e.target.value)}
              disabled={isLoadingCustomers}
              className="w-full px-3.5 py-2.5 text-xs font-semibold bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 cursor-pointer"
            >
              <option value="">-- Select a Client / Patient ({filteredCustomers.length}) --</option>
              {filteredCustomers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.mobile ? `• ${c.mobile}` : ''} — {c.total_sessions_count || 0} service(s) ({c.pending_sessions_count || 0} pending)
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Selected Patient Quick Pills (when no patient chosen yet, show quick recent picks) */}
        {!selectedCustomerId && filteredCustomers.length > 0 && (
          <div className="pt-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
              Quick Select Patients
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-64 overflow-y-auto pr-1">
              {filteredCustomers.slice(0, 18).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => handleSelectCustomer(c.id)}
                  className="p-3 rounded-2xl border border-slate-200 bg-slate-50/70 hover:bg-emerald-50/50 hover:border-emerald-300 transition-all text-left flex items-center justify-between gap-2 cursor-pointer group"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 truncate group-hover:text-emerald-700">
                      {c.name}
                    </p>
                    <p className="text-[11px] text-slate-500 font-mono truncate">
                      {c.mobile || c.email || 'No contact'}
                    </p>
                  </div>
                  <div className="flex flex-col items-end shrink-0 gap-1">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white border border-slate-200 text-slate-700">
                      {c.total_sessions_count || 0} svcs
                    </span>
                    {Number(c.pending_sessions_count || 0) > 0 && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                        {c.pending_sessions_count} pending
                      </span>
                    )}
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Selected Patient Summary Banner */}
        {selectedCustomer && (
          <div className="p-4 rounded-2xl bg-gradient-to-r from-slate-50 via-emerald-50/40 to-teal-50/50 border border-emerald-200/80 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-start sm:items-center gap-3.5">
              <div className="w-11 h-11 rounded-2xl bg-emerald-600 text-white font-bold text-sm flex items-center justify-center shrink-0 shadow-xs">
                {String(selectedCustomer.name || 'PT').slice(0, 2).toUpperCase()}
              </div>
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm sm:text-base font-bold text-slate-900">{selectedCustomer.name}</h3>
                  {selectedCustomer.gender && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white border border-slate-200 text-slate-600 capitalize">
                      {selectedCustomer.gender}
                      {selectedCustomer.age ? `, ${selectedCustomer.age} yrs` : ''}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
                  {selectedCustomer.mobile && (
                    <span className="inline-flex items-center gap-1 font-mono">
                      <Phone className="w-3.5 h-3.5 text-slate-400" />
                      {selectedCustomer.mobile}
                    </span>
                  )}
                  {selectedCustomer.email && (
                    <span className="inline-flex items-center gap-1">
                      <Mail className="w-3.5 h-3.5 text-slate-400" />
                      {selectedCustomer.email}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-800">
                Total: {summary.total_services}
              </span>
              <span className="px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-xs font-bold text-amber-800">
                Pending: {summary.pending_count + summary.in_progress_count}
              </span>
              <span className="px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-800">
                Completed: {summary.completed_count}
              </span>
              {summary.unscheduled_count > 0 && (
                <span className="px-3 py-1.5 rounded-xl bg-indigo-50 border border-indigo-200 text-xs font-bold text-indigo-800">
                  Unscheduled Bal: {summary.unscheduled_count}
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Patient Services Table */}
      {selectedCustomerId && (
        <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
          <div className="p-5 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 border border-indigo-200 flex items-center justify-center">
                <Sparkles className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  2. Services Attached to {selectedCustomer?.name || 'Patient'}
                </h2>
                <p className="text-[11px] text-slate-500">
                  {isSuperAdmin
                    ? 'Click "View Executions" on any scheduled service to inspect its recorded executions.'
                    : 'Click "Execute Service" on any row to open its separate execution page.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={serviceSearch}
                  onChange={(e) => setServiceSearch(e.target.value)}
                  placeholder="Search service or package..."
                  className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:border-emerald-500"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-xl">
                {[
                  { id: 'all', label: 'All' },
                  { id: 'pending', label: 'Pending' },
                  { id: 'in_progress', label: 'In Progress' },
                  { id: 'completed', label: 'Completed' },
                  { id: 'not_scheduled', label: 'Unscheduled' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                      statusFilter === tab.id
                        ? 'bg-white text-emerald-700 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="relative overflow-x-auto">
            <TableFetchOverlay isLoading={isLoadingServices && filteredServices.length > 0} message="Loading patient services..." accent="emerald" />
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50/80 text-slate-500 border-b border-slate-200/80 uppercase font-semibold text-[10px] tracking-wider">
                  <th className="py-3 px-3 text-center w-12">S.No.</th>
                  <th className="py-3 px-3">Package &amp; Schedule</th>
                  <th className="py-3 px-3">Category</th>
                  <th className="py-3 px-3">Sub-Category</th>
                  <th className="py-3 px-3">Service</th>
                  <th className="py-3 px-3 text-right">Fee</th>
                  <th className="py-3 px-3">Quantity &amp; Slots</th>
                  <th className="py-3 px-3">Execution Staff Commission</th>
                  <th className="py-3 px-3 text-center">Status</th>
                  <th className="py-3 px-3 text-center">Execution</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {isLoadingServices && filteredServices.length === 0 ? (
                  <TableLoadingRows colSpan={10} message="Loading patient services..." rows={4} accent="emerald" />
                ) : filteredServices.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-12 text-center text-slate-400">
                      <Package className="w-8 h-8 mx-auto text-slate-300 mb-2" />
                      <p className="font-semibold text-slate-600">No services found for this patient</p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Book a package or counselling for this patient first, or switch status filter.
                      </p>
                    </td>
                  </tr>
                ) : (
                  paginatedServices.map((row, idx) => {
                    const serialNo = (safeCurrentPage - 1) * perPage + idx + 1;
                    const st = row.status;
                    const execStaff = Array.isArray(row.staff_commissions) ? row.staff_commissions : [];
                    const isPreparing =
                      row.master_appointment_service_id &&
                      Number(preparingId) === Number(row.master_appointment_service_id);
                    const prog = row.package_progress;

                    return (
                      <tr key={row.row_key} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3.5 px-3 text-center text-slate-400 font-mono text-[11px]">
                          {serialNo}
                        </td>

                        <td className="py-3.5 px-3 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono font-bold text-indigo-700">
                              {row.appointment_number}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase border ${
                                row.booking_type === 'counselling'
                                  ? 'bg-cyan-50 text-cyan-700 border-cyan-200'
                                  : 'bg-blue-50 text-blue-700 border-blue-200'
                              }`}
                            >
                              {row.booking_type === 'counselling' ? 'Counselling' : 'Package'}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-600 flex items-center gap-2 mt-1">
                            <span className="inline-flex items-center gap-1">
                              <Calendar className="w-3 h-3 text-slate-400" />
                              {row.session_date || row.appointment_date || '-'}
                            </span>
                            {row.session_time && (
                              <span className="inline-flex items-center gap-1 font-mono text-slate-500">
                                <Clock className="w-3 h-3 text-slate-400" />
                                {formatTime12h(row.session_time)}
                              </span>
                            )}
                          </div>
                          {row.clinic?.name && (
                            <div className="text-[10px] text-slate-400 flex items-center gap-1 mt-0.5">
                              <Building2 className="w-3 h-3" />
                              <span>{row.clinic.name}</span>
                            </div>
                          )}
                        </td>

                        <td className="py-3.5 px-3 whitespace-nowrap">
                          {row.category_name ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700 border border-slate-200 text-[11px] font-semibold">
                              {row.category_name}
                            </span>
                          ) : (
                            <span className="text-slate-400 text-[11px]">-</span>
                          )}
                        </td>

                        <td className="py-3.5 px-3 whitespace-nowrap">
                          {row.sub_category_name ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 text-[11px] font-semibold">
                              {row.sub_category_name}
                            </span>
                          ) : (
                            <span className="text-slate-400 text-[11px]">-</span>
                          )}
                        </td>

                        <td className="py-3.5 px-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {row.session_number && (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-mono text-[10px] font-bold">
                                S{row.session_number}
                              </span>
                            )}
                            <span className="font-bold text-slate-900">{row.service_name}</span>
                          </div>
                          <div className="mt-1">
                            <span className="inline-block px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 font-mono text-[10px] font-bold">
                              {row.executions_count || 0} Execution{(row.executions_count || 0) === 1 ? '' : 's'}
                            </span>
                          </div>
                        </td>

                        <td className="py-3.5 px-3 text-right whitespace-nowrap font-mono font-bold text-slate-800">
                          {row.consultation_fee > 0 ? formatCurrency(row.consultation_fee) : '-'}
                        </td>

                        <td className="py-3.5 px-3 whitespace-nowrap">
                          {prog ? (
                            <div className="space-y-1 text-[10px] font-mono">
                              <div className="flex items-center gap-1.5">
                                <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 font-bold">
                                  Qty: {prog.used_qty}/{prog.total_qty}
                                </span>
                                <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold">
                                  Bal: {prog.balance_qty}
                                </span>
                              </div>
                              <div className="text-slate-500">
                                Slots: <strong className="text-slate-700">{prog.used_slots_pool}/{prog.total_slots_pool}</strong>
                                <span className="ml-1 text-slate-400">({prog.slots_per_unit}/svc)</span>
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-400 text-[11px]">-</span>
                          )}
                        </td>

                        <td className="py-3.5 px-3">
                          {execStaff.length > 0 ? (
                            <div className="space-y-1">
                              {execStaff.map((sc) => (
                                <div
                                  key={sc.id}
                                  className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-indigo-50 text-indigo-800 border border-indigo-200 text-[10px] font-semibold mr-1"
                                >
                                  <Users className="w-3 h-3 text-indigo-500" />
                                  <span>{sc.staff_name || `Staff #${sc.staff_id}`}</span>
                                  <span className="font-mono text-emerald-700 font-bold">
                                    {formatCurrency(sc.commission_amount)}
                                  </span>
                                </div>
                              ))}
                            </div>
                          ) : row.executed_by?.name || row.staff?.name ? (
                            <div className="text-[11px] font-medium text-slate-700">
                              <span className="text-slate-400">Assigned:</span>{' '}
                              {row.executed_by?.name || row.staff?.name}
                              {row.execution_commission > 0 && (
                                <span className="block text-[10px] text-indigo-600 font-mono mt-0.5">
                                  Exec Pool: {formatCurrency(row.execution_commission)}/qty
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-400 italic text-[11px]">No execution staff yet</span>
                          )}
                        </td>

                        <td className="py-3.5 px-3 text-center whitespace-nowrap">
                          {st === 'completed' ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Completed</span>
                            </span>
                          ) : st === 'cancelled' ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                              <XCircle className="w-3 h-3" />
                              <span>Cancelled</span>
                            </span>
                          ) : st === 'in_progress' ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                              <PlayCircle className="w-3 h-3" />
                              <span>In Progress</span>
                            </span>
                          ) : st === 'not_scheduled' ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                              <Clock className="w-3 h-3" />
                              <span>Unscheduled</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                              <AlertCircle className="w-3 h-3" />
                              <span>Pending</span>
                            </span>
                          )}
                        </td>

                        <td className="py-3.5 px-4 text-center whitespace-nowrap">
                          {isSuperAdmin ? (
                            row.session_id ? (
                              <button
                                type="button"
                                onClick={() => handleExecuteRow(row)}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-[11px] font-bold transition-all cursor-pointer shadow-2xs bg-indigo-600 hover:bg-indigo-700 text-white"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>View Executions</span>
                                <ArrowRight className="w-3.5 h-3.5" />
                              </button>
                            ) : (
                              <span className="inline-flex items-center px-3 py-1.5 rounded-xl text-[11px] font-semibold bg-slate-100 text-slate-500 border border-slate-200">
                                No Executions
                              </span>
                            )
                          ) : (
                            (row.session_id || canExecute) && (
                              <button
                                type="button"
                                disabled={Boolean(preparingId)}
                                onClick={() => handleExecuteRow(row)}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-[11px] font-bold transition-all cursor-pointer shadow-2xs bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white disabled:opacity-60"
                              >
                                <PlayCircle className="w-3.5 h-3.5" />
                                <span>{isPreparing ? 'Opening...' : 'Execute Service'}</span>
                                <ArrowRight className="w-3.5 h-3.5" />
                              </button>
                            )
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {filteredServices.length > 0 && (
            <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-3 text-slate-500">
                <span>
                  Showing{' '}
                  <strong className="text-slate-800">{(safeCurrentPage - 1) * perPage + 1}</strong> to{' '}
                  <strong className="text-slate-800">
                    {Math.min(safeCurrentPage * perPage, filteredServices.length)}
                  </strong>{' '}
                  of <strong className="text-slate-800">{filteredServices.length}</strong> services
                </span>
                <label className="inline-flex items-center gap-1.5 text-[11px]">
                  <span>Per page:</span>
                  <select
                    value={perPage}
                    onChange={(e) => setPerPage(Number(e.target.value))}
                    className="px-2 py-1 rounded-lg border border-slate-200 bg-white text-slate-800 font-semibold focus:outline-hidden cursor-pointer"
                  >
                    {[10, 20, 50, 100].map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safeCurrentPage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-semibold disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Prev</span>
                </button>
                <span className="px-2.5 py-1 font-mono font-bold text-slate-700 text-[11px]">
                  Page {safeCurrentPage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safeCurrentPage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-semibold disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                >
                  <span>Next</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
