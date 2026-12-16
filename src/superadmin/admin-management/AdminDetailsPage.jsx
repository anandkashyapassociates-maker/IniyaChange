import React, { useState, useEffect, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Users,
  UserPlus,
  Search,
  Filter,
  RefreshCw,
  ChevronRight,
  ChevronLeft,
  Calendar,
  Phone,
  Mail,
  AlertCircle,
  Clock,
  Pencil,
  Eye,
  Building2,
  Lock,
  MapPin,
  Compass,
} from 'lucide-react';
import AdminStatusBadge from './AdminStatusBadge';
import AdminAvatar from '../../components/AdminAvatar';
import adminManagementService from '../services/adminManagementService';
import clinicManagementService from '../services/clinicManagementService';
import TableLoader, { TableFetchOverlay } from '../../components/TableLoader';
import { useToast } from '../../context/ToastContext';
import { useAdminAuth } from '../../features/auth/AdminAuthContext';

export default function AdminDetailsPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const { setSession } = useAdminAuth();

  const [admins, setAdmins] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [loggingInAdminId, setLoggingInAdminId] = useState(null);

  // Filters & search state
  const [searchInput, setSearchInput] = useState('');
  const [activeSearch, setActiveSearch] = useState('');
  const [clinicFilter, setClinicFilter] = useState('all');
  const [clinicsList, setClinicsList] = useState([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(10);

  // Load clinic options for filtering
  useEffect(() => {
    let isMounted = true;
    clinicManagementService
      .getClinicOptions()
      .then((res) => {
        if (!isMounted) return;
        const list = res?.clinics || (Array.isArray(res) ? res : []);
        setClinicsList(list);
      })
      .catch((err) => {
        console.error('Failed to load clinics for filter:', err);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  const handleLoginAsAdmin = async (adm) => {
    if (adm.status === 'blocked') {
      toast.error(`Cannot login as '${adm.name}': Account is blocked.`);
      return;
    }
    if (!adm.is_active || adm.status === 'inactive') {
      toast.error(`Cannot login as '${adm.name}': Account is inactive.`);
      return;
    }

    // Pre-open tab synchronously on user action to prevent browser popup blockers
    const newTab = window.open('about:blank', '_blank');

    setLoggingInAdminId(adm.id);
    try {
      const res = await adminManagementService.impersonateAdmin(adm.id);

      // Store in localStorage for Admin role strictly
      localStorage.setItem('admin_token', res.token);
      localStorage.setItem('admin_user', JSON.stringify(res.user));
      localStorage.setItem('clinic_active_role', 'admin');
      localStorage.removeItem('staff_token');
      localStorage.removeItem('staff_user');
      localStorage.setItem(
        'admin_impersonated_by_superadmin',
        JSON.stringify(res.impersonated_by || { active: true, admin_id: adm.id })
      );

      // Directly set sessionStorage on newTab if accessible
      try {
        if (newTab && newTab.sessionStorage) {
          newTab.sessionStorage.setItem('clinic_tab_token', res.token);
          newTab.sessionStorage.setItem('clinic_tab_user', JSON.stringify(res.user));
          newTab.sessionStorage.setItem('clinic_tab_role', 'admin');
        }
      } catch (e) {
        // Safe ignore
      }

      if (setSession) {
        setSession(res.token, res.user);
      }

      toast.success(`Logged in as Admin '${adm.name}'! Admin Panel opened in next tab.`);

      if (newTab) {
        newTab.location.href = '/admin/dashboard';
      } else {
        window.open('/admin/dashboard', '_blank');
      }
    } catch (err) {
      if (newTab) {
        newTab.close();
      }
      toast.error(err.response?.data?.message || `Failed to log in as ${adm.name}.`);
    } finally {
      setLoggingInAdminId(null);
    }
  };

  const fetchAdmins = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    try {
      const res = await adminManagementService.getAdmins({
        search: activeSearch,
        clinic_id: clinicFilter !== 'all' ? clinicFilter : undefined,
        status: statusFilter,
        page,
        per_page: perPage,
        sort_by: 'created_at',
        sort_direction: 'desc',
      });

      setAdmins(res.data || []);
      setPagination({
        current_page: res.current_page || 1,
        last_page: res.last_page || 1,
        total: res.total || 0,
        from: res.from || 0,
        to: res.to || 0,
        per_page: res.per_page || perPage,
      });
    } catch (err) {
      console.error('Error fetching admins:', err);
      setError('Unable to load administrator records. Please check server connectivity.');
      toast.error('Failed to load administrator accounts.');
    } finally {
      setIsLoading(false);
    }
  }, [activeSearch, clinicFilter, statusFilter, page, perPage, toast]);

  useEffect(() => {
    fetchAdmins();
  }, [fetchAdmins]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setPage(1);
    setActiveSearch(searchInput.trim());
  };

  const handleClinicFilterChange = (e) => {
    setPage(1);
    setClinicFilter(e.target.value);
  };

  const handleStatusFilterChange = (newStatus) => {
    setPage(1);
    setStatusFilter(newStatus);
  };

  const handleResetFilters = () => {
    setSearchInput('');
    setActiveSearch('');
    setClinicFilter('all');
    setStatusFilter('all');
    setPage(1);
  };

  const selectedClinicObj = clinicsList.find((c) => String(c.id) === String(clinicFilter));

  return (
    <div className="space-y-6">
      {/* Breadcrumb Navigation */}
      <nav className="flex items-center gap-2 text-xs text-slate-500 font-medium">
        <Link to="/superadmin/dashboard" className="hover:text-slate-900 transition-colors">
          Superadmin
        </Link>
        <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
        <span className="text-slate-600">Admin Management</span>
        <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
        <span className="text-blue-600 font-semibold">Admin Details</span>
      </nav>

      {/* Header Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-rose-500 via-red-600 to-pink-600 text-white flex items-center justify-center shrink-0 icon-3d shadow-md shadow-rose-500/20">
              <Users className="w-6 h-6 drop-shadow-sm" />
            </div>
            <h1 className="text-lg sm:text-xl font-bold font-display text-slate-900 tracking-tight">
              Admin Details
            </h1>
            {pagination && (
              <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                {pagination.total} {pagination.total === 1 ? 'Admin' : 'Admins'}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Directory of administrative personnel provisioned with assigned clinic branch oversight.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start md:self-auto">
          <button
            type="button"
            onClick={fetchAdmins}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-xs font-semibold shadow-xs transition-all cursor-pointer disabled:opacity-50"
            title="Refresh Table"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>

          <Link
            to="/superadmin/admin-management/create"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold shadow-md shadow-slate-900/20 transition-all cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            <span>Create New Admin</span>
          </Link>
        </div>
      </div>

      {/* Filter and Search Bar Card - Clean 2-Row Layout */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-xs space-y-3.5">
        {/* ROW 1: Search Form + Clinic Dropdown Filter (Top Row) */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
          {/* Search Input Form */}
          <form onSubmit={handleSearchSubmit} className="relative sm:col-span-7 lg:col-span-8 min-w-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by name, email, or mobile..."
              className="w-full pl-10 pr-20 py-2.5 text-xs bg-slate-50 text-slate-900 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 transition-all font-medium shadow-2xs"
            />
            <button
              type="submit"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 px-3 py-1.5 text-xs font-bold bg-slate-900 text-white rounded-lg hover:bg-slate-800 cursor-pointer transition-colors shadow-2xs"
            >
              Search
            </button>
          </form>

          {/* Clinic Filter Dropdown */}
          <div className="relative sm:col-span-5 lg:col-span-4 min-w-0">
            <Building2 className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <select
              value={clinicFilter}
              onChange={handleClinicFilterChange}
              className="w-full pl-10 pr-8 py-2.5 text-xs bg-slate-50 text-slate-800 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 transition-all cursor-pointer font-medium shadow-2xs"
            >
              <option value="all">All Clinics (Branches)</option>
              {clinicsList.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.clinic_code})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* ROW 2: Status Filter Tabs & Active Filters (Bottom Row) */}
        <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider shrink-0">
              Status:
            </span>
            <div className="inline-flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200/60 shadow-2xs">
              <button
                type="button"
                onClick={() => handleStatusFilterChange('all')}
                className={`px-3.5 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                  statusFilter === 'all'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                All
              </button>
              <button
                type="button"
                onClick={() => handleStatusFilterChange('active')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                  statusFilter === 'active' || statusFilter === 'true'
                    ? 'bg-white text-emerald-700 shadow-xs'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                <span>Active</span>
              </button>
              <button
                type="button"
                onClick={() => handleStatusFilterChange('inactive')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                  statusFilter === 'inactive' || statusFilter === 'false'
                    ? 'bg-white text-amber-700 shadow-xs'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                <span>Inactive</span>
              </button>
              <button
                type="button"
                onClick={() => handleStatusFilterChange('blocked')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                  statusFilter === 'blocked'
                    ? 'bg-white text-rose-700 shadow-xs'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                <span>Blocked</span>
              </button>
            </div>
          </div>

          {/* Active Filter Badges & Reset Button */}
          {(activeSearch || clinicFilter !== 'all' || statusFilter !== 'all') && (
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="font-semibold text-slate-600 text-[11px]">Filtered by:</span>
              {activeSearch && (
                <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200 text-[11px] font-medium">
                  "{activeSearch}"
                </span>
              )}
              {clinicFilter !== 'all' && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200 text-[11px] font-medium">
                  <Building2 className="w-3 h-3" />
                  {selectedClinicObj ? `${selectedClinicObj.name} (${selectedClinicObj.clinic_code})` : `Clinic #${clinicFilter}`}
                </span>
              )}
              {statusFilter !== 'all' && (
                <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200 text-[11px] capitalize font-medium">
                  {statusFilter}
                </span>
              )}
              <button
                type="button"
                onClick={handleResetFilters}
                className="text-xs text-blue-600 hover:text-blue-800 font-semibold cursor-pointer underline ml-1"
              >
                Clear all
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Main Table Card */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
        {/* Loading State */}
        {isLoading && admins.length === 0 ? (
          <TableLoader message="Fetching administrator records..." rows={5} accent="blue" />
        ) : error ? (
          /* Error State */
          <div className="py-16 px-4 text-center">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto mb-3">
              <AlertCircle className="w-6 h-6" />
            </div>
            <h3 className="text-sm font-bold text-slate-900">{error}</h3>
            <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
              We couldn't retrieve the table data. Please verify database connectivity and try again.
            </p>
            <button
              type="button"
              onClick={fetchAdmins}
              className="mt-4 px-4 py-2 bg-slate-900 text-white rounded-xl text-xs font-semibold hover:bg-slate-800 transition-colors cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : admins.length === 0 ? (
          /* Empty State */
          <div className="py-16 px-4 text-center">
            <div className="w-14 h-14 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3">
              <Users className="w-7 h-7" />
            </div>
            <h3 className="text-sm font-bold text-slate-900">No Administrator Records Found</h3>
            <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
              {activeSearch || clinicFilter !== 'all' || statusFilter !== 'all'
                ? 'No admin accounts match your current filter criteria. Try clearing the filters.'
                : 'No administrative accounts have been provisioned yet. Create your first admin to get started.'}
            </p>
            <div className="mt-5 flex items-center justify-center gap-2">
              {activeSearch || clinicFilter !== 'all' || statusFilter !== 'all' ? (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl transition-colors cursor-pointer"
                >
                  Clear Filters
                </button>
              ) : null}
              <Link
                to="/superadmin/admin-management/create"
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl shadow-sm transition-all cursor-pointer"
              >
                <UserPlus className="w-4 h-4" />
                <span>Create Admin Account</span>
              </Link>
            </div>
          </div>
        ) : (
          /* Populated Table */
          <div className="relative overflow-x-auto">
            <TableFetchOverlay isLoading={isLoading} message="Fetching administrator records..." accent="blue" />
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  <th className="py-3.5 px-4 w-14 text-center whitespace-nowrap">Sr. No.</th>
                  <th className="py-3.5 px-4 whitespace-nowrap min-w-[150px]">Full Name</th>
                  <th className="py-3.5 px-4 whitespace-nowrap min-w-[210px]">Clinic &amp; Branch</th>
                  <th className="py-3.5 px-4 whitespace-nowrap min-w-[190px]">Location</th>
                  <th className="py-3.5 px-4 whitespace-nowrap min-w-[180px]">Email Address</th>
                  <th className="py-3.5 px-4 whitespace-nowrap min-w-[130px]">Mobile Number</th>
                  <th className="py-3.5 px-4 whitespace-nowrap min-w-[120px]">Account Status</th>
                  <th className="py-3.5 px-4 whitespace-nowrap min-w-[120px]">Created Date</th>
                  <th className="py-3.5 px-4 whitespace-nowrap min-w-[120px]">Last Updated</th>
                  <th className="py-3.5 px-4 text-right whitespace-nowrap min-w-[90px]">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium">
                {admins.map((adm, index) => (
                  <tr key={adm.id} className="hover:bg-slate-50/60 transition-colors">
                    {/* Sr. No. */}
                    <td className="py-3.5 px-4 text-center whitespace-nowrap">
                      <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-slate-100 text-slate-600 font-mono text-[11px] font-medium">
                        {(pagination?.from || 1) + index}
                      </span>
                    </td>

                    {/* Full Name */}
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="flex items-center gap-2.5">
                        <AdminAvatar admin={adm} size="md" />
                        <span className="font-bold text-slate-900">{adm.name}</span>
                      </div>
                    </td>

                    {/* Clinic & Branch (Without Clinic Code) */}
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      {adm.clinic ? (
                        <div className="flex flex-col gap-1 min-w-[200px]">
                          <span className="font-bold text-slate-900 text-xs">
                            {adm.clinic.name}
                          </span>
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-purple-50 text-purple-700 border border-purple-200/90 shadow-2xs w-fit">
                            <MapPin className="w-3 h-3 text-purple-600 shrink-0" />
                            <span>{adm.clinic.branch_name || 'Main Flagship Clinic'}</span>
                          </span>
                        </div>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-500">
                          Unassigned
                        </span>
                      )}
                    </td>

                    {/* Dedicated Location Column */}
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      {adm.clinic?.location || adm.clinic?.city ? (
                        <div className="flex items-center gap-1.5 text-slate-700 text-xs font-medium">
                          <Compass className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                          <span title={adm.clinic.address || adm.clinic.location}>
                            {adm.clinic.location || adm.clinic.city}
                          </span>
                        </div>
                      ) : (
                        <span className="text-slate-400 italic text-[11px]">Not recorded</span>
                      )}
                    </td>

                    {/* Email */}
                    <td className="py-3.5 px-4 text-slate-600 font-mono text-[11px] whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>{adm.email}</span>
                      </div>
                    </td>

                    {/* Mobile */}
                    <td className="py-3.5 px-4 text-slate-600 font-mono text-[11px] whitespace-nowrap">
                      {adm.mobile ? (
                        <div className="flex items-center gap-1.5">
                          <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>{adm.mobile}</span>
                        </div>
                      ) : (
                        <span className="text-slate-400 italic">Not recorded</span>
                      )}
                    </td>

                    {/* Status Badge */}
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <AdminStatusBadge status={adm.status} isActive={adm.is_active} size="small" />
                    </td>

                    {/* Created Date */}
                    <td className="py-3.5 px-4 text-slate-500 font-mono text-[11px] whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <Calendar className="w-3 h-3 text-slate-400 shrink-0" />
                        <span>{new Date(adm.created_at).toLocaleDateString()}</span>
                      </div>
                    </td>

                    {/* Last Updated Date */}
                    <td className="py-3.5 px-4 text-slate-500 font-mono text-[11px] whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                        <span>
                          {adm.updated_at ? new Date(adm.updated_at).toLocaleDateString() : '—'}
                        </span>
                      </div>
                    </td>

                    {/* Actions: Login & Edit buttons */}
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => handleLoginAsAdmin(adm)}
                          disabled={adm.status === 'blocked' || !adm.is_active || loggingInAdminId === adm.id}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold shadow-2xs transition-all cursor-pointer ${
                            adm.status === 'blocked' || !adm.is_active
                              ? 'border border-slate-200 bg-slate-50 text-slate-400 cursor-not-allowed opacity-60'
                              : 'border border-blue-600 bg-blue-600 hover:bg-blue-700 text-white shadow-xs'
                          }`}
                          title={
                            adm.status === 'blocked'
                              ? 'Account blocked - cannot view'
                              : !adm.is_active
                              ? 'Account inactive - cannot view'
                              : `View Admin Panel as ${adm.name} (Opens in next tab)`
                          }
                        >
                          <Eye className={`w-3.5 h-3.5 ${loggingInAdminId === adm.id ? 'animate-spin' : ''}`} />
                          <span>{loggingInAdminId === adm.id ? 'Opening...' : 'View'}</span>
                        </button>

                        <Link
                          to={`/superadmin/admin-management/${adm.id}/edit`}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 text-slate-700 text-xs font-semibold shadow-2xs transition-all cursor-pointer"
                          title={`Edit Admin ${adm.name}`}
                        >
                          <Pencil className="w-3.5 h-3.5 text-slate-400" />
                          <span>Edit</span>
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Server-side Pagination Footer */}
        {pagination && pagination.total > 0 && (
          <div className="p-4 border-t border-slate-200 bg-slate-50/50 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
            <div>
              Showing <span className="font-bold text-slate-800">{pagination.from || 1}</span> to{' '}
              <span className="font-bold text-slate-800">{pagination.to || admins.length}</span> of{' '}
              <span className="font-bold text-slate-800">{pagination.total}</span> records
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(p - 1, 1))}
                disabled={pagination.current_page <= 1 || isLoading}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold disabled:opacity-40 disabled:cursor-not-allowed transition-all cursor-pointer shadow-2xs"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Previous</span>
              </button>

              <span className="px-2 font-mono text-[11px] font-bold text-slate-700">
                Page {pagination.current_page} of {pagination.last_page}
              </span>

              <button
                type="button"
                onClick={() => setPage((p) => Math.min(p + 1, pagination.last_page))}
                disabled={pagination.current_page >= pagination.last_page || isLoading}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold disabled:opacity-40 disabled:cursor-not-allowed transition-all cursor-pointer shadow-2xs"
              >
                <span>Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
