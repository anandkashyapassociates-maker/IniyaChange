import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  IndianRupee,
  Package,
  User,
  Phone,
  Mail,
  MapPin,
  Calendar,
  Clock,
  Edit,
  FileText,
  RefreshCw,
  Stethoscope,
  ShoppingBag,
  CheckCircle2,
  AlertCircle,
  Search,
  Building2,
  Receipt,
  ExternalLink,
  ShieldCheck,
} from 'lucide-react';
import adminService from '../../services/adminService';
import superAdminService from '../../services/superAdminService';
import { useToast } from '../../context/ToastContext';
import { useAdminAuth } from '../../features/auth/AdminAuthContext';
import { getImageUrl } from '../../utils/imageUrl';
import PatientOpdCardModal from '../../components/admin/PatientOpdCardModal';
import TablePagination, { paginateRows } from '../../components/TablePagination';

const formatCurrency = (val) =>
  `₹${Number(val || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const formatDate = (dateStr) => {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

const formatDateTime = (dateStr) => {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

function CustomerAvatar({ customer }) {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [customer?.image_url, customer?.id]);

  const genderBg =
    customer?.gender === 'female'
      ? 'bg-gradient-to-tr from-pink-500 via-rose-500 to-rose-600'
      : customer?.gender === 'other'
      ? 'bg-gradient-to-tr from-purple-500 via-indigo-500 to-indigo-600'
      : 'bg-gradient-to-tr from-blue-600 via-sky-600 to-cyan-600';

  if (customer?.image_url && !imgError) {
    return (
      <img
        src={getImageUrl(customer.image_url || customer.image)}
        alt={customer.name}
        className="w-20 h-20 rounded-2xl object-cover border-2 border-white shadow-sm shrink-0 ring-1 ring-slate-200/80"
        onError={() => setImgError(true)}
      />
    );
  }

  return (
    <div
      className={`w-20 h-20 rounded-2xl flex items-center justify-center font-bold text-2xl text-white shadow-sm uppercase shrink-0 ${genderBg} border-2 border-white ring-1 ring-slate-200/80`}
    >
      {customer?.name ? customer.name.charAt(0) : 'P'}
    </div>
  );
}

function PaymentStatusBadge({ status }) {
  const s = (status || 'unpaid').toLowerCase();
  if (s === 'paid') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
        <CheckCircle2 className="w-3.5 h-3.5" />
        Paid
      </span>
    );
  }
  if (s === 'partial') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200">
        <Clock className="w-3.5 h-3.5" />
        Partial
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200">
      <AlertCircle className="w-3.5 h-3.5" />
      Unpaid
    </span>
  );
}

function SessionStatusBadge({ status }) {
  const s = (status || 'pending').toLowerCase();
  const styles = {
    completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    in_progress: 'bg-sky-50 text-sky-700 border-sky-200',
    pending: 'bg-amber-50 text-amber-700 border-amber-200',
    cancelled: 'bg-rose-50 text-rose-700 border-rose-200',
  };
  const label = s.replace('_', ' ');
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border capitalize ${
        styles[s] || 'bg-slate-100 text-slate-600 border-slate-200'
      }`}
    >
      {label}
    </span>
  );
}

