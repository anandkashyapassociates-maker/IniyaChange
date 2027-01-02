import React, { useState, useEffect, useCallback } from 'react';
import {
  Activity,
  Search,
  RefreshCw,
  RotateCcw,
  Trash2,
  Download,
  FileText,
  ShieldCheck,
  UserCheck,
  Users,
  Building2,
  Clock,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  X,
  HardDrive,
} from 'lucide-react';
import activityLogService from '../../services/activityLogService';
import { useToast } from '../../context/ToastContext';
import { TableLoadingRows, TableFetchOverlay } from '../../components/TableLoader';
import ReportExportMenu from '../../components/ReportExportMenu';

const RETENTION_OPTIONS = [
  { value: 7, label: '7 Days' },
  { value: 15, label: '15 Days' },
  { value: 30, label: '30 Days' },
  { value: 60, label: '60 Days' },
  { value: 90, label: '90 Days (Recommended)' },
  { value: 180, label: '180 Days (6 Months)' },
  { value: 365, label: '365 Days (1 Year)' },
  { value: 0, label: 'Manual Only (Keep Forever)' },
];

const CLEANUP_PRESETS = [
  { value: 7, label: 'Older than 7 Days' },
  { value: 15, label: 'Older than 15 Days' },
  { value: 30, label: 'Older than 30 Days' },
  { value: 60, label: 'Older than 60 Days' },
  { value: 90, label: 'Older than 90 Days' },
  { value: 0, label: 'All Historical Logs (Full Purge)' },
];

