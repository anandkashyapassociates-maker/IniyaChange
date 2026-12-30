import React, { useState, useEffect, useCallback } from 'react';
import {
  ShieldCheck,
  Clock,
  CheckCircle2,
  XCircle,
  Search,
  RefreshCw,
  Building2,
  Landmark,
  CreditCard,
  Eye,
  X,
  ExternalLink,
  FileText,
  Loader2,
  Users,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import staffKycManagementService from '../services/staffKycService';
import clinicManagementService from '../services/clinicManagementService';
import StaffAvatar from '../../components/StaffAvatar';
import { useToast } from '../../context/ToastContext';
import { getImageUrl } from '../../utils/imageUrl';
import TableLoader from '../../components/TableLoader';

const formatDateTime = (dt) => {
  if (!dt) return '—';
  const d = new Date(dt);
  if (isNaN(d.getTime())) return dt;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const isPdfUrl = (url) => String(url || '').toLowerCase().includes('.pdf');

function KycStatusBadge({ status }) {
  if (status === 'verified') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
        <CheckCircle2 className="w-3.5 h-3.5" />
        Verified
      </span>
    );
  }
  if (status === 'rejected') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
        <XCircle className="w-3.5 h-3.5" />
        Rejected
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
      <Clock className="w-3.5 h-3.5" />
      Pending
    </span>
  );
}