export default function AdminCustomerDetailsPage({ role = 'admin' }) {
  const { id } = useParams();
  const isSuperAdmin = role === 'superadmin';
  const activeService = isSuperAdmin ? superAdminService : adminService;
  const directoryPath = isSuperAdmin ? '/superadmin/customers' : '/admin/customers';
  const toast = useToast();
  const { user, hasPermission } = useAdminAuth();
  const canViewAccount = isSuperAdmin || hasPermission('patients.account_view');
  const canEditPatientPerm = isSuperAdmin || hasPermission('patients.edit');

  const [data, setData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [activeTab, setActiveTab] = useState(() => (canViewAccount ? 'payments' : 'personal')); // 'payments' | 'packages' | 'personal'
  const [paymentFilter, setPaymentFilter] = useState('all'); // 'all' | 'appointment' | 'product_sale'
  const [paymentSearch, setPaymentSearch] = useState('');
  const [paymentPage, setPaymentPage] = useState(1);
  const [paymentPerPage, setPaymentPerPage] = useState(10);
  const [packageFilter, setPackageFilter] = useState('all'); // 'all' | 'appointment' | 'counselling' | 'retail'
  const [showOpdCard, setShowOpdCard] = useState(false);

  const fetchAccount = useCallback(async () => {
    setIsLoading(true);
    try {
      if (!canViewAccount) {
        const custRes = await activeService.getCustomer(id);
        setData({
          customer: custRes?.customer || custRes,
          summary: {},
          payments: [],
          packages: [],
          product_sales: [],
        });
        setActiveTab('personal');
      } else {
        const res = await activeService.getCustomerAccountDetails(id);
        setData(res);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load client account details.');
    } finally {
      setIsLoading(false);
    }
  }, [activeService, canViewAccount, id, toast]);

  useEffect(() => {
    fetchAccount();
  }, [fetchAccount]);

  const customer = data?.customer || null;
  const summary = data?.summary || {};
  const payments = data?.payments || [];
  const packages = data?.packages || [];
  const productSales = data?.product_sales || [];

  const filteredPayments = useMemo(() => {
    const q = paymentSearch.trim().toLowerCase();
    return payments.filter((p) => {
      if (paymentFilter === 'appointment' && p.source_type === 'product_sale') return false;
      if (paymentFilter === 'product_sale' && p.source_type !== 'product_sale') return false;
      if (!q) return true;
      return (
        (p.receipt_number || '').toLowerCase().includes(q) ||
        (p.reference_number || '').toLowerCase().includes(q) ||
        (p.payment_mode || '').toLowerCase().includes(q) ||
        (p.payment_notes || '').toLowerCase().includes(q) ||
        (p.collected_by?.name || '').toLowerCase().includes(q)
      );
    });
  }, [payments, paymentFilter, paymentSearch]);

  useEffect(() => {
    setPaymentPage(1);
  }, [paymentFilter, paymentSearch]);

  const { rows: paginatedPayments } = useMemo(
    () => paginateRows(filteredPayments, paymentPage, paymentPerPage),
    [filteredPayments, paymentPage, paymentPerPage]
  );

  const filteredPaymentTotals = useMemo(() => {
    return filteredPayments.reduce(
      (acc, p) => {
        acc.amount += Number(p.amount || 0);
        acc.discount += Number(p.discount_amount || 0);
        return acc;
      },
      { amount: 0, discount: 0 }
    );
  }, [filteredPayments]);

  const filteredPackages = useMemo(() => {
    if (packageFilter === 'retail') return [];
    if (packageFilter === 'appointment') {
      return packages.filter((p) => p.booking_type !== 'counselling');
    }
    if (packageFilter === 'counselling') {
      return packages.filter((p) => p.booking_type === 'counselling');
    }
    return packages;
  }, [packages, packageFilter]);

  const showRetailSales = packageFilter === 'all' || packageFilter === 'retail';


  if (isLoading && !data) {
    return (
      <div className="w-full space-y-6">
        <div className="bg-white rounded-3xl p-8 border border-slate-200/90 shadow-sm animate-pulse space-y-4">
          <div className="h-6 w-48 bg-slate-200 rounded-lg" />
          <div className="flex items-center gap-4">
            <div className="w-20 h-20 rounded-2xl bg-slate-200" />
            <div className="space-y-2 flex-1">
              <div className="h-6 w-64 bg-slate-200 rounded-lg" />
              <div className="h-4 w-96 bg-slate-100 rounded-lg" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!customer) {
    return (
      <div className="w-full bg-white rounded-3xl p-10 border border-slate-200 text-center space-y-4">
        <p className="text-slate-600 font-medium">Client record not found.</p>
        <Link
          to={directoryPath}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 text-white text-sm font-semibold"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Patient Directory
        </Link>
      </div>
    );
  }

  const formatRecordId = (cid) => `REC-${String(cid).padStart(4, '0')}`;

  const canEditCustomer =
    !isSuperAdmin &&
    canEditPatientPerm &&
    (!customer.admin_id ||
      Number(user?.id) === Number(customer.admin_id) ||
      (user?.clinic_id &&
        customer.admin?.clinic_id &&
        Number(user.clinic_id) === Number(customer.admin.clinic_id)));

  const canOpenBookingDetail = (clinicId) => {
    if (isSuperAdmin) return false;
    if (!user?.clinic_id || !clinicId) return true;
    return Number(user.clinic_id) === Number(clinicId);
  };

  return (
    <div className="w-full space-y-6">
      {/* Top Breadcrumb & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to={directoryPath}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-bold shadow-2xs transition-all"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Patient Directory
        </Link>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={fetchAccount}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-bold shadow-2xs transition-all cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => setShowOpdCard(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-700 hover:bg-indigo-100 text-xs font-bold shadow-2xs transition-all cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            OPD Card
          </button>
          {canEditCustomer && (
            <Link
              to={`/admin/customers/${customer.id}/edit`}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold shadow-xs transition-all"
            >
              <Edit className="w-3.5 h-3.5" />
              Edit Client
            </Link>
          )}
        </div>
      </div>

      {/* Client Header Card */}
      <div className="bg-white rounded-3xl p-6 border border-slate-200/90 shadow-sm relative overflow-hidden">
        <div className="absolute top-0 right-0 w-72 h-72 bg-gradient-to-br from-blue-50 via-indigo-50/40 to-transparent rounded-full blur-2xl pointer-events-none -mr-16 -mt-16" />
        <div className="relative flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="flex items-start sm:items-center gap-4">
            <CustomerAvatar customer={customer} />
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
                  {customer.name}
                </h1>
                <span className="px-2.5 py-0.5 rounded-lg bg-slate-100 border border-slate-200 text-slate-700 font-mono text-xs font-bold">
                  {formatRecordId(customer.id)}
                </span>
                {customer.is_active ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    Active OPD
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-slate-100 text-slate-600 border border-slate-200">
                    Inactive
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                  <Phone className="w-3.5 h-3.5 text-blue-600" />
                  {customer.mobile}
                </span>
                {customer.email && (
                  <span className="inline-flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-slate-400" />
                    {customer.email}
                  </span>
                )}
                <span className="inline-flex items-center gap-1.5 capitalize">
                  <User className="w-3.5 h-3.5 text-slate-400" />
                  {customer.gender || 'Unspecified'} • {customer.age ? `${customer.age} yrs` : 'Age N/A'}
                </span>
                {customer.admin && (
                  <span className="inline-flex items-center gap-1.5 text-slate-500">
                    <ShieldCheck className="w-3.5 h-3.5 text-indigo-500" />
                    Added by {customer.admin.name}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Financial & Activity KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Total Paid
            </span>
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <IndianRupee className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 text-lg sm:text-xl font-extrabold text-emerald-700 tabular-numbers break-words leading-snug">
            {formatCurrency(summary.grand_total_paid)}
          </div>
          <p className="mt-1 text-[11px] text-slate-500">
            Across {summary.total_payments_count || 0} recorded payment(s)
          </p>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Total Billed
            </span>
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <Receipt className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 text-lg sm:text-xl font-extrabold text-slate-900 tabular-numbers break-words leading-snug">
            {formatCurrency(summary.grand_total_billed)}
          </div>
          <p className="mt-1 text-[11px] text-slate-500">
            Discount given: {formatCurrency(summary.grand_total_discount)}
          </p>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Pending Balance
            </span>
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                Number(summary.grand_total_pending || 0) > 0
                  ? 'bg-rose-50 text-rose-600'
                  : 'bg-emerald-50 text-emerald-600'
              }`}
            >
              <AlertCircle className="w-4 h-4" />
            </div>
          </div>
          <div
            className={`mt-2 text-lg sm:text-xl font-extrabold tabular-numbers break-words leading-snug ${
              Number(summary.grand_total_pending || 0) > 0 ? 'text-rose-600' : 'text-emerald-700'
            }`}
          >
            {formatCurrency(summary.grand_total_pending)}
          </div>
          <p className="mt-1 text-[11px] text-slate-500">
            Pkg due: {formatCurrency(summary.packages_total_pending)} • Retail due:{' '}
            {formatCurrency(summary.retail_total_pending)}
          </p>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Packages & Services
            </span>
            <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <Package className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 text-2xl font-extrabold text-slate-900">
            {(summary.total_packages_count || 0) + (summary.total_counsellings_count || 0)}
          </div>
          <p className="mt-1 text-[11px] text-slate-500">
            {summary.completed_sessions_count || 0}/{summary.total_sessions_count || 0} sessions
            completed • {summary.total_retail_sales_count || 0} retail bills
          </p>
        </div>
      </div>

      {/* Tabs Container */}
      <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm overflow-hidden">
        {/* Tab Bar */}
        <div className="flex flex-wrap items-center gap-1 px-4 sm:px-6 pt-4 border-b border-slate-200 bg-slate-50/60">
          {canViewAccount && (
            <button
              type="button"
              onClick={() => setActiveTab('payments')}
              className={`inline-flex items-center gap-2 px-4 py-3 text-sm font-bold border-b-2 transition-all cursor-pointer ${
                activeTab === 'payments'
                  ? 'border-blue-600 text-blue-700 bg-white rounded-t-xl'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              <IndianRupee className="w-4 h-4" />
              Payments
              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700">
                {payments.length}
              </span>
            </button>
          )}

          {canViewAccount && (
            <button
              type="button"
              onClick={() => setActiveTab('packages')}
              className={`inline-flex items-center gap-2 px-4 py-3 text-sm font-bold border-b-2 transition-all cursor-pointer ${
                activeTab === 'packages'
                  ? 'border-blue-600 text-blue-700 bg-white rounded-t-xl'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              <Package className="w-4 h-4" />
              Packages & Services
              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700">
                {packages.length + productSales.length}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setActiveTab('personal')}
            className={`inline-flex items-center gap-2 px-4 py-3 text-sm font-bold border-b-2 transition-all cursor-pointer ${
              activeTab === 'personal'
                ? 'border-blue-600 text-blue-700 bg-white rounded-t-xl'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <User className="w-4 h-4" />
            Personal Details
          </button>
        </div>

        {/* Tab 1: Payments */}
        {activeTab === 'payments' && (
          <div className="p-5 sm:p-6 space-y-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {[
                  { id: 'all', label: `All (${payments.length})` },
                  {
                    id: 'appointment',
                    label: `Packages & Counselling (${
                      payments.filter((p) => p.source_type !== 'product_sale').length
                    })`,
                  },
                  {
                    id: 'product_sale',
                    label: `Retail Products (${
                      payments.filter((p) => p.source_type === 'product_sale').length
                    })`,
                  },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setPaymentFilter(f.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                      paymentFilter === f.id
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="relative w-full md:w-72">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={paymentSearch}
                  onChange={(e) => setPaymentSearch(e.target.value)}
                  placeholder="Search receipt #, booking #, mode..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>
            </div>

            {/* Filtered Totals Strip */}
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-slate-50 border border-slate-200/80 text-xs">
              <span className="font-semibold text-slate-600">
                Showing <strong className="text-slate-900">{filteredPayments.length}</strong>{' '}
                payment record(s)
              </span>
              <div className="flex flex-wrap items-center gap-4">
                <span className="text-slate-600">
                  Total Paid:{' '}
                  <strong className="text-emerald-700">
                    {formatCurrency(filteredPaymentTotals.amount)}
                  </strong>
                </span>
                <span className="text-slate-600">
                  Total Discount:{' '}
                  <strong className="text-amber-700">
                    {formatCurrency(filteredPaymentTotals.discount)}
                  </strong>
                </span>
              </div>
            </div>

            {filteredPayments.length === 0 ? (
              <div className="py-12 text-center text-slate-500 text-sm">
                No payment records found for this client.
              </div>
            ) : (
              <div className="rounded-2xl border border-slate-200 overflow-hidden">
                <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      <th className="py-3 px-4">Date & Receipt</th>
                      <th className="py-3 px-4">Source / Reference</th>
                      <th className="py-3 px-4">Mode</th>
                      <th className="py-3 px-4 text-right">Amount Paid</th>
                      <th className="py-3 px-4 text-right">Discount</th>
                      <th className="py-3 px-4 text-right">Balance Due</th>
                      <th className="py-3 px-4">Collected By</th>
                      <th className="py-3 px-4">Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {paginatedPayments.map((p) => {
                      const detailUrl =
                        !canOpenBookingDetail(p.clinic?.id) || p.source_type === 'product_sale'
                          ? null
                          : p.booking_type === 'counselling'
                          ? `/admin/counselling/${p.reference_id}`
                          : `/admin/appointments/${p.reference_id}`;

                      return (
                        <tr key={p.id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <div className="font-bold text-slate-900">
                              {formatDate(p.payment_date)}
                            </div>
                            <div className="font-mono text-[11px] text-slate-500">
                              {p.receipt_number || 'Legacy Receipt'}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                                  p.source_type === 'product_sale'
                                    ? 'bg-purple-50 text-purple-700 border border-purple-200'
                                    : p.booking_type === 'counselling'
                                    ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                    : 'bg-blue-50 text-blue-700 border border-blue-200'
                                }`}
                              >
                                {p.source_type === 'product_sale'
                                  ? 'Retail'
                                  : p.booking_type === 'counselling'
                                  ? 'Counselling'
                                  : 'Package'}
                              </span>
                              {detailUrl ? (
                                <Link
                                  to={detailUrl}
                                  className="font-mono font-bold text-blue-600 hover:underline inline-flex items-center gap-1"
                                >
                                  {p.reference_number}
                                  <ExternalLink className="w-3 h-3" />
                                </Link>
                              ) : (
                                <span className="font-mono font-bold text-slate-700">
                                  {p.reference_number}
                                </span>
                              )}
                            </div>
                            {p.clinic?.name && (
                              <div className="text-[11px] text-slate-400 mt-0.5">
                                {p.clinic.name}
                                {p.clinic.branch_name ? ` (${p.clinic.branch_name})` : ''}
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold capitalize">
                              {p.payment_mode || 'cash'}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-right whitespace-nowrap font-bold text-emerald-700">
                            {formatCurrency(p.amount)}
                          </td>
                          <td className="py-3.5 px-4 text-right whitespace-nowrap text-amber-700 font-semibold">
                            {Number(p.discount_amount || 0) > 0
                              ? formatCurrency(p.discount_amount)
                              : '—'}
                          </td>
                          <td className="py-3.5 px-4 text-right whitespace-nowrap font-semibold text-slate-700">
                            {formatCurrency(p.balance_remaining)}
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap text-slate-600">
                            {p.collected_by?.name || '—'}
                          </td>
                          <td className="py-3.5 px-4 max-w-[220px] text-slate-500">
                            <span className="line-clamp-2" title={p.payment_notes || ''}>
                              {p.payment_notes || '—'}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                </div>
                <TablePagination
                  totalItems={filteredPayments.length}
                  page={paymentPage}
                  perPage={paymentPerPage}
                  onPageChange={setPaymentPage}
                  onPerPageChange={setPaymentPerPage}
                  itemLabel="payments"
                />
              </div>
            )}
          </div>
        )}

        {/* Tab 2: Packages & Services */}
        {activeTab === 'packages' && (
          <div className="p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              {[
                { id: 'all', label: `All (${packages.length + productSales.length})` },
                {
                  id: 'appointment',
                  label: `Packages (${
                    packages.filter((p) => p.booking_type !== 'counselling').length
                  })`,
                },
                {
                  id: 'counselling',
                  label: `Counsellings (${
                    packages.filter((p) => p.booking_type === 'counselling').length
                  })`,
                },
                { id: 'retail', label: `Retail Sales (${productSales.length})` },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setPackageFilter(f.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                    packageFilter === f.id
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {filteredPackages.length === 0 && (!showRetailSales || productSales.length === 0) ? (
              <div className="py-12 text-center text-slate-500 text-sm">
                No packages, services, or retail purchases found for this client.
              </div>
            ) : (
              <div className="space-y-5">
                {filteredPackages.map((pkg) => {
                  const isCounselling = pkg.booking_type === 'counselling';
                  const detailRoute = isCounselling
                    ? `/admin/counselling/${pkg.id}`
                    : `/admin/appointments/${pkg.id}`;
                  const pkgServices = pkg.package_services || [];
                  const sessions = pkg.sessions || [];
                  const products = pkg.products || [];

                  return (
                    <div
                      key={pkg.id}
                      className="rounded-2xl border border-slate-200 overflow-hidden bg-white shadow-2xs"
                    >
                      {/* Package Header */}
                      <div className="p-4 sm:p-5 bg-slate-50/80 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`px-2.5 py-0.5 rounded-lg text-[11px] font-bold uppercase ${
                                isCounselling
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-blue-100 text-blue-800'
                              }`}
                            >
                              {isCounselling ? 'Counselling' : 'Package'}
                            </span>
                            <span className="font-mono font-extrabold text-sm text-slate-900">
                              {pkg.appointment_number}
                            </span>
                            <PaymentStatusBadge status={pkg.payment_status} />
                          </div>
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                            <span className="inline-flex items-center gap-1">
                              <Calendar className="w-3.5 h-3.5" />
                              {formatDate(pkg.appointment_date)}
                            </span>
                            {pkg.clinic?.name && (
                              <span className="inline-flex items-center gap-1">
                                <Building2 className="w-3.5 h-3.5" />
                                {pkg.clinic.name}
                                {pkg.clinic.branch_name ? ` (${pkg.clinic.branch_name})` : ''}
                              </span>
                            )}
                            {pkg.admin?.name && (
                              <span>Booked by: {pkg.admin.name}</span>
                            )}
                            {pkg.sales_team?.name && (
                              <span>Sales: {pkg.sales_team.name}</span>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-4">
                          <div className="text-right">
                            <div className="text-[11px] text-slate-500 font-semibold">
                              Total Fee
                            </div>
                            <div className="text-sm font-extrabold text-slate-900">
                              {formatCurrency(pkg.appointment_fees)}
                            </div>
                            {Number(pkg.gst_amount || 0) > 0 && (
                              <div className="text-[10px] text-slate-500">
                                {formatCurrency(pkg.subtotal_amount)} + {Number(pkg.gst_percentage || 0)}% GST (
                                {formatCurrency(pkg.gst_amount)})
                              </div>
                            )}
                          </div>
                          <div className="text-right">
                            <div className="text-[11px] text-slate-500 font-semibold">Paid</div>
                            <div className="text-sm font-extrabold text-emerald-700">
                              {formatCurrency(pkg.total_paid)}
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="text-[11px] text-slate-500 font-semibold">Balance</div>
                            <div
                              className={`text-sm font-extrabold ${
                                Number(pkg.balance_remaining || 0) > 0
                                  ? 'text-rose-600'
                                  : 'text-slate-700'
                              }`}
                            >
                              {formatCurrency(pkg.balance_remaining)}
                            </div>
                          </div>
                          {canOpenBookingDetail(pkg.clinic_id) && (
                            <Link
                              to={detailRoute}
                              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-200 hover:bg-blue-50 hover:border-blue-200 text-xs font-bold text-slate-700 hover:text-blue-700 transition-all"
                            >
                              View Details
                              <ExternalLink className="w-3.5 h-3.5" />
                            </Link>
                          )}
                        </div>
                      </div>

                      <div className="p-4 sm:p-5 space-y-5">
                        {/* Package Services */}
                        {pkgServices.length > 0 && (
                          <div className="space-y-2">
                            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                              <Package className="w-3.5 h-3.5 text-indigo-500" />
                              Purchased Package Services ({pkgServices.length})
                            </h4>
                            <div className="overflow-x-auto rounded-xl border border-slate-200">
                              <table className="w-full text-left border-collapse text-xs">
                                <thead>
                                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500">
                                    <th className="py-2.5 px-3">Service</th>
                                    <th className="py-2.5 px-3">Slots</th>
                                    <th className="py-2.5 px-3">Staff</th>
                                    <th className="py-2.5 px-3 text-right">Service Fee</th>
                                    <th className="py-2.5 px-3">Notes / Treatment</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                  {pkgServices.map((ps) => (
                                    <tr key={ps.id}>
                                      <td className="py-2.5 px-3 font-semibold text-slate-800">
                                        {ps.service?.name || 'Service'}
                                        {ps.service?.category?.name && (
                                          <span className="ml-1.5 text-[10px] text-slate-400">
                                            ({ps.service.category.name})
                                          </span>
                                        )}
                                      </td>
                                      <td className="py-2.5 px-3 font-mono text-slate-700">
                                        {ps.slots || 1} slot(s)
                                      </td>
                                      <td className="py-2.5 px-3 text-slate-600">
                                        {ps.staff?.name || '—'}
                                      </td>
                                      <td className="py-2.5 px-3 text-right font-bold text-slate-800">
                                        {formatCurrency(ps.service_fee)}
                                      </td>
                                      <td className="py-2.5 px-3 text-slate-500">
                                        {ps.treatment_details || '—'}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        )}

                        {/* Individual Sessions / Services Taken */}
                        {sessions.length > 0 && (
                          <div className="space-y-2">
                            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                              <Stethoscope className="w-3.5 h-3.5 text-blue-500" />
                              Sessions & Services Taken ({sessions.length})
                            </h4>
                            <div className="overflow-x-auto rounded-xl border border-slate-200">
                              <table className="w-full text-left border-collapse text-xs">
                                <thead>
                                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500">
                                    <th className="py-2.5 px-3">Session</th>
                                    <th className="py-2.5 px-3">Date & Time</th>
                                    <th className="py-2.5 px-3">Service</th>
                                    <th className="py-2.5 px-3">Staff / Executed By</th>
                                    <th className="py-2.5 px-3">Status</th>
                                    <th className="py-2.5 px-3">Treatment Details</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                  {sessions.map((s) => (
                                    <tr key={s.id}>
                                      <td className="py-2.5 px-3 font-mono font-bold text-slate-700">
                                        #{s.session_number}
                                      </td>
                                      <td className="py-2.5 px-3 whitespace-nowrap text-slate-700">
                                        {formatDate(s.session_date)}
                                        {s.session_time ? ` • ${s.session_time}` : ''}
                                      </td>
                                      <td className="py-2.5 px-3 font-semibold text-slate-800">
                                        {s.service?.name || 'Consultation / Service'}
                                      </td>
                                      <td className="py-2.5 px-3 text-slate-600">
                                        {s.executed_by?.name || s.staff?.name || '—'}
                                      </td>
                                      <td className="py-2.5 px-3">
                                        <SessionStatusBadge status={s.status} />
                                      </td>
                                      <td className="py-2.5 px-3 text-slate-500">
                                        {s.treatment_details || '—'}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        )}

                        {/* Attached Products */}
                        {products.length > 0 && (
                          <div className="space-y-2">
                            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                              <ShoppingBag className="w-3.5 h-3.5 text-purple-500" />
                              Products Included ({products.length})
                            </h4>
                            <div className="flex flex-wrap gap-2">
                              {products.map((pr) => (
                                <div
                                  key={pr.id}
                                  className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                                >
                                  <span className="font-bold text-slate-800">
                                    {pr.product_name}
                                  </span>{' '}
                                  <span className="text-slate-500">
                                    × {pr.quantity} ({formatCurrency(pr.total_price)})
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}

                {/* Retail Product Sales */}
                {showRetailSales &&
                  productSales.map((sale) => (
                    <div
                      key={`sale-${sale.id}`}
                      className="rounded-2xl border border-slate-200 overflow-hidden bg-white shadow-2xs"
                    >
                      <div className="p-4 sm:p-5 bg-purple-50/50 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="px-2.5 py-0.5 rounded-lg text-[11px] font-bold uppercase bg-purple-100 text-purple-800">
                              Retail Purchase
                            </span>
                            <span className="font-mono font-extrabold text-sm text-slate-900">
                              {sale.sale_number}
                            </span>
                            <PaymentStatusBadge status={sale.payment_status} />
                          </div>
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                            <span className="inline-flex items-center gap-1">
                              <Calendar className="w-3.5 h-3.5" />
                              {formatDate(sale.sale_date)}
                            </span>
                            {sale.receipt_number && (
                              <span className="font-mono">Receipt: {sale.receipt_number}</span>
                            )}
                            {sale.admin?.name && <span>Sold by: {sale.admin.name}</span>}
                          </div>
                        </div>

                        <div className="flex items-center gap-4">
                          <div className="text-right">
                            <div className="text-[11px] text-slate-500 font-semibold">Total</div>
                            <div className="text-sm font-extrabold text-slate-900">
                              {formatCurrency(sale.total_amount)}
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="text-[11px] text-slate-500 font-semibold">Paid</div>
                            <div className="text-sm font-extrabold text-emerald-700">
                              {formatCurrency(sale.paid_amount)}
                            </div>
                          </div>
                        </div>
                      </div>

                      {sale.items?.length > 0 && (
                        <div className="p-4 sm:p-5 overflow-x-auto">
                          <table className="w-full text-left border-collapse text-xs">
                            <thead>
                              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500">
                                <th className="py-2 px-3">Product</th>
                                <th className="py-2 px-3">Qty</th>
                                <th className="py-2 px-3 text-right">Unit Price</th>
                                <th className="py-2 px-3 text-right">Discount</th>
                                <th className="py-2 px-3 text-right">Total</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {sale.items.map((item) => (
                                <tr key={item.id}>
                                  <td className="py-2 px-3 font-semibold text-slate-800">
                                    {item.product_name}
                                  </td>
                                  <td className="py-2 px-3 font-mono">{item.quantity}</td>
                                  <td className="py-2 px-3 text-right">
                                    {formatCurrency(item.unit_price)}
                                  </td>
                                  <td className="py-2 px-3 text-right text-amber-700">
                                    {Number(item.discount || 0) > 0
                                      ? formatCurrency(item.discount)
                                      : '—'}
                                  </td>
                                  <td className="py-2 px-3 text-right font-bold text-slate-900">
                                    {formatCurrency(item.total_price)}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  ))}
              </div>
            )}
          </div>
        )}

        {/* Tab 3: Personal Details */}
        {activeTab === 'personal' && (
          <div className="p-5 sm:p-6">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Patient Information */}
              <div className="rounded-2xl border border-slate-200 p-5 space-y-4">
                <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-3">
                  <User className="w-4 h-4 text-blue-600" />
                  Personal Information
                </h3>

                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div>
                    <dt className="text-slate-400 font-semibold uppercase tracking-wider text-[10px]">
                      Full Name
                    </dt>
                    <dd className="mt-1 font-bold text-slate-900 text-sm">{customer.name}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-400 font-semibold uppercase tracking-wider text-[10px]">
                      Record ID
                    </dt>
                    <dd className="mt-1 font-mono font-bold text-slate-800">
                      {formatRecordId(customer.id)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-400 font-semibold uppercase tracking-wider text-[10px]">
                      Mobile Number
                    </dt>
                    <dd className="mt-1 font-semibold text-blue-600">
                      <a href={`tel:${customer.mobile}`} className="hover:underline">
                        {customer.mobile}
                      </a>
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-400 font-semibold uppercase tracking-wider text-[10px]">
                      Email Address
                    </dt>
                    <dd className="mt-1 font-semibold text-slate-800">
                      {customer.email ? (
                        <a href={`mailto:${customer.email}`} className="text-blue-600 hover:underline">
                          {customer.email}
                        </a>
                      ) : (
                        <span className="text-slate-400 italic">Not provided</span>
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-400 font-semibold uppercase tracking-wider text-[10px]">
                      Gender
                    </dt>
                    <dd className="mt-1 font-semibold text-slate-800 capitalize">
                      {customer.gender || 'Unspecified'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-400 font-semibold uppercase tracking-wider text-[10px]">
                      Age
                    </dt>
                    <dd className="mt-1 font-semibold text-slate-800">
                      {customer.age ? `${customer.age} Years` : 'Not recorded'}
                    </dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-slate-400 font-semibold uppercase tracking-wider text-[10px]">
                      Residential Address
                    </dt>
                    <dd className="mt-1 text-slate-700 leading-relaxed flex items-start gap-2">
                      <MapPin className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                      <span>
                        {customer.address || (
                          <span className="text-slate-400 italic">No address recorded</span>
                        )}
                      </span>
                    </dd>
                  </div>
                </dl>
              </div>

              {/* Registration & System Info */}
              <div className="rounded-2xl border border-slate-200 p-5 space-y-4">
                <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-3">
                  <ShieldCheck className="w-4 h-4 text-indigo-600" />
                  Registration & Account Status
                </h3>

                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div>
                    <dt className="text-slate-400 font-semibold uppercase tracking-wider text-[10px]">
                      OPD Status
                    </dt>
                    <dd className="mt-1">
                      {customer.is_active ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          Active OPD
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-slate-100 text-slate-600 border border-slate-200">
                          Inactive
                        </span>
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-400 font-semibold uppercase tracking-wider text-[10px]">
                      Registered On
                    </dt>
                    <dd className="mt-1 font-semibold text-slate-800">
                      {formatDateTime(customer.created_at)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-400 font-semibold uppercase tracking-wider text-[10px]">
                      Registered By Admin
                    </dt>
                    <dd className="mt-1 font-semibold text-slate-800">
                      {customer.admin?.name || 'System'}
                      {customer.admin?.email && (
                        <div className="text-[11px] text-slate-400 font-normal">
                          {customer.admin.email}
                        </div>
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-400 font-semibold uppercase tracking-wider text-[10px]">
                      Clinic / Branch
                    </dt>
                    <dd className="mt-1 font-semibold text-slate-800">
                      {customer.admin?.clinic?.name
                        ? `${customer.admin.clinic.name}${
                            customer.admin.clinic.branch_name
                              ? ` (${customer.admin.clinic.branch_name})`
                              : ''
                          }`
                        : '—'}
                    </dd>
                  </div>
                  <div className="sm:col-span-2 pt-2 border-t border-slate-100 flex flex-wrap gap-2">
                    {canEditCustomer && (
                      <Link
                        to={`/admin/customers/${customer.id}/edit`}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 transition-all"
                      >
                        <Edit className="w-3.5 h-3.5" />
                        Edit Personal Details
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowOpdCard(true)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-bold hover:bg-indigo-100 transition-all cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      View / Print OPD Card
                    </button>
                  </div>
                </dl>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* OPD Card Modal */}
      {showOpdCard && (
        <PatientOpdCardModal
          customer={customer}
          onClose={() => setShowOpdCard(false)}
        />
      )}
    </div>
  );
}