const formatBytes = (bytes) => {
  const num = Number(bytes || 0);
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${(num / (1024 * 1024)).toFixed(2)} MB`;
};

const formatTimestamp = (ts) => {
  if (!ts) return '—';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return String(ts);
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
};

const renderActorBadge = (actorType) => {
  const t = String(actorType || '').toLowerCase();
  if (t === 'super_admin' || t === 'superadmin') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-violet-50 text-violet-700 border border-violet-200">
        <ShieldCheck className="w-3 h-3" />
        <span>SuperAdmin</span>
      </span>
    );
  }
  if (t === 'staff') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-teal-50 text-teal-700 border border-teal-200">
        <Users className="w-3 h-3" />
        <span>Staff</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-blue-50 text-blue-700 border border-blue-200">
      <UserCheck className="w-3 h-3" />
      <span>Admin</span>
    </span>
  );
};

export default function ActivityLogsPage({ role = 'admin' }) {
  const toast = useToast();
  const isSuperAdmin = role === 'superadmin';

  const [logs, setLogs] = useState([]);
  const [logFiles, setLogFiles] = useState([]);
  const [actionsList, setActionsList] = useState([]);
  const [actors, setActors] = useState({ admins: [], staff: [] });
  const [clinics, setClinics] = useState([]);
  const [summary, setSummary] = useState({
    total_logs: 0,
    today_logs: 0,
    admin_logs: 0,
    staff_logs: 0,
    superadmin_logs: 0,
    log_files_count: 0,
    log_files_total_bytes: 0,
  });
  const [meta, setMeta] = useState({
    current_page: 1,
    last_page: 1,
    total: 0,
    from: 0,
    to: 0,
    per_page: 20,
  });

  // Retention & Cleanup state (SuperAdmin)
  const [retentionDays, setRetentionDays] = useState(90);
  const [isSavingRetention, setIsSavingRetention] = useState(false);
  const [cleanupModalOpen, setCleanupModalOpen] = useState(false);
  const [cleanupDays, setCleanupDays] = useState(30);
  const [isCleaningUp, setIsCleaningUp] = useState(false);
  const [downloadingFile, setDownloadingFile] = useState(null);

  // Filters
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [actorType, setActorType] = useState('all');
  const [actorId, setActorId] = useState('');
  const [clinicId, setClinicId] = useState('');
  const [actionFilter, setActionFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(20);
  const [isLoading, setIsLoading] = useState(true);

  const fetchLogs = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = {
        page,
        per_page: perPage,
        actor_type: actorType,
        action: actionFilter,
      };
      if (searchQuery.trim()) params.search = searchQuery.trim();
      if (actorId) params.actor_id = actorId;
      if (isSuperAdmin && clinicId) params.clinic_id = clinicId;
      if (dateFrom) params.date_from = dateFrom;
      if (dateTo) params.date_to = dateTo;

      const res = await activityLogService.getLogs(params, role);
      if (res?.success) {
        const paginated = res.data || {};
        setLogs(Array.isArray(paginated.data) ? paginated.data : []);
        setMeta({
          current_page: paginated.current_page || 1,
          last_page: paginated.last_page || 1,
          total: paginated.total || 0,
          from: paginated.from || 0,
          to: paginated.to || 0,
          per_page: paginated.per_page || perPage,
        });
        if (res.summary) setSummary(res.summary);
        setLogFiles(Array.isArray(res.log_files) ? res.log_files : []);
        if (typeof res.retention_days === 'number') setRetentionDays(res.retention_days);
        setActionsList(Array.isArray(res.actions) ? res.actions : []);
        if (res.actors) setActors(res.actors);
        if (Array.isArray(res.clinics)) setClinics(res.clinics);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load activity logs.');
    } finally {
      setIsLoading(false);
    }
  }, [page, perPage, actorType, actionFilter, searchQuery, actorId, isSuperAdmin, clinicId, dateFrom, dateTo, role, toast]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setPage(1);
      setSearchQuery(searchInput);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const handleResetFilters = () => {
    setSearchInput('');
    setSearchQuery('');
    setActorType('all');
    setActorId('');
    setClinicId('');
    setActionFilter('all');
    setDateFrom('');
    setDateTo('');
    setPage(1);
  };

  const handleSaveRetention = async (newDays) => {
    if (!isSuperAdmin || isSavingRetention) return;
    setIsSavingRetention(true);
    try {
      const res = await activityLogService.updateRetention(Number(newDays));
      if (res?.success) {
        setRetentionDays(Number(res.retention_days ?? newDays));
        toast.success(res.message || 'Retention policy updated.');
        fetchLogs();
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update retention setting.');
    } finally {
      setIsSavingRetention(false);
    }
  };

  const handleManualCleanup = async (e) => {
    e.preventDefault();
    if (!isSuperAdmin || isCleaningUp) return;
    setIsCleaningUp(true);
    try {
      const res = await activityLogService.cleanupLogs(Number(cleanupDays));
      if (res?.success) {
        toast.success(res.message || 'Old logs cleaned up successfully.');
        setCleanupModalOpen(false);
        setPage(1);
        fetchLogs();
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Manual cleanup failed.');
    } finally {
      setIsCleaningUp(false);
    }
  };

  const handleDownloadLogFile = async (filename) => {
    if (downloadingFile) return;
    setDownloadingFile(filename);
    try {
      const blob = await activityLogService.downloadLogFile(filename, role);
      const url = window.URL.createObjectURL(new Blob([blob], { type: 'text/plain;charset=utf-8' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not download log file.');
    } finally {
      setDownloadingFile(null);
    }
  };

  const actorOptions =
    actorType === 'admin'
      ? (actors.admins || [])
      : actorType === 'staff'
        ? (actors.staff || [])
        : [...(actors.admins || []).map((a) => ({ ...a, _type: 'Admin' })), ...(actors.staff || []).map((s) => ({ ...s, _type: 'Staff' }))];

  const getExportPayload = () => {
    const headers = [
      'Timestamp',
      'Actor Type',
      'Actor Name',
      'Actor Email',
      ...(isSuperAdmin ? ['Center'] : []),
      'Action',
      'Description',
      'Endpoint',
    ];
    const rows = logs.map((log) => [
      formatTimestamp(log.created_at),
      log.actor_type || '',
      log.actor_name || `ID #${log.actor_id}`,
      log.actor_email || '',
      ...(isSuperAdmin ? [log.clinic ? (log.clinic.branch_name || log.clinic.name) : 'Global'] : []),
      log.action || '',
      log.description || '',
      log.method && log.route_path ? `${log.method} ${log.route_path}` : '',
    ]);
    return {
      title: 'Activity & Audit Logs Report',
      subtitle: `Total Logs: ${summary.total_logs} | Today: ${summary.today_logs}`,
      filename: `activity_logs_${new Date().toISOString().slice(0, 10)}`,
      headers,
      rows,
    };
  };

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-6 py-4 space-y-6 pb-12">
      {/* Header Banner */}
      <div className="bg-white rounded-3xl p-5 sm:p-6 border border-slate-200/80 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-bold uppercase tracking-wider">
              <Activity className="w-3 h-3" />
              <span>Multi-Admin &amp; Staff Audit Trail</span>
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-semibold">
              <Clock className="w-3 h-3 text-slate-500" />
              <span>
                Retention: {retentionDays === 0 ? 'Manual Only' : `${retentionDays} Days`}
              </span>
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold font-display text-slate-900 tracking-tight mt-1.5">
            Activity &amp; Audit Logs
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Track every Admin, Staff &amp; SuperAdmin major action in database &amp; daily `.log` files with retention control and manual cleanup.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap self-start lg:self-auto">
          {isSuperAdmin && (
            <>
              <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5">
                <span className="text-[10px] font-bold uppercase text-slate-500 whitespace-nowrap">
                  Auto Retention:
                </span>
                <select
                  value={retentionDays}
                  disabled={isSavingRetention}
                  onChange={(e) => handleSaveRetention(e.target.value)}
                  className="bg-transparent text-xs font-bold text-slate-800 focus:outline-none cursor-pointer"
                >
                  {RETENTION_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={() => setCleanupModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-xl transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Manual Cleanup</span>
              </button>
            </>
          )}

          <ReportExportMenu
            getExportPayload={getExportPayload}
            disabled={isLoading || logs.length === 0}
          />

          <button
            type="button"
            onClick={fetchLogs}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3.5">
        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
            Total Audit Events
          </span>
          <p className="text-2xl font-black font-mono text-slate-900 mt-1">{summary.total_logs}</p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Today: <strong className="text-indigo-700">{summary.today_logs}</strong>
          </p>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-blue-200/80 shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-blue-600 block">
            Admin Actions
          </span>
          <p className="text-2xl font-black font-mono text-blue-700 mt-1">{summary.admin_logs}</p>
          <p className="text-[11px] text-slate-500 mt-0.5">Multi-admin operations</p>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-teal-200/80 shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-teal-600 block">
            Staff Actions
          </span>
          <p className="text-2xl font-black font-mono text-teal-700 mt-1">{summary.staff_logs}</p>
          <p className="text-[11px] text-slate-500 mt-0.5">Staff executions &amp; desk</p>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-violet-200/80 shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-violet-600 block">
            SuperAdmin Actions
          </span>
          <p className="text-2xl font-black font-mono text-violet-700 mt-1">{summary.superadmin_logs}</p>
          <p className="text-[11px] text-slate-500 mt-0.5">System &amp; setup events</p>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-2xs col-span-2 md:col-span-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
            <HardDrive className="w-3 h-3" />
            <span>Daily Log Files</span>
          </span>
          <p className="text-2xl font-black font-mono text-slate-900 mt-1">{summary.log_files_count}</p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Total Size: <strong>{formatBytes(summary.log_files_total_bytes)}</strong>
          </p>
        </div>
      </div>

      {/* Daily .log Files Shelf */}
      {logFiles.length > 0 && (
        <div className="bg-white rounded-3xl p-4 sm:p-5 border border-slate-200/80 shadow-xs space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
              <FileText className="w-4 h-4 text-indigo-600" />
              <span>Daily Activity `.log` Files (storage/logs/)</span>
            </h2>
            <span className="text-[11px] text-slate-500">
              Click any date file to download raw `.log` audit trail
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {logFiles.slice(0, 14).map((f) => (
              <button
                key={f.filename}
                type="button"
                disabled={downloadingFile === f.filename}
                onClick={() => handleDownloadLogFile(f.filename)}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-50 hover:bg-indigo-50 border border-slate-200 hover:border-indigo-300 text-xs transition-colors cursor-pointer disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                <span className="font-mono font-bold text-slate-800">{f.filename}</span>
                <span className="text-[10px] font-mono text-slate-500">({formatBytes(f.size_bytes)})</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Filter Console */}
      <div className="bg-white rounded-3xl p-4 sm:p-5 border border-slate-200/80 shadow-xs space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
          <div className={isSuperAdmin ? 'lg:col-span-3' : 'lg:col-span-4'}>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Search Activity
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Actor, action, description, IP..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>
          </div>

          {isSuperAdmin && (
            <div className="lg:col-span-2">
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                Clinic Branch
              </label>
              <select
                value={clinicId}
                onChange={(e) => {
                  setClinicId(e.target.value);
                  setPage(1);
                }}
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
              >
                <option value="">All Centers</option>
                {clinics.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.branch_name || c.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="lg:col-span-2">
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Actor Role
            </label>
            <select
              value={actorType}
              onChange={(e) => {
                setActorType(e.target.value);
                setActorId('');
                setPage(1);
              }}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
            >
              <option value="all">All Roles</option>
              <option value="admin">Admins</option>
              <option value="staff">Staff</option>
              {isSuperAdmin && <option value="super_admin">SuperAdmin</option>}
            </select>
          </div>

          <div className="lg:col-span-2">
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Specific Person
            </label>
            <select
              value={actorId}
              onChange={(e) => {
                setActorId(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
            >
              <option value="">All Admins &amp; Staff</option>
              {actorOptions.map((a) => (
                <option key={`${a._type || actorType}-${a.id}`} value={a.id}>
                  {a.name} {a._type ? `(${a._type})` : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Action
            </label>
            <select
              value={actionFilter}
              onChange={(e) => {
                setActionFilter(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
            >
              <option value="all">All Actions</option>
              {actionsList.map((act) => (
                <option key={act} value={act}>
                  {act}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-1 flex justify-end">
            <button
              type="button"
              onClick={handleResetFilters}
              title="Reset Filters"
              className="inline-flex items-center justify-center p-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer w-full"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              From Date
            </label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              To Date
            </label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
            />
          </div>
        </div>
      </div>

      {/* Activity Table */}
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="relative overflow-x-auto">
          <TableFetchOverlay
            isLoading={isLoading && logs.length > 0}
            message="Loading audit logs..."
            accent="indigo"
          />
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50/90 text-slate-600 border-b border-slate-200/80 uppercase font-bold text-[10px] tracking-wider whitespace-nowrap">
                <th className="py-3 px-4">Timestamp</th>
                <th className="py-3 px-4">Actor (Who)</th>
                {isSuperAdmin && <th className="py-3 px-4">Center</th>}
                <th className="py-3 px-4">Action</th>
                <th className="py-3 px-4">Activity Description</th>
                <th className="py-3 px-4">Endpoint &amp; IP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading && logs.length === 0 ? (
                <TableLoadingRows colSpan={isSuperAdmin ? 6 : 5} message="Loading activity logs..." rows={6} accent="indigo" />
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={isSuperAdmin ? 6 : 5} className="py-12 text-center text-slate-400">
                    No audit activity logs found for the selected filters.
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70 transition-colors align-top">
                    <td className="py-3 px-4 whitespace-nowrap font-mono text-[11px] text-slate-600">
                      {formatTimestamp(log.created_at)}
                    </td>

                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        {renderActorBadge(log.actor_type)}
                      </div>
                      <div className="font-bold text-slate-800 mt-1">
                        {log.actor_name || `ID #${log.actor_id}`}
                      </div>
                      {log.actor_email && (
                        <div className="text-[10px] text-slate-400 font-mono">{log.actor_email}</div>
                      )}
                    </td>

                    {isSuperAdmin && (
                      <td className="py-3 px-4 whitespace-nowrap text-slate-700 font-medium">
                        {log.clinic ? (
                          <span className="inline-flex items-center gap-1">
                            <Building2 className="w-3 h-3 text-slate-400" />
                            <span>{log.clinic.branch_name || log.clinic.name}</span>
                          </span>
                        ) : (
                          <span className="text-slate-400">Global</span>
                        )}
                      </td>
                    )}

                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200 font-mono text-[10px] font-bold">
                        {log.action}
                      </span>
                    </td>

                    <td className="py-3 px-4 min-w-[260px] max-w-[420px] text-slate-700">
                      {log.description}
                    </td>

                    <td className="py-3 px-4 whitespace-nowrap font-mono text-[10px] text-slate-500">
                      {log.method && log.route_path && (
                        <div className="text-slate-700 font-semibold">
                          {log.method} /{log.route_path}
                        </div>
                      )}
                      {log.ip_address && <div>IP: {log.ip_address}</div>}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {meta.total > 0 && (
          <div className="px-5 py-3.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-slate-50/50 text-xs">
            <div className="flex items-center gap-3">
              <span className="text-slate-500">
                Showing <strong className="text-slate-700">{meta.from || 0}</strong>–
                <strong className="text-slate-700">{meta.to || 0}</strong> of{' '}
                <strong className="text-slate-700">{meta.total}</strong> entries
              </span>
              <select
                value={perPage}
                onChange={(e) => {
                  setPerPage(Number(e.target.value));
                  setPage(1);
                }}
                className="px-2 py-1 rounded-lg border border-slate-200 bg-white font-semibold text-slate-700"
              >
                {[10, 20, 50, 100].map((s) => (
                  <option key={s} value={s}>
                    {s} / page
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={meta.current_page <= 1 || isLoading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-slate-700 disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Prev</span>
              </button>
              <span className="px-2.5 font-mono font-bold text-slate-700">
                Page {meta.current_page} / {meta.last_page}
              </span>
              <button
                type="button"
                disabled={meta.current_page >= meta.last_page || isLoading}
                onClick={() => setPage((p) => Math.min(meta.last_page, p + 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-slate-700 disabled:opacity-40 cursor-pointer"
              >
                <span>Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Manual Cleanup Modal (SuperAdmin Only) */}
      {isSuperAdmin && cleanupModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setCleanupModalOpen(false)}
        >
          <form
            onSubmit={handleManualCleanup}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden"
          >
            <div className="px-6 py-4 bg-rose-50 border-b border-rose-200 flex items-center justify-between">
              <div className="flex items-center gap-2 text-rose-800 font-bold text-sm">
                <AlertTriangle className="w-4 h-4 text-rose-600" />
                <span>Manual Audit Log Cleanup</span>
              </div>
              <button
                type="button"
                onClick={() => setCleanupModalOpen(false)}
                className="p-1.5 rounded-xl text-rose-600 hover:bg-rose-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs">
              <p className="text-slate-600">
                Select how old logs you want to permanently delete from both the{' '}
                <code className="font-mono bg-slate-100 px-1 py-0.5 rounded">admin_activity_logs</code> table and{' '}
                <code className="font-mono bg-slate-100 px-1 py-0.5 rounded">storage/logs/*.log</code> files.
              </p>

              <div>
                <label className="block font-bold text-slate-700 mb-1.5">
                  Delete Logs Duration
                </label>
                <select
                  value={cleanupDays}
                  onChange={(e) => setCleanupDays(Number(e.target.value))}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 font-semibold text-slate-800"
                >
                  {CLEANUP_PRESETS.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCleanupModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-600 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isCleaningUp}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{isCleaningUp ? 'Cleaning...' : 'Delete Old Logs'}</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
