import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Shield,
  ShieldCheck,
  Search,
  RefreshCw,
  CheckCircle2,
  Building2,
  Users,
  Calendar,
  BookmarkCheck,
  Stethoscope,
  Boxes,
  ShoppingBag,
  FileText,
  Save,
  Copy,
  Sparkles,
  CheckSquare,
  Square,
  ChevronDown,
  Lock,
  Unlock,
  Layers,
  X,
  ClipboardCheck,
} from 'lucide-react';
import staffPermissionService from '../services/staffPermissionService';
import clinicManagementService from '../services/clinicManagementService';
import StaffAvatar from '../../components/StaffAvatar';
import { useToast } from '../../context/ToastContext';
import { TableFetchOverlay } from '../../components/TableLoader';

const SECTION_META = {
  clinic_management: {
    icon: Building2,
    gradient: 'from-emerald-500 to-teal-600',
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  patients: {
    icon: Users,
    gradient: 'from-teal-500 to-emerald-600',
    badge: 'bg-teal-50 text-teal-700 border-teal-200',
  },
  packages: {
    icon: Calendar,
    gradient: 'from-blue-600 to-indigo-600',
    badge: 'bg-blue-50 text-blue-700 border-blue-200',
  },
  service_execution: {
    icon: ClipboardCheck,
    gradient: 'from-emerald-500 to-teal-600',
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  open_bookings: {
    icon: BookmarkCheck,
    gradient: 'from-indigo-500 to-cyan-600',
    badge: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  counselling: {
    icon: Stethoscope,
    gradient: 'from-cyan-500 to-teal-600',
    badge: 'bg-cyan-50 text-cyan-700 border-cyan-200',
  },
  inventory: {
    icon: Boxes,
    gradient: 'from-cyan-500 to-blue-600',
    badge: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  retail_products: {
    icon: ShoppingBag,
    gradient: 'from-emerald-500 to-green-600',
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  reports: {
    icon: FileText,
    gradient: 'from-purple-500 to-indigo-600',
    badge: 'bg-purple-50 text-purple-700 border-purple-200',
  },
};

const TYPE_BADGE = {
  view: 'bg-blue-50 text-blue-700 border-blue-200',
  create: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  edit: 'bg-amber-50 text-amber-700 border-amber-200',
  delete: 'bg-rose-50 text-rose-700 border-rose-200',
  action: 'bg-purple-50 text-purple-700 border-purple-200',
};

export default function SuperAdminPermissionsPage() {
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialStaffId = searchParams.get('staff_id');

  const [staffList, setStaffList] = useState([]);
  const [clinics, setClinics] = useState([]);
  const [sections, setSections] = useState([]);
  const [presets, setPresets] = useState({});
  const [totalCatalogKeys, setTotalCatalogKeys] = useState(0);

  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Staff list filters
  const [search, setSearch] = useState('');
  const [clinicFilter, setClinicFilter] = useState('all');

  // Selected Staff & Draft Permissions
  const [selectedStaffId, setSelectedStaffId] = useState(initialStaffId ? Number(initialStaffId) : null);
  const [draftPermissions, setDraftPermissions] = useState([]);
  const [savedPermissions, setSavedPermissions] = useState([]);
  const [collapsedSections, setCollapsedSections] = useState({});

  // Bulk Apply Modal
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [bulkTargetIds, setBulkTargetIds] = useState([]);
  const [isBulkApplying, setIsBulkApplying] = useState(false);

  const loadData = useCallback(async (refresh = false) => {
    if (refresh) setIsRefreshing(true);
    else setIsLoading(true);

    try {
      const [permRes, clinicRes] = await Promise.all([
        staffPermissionService.listStaffPermissions(),
        clinicManagementService.getClinicOptions().catch(() => ({ clinics: [] })),
      ]);

      const list = Array.isArray(permRes?.data) ? permRes.data : [];
      setStaffList(list);
      setSections(Array.isArray(permRes?.sections) ? permRes.sections : []);
      setPresets(permRes?.presets || {});
      setTotalCatalogKeys(Number(permRes?.total_permissions || 0));

      const clinicOpts = Array.isArray(clinicRes?.clinics)
        ? clinicRes.clinics
        : Array.isArray(clinicRes?.data)
          ? clinicRes.data
          : Array.isArray(clinicRes)
            ? clinicRes
            : [];
      setClinics(clinicOpts);

      setSelectedStaffId((prevId) => {
        const targetId = prevId || (initialStaffId ? Number(initialStaffId) : null);
        const match = list.find((s) => Number(s.id) === Number(targetId)) || list[0] || null;
        if (match) {
          const initialPerms = Array.isArray(match.permissions) ? match.permissions : [];
          setDraftPermissions(initialPerms);
          setSavedPermissions(initialPerms);
          return match.id;
        }
        return null;
      });
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load staff permissions.');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [initialStaffId, toast]);

  useEffect(() => {
    loadData(false);
  }, [loadData]);

  const filteredStaff = useMemo(() => {
    const q = search.trim().toLowerCase();
    return staffList.filter((st) => {
      if (clinicFilter !== 'all' && String(st.clinic_id) !== String(clinicFilter)) {
        return false;
      }
      if (!q) return true;
      return [st.name, st.staff_code, st.email, st.mobile, st.department, st.designation]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [staffList, clinicFilter, search]);

  const selectedStaff = useMemo(
    () => staffList.find((s) => Number(s.id) === Number(selectedStaffId)) || null,
    [staffList, selectedStaffId]
  );

  const handleSelectStaff = (staff) => {
    const perms = Array.isArray(staff.permissions) ? staff.permissions : [];
    setSelectedStaffId(staff.id);
    setDraftPermissions([...perms]);
    setSavedPermissions([...perms]);
    setSearchParams({ staff_id: String(staff.id) }, { replace: true });
  };

  const hasUnsavedChanges = useMemo(() => {
    if (draftPermissions.length !== savedPermissions.length) return true;
    const a = new Set(draftPermissions);
    return savedPermissions.some((k) => !a.has(k));
  }, [draftPermissions, savedPermissions]);

  const allSectionKeys = useCallback((section) => {
    const keys = [];
    (section?.groups || []).forEach((g) => {
      (g.permissions || []).forEach((p) => keys.push(p.key));
    });
    return keys;
  }, []);

  const allCatalogKeys = useMemo(() => {
    const keys = [];
    sections.forEach((sec) => {
      allSectionKeys(sec).forEach((k) => keys.push(k));
    });
    return keys;
  }, [sections, allSectionKeys]);

  const togglePermission = (key) => {
    setDraftPermissions((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const toggleSection = (section) => {
    const secKeys = allSectionKeys(section);
    const enabledCount = secKeys.filter((k) => draftPermissions.includes(k)).length;
    if (enabledCount > 0) {
      // Turn off all keys in this section
      setDraftPermissions((prev) => prev.filter((k) => !secKeys.includes(k)));
    } else {
      // Turn on all keys in this section
      setDraftPermissions((prev) => Array.from(new Set([...prev, ...secKeys])));
    }
  };

  const toggleGroup = (group) => {
    const grpKeys = (group?.permissions || []).map((p) => p.key);
    const allEnabled = grpKeys.length > 0 && grpKeys.every((k) => draftPermissions.includes(k));
    if (allEnabled) {
      setDraftPermissions((prev) => prev.filter((k) => !grpKeys.includes(k)));
    } else {
      setDraftPermissions((prev) => Array.from(new Set([...prev, ...grpKeys])));
    }
  };

  const applyPreset = (presetKey) => {
    const preset = presets[presetKey];
    if (!preset) return;
    setDraftPermissions([...(preset.permissions || [])]);
    toast.info(`Loaded preset "${preset.label}". Click Save Permissions to apply.`);
  };

  const handleCopyFromStaff = (sourceStaffId) => {
    if (!sourceStaffId) return;
    const source = staffList.find((s) => Number(s.id) === Number(sourceStaffId));
    if (!source) return;
    const sourcePerms = Array.isArray(source.permissions) ? source.permissions : [];
    setDraftPermissions([...sourcePerms]);
    toast.info(`Copied ${sourcePerms.length} permission(s) from ${source.name}. Click Save Permissions to apply.`);
  };

  const handleSave = async () => {
    if (!selectedStaff) return;
    setIsSaving(true);
    try {
      const res = await staffPermissionService.updateStaffPermissions(selectedStaff.id, draftPermissions);
      const saved = Array.isArray(res?.permissions) ? res.permissions : draftPermissions;
      setSavedPermissions(saved);
      setDraftPermissions(saved);
      setStaffList((prev) =>
        prev.map((s) =>
          Number(s.id) === Number(selectedStaff.id)
            ? {
                ...s,
                permissions: saved,
                permissions_count: saved.length,
                updated_at: res?.updated_at || new Date().toISOString(),
              }
            : s
        )
      );
      toast.success(res?.message || `Permissions saved for ${selectedStaff.name}.`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save staff permissions.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleOpenBulkModal = () => {
    setBulkTargetIds(selectedStaff ? [selectedStaff.id] : []);
    setBulkModalOpen(true);
  };

  const handleBulkApplySubmit = async () => {
    if (bulkTargetIds.length === 0) {
      toast.warning('Please select at least one staff member.');
      return;
    }
    setIsBulkApplying(true);
    try {
      const res = await staffPermissionService.bulkApplyPermissions(bulkTargetIds, draftPermissions);
      const saved = Array.isArray(res?.permissions) ? res.permissions : draftPermissions;
      const targetSet = new Set(bulkTargetIds.map(Number));
      setStaffList((prev) =>
        prev.map((s) =>
          targetSet.has(Number(s.id))
            ? {
                ...s,
                permissions: saved,
                permissions_count: saved.length,
                updated_at: new Date().toISOString(),
              }
            : s
        )
      );
      if (selectedStaff && targetSet.has(Number(selectedStaff.id))) {
        setSavedPermissions(saved);
        setDraftPermissions(saved);
      }
      toast.success(res?.message || 'Bulk permissions applied successfully.');
      setBulkModalOpen(false);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to apply bulk permissions.');
    } finally {
      setIsBulkApplying(false);
    }
  };

  const toggleSectionCollapse = (key) => {
    setCollapsedSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div className="space-y-5 pb-14 font-sans">
      {/* ======================================================== */}
      {/* HEADER                                                   */}
      {/* ======================================================== */}
      <div className="bg-white rounded-3xl border border-slate-200/90 p-5 sm:p-6 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-blue-600 via-indigo-600 to-purple-600 text-white flex items-center justify-center shadow-lg shadow-indigo-500/25 shrink-0">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg sm:text-xl font-extrabold text-slate-900 font-display tracking-tight">
                Staff Panel Permissions
              </h1>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                SuperAdmin Control
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              Control which Admin Sidebar sections and inside-section actions each Staff member can see and access. Their Staff Dashboard upgrades automatically with granted modules.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => loadData(true)}
            disabled={isRefreshing || isLoading}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold border border-slate-200 shadow-2xs transition-all cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-blue-600 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          {selectedStaff && (
            <button
              type="button"
              onClick={handleSave}
              disabled={isSaving || !hasUnsavedChanges}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold shadow-md transition-all cursor-pointer ${
                hasUnsavedChanges
                  ? 'bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white shadow-blue-500/25'
                  : 'bg-emerald-50 text-emerald-700 border border-emerald-200 shadow-none cursor-default'
              }`}
            >
              {hasUnsavedChanges ? <Save className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
              <span>{isSaving ? 'Saving...' : hasUnsavedChanges ? 'Save Permissions' : 'All Changes Saved'}</span>
            </button>
          )}
        </div>
      </div>

      {/* ======================================================== */}
      {/* MAIN SPLIT WORKSPACE                                     */}
      {/* ======================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT PANE: STAFF LIST */}
        <div className="lg:col-span-4 bg-white rounded-3xl border border-slate-200/90 p-4 sm:p-5 shadow-xs space-y-3.5 lg:sticky lg:top-22">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 font-display flex items-center gap-2">
              <Users className="w-4 h-4 text-blue-600" />
              <span>Select Staff Member</span>
            </h2>
            <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
              {filteredStaff.length} Staff
            </span>
          </div>

          <div className="space-y-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, code, dept..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-blue-500/20 focus:bg-white"
              />
            </div>

            <select
              value={clinicFilter}
              onChange={(e) => setClinicFilter(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-blue-500/20 font-medium text-slate-700 cursor-pointer"
            >
              <option value="all">All Clinic Branches</option>
              {clinics.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.branch_name ? `(${c.branch_name})` : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="relative max-h-[60vh] overflow-y-auto space-y-2 pr-1 custom-scrollbar">
            <TableFetchOverlay isLoading={isLoading || isRefreshing} message="Loading staff..." compact />
            {!isLoading && filteredStaff.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                No staff members match your filters.
              </div>
            ) : (
              filteredStaff.map((staff) => {
                const isSelected = Number(staff.id) === Number(selectedStaffId);
                const permCount = Number(staff.permissions_count || 0);
                return (
                  <button
                    key={staff.id}
                    type="button"
                    onClick={() => handleSelectStaff(staff)}
                    className={`w-full text-left p-3 rounded-2xl border transition-all cursor-pointer flex items-center justify-between gap-2.5 ${
                      isSelected
                        ? 'bg-gradient-to-r from-blue-50 to-indigo-50/80 border-blue-400 shadow-xs ring-1 ring-blue-500/20'
                        : 'bg-slate-50/60 hover:bg-white border-slate-200/80 hover:border-blue-200'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <StaffAvatar staff={staff} size="sm" />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 truncate">{staff.name}</p>
                        <p className="text-[10px] text-slate-500 truncate">
                          {staff.staff_code} • {staff.designation || staff.department || 'Staff'}
                        </p>
                        {staff.clinic?.name && (
                          <p className="text-[10px] text-slate-400 truncate">{staff.clinic.name}</p>
                        )}
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold font-mono border ${
                          permCount > 0
                            ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                            : 'bg-slate-100 text-slate-500 border-slate-200'
                        }`}
                      >
                        {permCount > 0 ? <Unlock className="w-2.5 h-2.5" /> : <Lock className="w-2.5 h-2.5" />}
                        {permCount}/{totalCatalogKeys}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* RIGHT PANE: PERMISSION MATRIX */}
        <div className="lg:col-span-8 space-y-4">
          {!selectedStaff ? (
            <div className="bg-white rounded-3xl border border-slate-200/90 p-12 text-center shadow-xs">
              <Shield className="w-12 h-12 text-slate-300 mx-auto mb-3" />
              <h3 className="text-sm font-bold text-slate-800">Select a Staff Member</h3>
              <p className="text-xs text-slate-500 mt-1">
                Choose any staff member on the left to configure their Admin Sidebar sections and inside-section permissions.
              </p>
            </div>
          ) : (
            <>
              {/* Selected Staff Banner + Tools */}
              <div className="bg-white rounded-3xl border border-slate-200/90 p-5 shadow-xs space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <StaffAvatar staff={selectedStaff} size="md" />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-base font-extrabold text-slate-900 font-display truncate">
                          {selectedStaff.name}
                        </h2>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-blue-50 text-blue-700 border border-blue-200">
                          {selectedStaff.staff_code}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            selectedStaff.status === 'active'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-rose-50 text-rose-700 border border-rose-200'
                          }`}
                        >
                          {selectedStaff.status}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5 truncate">
                        {[
                          selectedStaff.designation || selectedStaff.department,
                          selectedStaff.clinic?.name,
                          selectedStaff.email,
                        ]
                          .filter(Boolean)
                          .join(' • ')}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <div className="px-3.5 py-2 rounded-2xl bg-slate-50 border border-slate-200/80 text-center">
                      <p className="text-[10px] font-bold uppercase text-slate-400">Active Permissions</p>
                      <p className="text-sm font-black font-mono text-indigo-700">
                        {draftPermissions.length} <span className="text-xs text-slate-400">/ {totalCatalogKeys}</span>
                      </p>
                    </div>
                  </div>
                </div>

                {/* Note on Default Staff Access */}
                <div className="px-3.5 py-2.5 rounded-2xl bg-blue-50/70 border border-blue-200/70 text-[11px] text-blue-900 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    <strong>Always Available for Staff:</strong> Clinic Dashboard (upgrades with granted permissions), Profile &amp; KYC, My Appointments, and Staff Reports.
                  </span>
                </div>

                {/* Quick Presets & Copy Tools */}
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-bold text-slate-500 mr-1 flex items-center gap-1">
                      <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                      Presets:
                    </span>
                    {Object.entries(presets).map(([key, preset]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => applyPreset(key)}
                        title={preset.description}
                        className="px-2.5 py-1 rounded-xl text-[11px] font-bold bg-slate-100 hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 border border-slate-200 hover:border-indigo-300 transition-colors cursor-pointer"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      defaultValue=""
                      onChange={(e) => {
                        handleCopyFromStaff(e.target.value);
                        e.target.value = '';
                      }}
                      className="px-2.5 py-1.5 text-[11px] font-semibold bg-white border border-slate-200 rounded-xl text-slate-700 cursor-pointer"
                    >
                      <option value="">Copy from Staff...</option>
                      {staffList
                        .filter((s) => Number(s.id) !== Number(selectedStaff.id))
                        .map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name} ({s.permissions_count || 0})
                          </option>
                        ))}
                    </select>

                    <button
                      type="button"
                      onClick={handleOpenBulkModal}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-bold bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 transition-colors cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                      <span>Apply to Multiple Staff</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setDraftPermissions(
                          draftPermissions.length === allCatalogKeys.length ? [] : [...allCatalogKeys]
                        )
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-bold bg-slate-900 hover:bg-slate-800 text-white transition-colors cursor-pointer"
                    >
                      {draftPermissions.length === allCatalogKeys.length ? 'Uncheck All' : 'Select All'}
                    </button>
                  </div>
                </div>
              </div>

              {/* Admin Sidebar Sections Matrix */}
              <div className="space-y-3.5">
                {sections.map((section) => {
                  const meta = SECTION_META[section.key] || {
                    icon: Layers,
                    gradient: 'from-slate-600 to-slate-800',
                    badge: 'bg-slate-50 text-slate-700 border-slate-200',
                  };
                  const SectionIcon = meta.icon;
                  const secKeys = allSectionKeys(section);
                  const enabledCount = secKeys.filter((k) => draftPermissions.includes(k)).length;
                  const isSectionEnabled = enabledCount > 0;
                  const isAllSectionEnabled = secKeys.length > 0 && enabledCount === secKeys.length;
                  const isCollapsed = Boolean(collapsedSections[section.key]);

                  return (
                    <div
                      key={section.key}
                      className={`bg-white rounded-3xl border transition-all overflow-hidden shadow-xs ${
                        isSectionEnabled ? 'border-blue-300/90 ring-1 ring-blue-500/10' : 'border-slate-200/90'
                      }`}
                    >
                      {/* Section Header */}
                      <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/50 border-b border-slate-100">
                        <div className="flex items-start sm:items-center gap-3 min-w-0">
                          <div
                            className={`w-10 h-10 rounded-xl bg-gradient-to-tr ${meta.gradient} text-white flex items-center justify-center shadow-sm shrink-0`}
                          >
                            <SectionIcon className="w-5 h-5" />
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="text-sm font-extrabold text-slate-900 font-display">
                                {section.label}
                              </h3>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold font-mono border ${
                                  isSectionEnabled ? meta.badge : 'bg-slate-100 text-slate-500 border-slate-200'
                                }`}
                              >
                                {enabledCount} / {secKeys.length} enabled
                              </span>
                              {isSectionEnabled && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                  Visible in Staff Sidebar
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-500 mt-0.5">{section.description}</p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => toggleSection(section)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                              isAllSectionEnabled
                                ? 'bg-blue-600 text-white border-blue-600 hover:bg-blue-700'
                                : isSectionEnabled
                                  ? 'bg-blue-50 text-blue-700 border-blue-300 hover:bg-blue-100'
                                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            {isAllSectionEnabled ? (
                              <CheckSquare className="w-3.5 h-3.5" />
                            ) : (
                              <Square className="w-3.5 h-3.5" />
                            )}
                            <span>{isSectionEnabled ? (isAllSectionEnabled ? 'All Enabled' : 'Disable Section') : 'Enable Section'}</span>
                          </button>

                          {!isAllSectionEnabled && isSectionEnabled && (
                            <button
                              type="button"
                              onClick={() =>
                                setDraftPermissions((prev) => Array.from(new Set([...prev, ...secKeys])))
                              }
                              className="px-2.5 py-1.5 rounded-xl text-xs font-bold bg-slate-900 text-white hover:bg-slate-800 cursor-pointer"
                            >
                              Allow All
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => toggleSectionCollapse(section.key)}
                            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                            title={isCollapsed ? 'Expand Section' : 'Collapse Section'}
                          >
                            <ChevronDown
                              className={`w-4 h-4 transition-transform ${isCollapsed ? '-rotate-90' : 'rotate-0'}`}
                            />
                          </button>
                        </div>
                      </div>

                      {/* Inside Section Sub-groups & Granular Permissions */}
                      {!isCollapsed && (
                        <div className="p-4 sm:p-5 space-y-4">
                          {(section.groups || []).map((group) => {
                            const grpKeys = (group.permissions || []).map((p) => p.key);
                            const grpEnabled = grpKeys.filter((k) => draftPermissions.includes(k)).length;
                            const grpAll = grpKeys.length > 0 && grpEnabled === grpKeys.length;

                            return (
                              <div
                                key={group.key}
                                className="rounded-2xl border border-slate-200/80 bg-slate-50/40 p-3.5 space-y-2.5"
                              >
                                <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200/60">
                                  <span className="text-xs font-bold text-slate-800 flex items-center gap-2">
                                    <span
                                      className={`w-2 h-2 rounded-full ${
                                        grpEnabled > 0 ? 'bg-emerald-500' : 'bg-slate-300'
                                      }`}
                                    />
                                    {group.label}
                                  </span>
                                  {grpKeys.length > 1 && (
                                    <button
                                      type="button"
                                      onClick={() => toggleGroup(group)}
                                      className="text-[11px] font-bold text-blue-600 hover:text-blue-800 cursor-pointer"
                                    >
                                      {grpAll ? 'Clear Group' : 'Allow Group'}
                                    </button>
                                  )}
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                  {(group.permissions || []).map((perm) => {
                                    const checked = draftPermissions.includes(perm.key);
                                    const typeCls = TYPE_BADGE[perm.type] || TYPE_BADGE.action;

                                    return (
                                      <label
                                        key={perm.key}
                                        className={`flex items-center justify-between gap-2.5 p-2.5 rounded-xl border transition-all cursor-pointer select-none ${
                                          checked
                                            ? 'bg-white border-blue-300 shadow-2xs'
                                            : 'bg-white/60 border-slate-200/70 hover:border-slate-300'
                                        }`}
                                      >
                                        <div className="flex items-center gap-2.5 min-w-0">
                                          <input
                                            type="checkbox"
                                            checked={checked}
                                            onChange={() => togglePermission(perm.key)}
                                            className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer shrink-0"
                                          />
                                          <span className="text-xs font-semibold text-slate-800 leading-snug">
                                            {perm.label}
                                          </span>
                                        </div>
                                        <span
                                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase border shrink-0 ${typeCls}`}
                                        >
                                          {perm.type}
                                        </span>
                                      </label>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Bottom Sticky Save Bar */}
              {hasUnsavedChanges && (
                <div className="sticky bottom-4 z-20 bg-slate-900 text-white rounded-2xl p-4 shadow-xl border border-slate-700 flex flex-col sm:flex-row items-center justify-between gap-3">
                  <div className="text-xs">
                    <span className="font-bold text-amber-300">Unsaved Changes:</span>{' '}
                    <span>
                      {selectedStaff.name} will have <strong>{draftPermissions.length}</strong> permission(s) enabled once saved.
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setDraftPermissions([...savedPermissions])}
                      className="px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                    >
                      Discard
                    </button>
                    <button
                      type="button"
                      onClick={handleSave}
                      disabled={isSaving}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-gradient-to-r from-blue-500 to-indigo-500 hover:from-blue-600 hover:to-indigo-600 text-white shadow-md cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{isSaving ? 'Saving...' : 'Save Permissions'}</span>
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* ======================================================== */}
      {/* BULK APPLY MODAL                                         */}
      {/* ======================================================== */}
      {bulkModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-lg w-full overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-base font-extrabold text-slate-900 font-display">
                  Apply Current Permissions to Multiple Staff
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Apply the current {draftPermissions.length} selected permission(s) to selected staff members.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBulkModalOpen(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 max-h-80 overflow-y-auto space-y-2">
              {staffList.map((st) => {
                const checked = bulkTargetIds.includes(st.id);
                return (
                  <label
                    key={st.id}
                    className={`flex items-center justify-between gap-3 p-2.5 rounded-xl border cursor-pointer ${
                      checked ? 'bg-blue-50/70 border-blue-300' : 'bg-slate-50/60 border-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setBulkTargetIds((prev) =>
                            prev.includes(st.id) ? prev.filter((id) => id !== st.id) : [...prev, st.id]
                          )
                        }
                        className="w-4 h-4 rounded text-blue-600 cursor-pointer"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 truncate">{st.name}</p>
                        <p className="text-[10px] text-slate-500 truncate">
                          {st.staff_code} • {st.clinic?.name || 'Clinic'}
                        </p>
                      </div>
                    </div>
                    <span className="text-[10px] font-mono font-bold text-slate-500">
                      {st.permissions_count || 0} current
                    </span>
                  </label>
                );
              })}
            </div>

            <div className="p-4 border-t border-slate-100 bg-slate-50/60 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() =>
                  setBulkTargetIds(
                    bulkTargetIds.length === staffList.length ? [] : staffList.map((s) => s.id)
                  )
                }
                className="text-xs font-bold text-blue-600 hover:underline cursor-pointer"
              >
                {bulkTargetIds.length === staffList.length ? 'Deselect All' : 'Select All Staff'}
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setBulkModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleBulkApplySubmit}
                  disabled={isBulkApplying || bulkTargetIds.length === 0}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm cursor-pointer disabled:opacity-50"
                >
                  {isBulkApplying ? 'Applying...' : `Apply to ${bulkTargetIds.length} Staff`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
