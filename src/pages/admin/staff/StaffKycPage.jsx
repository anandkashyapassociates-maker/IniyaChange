import React, { useState, useEffect, useCallback } from 'react';
import {
  ShieldCheck,
  Clock,
  XCircle,
  Landmark,
  CreditCard,
  Upload,
  FileText,
  CheckCircle2,
  Loader2,
  Pencil,
  ExternalLink,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import { useAdminAuth } from '../../../features/auth/AdminAuthContext';
import staffKycService from '../../../services/staffKycService';
import { useToast } from '../../../context/ToastContext';
import { getImageUrl } from '../../../utils/imageUrl';
import LoadingState from '../../../components/LoadingState';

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

const isPdfUrl = (urlOrName) => String(urlOrName || '').toLowerCase().includes('.pdf');

function DocumentUploadBox({ label, optional = true, file, existingUrl, onFileSelect, onError, error }) {
  const [localPreview, setLocalPreview] = useState(null);

  useEffect(() => {
    if (!file) {
      setLocalPreview(null);
      return;
    }
    if (file.type === 'application/pdf') {
      setLocalPreview('PDF_SELECTED');
      return;
    }
    const url = URL.createObjectURL(file);
    setLocalPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const resolvedExisting = existingUrl ? getImageUrl(existingUrl) : null;
  const activePreview = localPreview && localPreview !== 'PDF_SELECTED' ? localPreview : resolvedExisting;

  return (
    <div className="space-y-1.5">
      <label className="block text-xs font-semibold text-slate-700">
        {label}{' '}
        {optional && <span className="text-[11px] font-normal text-slate-400">(Optional)</span>}
      </label>

      <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-200 hover:border-blue-400 bg-slate-50/70 hover:bg-blue-50/30 rounded-2xl p-4 cursor-pointer transition-all min-h-[145px] relative overflow-hidden group">
        <input
          type="file"
          accept="image/jpeg,image/png,image/jpg,image/webp,application/pdf"
          className="hidden"
          onChange={(e) => {
            const picked = e.target.files?.[0];
            if (picked) {
              if (picked.size > 5 * 1024 * 1024) {
                if (onError) onError('File size must be under 5 MB.');
                return;
              }
              onFileSelect(picked);
            }
          }}
        />

        {localPreview === 'PDF_SELECTED' ? (
          <div className="flex flex-col items-center gap-2 text-center">
            <FileText className="w-8 h-8 text-blue-600" />
            <span className="text-xs font-semibold text-slate-700 truncate max-w-[200px]">
              {file?.name}
            </span>
            <span className="text-[11px] text-blue-600 font-medium">Click to change file</span>
          </div>
        ) : activePreview && !isPdfUrl(activePreview) ? (
          <div className="w-full flex flex-col items-center gap-2">
            <img
              src={activePreview}
              alt={label}
              className="h-24 w-full object-contain rounded-lg bg-white border border-slate-200"
            />
            <span className="text-[11px] text-blue-600 font-medium group-hover:underline">
              Click to replace {file ? `(${file.name})` : ''}
            </span>
          </div>
        ) : activePreview && isPdfUrl(activePreview) ? (
          <div className="flex flex-col items-center gap-2 text-center">
            <FileText className="w-8 h-8 text-emerald-600" />
            <span className="text-xs font-semibold text-slate-700">Uploaded PDF Document</span>
            <span className="text-[11px] text-blue-600 font-medium">Click to replace</span>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-1.5 text-center">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <Upload className="w-5 h-5" />
            </div>
            <p className="text-xs font-semibold text-slate-700">Upload {label}</p>
            <p className="text-[11px] text-slate-400">JPG, PNG, WEBP or PDF (Max 5 MB)</p>
          </div>
        )}
      </label>
      {error && <p className="text-xs text-rose-600 font-medium">{error}</p>}
    </div>
  );
}

function DocumentPreviewCard({ title, numberLabel, numberValue, url }) {
  const resolved = url ? getImageUrl(url) : null;
  const pdf = isPdfUrl(resolved);

  return (
    <div className="bg-slate-50/80 border border-slate-200/80 rounded-2xl p-4 flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between gap-2 mb-2">
          <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wide">{title}</h4>
          {resolved ? (
            <a
              href={resolved}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:text-blue-700"
            >
              <span>Open</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          ) : (
            <span className="text-[11px] font-medium text-slate-400">Not Uploaded</span>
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
            className="h-36 rounded-xl border border-slate-200 bg-white flex flex-col items-center justify-center gap-2 hover:border-blue-400 transition-colors"
          >
            <FileText className="w-9 h-9 text-blue-600" />
            <span className="text-xs font-semibold text-blue-600">View PDF Document</span>
          </a>
        ) : (
          <a href={resolved} target="_blank" rel="noreferrer" className="block">
            <img
              src={resolved}
              alt={title}
              className="h-36 w-full object-contain rounded-xl bg-white border border-slate-200 p-1 hover:opacity-95 transition-opacity"
            />
          </a>
        )
      ) : (
        <div className="h-36 rounded-xl border border-dashed border-slate-200 bg-white/60 flex items-center justify-center text-xs text-slate-400">
          No document uploaded (Optional)
        </div>
      )}
    </div>
  );
}

export default function StaffKycPage() {
  const { user } = useAdminAuth();
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [kyc, setKyc] = useState(null);
  const [isEditing, setIsEditing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errors, setErrors] = useState({});

  // Form fields
  const [bankAccountHolderName, setBankAccountHolderName] = useState('');
  const [bankName, setBankName] = useState('');
  const [bankAccountNumber, setBankAccountNumber] = useState('');
  const [ifscCode, setIfscCode] = useState('');
  const [bankBranch, setBankBranch] = useState('');
  const [aadhaarNumber, setAadhaarNumber] = useState('');
  const [panNumber, setPanNumber] = useState('');

  // Files
  const [aadhaarFrontFile, setAadhaarFrontFile] = useState(null);
  const [aadhaarBackFile, setAadhaarBackFile] = useState(null);
  const [panCardFile, setPanCardFile] = useState(null);

  const populateForm = useCallback((record) => {
    if (!record) {
      setBankAccountHolderName(user?.name || '');
      return;
    }
    setBankAccountHolderName(record.bank_account_holder_name || '');
    setBankName(record.bank_name || '');
    setBankAccountNumber(record.bank_account_number || '');
    setIfscCode(record.ifsc_code || '');
    setBankBranch(record.bank_branch || '');
    setAadhaarNumber(record.aadhaar_number || '');
    setPanNumber(record.pan_number || '');
    setAadhaarFrontFile(null);
    setAadhaarBackFile(null);
    setPanCardFile(null);
  }, [user?.name]);

  const fetchKyc = useCallback(async () => {
    setLoading(true);
    try {
      const res = await staffKycService.getMyKyc();
      const record = res.kyc || null;
      setKyc(record);
      populateForm(record);
      setIsEditing(!record || record.status === 'rejected');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load KYC status.');
    } finally {
      setLoading(false);
    }
  }, [populateForm, toast]);

  useEffect(() => {
    fetchKyc();
  }, [fetchKyc]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrors({});
    setIsSubmitting(true);

    try {
      const fd = new FormData();
      fd.append('bank_account_holder_name', bankAccountHolderName.trim());
      fd.append('bank_name', bankName.trim());
      fd.append('bank_account_number', bankAccountNumber.trim());
      fd.append('ifsc_code', ifscCode.trim().toUpperCase());
      if (bankBranch.trim()) fd.append('bank_branch', bankBranch.trim());
      if (aadhaarNumber.trim()) fd.append('aadhaar_number', aadhaarNumber.trim());
      if (panNumber.trim()) fd.append('pan_number', panNumber.trim().toUpperCase());
      if (aadhaarFrontFile) fd.append('aadhaar_front', aadhaarFrontFile);
      if (aadhaarBackFile) fd.append('aadhaar_back', aadhaarBackFile);
      if (panCardFile) fd.append('pan_card', panCardFile);

      const res = await staffKycService.submitMyKyc(fd);
      const saved = res.kyc || null;
      setKyc(saved);
      populateForm(saved);
      setIsEditing(false);
      toast.success(res.message || 'KYC has been submitted successfully. Wait for the verification.');
    } catch (err) {
      if (err.response?.data?.errors) {
        setErrors(err.response.data.errors);
      }
      toast.error(err.response?.data?.message || 'Failed to submit KYC. Please check fields.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (loading) {
    return <LoadingState message="Loading your KYC status..." />;
  }

  const showForm = !kyc || isEditing;

  return (
    <div className="space-y-6 pb-10">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-blue-600 uppercase tracking-wider mb-1">
            <ShieldCheck className="w-4 h-4" />
            <span>Staff Verification &amp; Bank KYC</span>
          </div>
          <h1 className="text-2xl font-bold font-display text-slate-900 tracking-tight">
            My KYC Details
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Submit your bank details along with optional Aadhaar (Front &amp; Back) and PAN card for Super Admin verification.
          </p>
        </div>

        <button
          type="button"
          onClick={fetchKyc}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl shadow-2xs transition-all cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh Status</span>
        </button>
      </div>

      {/* Status Banner */}
      {kyc?.status === 'verified' && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-sm">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-base font-bold text-emerald-900">KYC is Verified</h2>
              <p className="text-xs text-emerald-700 mt-0.5">
                Your KYC has been verified by Super Admin
                {kyc.verified_by_super_admin?.name ? ` (${kyc.verified_by_super_admin.name})` : ''} on{' '}
                <span className="font-semibold">{formatDateTime(kyc.verified_at)}</span>.
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-600 text-white text-xs font-bold self-start sm:self-center">
            <CheckCircle2 className="w-3.5 h-3.5" />
            VERIFIED
          </span>
        </div>
      )}

      {kyc?.status === 'pending' && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-amber-500 text-white flex items-center justify-center shrink-0 shadow-sm">
              <Clock className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-base font-bold text-amber-950">
                KYC has been submitted successfully. Wait for the verification.
              </h2>
              <p className="text-xs text-amber-800 mt-0.5">
                Submitted on <span className="font-semibold">{formatDateTime(kyc.submitted_at)}</span>. Once verified by Super Admin, your status will update automatically below.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 self-start sm:self-center">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/20 text-amber-900 border border-amber-300 text-xs font-bold">
              <Clock className="w-3.5 h-3.5" />
              PENDING VERIFICATION
            </span>
            {!isEditing && (
              <button
                type="button"
                onClick={() => setIsEditing(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Update</span>
              </button>
            )}
          </div>
        </div>
      )}

      {kyc?.status === 'rejected' && (
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4 shadow-xs">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-rose-600 text-white flex items-center justify-center shrink-0 shadow-sm">
              <XCircle className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-base font-bold text-rose-950">KYC Rejected — Please Update &amp; Resubmit</h2>
              <p className="text-xs text-rose-800 mt-1">
                <span className="font-bold">Reason:</span> {kyc.rejection_reason || 'Please review your details and resubmit.'}
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-600 text-white text-xs font-bold shrink-0">
            REJECTED
          </span>
        </div>
      )}

      {/* Read-only Uploaded / Verified Data View */}
      {kyc && !isEditing && (
        <div className="space-y-6">
          {/* Bank Summary Card */}
          <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center gap-2.5 bg-slate-50/60">
              <Landmark className="w-5 h-5 text-blue-600" />
              <h3 className="text-sm font-bold text-slate-900">Submitted Bank Details</h3>
            </div>
            <div className="p-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Account Holder Name
                </p>
                <p className="text-sm font-bold text-slate-900 mt-1">{kyc.bank_account_holder_name}</p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Bank Name
                </p>
                <p className="text-sm font-bold text-slate-900 mt-1">{kyc.bank_name}</p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Account Number
                </p>
                <p className="text-sm font-mono font-bold text-slate-900 mt-1">{kyc.bank_account_number}</p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  IFSC Code
                </p>
                <p className="text-sm font-mono font-bold text-slate-900 mt-1">{kyc.ifsc_code}</p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Branch Name
                </p>
                <p className="text-sm font-semibold text-slate-700 mt-1">{kyc.bank_branch || '—'}</p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Staff Code / Name
                </p>
                <p className="text-sm font-semibold text-slate-700 mt-1">
                  {user?.name} ({user?.staff_code || 'Staff'})
                </p>
              </div>
            </div>
          </div>

          {/* Uploaded Documents Card */}
          <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center gap-2.5 bg-slate-50/60">
              <CreditCard className="w-5 h-5 text-indigo-600" />
              <h3 className="text-sm font-bold text-slate-900">Uploaded KYC Documents</h3>
            </div>
            <div className="p-6 grid grid-cols-1 md:grid-cols-3 gap-5">
              <DocumentPreviewCard
                title="Aadhaar Card (Front)"
                numberLabel="Aadhaar No."
                numberValue={kyc.aadhaar_number}
                url={kyc.aadhaar_front_url || kyc.aadhaar_front_path}
              />
              <DocumentPreviewCard
                title="Aadhaar Card (Back)"
                numberLabel="Aadhaar No."
                numberValue={kyc.aadhaar_number}
                url={kyc.aadhaar_back_url || kyc.aadhaar_back_path}
              />
              <DocumentPreviewCard
                title="PAN Card"
                numberLabel="PAN No."
                numberValue={kyc.pan_number}
                url={kyc.pan_card_url || kyc.pan_card_path}
              />
            </div>
          </div>
        </div>
      )}

      {/* Submission / Update Form */}
      {showForm && (
        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Bank Details Form Section */}
          <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/60">
              <div className="flex items-center gap-2.5">
                <Landmark className="w-5 h-5 text-blue-600" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Bank Account Details</h3>
                  <p className="text-[11px] text-slate-500">Required for salary / payout settlement verification</p>
                </div>
              </div>
              {kyc && isEditing && kyc.status === 'pending' && (
                <button
                  type="button"
                  onClick={() => {
                    populateForm(kyc);
                    setIsEditing(false);
                  }}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-700 cursor-pointer"
                >
                  Cancel Edit
                </button>
              )}
            </div>

            <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Account Holder Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={bankAccountHolderName}
                  onChange={(e) => setBankAccountHolderName(e.target.value)}
                  placeholder="Enter full name as per bank passbook"
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
                {errors.bank_account_holder_name && (
                  <p className="text-xs text-rose-600 mt-1">{errors.bank_account_holder_name[0]}</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Bank Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  placeholder="e.g. HDFC Bank, State Bank of India"
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
                {errors.bank_name && <p className="text-xs text-rose-600 mt-1">{errors.bank_name[0]}</p>}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Bank Account Number <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={bankAccountNumber}
                  onChange={(e) => setBankAccountNumber(e.target.value)}
                  placeholder="Enter account number"
                  className="w-full px-3.5 py-2.5 text-sm font-mono bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
                {errors.bank_account_number && (
                  <p className="text-xs text-rose-600 mt-1">{errors.bank_account_number[0]}</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  IFSC Code <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={ifscCode}
                  onChange={(e) => setIfscCode(e.target.value.toUpperCase())}
                  placeholder="e.g. HDFC0001234"
                  className="w-full px-3.5 py-2.5 text-sm font-mono uppercase bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
                {errors.ifsc_code && <p className="text-xs text-rose-600 mt-1">{errors.ifsc_code[0]}</p>}
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Branch Name <span className="text-[11px] font-normal text-slate-400">(Optional)</span>
                </label>
                <input
                  type="text"
                  value={bankBranch}
                  onChange={(e) => setBankBranch(e.target.value)}
                  placeholder="e.g. Elgin Road Branch, Kolkata"
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>
            </div>
          </div>

          {/* Identity Documents Section */}
          <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center gap-2.5 bg-slate-50/60">
              <CreditCard className="w-5 h-5 text-indigo-600" />
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Identity Documents — Aadhaar (Front &amp; Back) &amp; PAN Card
                </h3>
                <p className="text-[11px] text-slate-500">
                  Aadhaar and PAN details are optional. Upload clear images/PDF if available.
                </p>
              </div>
            </div>

            <div className="p-6 space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Aadhaar Number <span className="text-[11px] font-normal text-slate-400">(Optional)</span>
                  </label>
                  <input
                    type="text"
                    value={aadhaarNumber}
                    onChange={(e) => setAadhaarNumber(e.target.value)}
                    placeholder="e.g. 1234 5678 9012"
                    maxLength={20}
                    className="w-full px-3.5 py-2.5 text-sm font-mono bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  />
                  {errors.aadhaar_number && (
                    <p className="text-xs text-rose-600 mt-1">{errors.aadhaar_number[0]}</p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    PAN Number <span className="text-[11px] font-normal text-slate-400">(Optional)</span>
                  </label>
                  <input
                    type="text"
                    value={panNumber}
                    onChange={(e) => setPanNumber(e.target.value.toUpperCase())}
                    placeholder="e.g. ABCDE1234F"
                    maxLength={15}
                    className="w-full px-3.5 py-2.5 text-sm font-mono uppercase bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  />
                  {errors.pan_number && (
                    <p className="text-xs text-rose-600 mt-1">{errors.pan_number[0]}</p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                <DocumentUploadBox
                  label="Aadhaar Card (Front)"
                  optional
                  file={aadhaarFrontFile}
                  existingUrl={kyc?.aadhaar_front_url || kyc?.aadhaar_front_path}
                  onFileSelect={setAadhaarFrontFile}
                  onError={(msg) => toast.error(msg)}
                  error={errors.aadhaar_front?.[0]}
                />
                <DocumentUploadBox
                  label="Aadhaar Card (Back)"
                  optional
                  file={aadhaarBackFile}
                  existingUrl={kyc?.aadhaar_back_url || kyc?.aadhaar_back_path}
                  onFileSelect={setAadhaarBackFile}
                  onError={(msg) => toast.error(msg)}
                  error={errors.aadhaar_back?.[0]}
                />
                <DocumentUploadBox
                  label="PAN Card"
                  optional
                  file={panCardFile}
                  existingUrl={kyc?.pan_card_url || kyc?.pan_card_path}
                  onFileSelect={setPanCardFile}
                  onError={(msg) => toast.error(msg)}
                  error={errors.pan_card?.[0]}
                />
              </div>
            </div>
          </div>

          {/* Info Note + Submit Button */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-3xl border border-slate-200/80 shadow-xs">
            <div className="flex items-center gap-2.5 text-xs text-slate-600">
              <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
              <span>Once submitted, your KYC details will be sent directly to Super Admin for verification.</span>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white text-sm font-bold shadow-md shadow-blue-600/20 disabled:opacity-60 transition-all cursor-pointer shrink-0"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Submitting KYC...</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4" />
                  <span>{kyc?.status === 'rejected' ? 'Resubmit KYC' : 'Submit KYC for Verification'}</span>
                </>
              )}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
