import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useParams, useNavigate, useLocation, Link } from 'react-router-dom';
import {
  ArrowLeft,
  ReceiptIndianRupee,
  Wallet,
  CheckCircle2,
  Clock,
  Printer,
  ChevronDown,
  Layers,
  Plus,
  Trash2,
  Search,
  Users,
  Percent,
  History,
  Building2,
  Eye,
  User,
  Phone,
  Mail,
  MapPin,
  Calendar,
  X,
  Lock,
  RotateCcw,
} from 'lucide-react';
import IssueRefundModal from '../../components/admin/IssueRefundModal';
import adminMasterAppointmentService from '../../services/adminMasterAppointmentService';
import adminClinicManagementService from '../../services/adminClinicManagementService';
import AppointmentReceiptModal from '../../components/admin/AppointmentReceiptModal';
import PaymentModeSelector from '../../components/admin/PaymentModeSelector';
import LoadingState from '../../components/LoadingState';
import TableLoader, { TableFetchOverlay } from '../../components/TableLoader';
import TablePagination, { paginateRows } from '../../components/TablePagination';
import { useToast } from '../../context/ToastContext';

export default function AdminAppointmentCollectionPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();

  const [appointment, setAppointment] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const isCounselling =
    appointment?.booking_type === 'counselling' ||
    String(appointment?.appointment_number || '').startsWith('CNS-') ||
    location.pathname.startsWith('/admin/counselling') ||
    location.state?.from === '/admin/counselling';
  const basePath = isCounselling ? '/admin/counselling' : '/admin/appointments';
  const backTarget = location.state?.from || (isCounselling ? '/admin/counselling' : `/admin/appointments/${id}`);

  const [serviceAmount, setServiceAmount] = useState('');
  const [serviceDiscount, setServiceDiscount] = useState('');
  const [paymentDate, setPaymentDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [paymentMode, setPaymentMode] = useState('cash');
  const [paymentNotes, setPaymentNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [paymentsHistory, setPaymentsHistory] = useState([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [historyPage, setHistoryPage] = useState(1);
  const [historyPerPage, setHistoryPerPage] = useState(10);

  // Card 2: Sales Partner + Service Commission rows
  const [partnerOptions, setPartnerOptions] = useState([]);
  const [isLoadingPartners, setIsLoadingPartners] = useState(false);
  const [salesPartnerRows, setSalesPartnerRows] = useState([
    { partnerUid: '', servicePercentage: '' },
  ]);
  const [showPartnerCommission, setShowPartnerCommission] = useState(false);
  const [commissionModalSession, setCommissionModalSession] = useState(null);
  const [refundModalOpen, setRefundModalOpen] = useState(false);
  const [sessionCommissionChoices, setSessionCommissionChoices] = useState({});
  const [openDropdownIdx, setOpenDropdownIdx] = useState(null);
  const [partnerSearch, setPartnerSearch] = useState('');
  const [isSavingCommission, setIsSavingCommission] = useState(false);

  const syncPartnersFromResponse = useCallback((rawPartners) => {
    const list = Array.isArray(rawPartners) ? rawPartners : [];
    setAppointment((prev) => (prev ? { ...prev, sales_partners: list } : prev));
    const savedRows = list.map((sp) => {
      const isNoComm = sp.partner_type === 'none' || Boolean(sp.no_commission);
      return {
        session_id: sp.session_id ?? null,
        partnerUid: isNoComm ? 'none:0' : `${sp.partner_type}:${sp.partner_id}`,
        servicePercentage: String(sp.service_percentage ?? ''),
        isNoCommission: isNoComm,
        name: sp.name || '',
        code: sp.code || '',
      };
    });
    setSalesPartnerRows([...savedRows, { partnerUid: '', servicePercentage: '' }]);
    const hasActivePartner = savedRows.some((r) => !r.isNoCommission);
    setShowPartnerCommission(hasActivePartner);

    const nextChoices = {};
    if (hasActivePartner) {
      nextChoices.package = 'give';
    } else if (savedRows.some((r) => r.isNoCommission)) {
      nextChoices.package = 'none';
    }
    setSessionCommissionChoices(nextChoices);
  }, []);

  // Receipt modal
  const [receiptModal, setReceiptModal] = useState({
    isOpen: false,
    payment: null,
    type: 'payment',
  });

  const sessions = useMemo(() => {
    return Array.isArray(appointment?.sessions) ? appointment.sessions : [];
  }, [appointment]);

  const totalServiceFees = useMemo(() => {
    if (!appointment) return 0;
    if (sessions.length > 0) {
      if (Number(appointment.appointment_fees || 0) > 0) {
        return Number(appointment.appointment_fees);
      }
      return sessions.reduce((acc, s) => {
        const p = s.consultation_fee ?? s.service?.price ?? s.payment_amount ?? 0;
        return acc + Number(p || 0);
      }, 0);
    }
    return Number(appointment.appointment_fees || 0);
  }, [appointment, sessions]);

  const totalFees = totalServiceFees;

  const totalPaid = useMemo(() => {
    if (!appointment) return 0;
    if (Array.isArray(appointment.payments) && appointment.payments.length > 0) {
      return appointment.payments.reduce((acc, p) => {
        const svcPaid = Number(p.service_amount || 0);
        const rawPaid = Number(p.amount || 0);
        return acc + (svcPaid > 0 ? svcPaid : rawPaid);
      }, 0);
    }
    if (appointment.total_paid !== undefined) {
      return Number(appointment.total_paid || 0);
    }
    return sessions.reduce((acc, s) => acc + Number(s.payment_amount || 0), 0);
  }, [appointment, sessions]);

  const totalDiscount = useMemo(() => {
    if (!appointment) return 0;
    if (Array.isArray(appointment.payments) && appointment.payments.length > 0) {
      return appointment.payments.reduce((acc, p) => acc + Number(p.service_discount || 0), 0);
    }
    if (appointment.total_discount !== undefined) {
      return Number(appointment.total_discount || 0);
    }
    return 0;
  }, [appointment]);

  const serviceSettledSoFar = useMemo(() => {
    if (totalPaid + totalDiscount > 0) {
      return totalPaid + totalDiscount;
    }
    if (sessions.length > 0) {
      return sessions.reduce((acc, s) => acc + Number(s.payment_amount || 0), 0);
    }
    return 0;
  }, [sessions, totalPaid, totalDiscount]);

  const serviceBalanceRemaining = useMemo(() => {
    return Math.max(0, Number((totalServiceFees - serviceSettledSoFar).toFixed(2)));
  }, [totalServiceFees, serviceSettledSoFar]);

  const balanceRemaining = serviceBalanceRemaining;

  const computeServiceBalance = (appt) => {
    if (!appt) return 0;
    const serviceFee = Number(appt.appointment_fees || 0);
    const paid = Number(appt.total_paid || 0) + Number(appt.total_discount || 0);
    return Math.max(0, Number((serviceFee - paid).toFixed(2)));
  };

  const prefillBalances = (appt) => {
    const serviceRem = computeServiceBalance(appt);
    setServiceAmount(serviceRem > 0 ? String(serviceRem) : '');
    setServiceDiscount('');
  };

  const fetchCollectionData = useCallback(
    async (showPageLoader = true) => {
      if (showPageLoader) setIsLoading(true);
      setIsLoadingHistory(true);
      try {
        const [apptRes, paymentsRes] = await Promise.all([
          adminMasterAppointmentService.get(id),
          adminMasterAppointmentService.getPayments(id).catch(() => null),
        ]);

        if (apptRes?.success && apptRes.data) {
          setAppointment(apptRes.data);
          prefillBalances(apptRes.data);
          syncPartnersFromResponse(apptRes.data.sales_partners);
        } else {
          const fallbackDir = location.pathname.startsWith('/admin/counselling')
            ? '/admin/counselling'
            : '/admin/appointments';
          toast.error(fallbackDir === '/admin/counselling' ? 'Counselling record not found.' : 'Appointment not found.');
          navigate(fallbackDir);
          return;
        }

        if (paymentsRes?.success && Array.isArray(paymentsRes.data)) {
          setPaymentsHistory(paymentsRes.data);
        }
      } catch (err) {
        console.error('Failed to load collection data:', err);
        toast.error(err.response?.data?.message || 'Failed to load appointment collection details.');
      } finally {
        if (showPageLoader) setIsLoading(false);
        setIsLoadingHistory(false);
      }
    },
    [id, navigate, syncPartnersFromResponse, toast]
  );

  useEffect(() => {
    fetchCollectionData(true);
  }, [fetchCollectionData]);

  useEffect(() => {
    setIsLoadingPartners(true);
    adminClinicManagementService
      .getStaff({ per_page: 200 })
      .catch(() => null)
      .then((staffRes) => {
        const extractList = (res) => {
          if (!res) return [];
          if (Array.isArray(res.data)) return res.data;
          if (Array.isArray(res.data?.data)) return res.data.data;
          if (Array.isArray(res)) return res;
          return [];
        };
        const staffList = extractList(staffRes).map((s) => ({
          uid: `staff:${s.id}`,
          partner_type: 'staff',
          partner_id: s.id,
          name: s.name || 'Unnamed',
          code: s.staff_code || s.code || '',
          phone: s.mobile || s.phone || '',
          badge: s.department || s.designation || 'Staff',
        }));
        setPartnerOptions(staffList);
      })
      .finally(() => {
        setIsLoadingPartners(false);
      });
  }, []);

  const parsedServiceAmount = parseFloat(serviceAmount) || 0;
  const parsedServiceDiscount = parseFloat(serviceDiscount) || 0;

  const netCashReceiving = Number(parsedServiceAmount.toFixed(2));
  const totalDiscountGiving = Number(parsedServiceDiscount.toFixed(2));
  const totalSettlementNow = Number((netCashReceiving + totalDiscountGiving).toFixed(2));
  const exceedsServiceDue = totalSettlementNow > serviceBalanceRemaining + 0.009;
  const hasServiceSettlement = totalSettlementNow > 0;
  const hasLiveSettlement = hasServiceSettlement;

  const handleServiceAmountChange = (val) => {
    if (val === '') {
      setServiceAmount('');
      return;
    }
    const num = parseFloat(val);
    if (!Number.isNaN(num)) {
      if (num < 0) {
        setServiceAmount('');
        return;
      }
      const maxAllowed = Math.max(0, Number((serviceBalanceRemaining - parsedServiceDiscount).toFixed(2)));
      if (num > maxAllowed) {
        setServiceAmount(maxAllowed > 0 ? String(maxAllowed) : '');
        return;
      }
    }
    setServiceAmount(val);
  };

  const handleServiceDiscountChange = (val) => {
    if (val === '') {
      setServiceDiscount('');
      return;
    }
    const disc = parseFloat(val);
    if (!Number.isNaN(disc)) {
      if (disc < 0) {
        setServiceDiscount('');
        return;
      }
      const clampedDisc = disc > serviceBalanceRemaining ? serviceBalanceRemaining : disc;
      setServiceDiscount(disc > serviceBalanceRemaining ? String(clampedDisc) : val);
      const currentRecv = parseFloat(serviceAmount) || 0;
      if (currentRecv + clampedDisc > serviceBalanceRemaining) {
        const cappedRecv = Math.max(0, Number((serviceBalanceRemaining - clampedDisc).toFixed(2)));
        setServiceAmount(cappedRecv > 0 ? String(cappedRecv) : '');
      }
      return;
    }
    setServiceDiscount(val);
  };

  // Live Real-Time Cascade FIFO Simulation for Services
  const { liveServiceAllocation, liveServicePayment } = useMemo(() => {
    const svcTargetCumulative = serviceSettledSoFar + parsedServiceAmount + parsedServiceDiscount;

    const completedSessions = sessions.filter((s) => s.status !== 'cancelled');
    const serviceResult = completedSessions.reduce(
      (acc, s) => {
        const fee = Number(s.consultation_fee ?? s.service?.price ?? s.payment_amount ?? 0);
        const prevPaid = Number(s.payment_amount || 0);
        const allocated = Math.min(acc.remaining, fee);
        const balance = Math.max(0, fee - prevPaid);
        const thisContribution = Math.max(0, allocated - prevPaid);

        acc.items.push({
          id: s.id,
          session_number: s.session_number,
          name: s.service?.name || s.treatment_details || `Session #${s.session_number}`,
          fee,
          prevPaid,
          thisContribution,
          totalAllocated: allocated,
          balance,
          status: prevPaid >= fee && fee > 0 ? 'paid' : prevPaid > 0 ? 'partial' : 'unpaid',
        });
        acc.remaining = Math.max(0, acc.remaining - allocated);
        return acc;
      },
      { items: [], remaining: svcTargetCumulative }
    );

    return {
      liveServiceAllocation: serviceResult.items,
      // Sales Partner commission applies only to actual cash received (excluding discount)
      liveServicePayment: parsedServiceAmount,
    };
  }, [parsedServiceAmount, parsedServiceDiscount, serviceSettledSoFar, sessions]);

  const allocationRows = useMemo(() => {
    if (totalServiceFees <= 0 && liveServiceAllocation.length === 0) return [];
    const uniqueNames = Array.from(
      new Set(
        sessions
          .filter((s) => s.status !== 'cancelled')
          .map((s) => s.service?.name || s.treatment_details)
          .filter(Boolean)
      )
    );
    const pkgSummaryName =
      uniqueNames.length > 0
        ? uniqueNames.join(', ')
        : appointment?.treatment_details || 'Package Services';
    const effectiveFee = totalServiceFees > 0
      ? totalServiceFees
      : liveServiceAllocation.reduce((sum, s) => sum + Number(s.fee || 0), 0);

    return [
      {
        id: null,
        session_number: 'PKG',
        name: pkgSummaryName,
        sessionCount: sessions.filter((s) => s.status !== 'cancelled').length,
        fee: effectiveFee,
        prevPaid: serviceSettledSoFar,
        thisContribution: hasServiceSettlement ? parsedServiceAmount : 0,
        totalAllocated: serviceSettledSoFar + parsedServiceAmount + parsedServiceDiscount,
        balance: serviceBalanceRemaining,
        status:
          serviceBalanceRemaining <= 0 && effectiveFee > 0
            ? 'paid'
            : serviceSettledSoFar > 0
              ? 'partial'
              : 'unpaid',
      },
    ];
  }, [
    liveServiceAllocation,
    totalServiceFees,
    sessions,
    appointment,
    serviceSettledSoFar,
    hasServiceSettlement,
    parsedServiceAmount,
    parsedServiceDiscount,
    serviceBalanceRemaining,
  ]);

  const isFirstPaymentLocked = totalPaid > 0 || paymentsHistory.length > 0;

  const isCommissionAllocated = useMemo(() => {
    if (isCounselling) return true;
    if (isFirstPaymentLocked) return true;
    if (allocationRows.length === 0) return true;
    const hasStaff = salesPartnerRows.slice(0, -1).some((r) => !r.isNoCommission);
    return hasStaff || sessionCommissionChoices.package === 'none';
  }, [isCounselling, isFirstPaymentLocked, allocationRows, salesPartnerRows, sessionCommissionChoices]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (parsedServiceAmount < 0 || parsedServiceDiscount < 0) {
      toast.warning('Amounts and discounts cannot be negative.');
      return;
    }

    if (!hasLiveSettlement) {
      toast.warning('Please enter a service received amount or discount greater than 0.');
      return;
    }

    const svcSettledNow = parsedServiceAmount + parsedServiceDiscount;
    if (svcSettledNow > serviceBalanceRemaining + 0.01) {
      toast.warning(
        `Service received + discount (₹${svcSettledNow.toLocaleString('en-IN')}) exceeds the remaining service balance of ₹${serviceBalanceRemaining.toLocaleString('en-IN')}.`
      );
      return;
    }

    if (!isCounselling && !isCommissionAllocated) {
      toast.error(
        'Please complete Service Fee Allocation above (Add Commission or No Staff\'s Commission) before recording payment.'
      );
      return;
    }

    // Build sales_partners payload only before first payment is locked
    const filledPartners = [];
    if (!isCounselling && !isFirstPaymentLocked) {
      for (const row of salesPartnerRows) {
        if (row.isNoCommission) {
          continue;
        }
        const hasAnyPct = row.servicePercentage !== '' && row.servicePercentage !== null;

        if (!row.partnerUid && !hasAnyPct) {
          continue;
        }
        if (!row.partnerUid) {
          toast.warning('Please select a Sales Partner for all commission rows.');
          return;
        }
        const svcPct = parseFloat(row.servicePercentage || 0);
        if (Number.isNaN(svcPct) || svcPct < 0 || svcPct > 100) {
          toast.warning('Service commission percentage must be between 0 and 100.');
          return;
        }
        const partner = partnerOptions.find((p) => p.uid === row.partnerUid);
        if (partner) {
          filledPartners.push({
            session_id: row.session_id ?? null,
            partner_type: partner.partner_type,
            partner_id: partner.partner_id,
            name: partner.name,
            code: partner.code,
            percentage: svcPct,
            service_percentage: svcPct,
            product_percentage: 0,
          });
        }
      }
    }

    if (String(paymentMode || '').trim().toLowerCase() === 'finance') {
      toast.warning('Please select a Finance option (Option-1 or Option-2).');
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        amount: netCashReceiving,
        service_amount: parsedServiceAmount,
        product_amount: 0,
        service_discount: parsedServiceDiscount,
        product_discount: 0,
        payment_date: paymentDate || new Date().toISOString().split('T')[0],
        payment_mode: paymentMode,
        payment_notes: paymentNotes.trim() || undefined,
        sales_partners: filledPartners.length > 0 ? filledPartners : undefined,
      };

      const res = await adminMasterAppointmentService.collectPayment(id, payload);
      if (res?.success) {
        toast.success(res.message || 'Payment recorded successfully!');
        navigate(basePath);
      }
    } catch (err) {
      console.error('Failed to collect payment:', err);
      toast.error(err.response?.data?.message || 'Failed to record payment collection.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading) {
    return <LoadingState message="Loading patient collection details..." />;
  }

  if (!appointment) {
    return null;
  }

  const customer = appointment.customer || {};

  return (
    <div className="w-full space-y-6 animate-in fade-in duration-300">
      {/* Top Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate(backTarget)}
          className="inline-flex items-center gap-1.5 text-xs font-semibold font-display text-slate-600 hover:text-emerald-700 transition-colors cursor-pointer w-fit"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back</span>
        </button>

        <div className="flex items-center gap-2.5 flex-wrap">
          <Link
            to={`${basePath}/${id}`}
            state={{ from: isCounselling ? '/admin/counselling' : '/admin/appointments' }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-all shadow-2xs"
          >
            <Eye className="w-3.5 h-3.5 text-indigo-600" />
            <span>{isCounselling ? 'Counselling Details' : 'Appointment Details'}</span>
          </Link>
          {totalPaid > 0 && (
            <button
              type="button"
              onClick={() => setReceiptModal({ isOpen: true, payment: null, type: 'master' })}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold transition-all shadow-2xs cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Master Receipt</span>
            </button>
          )}
        </div>
      </div>

      {/* ============================================================ */}
      {/* CARD 1: CUSTOMER / USER DETAILS & FINANCIAL SUMMARY          */}
      {/* ============================================================ */}
      <div className="bg-white rounded-3xl border border-slate-200/90 p-5 sm:p-6 shadow-xs space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-600 text-white flex items-center justify-center font-bold text-base shrink-0 shadow-sm">
              {customer.name ? customer.name.charAt(0).toUpperCase() : <User className="w-5 h-5" />}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-lg font-bold font-display text-slate-900">
                  {customer.name || 'N/A'}
                </h2>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold bg-blue-50 text-blue-700 border border-blue-200">
                  {appointment.appointment_number}
                </span>
                {customer.gender && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase bg-slate-100 text-slate-600 border border-slate-200">
                    {customer.gender}
                    {customer.age ? ` • ${customer.age} yrs` : ''}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 mt-1.5">
                {customer.mobile && (
                  <span className="inline-flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-emerald-600" />
                    <span className="font-mono font-medium text-slate-700">{customer.mobile}</span>
                  </span>
                )}
                {customer.email && (
                  <span className="inline-flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-blue-600" />
                    <span>{customer.email}</span>
                  </span>
                )}
                {customer.address && (
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-rose-500" />
                    <span className="truncate max-w-xs">{customer.address}</span>
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {appointment.appointment_date && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-700">
                <Calendar className="w-3.5 h-3.5 text-slate-500" />
                <span>{appointment.appointment_date}</span>
              </span>
            )}
            {appointment.clinic && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-teal-50 border border-teal-200 text-xs font-semibold text-teal-800">
                <Building2 className="w-3.5 h-3.5 text-teal-600" />
                <span>
                  {appointment.clinic.name} ({appointment.clinic.clinic_code})
                </span>
              </span>
            )}
            {Number(appointment.total_paid || 0) - Number(appointment.total_refunded || 0) > 0.01 && (
              <button
                type="button"
                onClick={() => setRefundModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 text-xs font-bold transition-all cursor-pointer shadow-2xs"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Issue Refund</span>
              </button>
            )}
            {Number(appointment.total_refunded || 0) > 0 && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-100/80 border border-rose-200 text-xs font-bold text-rose-700 font-mono">
                Refunded: ₹{Number(appointment.total_refunded || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </span>
            )}
          </div>
        </div>

        {/* Financial Summary Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200/90 shadow-2xs">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
              {isCounselling ? 'Total Counselling Fees' : 'Total Package Fees'}
            </span>
            <div className="text-xl font-black text-slate-900 font-mono mt-1">
              ₹{totalFees.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
            {Number(appointment.gst_amount || 0) > 0 && (
              <span className="text-[10px] font-mono text-slate-500 block mt-0.5">
                Base: ₹{Number(appointment.subtotal_amount ?? (totalFees - Number(appointment.gst_amount || 0))).toLocaleString('en-IN', { minimumFractionDigits: 2 })} + GST ({Number(appointment.gst_percentage || 0)}%): ₹{Number(appointment.gst_amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </span>
            )}
            {!isCounselling && appointment.notes ? (
              <span className="text-[11px] text-indigo-700 font-semibold block mt-0.5 truncate" title={appointment.notes}>
                Package: {appointment.notes}
              </span>
            ) : (
              <span className="text-[11px] text-slate-500 block mt-0.5">
                {sessions.length} {isCounselling ? 'Counselling Session(s)' : 'Service(s)'}
              </span>
            )}
          </div>

          <div className="bg-gradient-to-br from-emerald-50 to-teal-50/50 p-4 rounded-2xl border border-emerald-200 shadow-2xs">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-800">
                Total Collected (Paid)
              </span>
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-xl font-black text-emerald-700 font-mono mt-1">
              ₹{totalPaid.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
            <span className="text-[11px] text-emerald-600/80 block mt-0.5 font-medium">
              {totalFees > 0 ? `${Math.round(((totalPaid + totalDiscount) / totalFees) * 100)}% Settled` : '0%'}
              {totalDiscount > 0
                ? ` • Discount: ₹${totalDiscount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`
                : ''}
            </span>
          </div>

          <div
            className={`p-4 rounded-2xl border shadow-2xs ${balanceRemaining <= 0
                ? 'bg-slate-50 border-slate-200 text-slate-700'
                : 'bg-gradient-to-br from-rose-50 to-amber-50/50 border-rose-200'
              }`}
          >
            <div className="flex items-center justify-between">
              <span
                className={`text-[10px] font-bold uppercase tracking-wider ${balanceRemaining <= 0 ? 'text-slate-600' : 'text-rose-800'
                  }`}
              >
                Outstanding Due Balance
              </span>
              <Clock className={`w-4 h-4 ${balanceRemaining <= 0 ? 'text-slate-400' : 'text-rose-600'}`} />
            </div>
            <div
              className={`text-xl font-black font-mono mt-1 ${balanceRemaining <= 0 ? 'text-emerald-700' : 'text-rose-700'
                }`}
            >
              ₹{balanceRemaining.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
            <span
              className={`text-[11px] block mt-0.5 font-medium ${balanceRemaining <= 0 ? 'text-emerald-600' : 'text-rose-600'
                }`}
            >
              {balanceRemaining <= 0 ? '✓ Fully Cleared' : 'Payment Pending'}
            </span>
          </div>
        </div>
      </div>

      {/* ============================================================ */}
      {/* CARD 2: SERVICE FEE ALLOCATION (Placed directly below summary) */}
      {/* ============================================================ */}
      {!isCounselling && !isFirstPaymentLocked && allocationRows.length > 0 && (
        <div className="bg-white rounded-3xl border border-slate-200/90 p-5 sm:p-6 shadow-xs space-y-4 text-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 to-blue-600 text-white flex items-center justify-center shadow-sm">
                <Layers className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  {isCounselling ? 'Service Fee Allocation (Counselling)' : 'Package Fee Allocation'}
                </h2>
                <p className="text-[11px] text-slate-400">
                  Set the overall package commission ratio once before the 1st payment; the exact same percentage applies automatically to every remaining payment until full balance is settled.
                </p>
              </div>
            </div>

            {isFirstPaymentLocked ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200 w-fit shrink-0">
                <Lock className="w-3.5 h-3.5 text-amber-600" />
                <span>Commission Locked (1st Payment Applied)</span>
              </span>
            ) : (
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold border w-fit shrink-0 ${
                  isCommissionAllocated
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-rose-50 text-rose-700 border-rose-200'
                }`}
              >
                {isCommissionAllocated ? '✓ Package Commission Set' : 'Commission Required'}
              </span>
            )}
          </div>

          <div className="border border-slate-200 rounded-2xl overflow-x-auto shadow-2xs">
            <table className="w-full text-left border-collapse min-w-[680px]">
              <thead>
                <tr className="bg-slate-100/80 text-[10px] font-bold uppercase tracking-wider text-slate-600 border-b border-slate-200">
                  <th className="py-2.5 px-3">Package</th>
                  <th className="py-2.5 px-3">Included Services</th>
                  <th className="py-2.5 px-3 text-right">Package Fee (₹)</th>
                  <th className="py-2.5 px-3 text-right">Already Paid</th>
                  {hasServiceSettlement && (
                    <th className="py-2.5 px-3 text-right text-emerald-700 font-bold bg-emerald-50/50">
                      This Payment (+)
                    </th>
                  )}
                  <th className="py-2.5 px-3 text-right">Balance</th>
                  <th className="py-2.5 px-3 text-center">Status</th>
                  <th className="py-2.5 px-3 text-center">Commission</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {allocationRows.map((item) => {
                  const rowPartners = salesPartnerRows.slice(0, -1).filter((r) => !r.isNoCommission);
                  const isGiven = rowPartners.length > 0;
                  const isNone = !isGiven && sessionCommissionChoices.package === 'none';
                  const badgeSummary = isGiven
                    ? rowPartners
                        .map((rp) => {
                          const pObj = partnerOptions.find((p) => p.uid === rp.partnerUid);
                          const label = pObj?.name || rp.name || 'Staff';
                          return `${label} (${rp.servicePercentage}%)`;
                        })
                        .join(', ')
                    : null;

                  return (
                    <tr key="package" className="hover:bg-slate-50/60 transition-colors">
                      <td className="py-2.5 px-3 font-mono font-bold text-slate-700">
                        <div>Package</div>
                        {item.sessionCount > 0 && (
                          <div className="text-[10px] font-sans font-medium text-slate-400">
                            {item.sessionCount} Service{item.sessionCount === 1 ? '' : 's'}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-slate-900">{item.name}</div>
                        {badgeSummary && (
                          <div className="text-[10px] text-emerald-700 font-semibold mt-0.5 truncate max-w-[280px]" title={badgeSummary}>
                            {badgeSummary}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-800">
                        ₹{item.fee.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-slate-600">
                        ₹{item.prevPaid.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>
                      {hasServiceSettlement && (
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-700 bg-emerald-50/30">
                          {item.thisContribution > 0
                            ? `+₹${item.thisContribution.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`
                            : '—'}
                        </td>
                      )}
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-rose-700">
                        {item.balance > 0 ? (
                          `₹${item.balance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`
                        ) : (
                          <span className="text-emerald-600 font-semibold text-[11px]">₹0.00 (Cleared)</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                            item.status === 'paid'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : item.status === 'partial'
                                ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                : 'bg-slate-100 text-slate-600 border border-slate-200'
                          }`}
                        >
                          {item.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <button
                          type="button"
                          onClick={() => {
                            setCommissionModalSession(item);
                            setShowPartnerCommission(isNone ? false : true);
                            setOpenDropdownIdx(null);
                            setPartnerSearch('');
                          }}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-bold border transition-all cursor-pointer ${
                            isGiven
                              ? 'bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700 shadow-xs'
                              : isNone
                                ? 'bg-slate-800 text-white border-slate-800 hover:bg-slate-900 shadow-xs'
                                : 'bg-rose-50 text-rose-700 border-rose-300 ring-2 ring-rose-400/40 hover:bg-rose-100'
                          }`}
                        >
                          {isFirstPaymentLocked ? <Lock className="w-3 h-3" /> : <Users className="w-3 h-3" />}
                          <span>
                            {isGiven
                              ? `Commission (${rowPartners.length})`
                              : isNone
                                ? 'No Commission'
                                : 'Add Commission'}
                          </span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {!isFirstPaymentLocked && !isCommissionAllocated && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium">
              Please click &ldquo;Add Commission&rdquo; for this package to select Give Staff&apos;s Commission or No Staff&apos;s Commission before recording payment.
            </div>
          )}

          {isFirstPaymentLocked && (
            <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 text-amber-800 text-[11px] font-medium flex items-center gap-2">
              <Lock className="w-3.5 h-3.5 shrink-0 text-amber-600" />
              <span>
                The package commission ratio selected at 1st payment is locked and automatically applies to all remaining installments until ₹0.00 balance.
              </span>
            </div>
          )}
        </div>
      )}
      {/* ============================================================ */}
      {/* CARD 4: NEW PAYMENT TRANSACTION                              */}
      {/* ============================================================ */}
      <div className="bg-white rounded-3xl border border-slate-200/90 p-5 sm:p-6 shadow-xs space-y-4 text-xs">
        <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex items-center justify-center shadow-sm">
            <Wallet className="w-4 h-4" />
          </div>
          <div>
            <h2 className="font-bold text-xs uppercase tracking-wider text-slate-800">
              New Payment Transaction
            </h2>
            <p className="text-[11px] text-slate-400">
              Enter amount to collect, payment date, channel mode, and optional receipt remark.
            </p>
          </div>
        </div>

        {balanceRemaining > 0 ? (
          !isCommissionAllocated ? (
            <div className="p-6 rounded-2xl bg-slate-50 border border-dashed border-slate-300 text-center space-y-2">
              <div className="w-10 h-10 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mx-auto border border-rose-200">
                <Lock className="w-4 h-4" />
              </div>
              <div className="text-xs font-bold text-slate-800">
                Payment Section Locked Until Commission Is Configured
              </div>
              <p className="text-[11px] text-slate-500 max-w-md mx-auto">
                Click &ldquo;Add Commission&rdquo; in <strong className="text-slate-700">{isCounselling ? 'Service Fee Allocation' : 'Package Fee Allocation'}</strong> above to choose{' '}
                <strong className="text-emerald-700">Give Staff&apos;s Commission</strong> or{' '}
                <strong className="text-slate-700">No Staff&apos;s Commission</strong>. Once set, the 1st-time commission ratio applies automatically to all subsequent installments.
              </p>
            </div>
          ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Service Received Amount + Service Discount */}
            <div className="p-4 rounded-2xl bg-indigo-50/40 border border-indigo-200/80 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-800 flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-indigo-600" />
                  <span>{isCounselling ? 'Service Payment & Discount' : 'Package Payment & Discount'}</span>
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-white text-indigo-700 border border-indigo-200">
                  Due: ₹{serviceBalanceRemaining.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-slate-600">
                      {isCounselling ? 'Service Received (₹)' : 'Amount Received (₹)'}
                    </label>
                    {serviceBalanceRemaining > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const maxSvcRecv = Math.max(
                            0,
                            Number((serviceBalanceRemaining - parsedServiceDiscount).toFixed(2))
                          );
                          setServiceAmount(maxSvcRecv > 0 ? String(maxSvcRecv) : '');
                        }}
                        className="text-[10px] font-bold text-indigo-700 hover:underline cursor-pointer"
                      >
                        Fill Max
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-xs">
                      ₹
                    </span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      max={Math.max(0, Number((serviceBalanceRemaining - parsedServiceDiscount).toFixed(2)))}
                      disabled={serviceBalanceRemaining <= 0}
                      value={serviceAmount}
                      onChange={(e) => handleServiceAmountChange(e.target.value)}
                      placeholder="0.00"
                      className="w-full pl-7 pr-3 py-2.5 text-xs bg-white border border-slate-300 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 font-mono font-bold text-slate-900 disabled:bg-slate-100 disabled:text-slate-400"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-slate-600 block">
                    {isCounselling ? 'Service Discount (₹)' : 'Package Discount (₹)'}
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-amber-500 font-bold text-xs">
                      ₹
                    </span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      max={serviceBalanceRemaining}
                      disabled={serviceBalanceRemaining <= 0}
                      value={serviceDiscount}
                      onChange={(e) => handleServiceDiscountChange(e.target.value)}
                      placeholder="0.00"
                      className="w-full pl-7 pr-3 py-2.5 text-xs bg-white border border-slate-300 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 font-mono font-bold text-amber-700 disabled:bg-slate-100 disabled:text-slate-400"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Live Collection Summary Strip */}
            <div className="grid grid-cols-3 gap-2.5 p-3 rounded-2xl bg-slate-50 border border-slate-200">
              <div>
                <span className="text-[10px] text-slate-500 font-semibold block">
                  {isCounselling ? 'Service Received' : 'Amount Received'}
                </span>
                <span className="text-xs font-mono font-bold text-indigo-700">
                  ₹{parsedServiceAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 font-semibold block">
                  {isCounselling ? 'Service Discount' : 'Package Discount'}
                </span>
                <span className="text-xs font-mono font-bold text-amber-600">
                  ₹{totalDiscountGiving.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 font-semibold block">Total Settling</span>
                <span className="text-xs font-mono font-black text-slate-900">
                  ₹{totalSettlementNow.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </span>
              </div>
            </div>

            {/* Grid: Payment Date & Payment Mode */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="text-[10px] font-bold uppercase tracking-wider text-slate-600 block">
                  Payment Date *
                </label>
                <input
                  type="date"
                  value={paymentDate}
                  onChange={(e) => setPaymentDate(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-xs bg-slate-50/70 border border-slate-300 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 text-slate-800 font-medium"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-bold uppercase tracking-wider text-slate-600 block">
                  Payment Channel / Mode *
                </label>
                <PaymentModeSelector
                  value={paymentMode}
                  onChange={setPaymentMode}
                  bankId="bank"
                  upiLabel="UPI / QR"
                />
              </div>
            </div>

            {/* Payment Note / Receipt Remark */}
            <div className="space-y-1">
              <label className="text-[10px] font-bold uppercase tracking-wider text-slate-600 block">
                Payment Note / Receipt Remark (Optional)
              </label>
              <input
                type="text"
                value={paymentNotes}
                onChange={(e) => setPaymentNotes(e.target.value)}
                placeholder="e.g. Received via GPay, 1st installment for consultation/session"
                className="w-full px-3.5 py-2 text-xs bg-slate-50/70 border border-slate-300 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 text-slate-700"
              />
            </div>

            {/* Active Package Commission Ratio Preview */}
            {!isCounselling && (() => {
              const activePkgPartners = salesPartnerRows.slice(0, -1).filter((r) => !r.isNoCommission);
              if (activePkgPartners.length === 0) {
                return (
                  <div className="px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-600 flex items-center justify-between">
                    <span className="font-semibold">Package Commission: No Staff&apos;s Commission</span>
                    {isFirstPaymentLocked && <span className="text-[10px] font-bold text-amber-700">Locked</span>}
                  </div>
                );
              }
              return (
                <div className="px-3.5 py-2.5 rounded-xl bg-emerald-50/60 border border-emerald-200/80 text-[11px] text-emerald-900 flex flex-wrap items-center justify-between gap-2">
                  <div className="font-semibold">
                    {isFirstPaymentLocked ? 'Locked Package Commission Ratio: ' : 'Selected Package Commission Ratio: '}
                    {activePkgPartners
                      .map((rp) => {
                        const pObj = partnerOptions.find((p) => p.uid === rp.partnerUid);
                        const label = pObj?.name || rp.name || 'Staff';
                        const pct = parseFloat(rp.servicePercentage) || 0;
                        const amt = Number(((netCashReceiving * pct) / 100).toFixed(2));
                        return `${label} (${pct}% = ₹${amt.toLocaleString('en-IN', { minimumFractionDigits: 2 })})`;
                      })
                      .join(', ')}
                  </div>
                </div>
              );
            })()}

            {/* Submit Button */}
            <div className="pt-2 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => navigate(backTarget)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-200 hover:bg-slate-300 rounded-xl transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={
                  isSubmitting ||
                  !hasLiveSettlement ||
                  exceedsServiceDue ||
                  !isCommissionAllocated
                }
                className="inline-flex items-center gap-2 px-6 py-2.5 text-xs font-bold text-white bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 rounded-xl transition-all shadow-sm hover:shadow disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                <ReceiptIndianRupee className="w-4 h-4" />
                <span>
                  {isSubmitting
                    ? 'Recording...'
                    : netCashReceiving > 0
                      ? `Record Payment of ₹${netCashReceiving.toLocaleString('en-IN')}`
                      : `Record Discount Settlement (₹${totalDiscountGiving.toLocaleString('en-IN')})`}
                </span>
              </button>
            </div>
          </form>
          )
        ) : (
          <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-center gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <div>
              <p className="font-bold text-xs">All Payments Cleared!</p>
              <p className="text-[11px] text-emerald-700">
                Total fee of ₹{totalFees.toLocaleString('en-IN')} has been fully collected. No balance is pending.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* ============================================================ */}
      {/* CARD 5: PAYMENT HISTORY & RECEIPTS                           */}
      {/* ============================================================ */}
      <div className="bg-white rounded-3xl border border-slate-200/90 p-5 sm:p-6 shadow-xs space-y-3 text-xs">
        <div className="flex items-center justify-between pb-2 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-blue-600" />
            <h2 className="font-bold text-xs uppercase tracking-wider text-slate-800">
              Payment History &amp; Individual Receipts ({paymentsHistory.length})
            </h2>
          </div>
        </div>

        {isLoadingHistory && paymentsHistory.length === 0 ? (
          <div className="border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
            <TableLoader message="Fetching transaction history..." rows={3} accent="blue" compact />
          </div>
        ) : paymentsHistory.length === 0 ? (
          <p className="text-[11px] text-slate-400 italic bg-slate-50 p-3.5 rounded-xl border border-slate-200">
            No payment transactions recorded yet. Use the New Payment Transaction card above to record collection.
          </p>
        ) : (
          <div className="border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
          <div className="relative overflow-x-auto">
            <TableFetchOverlay isLoading={isLoadingHistory} message="Updating transaction history..." accent="blue" compact />
            <table className="w-full text-left border-collapse min-w-[680px]">
              <thead>
                <tr className="bg-slate-100/80 text-[10px] font-bold uppercase tracking-wider text-slate-600 border-b border-slate-200">
                  <th className="py-2.5 px-3">Receipt #</th>
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3">Mode</th>
                  <th className="py-2.5 px-3 text-right">Received (₹)</th>
                  <th className="py-2.5 px-3 text-right">Discount (₹)</th>
                  {!isCounselling && <th className="py-2.5 px-3">Commissions</th>}
                  <th className="py-2.5 px-3 text-right">Balance After</th>
                  <th className="py-2.5 px-3">Notes</th>
                  <th className="py-2.5 px-3 text-center">Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {paginateRows(paymentsHistory, historyPage, historyPerPage).rows.map((p) => {
                  const comms = (Array.isArray(p.sales_partner_commissions) ? p.sales_partner_commissions : []).filter(
                    (c) => Number(c.service_commission_amount ?? c.commission_amount ?? 0) > 0
                  );
                  return (
                    <tr key={p.id} className="hover:bg-slate-50 transition-colors">
                      <td className="py-2.5 px-3 font-mono font-bold text-blue-700">{p.receipt_number}</td>
                      <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">{p.payment_date}</td>
                      <td className="py-2.5 px-3">
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-slate-100 text-slate-700 border border-slate-200">
                          {p.payment_mode || 'Cash'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-700">
                        ₹
                        {Number(
                          Number(p.service_amount || 0) > 0 ? p.service_amount : p.amount || 0
                        ).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-amber-700">
                        {Number(p.service_discount || 0) > 0 ? (
                          <span className="font-bold">
                            ₹{Number(p.service_discount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      {!isCounselling && (
                        <td className="py-2.5 px-3">
                          {comms.length === 0 ? (
                            <span className="text-slate-400 text-[11px] font-medium">No Commission</span>
                          ) : (
                            <div className="space-y-0.5">
                              {comms.map((c, idx) => {
                                const svcAmt =
                                  c.service_commission_amount !== undefined
                                    ? Number(c.service_commission_amount || 0)
                                    : Number(c.commission_amount || 0);
                                const svcPct = c.service_percentage ?? c.percentage ?? 0;
                                return (
                                  <div key={idx} className="text-[10px] text-slate-600">
                                    <span className="font-semibold text-slate-800">{c.name || 'Partner'}:</span>{' '}
                                    <span className="font-mono text-emerald-700 font-bold">
                                      ₹{svcAmt.toFixed(2)}
                                    </span>{' '}
                                    <span className="text-slate-400">({svcPct}%)</span>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </td>
                      )}
                      <td className="py-2.5 px-3 text-right font-mono text-slate-600">
                        ₹{Number(p.balance_remaining || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-2.5 px-3 text-slate-500 italic max-w-xs truncate">
                        {p.payment_notes || '—'}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <button
                          type="button"
                          onClick={() =>
                            setReceiptModal({
                              isOpen: true,
                              payment: p,
                              type: 'payment',
                            })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors cursor-pointer"
                          title="View / Print Payment Receipt"
                        >
                          <Printer className="w-3 h-3 text-emerald-600" />
                          <span>Receipt</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <TablePagination
            totalItems={paymentsHistory.length}
            page={historyPage}
            perPage={historyPerPage}
            onPageChange={setHistoryPage}
            onPerPageChange={setHistoryPerPage}
            itemLabel="transactions"
          />
          </div>
        )}
      </div>

      {/* Service-Wise Staff Commission Modal (Package-Wise) */}
      {commissionModalSession && (() => {
        const sessPartnersWithIdx = salesPartnerRows
          .slice(0, -1)
          .map((r, realIdx) => ({ ...r, realIdx }))
          .filter((r) => !r.isNoCommission);
        const activeRow = salesPartnerRows[salesPartnerRows.length - 1] || { partnerUid: '', servicePercentage: '' };
        const selectedPartner = partnerOptions.find((p) => p.uid === activeRow.partnerUid) || null;
        const svcPctVal = parseFloat(activeRow.servicePercentage) || 0;
        const pkgTotalAmt = Number(commissionModalSession.fee || totalServiceFees || 0);
        const thisPayBase = parsedServiceAmount > 0 ? parsedServiceAmount : pkgTotalAmt;
        const svcCommissionRupees = (thisPayBase * svcPctVal) / 100;
        const pkgCommissionRupees = (pkgTotalAmt * svcPctVal) / 100;
        const addedUidsForPackage = new Set(sessPartnersWithIdx.map((r) => r.partnerUid));
        const filteredPartners = partnerOptions.filter((p) => {
          if (addedUidsForPackage.has(p.uid)) return false;
          if (!partnerSearch.trim()) return true;
          const q = partnerSearch.toLowerCase();
          return (
            (p.name && p.name.toLowerCase().includes(q)) ||
            (p.code && p.code.toLowerCase().includes(q)) ||
            (p.phone && p.phone.toLowerCase().includes(q)) ||
            (p.badge && p.badge.toLowerCase().includes(q))
          );
        });
        const isEditableModal = !isFirstPaymentLocked;

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
            <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden text-xs">
              <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shadow-sm">
                    <Users className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                      Staff&apos;s Commission &mdash; Package Total
                    </h3>
                    <p className="text-[11px] text-slate-600 flex items-center gap-1.5 flex-wrap mt-0.5">
                      <span>{commissionModalSession.name}</span>
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold font-mono">
                        Total Fee: ₹{pkgTotalAmt.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </span>
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setCommissionModalSession(null);
                    setOpenDropdownIdx(null);
                  }}
                  className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
                {!isEditableModal && (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-medium flex items-center gap-2">
                    <Lock className="w-3.5 h-3.5 shrink-0 text-amber-600" />
                    <span>
                      Commission ratio is locked after the first payment and applies automatically to all remaining installments.
                    </span>
                  </div>
                )}

                {/* Toggle Buttons inside Popup (editable until 1st payment is recorded) */}
                {isEditableModal && (
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      disabled={isSavingCommission}
                      onClick={() => {
                        setShowPartnerCommission(true);
                        setSessionCommissionChoices({ package: 'give' });
                      }}
                      className={`px-4 py-2 rounded-2xl text-xs font-bold border transition-all cursor-pointer ${
                        showPartnerCommission
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-emerald-400 hover:text-emerald-700'
                      }`}
                    >
                      Give Staff&apos;s Commission
                    </button>
                    <button
                      type="button"
                      disabled={isSavingCommission || sessPartnersWithIdx.length > 0}
                      onClick={async () => {
                        if (sessPartnersWithIdx.length > 0 || isSavingCommission) return;
                        setIsSavingCommission(true);
                        try {
                          const res = await adminMasterAppointmentService.setNoCommission(id, {
                            session_id: null,
                          });
                          syncPartnersFromResponse(res?.data);
                          setShowPartnerCommission(false);
                          toast.success('No commission saved for this package.');
                        } catch (err) {
                          toast.error(err.response?.data?.message || 'Failed to save no commission choice.');
                        } finally {
                          setIsSavingCommission(false);
                        }
                      }}
                      className={`px-4 py-2 rounded-2xl text-xs font-bold border transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                        !showPartnerCommission && sessionCommissionChoices.package === 'none'
                          ? 'bg-slate-800 text-white border-slate-800 shadow-sm'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                      }`}
                    >
                      No Staff&apos;s Commission
                    </button>
                  </div>
                )}

                {showPartnerCommission && isEditableModal && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start p-3.5 bg-slate-50/70 rounded-2xl border border-slate-200/80">
                      <div className="md:col-span-6 relative">
                        <label className="text-[10px] font-semibold text-slate-600 block mb-1">Select Staff</label>
                        <button
                          type="button"
                          onClick={() => {
                            setOpenDropdownIdx(openDropdownIdx === 'modal' ? null : 'modal');
                            setPartnerSearch('');
                          }}
                          className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl flex items-center justify-between gap-2 text-left hover:border-emerald-400 cursor-pointer"
                        >
                          <span className="truncate font-medium text-slate-800">
                            {selectedPartner
                              ? `${selectedPartner.name}${selectedPartner.code ? ` (${selectedPartner.code})` : ''}`
                              : isLoadingPartners
                                ? 'Loading staff...'
                                : 'Select Staff...'}
                          </span>
                          <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        </button>

                        {openDropdownIdx === 'modal' && (
                          <div className="mt-1.5 bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden">
                            <div className="p-2 border-b border-slate-100 bg-slate-50">
                              <input
                                type="text"
                                value={partnerSearch}
                                onChange={(e) => setPartnerSearch(e.target.value)}
                                placeholder="Search name, code, phone..."
                                autoFocus
                                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-hidden"
                              />
                            </div>
                            <div className="max-h-44 overflow-y-auto divide-y divide-slate-100">
                              {filteredPartners.length === 0 ? (
                                <div className="p-3 text-center text-[11px] text-slate-400">No matching staff found.</div>
                              ) : (
                                filteredPartners.map((p) => (
                                  <button
                                    key={p.uid}
                                    type="button"
                                    onClick={() => {
                                      setSalesPartnerRows((prev) =>
                                        prev.map((r, rIdx) => (rIdx === prev.length - 1 ? { ...r, partnerUid: p.uid } : r))
                                      );
                                      setOpenDropdownIdx(null);
                                      setPartnerSearch('');
                                    }}
                                    className="w-full px-3 py-2 text-left text-xs hover:bg-emerald-50 flex items-center justify-between gap-2 cursor-pointer"
                                  >
                                    <div className="min-w-0">
                                      <div className="truncate font-medium">
                                        {p.name} {p.code ? <span className="text-slate-400">({p.code})</span> : null}
                                      </div>
                                      {p.phone && <div className="text-[10px] text-slate-400">{p.phone}</div>}
                                    </div>
                                    <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase bg-sky-100 text-sky-700 shrink-0">
                                      {p.badge}
                                    </span>
                                  </button>
                                ))
                              )}
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="md:col-span-4">
                        <label className="text-[10px] font-semibold text-slate-600 block mb-1">Package Commission (%)</label>
                        <div className="relative">
                          <input
                            type="number"
                            min="0"
                            max="100"
                            step="0.01"
                            value={activeRow.servicePercentage}
                            onChange={(e) => {
                              const val = e.target.value;
                              setSalesPartnerRows((prev) =>
                                prev.map((r, rIdx) => (rIdx === prev.length - 1 ? { ...r, servicePercentage: val } : r))
                              );
                            }}
                            placeholder="0"
                            className="w-full px-3 py-2 pr-7 text-xs bg-white border border-slate-300 rounded-xl font-mono focus:outline-hidden"
                          />
                          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-[11px]">%</span>
                        </div>
                        <div className="text-[10px] text-slate-500 mt-1 space-y-0.5">
                          <div>
                            This Pay: <strong className="text-emerald-600 font-mono">₹{svcCommissionRupees.toFixed(2)}</strong>
                          </div>
                        </div>
                      </div>

                      <div className="md:col-span-2 flex md:pt-5">
                        <button
                          type="button"
                          disabled={isSavingCommission || !activeRow.partnerUid}
                          onClick={async () => {
                            if (!activeRow.partnerUid || !selectedPartner || isSavingCommission) return;
                            const newPct = parseFloat(activeRow.servicePercentage) || 0;
                            if (newPct < 1) {
                              toast.error('Please enter at least 1% commission.');
                              return;
                            }
                            const existingPctSum = sessPartnersWithIdx.reduce(
                              (sum, r) => sum + (parseFloat(r.servicePercentage) || 0),
                              0
                            );
                            if (existingPctSum + newPct > 100) {
                              toast.error(`Total commission cannot exceed 100% (Remaining: ${(100 - existingPctSum).toFixed(2)}%).`);
                              return;
                            }
                            setIsSavingCommission(true);
                            try {
                              const res = await adminMasterAppointmentService.addSalesPartner(id, {
                                session_id: null,
                                partner_type: selectedPartner.partner_type,
                                partner_id: selectedPartner.partner_id,
                                name: selectedPartner.name,
                                code: selectedPartner.code || null,
                                service_percentage: newPct,
                                product_percentage: 0,
                              });
                              syncPartnersFromResponse(res?.data);
                              setOpenDropdownIdx(null);
                              toast.success('Package staff commission added.');
                            } catch (err) {
                              toast.error(err.response?.data?.message || 'Failed to add partner.');
                            } finally {
                              setIsSavingCommission(false);
                            }
                          }}
                          className="w-full px-3 py-2 text-[11px] font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          + Add
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {sessPartnersWithIdx.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Added Staff ({sessPartnersWithIdx.length})
                    </div>
                    <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/80 bg-slate-50/40 overflow-hidden">
                      {sessPartnersWithIdx.map((addedRow) => {
                        const partner = partnerOptions.find((p) => p.uid === addedRow.partnerUid) || null;
                        const pct = parseFloat(addedRow.servicePercentage) || 0;
                        const thisPayAmt = (thisPayBase * pct) / 100;
                        const pkgAmt = (pkgTotalAmt * pct) / 100;
                        return (
                          <div
                            key={addedRow.realIdx}
                            className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                              <span className="font-semibold text-slate-800 truncate">
                                {partner ? partner.name : addedRow.name || 'Staff'}
                              </span>
                              {(partner?.code || addedRow.code) && (
                                <span className="text-[11px] text-slate-400">({partner?.code || addedRow.code})</span>
                              )}
                              {partner?.badge && (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[9px] font-bold uppercase text-emerald-700">
                                  {partner.badge}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-3 shrink-0">
                              <span className="text-[11px] font-semibold text-slate-600">
                                {pct}%{' '}
                                <span className="text-emerald-600 font-bold">
                                  (₹{thisPayAmt.toFixed(2)} now)
                                </span>
                              </span>
                              {isEditableModal && (
                                <button
                                  type="button"
                                  disabled={isSavingCommission}
                                  onClick={async () => {
                                    setIsSavingCommission(true);
                                    try {
                                      const res = await adminMasterAppointmentService.removeSalesPartner(id, addedRow.realIdx);
                                      syncPartnersFromResponse(res?.data);
                                      toast.success('Partner removed.');
                                    } catch (err) {
                                      toast.error(err.response?.data?.message || 'Failed to remove partner.');
                                    } finally {
                                      setIsSavingCommission(false);
                                    }
                                  }}
                                  className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {sessionCommissionChoices.package === 'none' && sessPartnersWithIdx.length === 0 && (
                  <p className="text-xs text-slate-600 bg-slate-50 p-3 rounded-xl border border-slate-200">
                    No staff commission will be distributed for this package.
                    {isEditableModal && ' Click "Give Staff\'s Commission" above if you want to assign staff instead.'}
                  </p>
                )}
              </div>

              <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setCommissionModalSession(null);
                    setOpenDropdownIdx(null);
                  }}
                  className="px-4 py-2 text-xs font-bold text-white bg-slate-800 hover:bg-slate-900 rounded-xl cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Staff Commission Breakdown Card (Service-wise) */}
      {!isCounselling && (() => {
        const apptFees = Number(appointment?.appointment_fees || 0);
        const savedPartners = Array.isArray(appointment?.sales_partners) ? appointment.sales_partners : [];
        const payments = Array.isArray(paymentsHistory) ? paymentsHistory : [];

        const getSessionFeeById = (sid) => {
          if (!sid) return apptFees;
          const sess = sessions.find((s) => Number(s.id) === Number(sid));
          if (!sess) return apptFees;
          const sameSvcSessions = sessions.filter((s) => {
            if (sess.master_appointment_service_id && s.master_appointment_service_id) {
              return Number(s.master_appointment_service_id) === Number(sess.master_appointment_service_id);
            }
            if (sess.service_id && s.service_id) {
              return Number(s.service_id) === Number(sess.service_id);
            }
            return Number(s.id) === Number(sid);
          });
          const completedForSvc = sameSvcSessions.filter(
            (s) => String(s.status || '').toLowerCase() === 'completed'
          );
          if (completedForSvc.length > 0) {
            return completedForSvc.reduce(
              (sum, s) => sum + Number(s.consultation_fee ?? s.service?.price ?? 0),
              0
            );
          }
          return Number(sess.consultation_fee ?? sess.service?.price ?? 0);
        };

        const getSessionLabelById = (sid) => {
          if (!sid) {
            return 'Package-Wide (All Services)';
          }
          const sess = sessions.find((s) => Number(s.id) === Number(sid));
          if (!sess) return `Session #${sid}`;
          const name = sess.service?.name || sess.treatment_details || `Session #${sess.session_number}`;
          return `#${sess.session_number} — ${name}`;
        };

        const partnerMap = new Map();
        savedPartners.forEach((sp) => {
          const sid = sp.session_id ? Number(sp.session_id) : 0;
          if (sp.partner_type === 'none' || sp.no_commission) {
            partnerMap.set(`none:${sid}`, {
              key: `none:${sid}`,
              sessionId: sid,
              staffKey: null,
              serviceLabel: getSessionLabelById(sp.session_id),
              name: 'No Staff Commission',
              code: '',
              pct: 0,
              totalComm: 0,
              paidComm: 0,
            });
            return;
          }
          const key = `${sid}:${sp.partner_type || 'staff'}:${sp.partner_id}`;
          const pct = Number(sp.service_percentage ?? sp.percentage ?? 0);
          const baseFee = getSessionFeeById(sp.session_id);
          const commForThisSession = Number(((baseFee * pct) / 100).toFixed(2));
          if (!partnerMap.has(key)) {
            partnerMap.set(key, {
              key,
              sessionId: sid,
              staffKey: `${sp.partner_type || 'staff'}:${sp.partner_id}`,
              serviceLabel: getSessionLabelById(sp.session_id),
              name: sp.name || 'Staff',
              code: sp.code || '',
              pct,
              totalComm: commForThisSession,
              paidComm: 0,
            });
          }
        });

        payments.forEach((p) => {
          if (!Array.isArray(p.sales_partner_commissions)) return;
          p.sales_partner_commissions.forEach((c) => {
            const pKeySuffix = `${c.partner_type || 'staff'}:${c.partner_id}`;
            let sid = c.session_id ? Number(c.session_id) : 0;
            let key = `${sid}:${pKeySuffix}`;
            if (!partnerMap.has(key) && sid === 0) {
              const existingKey = Array.from(partnerMap.keys()).find((k) => k.endsWith(`:${pKeySuffix}`));
              if (existingKey) key = existingKey;
            }
            const pct = Number(c.service_percentage ?? c.percentage ?? 0);
            if (!partnerMap.has(key)) {
              const baseFee = getSessionFeeById(c.session_id);
              partnerMap.set(key, {
                key,
                sessionId: sid,
                staffKey: pKeySuffix,
                serviceLabel: getSessionLabelById(c.session_id),
                name: c.name || 'Staff',
                code: c.code || '',
                pct,
                totalComm: Number(((baseFee * pct) / 100).toFixed(2)),
                paidComm: 0,
              });
            }
            const entry = partnerMap.get(key);
            entry.paidComm = Number((entry.paidComm + Number(c.commission_amount || 0)).toFixed(2));
          });
        });

        sessions.forEach((s) => {
          if (s.status !== 'completed') return;
          const hasEntry = Array.from(partnerMap.values()).some((r) => {
            if (Number(r.sessionId) === 0 || Number(r.sessionId) === Number(s.id)) return true;
            const rSess = sessions.find((xs) => Number(xs.id) === Number(r.sessionId));
            if (!rSess) return false;
            if (s.master_appointment_service_id && rSess.master_appointment_service_id) {
              return Number(s.master_appointment_service_id) === Number(rSess.master_appointment_service_id);
            }
            if (s.service_id && rSess.service_id) {
              return Number(s.service_id) === Number(rSess.service_id);
            }
            return false;
          });
          if (!hasEntry) {
            const sName = s.service?.name || s.treatment_details || `Session #${s.session_number}`;
            partnerMap.set(`none:${s.id}`, {
              key: `none:${s.id}`,
              sessionId: s.id,
              staffKey: null,
              serviceLabel: `#${s.session_number} — ${sName}`,
              name: 'No Staff Commission',
              code: '',
              pct: 0,
              totalComm: 0,
              paidComm: 0,
            });
          }
        });

        const rows = Array.from(partnerMap.values()).sort((a, b) => {
          const sa = sessions.find((s) => Number(s.id) === Number(a.sessionId))?.session_number ?? 999;
          const sb = sessions.find((s) => Number(s.id) === Number(b.sessionId))?.session_number ?? 999;
          return sa - sb;
        });
        const uniqueStaffCount = new Set(rows.map((r) => r.staffKey).filter(Boolean)).size;
        if (rows.length === 0) return null;

        return (
          <div className="bg-white rounded-3xl border border-slate-200/90 p-5 sm:p-6 shadow-xs space-y-4 text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                  <Users className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                    Staff Commission Breakdown
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Service-wise total commission, paid commission, and remaining balance.
                  </p>
                </div>
              </div>
              <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200">
                {uniqueStaffCount} {uniqueStaffCount === 1 ? 'Staff Member' : 'Staff Members'}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    <th className="py-2.5 px-4">Service</th>
                    <th className="py-2.5 px-4">Staff Member</th>
                    <th className="py-2.5 px-4 text-center">Commission %</th>
                    <th className="py-2.5 px-4 text-right">Biz Volume (₹)</th>
                    {/* <th className="py-2.5 px-4 text-right">Paid (₹)</th>
                    <th className="py-2.5 px-4 text-right">Balance (₹)</th> */}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((r) => {
                    const balanceComm = Math.max(0, Number((r.totalComm - r.paidComm).toFixed(2)));
                    return (
                      <tr key={r.key} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-4 font-semibold text-indigo-700">{r.serviceLabel}</td>
                        <td className="py-3 px-4 font-semibold text-slate-800">
                          {r.name} {r.code ? <span className="text-slate-400 font-mono text-[11px]">({r.code})</span> : null}
                        </td>
                        <td className="py-3 px-4 text-center font-mono font-bold text-indigo-600">{r.pct}%</td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-slate-900">
                          ₹{r.totalComm.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </td>
                        {/* <td className="py-3 px-4 text-right font-mono font-bold text-emerald-600">
                          ₹{r.paidComm.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-amber-600">
                          ₹{balanceComm.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </td> */}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        );
      })()}

      {/* Appointment & Payment Receipt Modal */}
      <AppointmentReceiptModal
        isOpen={receiptModal.isOpen}
        onClose={() => setReceiptModal({ isOpen: false, payment: null, type: 'payment' })}
        appointment={appointment}
        payment={receiptModal.payment}
        type={receiptModal.type}
      />

      {/* Standard Refund Modal */}
      <IssueRefundModal
        isOpen={refundModalOpen}
        onClose={() => setRefundModalOpen(false)}
        mode="appointment"
        record={appointment}
        onSuccess={() => fetchDetails()}
      />
    </div>
  );
}