function DocumentInspectionTile({ title, numberLabel, numberValue, url }) {
  const resolved = url ? getImageUrl(url) : null;
  const pdf = isPdfUrl(resolved);

  return (
    <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-4 flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wide">{title}</h4>
          {resolved && (
            <a
              href={resolved}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:underline"
            >
              <span>Full View</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
        {numberLabel && (
          <p className="text-xs text-slate-600 mb-3">
            <span className="text-slate-400">{numberLabel}:</span>{' '}
            <span className="font-mono font-semibold text-slate-800">{numberValue || '—'}</span>
          </p>
        )}
      </div>

      {resolved ? (
        pdf ? (
          <a
            href={resolved}
            target="_blank"
            rel="noreferrer"
            className="h-40 rounded-xl border border-slate-200 bg-white flex flex-col items-center justify-center gap-2 hover:border-blue-400 transition-colors"
          >
            <FileText className="w-9 h-9 text-blue-600" />
            <span className="text-xs font-semibold text-blue-600">Open PDF Document</span>
          </a>
        ) : (
          <a href={resolved} target="_blank" rel="noreferrer" className="block">
            <img
              src={resolved}
              alt={title}
              className="h-40 w-full object-contain rounded-xl bg-white border border-slate-200 p-1 hover:opacity-95 transition-opacity"
            />
          </a>
        )
      ) : (
        <div className="h-40 rounded-xl border border-dashed border-slate-200 bg-white flex items-center justify-center text-xs text-slate-400">
          Not Uploaded (Optional)
        </div>
      )}
    </div>
  );
}

export default function StaffKycPage() {
  const toast = useToast();

  const [stats, setStats] = useState({
    total_staff: 0,
    total_submitted: 0,
    pending: 0,
    verified: 0,
    rejected: 0,
    not_submitted: 0,
  });
  const [rows, setRows] = useState([]);
  const [pagination, setPagination] = useState({ current_page: 1, last_page: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [clinics, setClinics] = useState([]);

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [clinicFilter, setClinicFilter] = useState('all');
  const [page, setPage] = useState(1);

  // Modal state
  const [selectedKyc, setSelectedKyc] = useState(null);
  const [rejectMode, setRejectMode] = useState(false);
  const [rejectionReason, setRejectionReason] = useState('');
  const [actionLoading, setActionLoading] = useState(false);

  const loadClinics = useCallback(async () => {
    try {
      const res = await clinicManagementService.getClinicOptions();
      setClinics(Array.isArray(res) ? res : res?.clinics || res?.data || []);
    } catch {
      // Ignore optional dropdown failure
    }
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [statsRes, listRes] = await Promise.all([
        staffKycManagementService.getStats(),
        staffKycManagementService.getKycList({
          page,
          per_page: 15,
          search: search.trim() || undefined,
          status: statusFilter !== 'all' ? statusFilter : undefined,
          clinic_id: clinicFilter !== 'all' ? clinicFilter : undefined,
        }),
      ]);
      if (statsRes?.stats) setStats(statsRes.stats);
      setRows(listRes?.data || []);
      setPagination({
        current_page: listRes?.current_page || 1,
        last_page: listRes?.last_page || 1,
        total: listRes?.total || 0,
      });
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load Staff KYC records.');
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter, clinicFilter, toast]);

  useEffect(() => {
    loadClinics();
  }, [loadClinics]);

  useEffect(() => {
    const t = setTimeout(() => {
      loadData();
    }, 200);
    return () => clearTimeout(t);
  }, [loadData]);

  const openModal = (kyc) => {
    setSelectedKyc(kyc);
    setRejectMode(false);
    setRejectionReason(kyc.rejection_reason || '');
  };

  const closeModal = () => {
    setSelectedKyc(null);
    setRejectMode(false);
    setRejectionReason('');
  };

  const handleVerify = async () => {
    if (!selectedKyc) return;
    setActionLoading(true);
    try {
      const res = await staffKycManagementService.verifyKyc(selectedKyc.id);
      toast.success(res.message || 'Staff KYC verified successfully.');
      if (res.kyc) setSelectedKyc(res.kyc);
      await loadData();
      closeModal();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to verify KYC.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleReject = async (e) => {
    e.preventDefault();
    if (!selectedKyc) return;
    if (rejectionReason.trim().length < 3) {
      toast.error('Please enter a clear rejection reason.');
      return;
    }
    setActionLoading(true);
    try {
      const res = await staffKycManagementService.rejectKyc(selectedKyc.id, rejectionReason.trim());
      toast.success(res.message || 'Staff KYC rejected.');
      await loadData();
      closeModal();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to reject KYC.');
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <div className="space-y-6 pb-10">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-emerald-600 uppercase tracking-wider mb-1">
            <ShieldCheck className="w-4 h-4" />
            <span>Staff Verification Center</span>
          </div>
          <h1 className="text-2xl font-bold font-display text-slate-900 tracking-tight">
            Staff KYC Verification
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Review staff bank details, Aadhaar (Front &amp; Back), and PAN card submissions to verify or reject KYC.
          </p>
        </div>

        <button
          type="button"
          onClick={loadData}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl shadow-2xs transition-all cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-amber-200/80 p-4 shadow-2xs flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500">Pending Verification</p>
            <p className="text-2xl font-bold text-amber-600 mt-1">{stats.pending}</p>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center">
            <Clock className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-emerald-200/80 p-4 shadow-2xs flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500">Verified Staff KYC</p>
            <p className="text-2xl font-bold text-emerald-600 mt-1">{stats.verified}</p>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-rose-200/80 p-4 shadow-2xs flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500">Rejected KYC</p>
            <p className="text-2xl font-bold text-rose-600 mt-1">{stats.rejected}</p>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center">
            <XCircle className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-2xs flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500">Submitted / Total Staff</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">
              {stats.total_submitted} <span className="text-sm font-medium text-slate-400">/ {stats.total_staff}</span>
            </p>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center">
            <Users className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          {[
            { key: 'all', label: 'All Submissions' },
            { key: 'pending', label: `Pending (${stats.pending})` },
            { key: 'verified', label: `Verified (${stats.verified})` },
            { key: 'rejected', label: `Rejected (${stats.rejected})` },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => {
                setStatusFilter(tab.key);
                setPage(1);
              }}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                statusFilter === tab.key
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          {clinics.length > 0 && (
            <div className="relative">
              <Building2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <select
                value={clinicFilter}
                onChange={(e) => {
                  setClinicFilter(e.target.value);
                  setPage(1);
                }}
                className="pl-9 pr-4 py-2 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500"
              >
                <option value="all">All Clinics</option>
                {clinics.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.clinic_code})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="relative min-w-[240px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search staff, code, account, IFSC..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500"
            />
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
        {loading ? (
          <div className="p-8">
            <TableLoader rows={6} />
          </div>
        ) : rows.length === 0 ? (
          <div className="p-12 text-center">
            <ShieldCheck className="w-12 h-12 text-slate-300 mx-auto mb-3" />
            <p className="text-sm font-bold text-slate-700">No Staff KYC submissions found</p>
            <p className="text-xs text-slate-500 mt-1">
              Staff KYC records will appear here as soon as staff submit their details from their portal.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="py-3.5 px-5">Staff Member</th>
                  <th className="py-3.5 px-4">Bank Details</th>
                  <th className="py-3.5 px-4">Documents</th>
                  <th className="py-3.5 px-4">Submitted At</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {rows.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3.5 px-5">
                      <div className="flex items-center gap-3">
                        <StaffAvatar staff={row.staff} size="sm" />
                        <div>
                          <p className="font-bold text-slate-900">{row.staff?.name || '—'}</p>
                          <p className="text-[11px] text-slate-500 font-mono">
                            {row.staff?.staff_code}
                            {row.staff?.clinic?.name ? ` • ${row.staff.clinic.name}` : ''}
                          </p>
                        </div>
                      </div>
                    </td>

                    <td className="py-3.5 px-4">
                      <p className="font-bold text-slate-800">{row.bank_name}</p>
                      <p className="text-[11px] text-slate-500 font-mono">
                        A/C: {row.bank_account_number} • IFSC: {row.ifsc_code}
                      </p>
                    </td>

                    <td className="py-3.5 px-4">
                      <div className="flex flex-wrap gap-1.5">
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                            row.aadhaar_front_path
                              ? 'bg-blue-50 text-blue-700 border-blue-200'
                              : 'bg-slate-50 text-slate-400 border-slate-200'
                          }`}
                        >
                          Aadhaar Front {row.aadhaar_front_path ? '✓' : '—'}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                            row.aadhaar_back_path
                              ? 'bg-blue-50 text-blue-700 border-blue-200'
                              : 'bg-slate-50 text-slate-400 border-slate-200'
                          }`}
                        >
                          Aadhaar Back {row.aadhaar_back_path ? '✓' : '—'}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                            row.pan_card_path
                              ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                              : 'bg-slate-50 text-slate-400 border-slate-200'
                          }`}
                        >
                          PAN {row.pan_card_path ? '✓' : '—'}
                        </span>
                      </div>
                    </td>

                    <td className="py-3.5 px-4 text-slate-600">{formatDateTime(row.submitted_at)}</td>

                    <td className="py-3.5 px-4">
                      <KycStatusBadge status={row.status} />
                    </td>

                    <td className="py-3.5 px-5 text-right">
                      <button
                        type="button"
                        onClick={() => openModal(row)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-2xs transition-all cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Review</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {pagination.last_page > 1 && (
          <div className="px-5 py-3.5 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <span>
              Page {pagination.current_page} of {pagination.last_page} ({pagination.total} total)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={pagination.current_page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={pagination.current_page >= pagination.last_page}
                onClick={() => setPage((p) => p + 1)}
                className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-40 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Review & Verify/Reject Modal */}
      {selectedKyc && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
              <div className="flex items-center gap-3">
                <StaffAvatar staff={selectedKyc.staff} size="md" />
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-bold text-slate-900">
                      {selectedKyc.staff?.name || 'Staff KYC'}
                    </h2>
                    <KycStatusBadge status={selectedKyc.status} />
                  </div>
                  <p className="text-xs text-slate-500">
                    {selectedKyc.staff?.staff_code} • {selectedKyc.staff?.email} •{' '}
                    {selectedKyc.staff?.mobile || 'No mobile'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={closeModal}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 overflow-y-auto space-y-6">
              {selectedKyc.status === 'rejected' && selectedKyc.rejection_reason && (
                <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 text-xs text-rose-900">
                  <span className="font-bold">Previous Rejection Reason:</span> {selectedKyc.rejection_reason}
                </div>
              )}

              {/* Bank Info */}
              <div className="bg-slate-50/80 border border-slate-200/80 rounded-2xl p-5">
                <div className="flex items-center gap-2 mb-4">
                  <Landmark className="w-4 h-4 text-blue-600" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Bank Account Details
                  </h3>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
                  <div>
                    <p className="text-slate-400 font-semibold">Account Holder Name</p>
                    <p className="font-bold text-slate-900 mt-0.5">{selectedKyc.bank_account_holder_name}</p>
                  </div>
                  <div>
                    <p className="text-slate-400 font-semibold">Bank Name</p>
                    <p className="font-bold text-slate-900 mt-0.5">{selectedKyc.bank_name}</p>
                  </div>
                  <div>
                    <p className="text-slate-400 font-semibold">Account Number</p>
                    <p className="font-mono font-bold text-slate-900 mt-0.5">{selectedKyc.bank_account_number}</p>
                  </div>
                  <div>
                    <p className="text-slate-400 font-semibold">IFSC Code</p>
                    <p className="font-mono font-bold text-slate-900 mt-0.5">{selectedKyc.ifsc_code}</p>
                  </div>
                  <div>
                    <p className="text-slate-400 font-semibold">Branch</p>
                    <p className="font-semibold text-slate-800 mt-0.5">{selectedKyc.bank_branch || '—'}</p>
                  </div>
                  <div>
                    <p className="text-slate-400 font-semibold">Submitted At</p>
                    <p className="font-semibold text-slate-800 mt-0.5">{formatDateTime(selectedKyc.submitted_at)}</p>
                  </div>
                </div>
              </div>

              {/* Documents */}
              <div>
                <div className="flex items-center gap-2 mb-3">
                  <CreditCard className="w-4 h-4 text-indigo-600" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Uploaded Identity Documents
                  </h3>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <DocumentInspectionTile
                    title="Aadhaar Card (Front)"
                    numberLabel="Aadhaar No."
                    numberValue={selectedKyc.aadhaar_number}
                    url={selectedKyc.aadhaar_front_url || selectedKyc.aadhaar_front_path}
                  />
                  <DocumentInspectionTile
                    title="Aadhaar Card (Back)"
                    numberLabel="Aadhaar No."
                    numberValue={selectedKyc.aadhaar_number}
                    url={selectedKyc.aadhaar_back_url || selectedKyc.aadhaar_back_path}
                  />
                  <DocumentInspectionTile
                    title="PAN Card"
                    numberLabel="PAN No."
                    numberValue={selectedKyc.pan_number}
                    url={selectedKyc.pan_card_url || selectedKyc.pan_card_path}
                  />
                </div>
              </div>

              {/* Rejection Form when active */}
              {rejectMode && (
                <form onSubmit={handleReject} className="bg-rose-50/70 border border-rose-200 rounded-2xl p-4 space-y-3">
                  <label className="block text-xs font-bold text-rose-900">
                    Rejection Reason <span className="text-rose-600">*</span>
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={rejectionReason}
                    onChange={(e) => setRejectionReason(e.target.value)}
                    placeholder="Specify why this KYC is rejected (e.g. blurred Aadhaar photo or IFSC mismatch)..."
                    className="w-full px-3 py-2 text-xs bg-white border border-rose-200 rounded-xl focus:outline-none focus:border-rose-400"
                  />
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setRejectMode(false)}
                      className="px-3.5 py-2 text-xs font-semibold text-slate-600 bg-white border border-slate-200 rounded-xl cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={actionLoading}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-xl disabled:opacity-60 cursor-pointer"
                    >
                      {actionLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>Confirm Rejection</span>
                    </button>
                  </div>
                </form>
              )}
            </div>

            {/* Modal Footer */}
            {!rejectMode && (
              <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={closeModal}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 bg-white border border-slate-200 hover:bg-slate-100 rounded-xl cursor-pointer"
                >
                  Close
                </button>

                <div className="flex items-center gap-2.5">
                  {selectedKyc.status !== 'rejected' && (
                    <button
                      type="button"
                      disabled={actionLoading}
                      onClick={() => setRejectMode(true)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 rounded-xl cursor-pointer"
                    >
                      <XCircle className="w-4 h-4" />
                      <span>Reject KYC</span>
                    </button>
                  )}

                  {selectedKyc.status !== 'verified' && (
                    <button
                      type="button"
                      disabled={actionLoading}
                      onClick={handleVerify}
                      className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-xs disabled:opacity-60 cursor-pointer"
                    >
                      {actionLoading ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4" />
                      )}
                      <span>Verify KYC</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
