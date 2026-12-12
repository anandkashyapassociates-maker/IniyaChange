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
} from 'lucide-react';
import adminMasterAppointmentService from '../../services/adminMasterAppointmentService';
import adminClinicManagementService from '../../services/adminClinicManagementService';
import AppointmentReceiptModal from '../../components/admin/AppointmentReceiptModal';
import LoadingState from '../../components/LoadingState';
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

  // Card 2: Sales Partner + Service Commission rows
  const [partnerOptions, setPartnerOptions] = useState([]);
  const [isLoadingPartners, setIsLoadingPartners] = useState(false);
  const [salesPartnerRows, setSalesPartnerRows] = useState([
    { partnerUid: '', servicePercentage: '' },
  ]);
  const [showPartnerCommission, setShowPartnerCommission] = useState(false);
  const [commissionModalSession, setCommissionModalSession] = useState(null);
  const [sessionCommissionChoices, setSessionCommissionChoices] = useState({});
  const [openDropdownIdx, setOpenDropdownIdx] = useState(null);
  const [partnerSearch, setPartnerSearch] = useState('');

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
          if (Array.isArray(apptRes.data.sales_partners) && apptRes.data.sales_partners.length > 0) {
            const savedRows = apptRes.data.sales_partners.map((sp) => ({
              session_id: sp.session_id ?? null,
              partnerUid: `${sp.partner_type}:${sp.partner_id}`,
              servicePercentage: String(sp.service_percentage ?? ''),
            }));
            setSalesPartnerRows([...savedRows, { partnerUid: '', servicePercentage: '' }]);
            setShowPartnerCommission(true);
            const initChoices = {};
            savedRows.forEach((sr) => {
              if (sr.session_id) initChoices[sr.session_id] = 'give';
            });
            setSessionCommissionChoices((prev) => ({ ...initChoices, ...prev }));
          }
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
    [id, navigate, toast]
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

    if (!isCounselling && liveServiceAllocation.length > 0) {
      // const missingComm = liveServiceAllocation.some((s) => {
      //   if (s.prevPaid > 0) return false;
      //   const hasStaff = salesPartnerRows.slice(0, -1).some((r) => Number(r.session_id) === Number(s.id));
      //   return !hasStaff && sessionCommissionChoices[s.id] !== 'none';
      // });
      // if (missingComm) {
      //   toast.error('Please click "Add Commission" and choose Give Staff\'s Commission or No Staff\'s Commission for all unpaid services.');
      //   return;
      // }
    }

    // Build sales_partners payload from filled rows (only when not in counselling mode)
    const filledPartners = [];
    if (!isCounselling) {
      for (const row of salesPartnerRows) {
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
        navigate('/admin/appointments');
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
          </div>
        </div>

        {/* Financial Summary Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200/90 shadow-2xs">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
              {isCounselling ? 'Total Counselling Fees' : 'Total Appointment Fees'}
            </span>
            <div className="text-xl font-black text-slate-900 font-mono mt-1">
              ₹{totalFees.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
            <span className="text-[11px] text-slate-500 block mt-0.5">
              {sessions.length} {isCounselling ? 'Counselling Session(s)' : 'Service Session(s)'}
            </span>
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

      {!isCounselling && (
        <>
          {false && (
          <>
          {/* ============================================================ */}
          {/* COMMISSION TOGGLE BUTTONS (Moved to per-service modal)       */}
          {/* ============================================================ */}
      {totalPaid <= 0 && (
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => setShowPartnerCommission(true)}
            className={`px-4 py-2.5 rounded-2xl text-xs font-bold border transition-all cursor-pointer ${
              showPartnerCommission
                ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                : 'bg-white text-slate-700 border-slate-200 hover:border-emerald-400 hover:text-emerald-700'
            }`}
          >
            Give Staff&apos;s Commission
          </button>
          <button
            type="button"
            disabled={salesPartnerRows.length > 1}
            onClick={() => {
              if (salesPartnerRows.length > 1) return;
              setShowPartnerCommission(false);
            }}
            className={`px-4 py-2.5 rounded-2xl text-xs font-bold border transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
              !showPartnerCommission
                ? 'bg-slate-800 text-white border-slate-800 shadow-sm'
                : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
            }`}
          >
            No Staff&apos;s Commission
          </button>
        </div>
      )}

      {/* ============================================================ */}
      {/* CARD 2: SALES PARTNER & SERVICE COMMISSION (Editable on 1st payment, read-only summary on due payments) */}
      {/* ============================================================ */}
      {totalPaid <= 0 ? (
      showPartnerCommission && (
      <div className="bg-white rounded-3xl border border-slate-200/90 p-5 sm:p-6 shadow-xs space-y-4 text-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shadow-sm">
              <Users className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                {/* Sales Partner &amp; */}
                Staff's Commission
              </h2>
              <p className="text-[11px] text-slate-400">
                Select &amp;
                {/* Sales Partner and  */}
                 assign Service Commission (%) on collected service amount.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={!salesPartnerRows[salesPartnerRows.length - 1]?.partnerUid}
            onClick={async () => {
              const activeRow = salesPartnerRows[salesPartnerRows.length - 1];
              if (!activeRow?.partnerUid) return;
              const partner = partnerOptions.find((p) => p.uid === activeRow.partnerUid);
              if (!partner) return;
              const newPct = parseFloat(activeRow.servicePercentage) || 0;
              if (newPct < 1) {
                toast.error('Please enter at least 1% commission.');
                return;
              }
              const existingPctSum = salesPartnerRows
                .slice(0, -1)
                .reduce((sum, r) => sum + (parseFloat(r.servicePercentage) || 0), 0);
              if (existingPctSum + newPct > 100) {
                toast.error(`Total commission cannot exceed 100% (Remaining: ${(100 - existingPctSum).toFixed(2)}%).`);
                return;
              }
              try {
                const res = await adminMasterAppointmentService.addSalesPartner(id, {
                  partner_type: partner.partner_type,
                  partner_id: partner.partner_id,
                  name: partner.name,
                  code: partner.code || null,
                  service_percentage: parseFloat(activeRow.servicePercentage) || 0,
                  product_percentage: 0,
                });
                const savedList = Array.isArray(res?.data) ? res.data : [];
                const mapped = savedList.map((sp) => ({
                  partnerUid: `${sp.partner_type}:${sp.partner_id}`,
                  servicePercentage: String(sp.service_percentage ?? ''),
                }));
                setSalesPartnerRows([...mapped, { partnerUid: '', servicePercentage: '' }]);
                setOpenDropdownIdx(null);
                toast.success('Partner added.');
              } catch (err) {
                toast.error(err.response?.data?.message || 'Failed to add partner.');
              }
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[11px] font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-xl transition-colors cursor-pointer w-fit disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Staff</span>
          </button>
        </div>

        <div className="space-y-3">
          {(() => {
            const idx = salesPartnerRows.length - 1;
            const row = salesPartnerRows[idx] || { partnerUid: '', servicePercentage: '' };
            const selectedPartner = partnerOptions.find((p) => p.uid === row.partnerUid) || null;
            const svcPctVal = parseFloat(row.servicePercentage) || 0;
            const svcCommissionRupees = (liveServicePayment * svcPctVal) / 100;

            const addedUids = new Set(salesPartnerRows.slice(0, -1).map((r) => r.partnerUid));
            const filteredPartners = partnerOptions.filter((p) => {
              if (addedUids.has(p.uid)) return false;
              if (!partnerSearch.trim()) return true;
              const q = partnerSearch.toLowerCase();
              return (
                (p.name && p.name.toLowerCase().includes(q)) ||
                (p.code && p.code.toLowerCase().includes(q)) ||
                (p.phone && p.phone.toLowerCase().includes(q)) ||
                (p.badge && p.badge.toLowerCase().includes(q))
              );
            });

            return (
              <div
                key={idx}
                className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start bg-slate-50/70 p-3.5 rounded-2xl border border-slate-200"
              >
                {/* Searchable Sales Partner Selector */}
                <div className="md:col-span-6 relative">
                  <label className="text-[10px] font-semibold text-slate-600 block mb-1">
                    Select Staff {/* <span className="text-slate-400">(Sales Team / Staff)</span> */}
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenDropdownIdx(openDropdownIdx === idx ? null : idx);
                      setPartnerSearch('');
                    }}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl flex items-center justify-between gap-2 text-left hover:border-emerald-400 focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 cursor-pointer"
                  >
                    <span className="truncate font-medium text-slate-800">
                      {selectedPartner
                        ? `${selectedPartner.name}${selectedPartner.code ? ` (${selectedPartner.code})` : ''}`
                        : isLoadingPartners
                          ? 'Loading Staff...'
                          : 'Select Staff...'}
                    </span>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  </button>

                  {selectedPartner && (
                    <div className="mt-1.5 flex items-center gap-1.5 text-[10px] text-emerald-700 bg-emerald-50 px-2 py-1 rounded-md border border-emerald-200/70">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                      <span className="font-semibold truncate">{selectedPartner.name}</span>
                      {selectedPartner.code && <span className="text-slate-500">({selectedPartner.code})</span>}
                      <span className="ml-auto px-1.5 py-0.2 bg-white border border-emerald-200 rounded text-[9px] font-bold uppercase text-emerald-700">
                        {selectedPartner.badge}
                      </span>
                    </div>
                  )}

                  {openDropdownIdx === idx && (
                    <div className="absolute z-30 mt-1 w-full bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
                      <div className="p-2 border-b border-slate-100 flex items-center gap-1.5 bg-slate-50">
                        <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <input
                          type="text"
                          autoFocus
                          value={partnerSearch}
                          onChange={(e) => setPartnerSearch(e.target.value)}
                          placeholder="Search name, code, phone, team..."
                          className="w-full text-xs bg-transparent focus:outline-hidden text-slate-800"
                        />
                      </div>
                      <div className="max-h-48 overflow-y-auto divide-y divide-slate-100">
                        {filteredPartners.length === 0 ? (
                          <div className="p-3 text-center text-[11px] text-slate-400">
                            No matching sales partner or staff found.
                          </div>
                        ) : (
                          filteredPartners.map((p) => (
                            <button
                              key={p.uid}
                              type="button"
                              onClick={() => {
                                setSalesPartnerRows((prev) =>
                                  prev.map((r, rIdx) => (rIdx === idx ? { ...r, partnerUid: p.uid } : r))
                                );
                                setOpenDropdownIdx(null);
                                setPartnerSearch('');
                              }}
                              className={`w-full px-3 py-2 text-left text-xs hover:bg-emerald-50 flex items-center justify-between gap-2 cursor-pointer ${row.partnerUid === p.uid ? 'bg-emerald-50/80 font-bold text-emerald-800' : 'text-slate-700'
                                }`}
                            >
                              <div className="min-w-0">
                                <div className="truncate font-medium">
                                  {p.name} {p.code ? <span className="text-slate-400">({p.code})</span> : null}
                                </div>
                                {p.phone && <div className="text-[10px] text-slate-400">{p.phone}</div>}
                              </div>
                              <span
                                className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase shrink-0 ${
                                  p.partner_type === 'sales_team'
                                    ? 'bg-emerald-100 text-emerald-700'
                                    : 'bg-sky-100 text-sky-700'
                                }`}
                              >
                                {p.badge}
                              </span>
                            </button>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Service Commission (%) */}
                <div className="md:col-span-5">
                  <label className="text-[10px] font-semibold text-slate-600 block mb-1">
                    Service Commission (%)
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      max="100"
                      value={row.servicePercentage}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSalesPartnerRows((prev) =>
                          prev.map((r, rIdx) => (rIdx === idx ? { ...r, servicePercentage: val } : r))
                        );
                      }}
                      placeholder="0"
                      className="w-full pl-3 pr-7 py-2 text-xs bg-white border border-slate-300 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 font-mono font-bold text-slate-800"
                    />
                    <Percent className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2" />
                  </div>
                  <div className="mt-1 text-[10px] text-slate-500 font-mono">
                    Service Comm:{' '}
                    <strong className="text-emerald-700">
                      ₹{svcCommissionRupees.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </strong>
                  </div>
                </div>

                {/* Remove Row */}
                <div className="md:col-span-1 flex md:justify-end md:pt-5">
                  <button
                    type="button"
                    onClick={() => {
                      setSalesPartnerRows((prev) =>
                        prev.length > 1
                          ? prev.filter((_, rIdx) => rIdx !== idx)
                          : [{ partnerUid: '', servicePercentage: '' }]
                      );
                      if (openDropdownIdx === idx) setOpenDropdownIdx(null);
                    }}
                    title="Remove"
                    className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })()}

          {/* Previously Added Partners (Compact Details List) */}
          {salesPartnerRows.length > 1 && (
            <div className="pt-2 border-t border-slate-100 space-y-2">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Added Partners ({salesPartnerRows.length - 1})
              </div>
              <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/80 bg-slate-50/40 overflow-hidden">
                {salesPartnerRows.slice(0, -1).map((addedRow, aIdx) => {
                  const partner = partnerOptions.find((p) => p.uid === addedRow.partnerUid) || null;
                  const pct = parseFloat(addedRow.servicePercentage) || 0;
                  const commAmt = (liveServicePayment * pct) / 100;
                  return (
                    <div
                      key={aIdx}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs hover:bg-slate-50 transition-colors"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                        <span className="font-semibold text-slate-800 truncate">
                          {partner ? partner.name : 'No Partner Selected'}
                        </span>
                        {partner?.code && (
                          <span className="text-[11px] text-slate-400 shrink-0">({partner.code})</span>
                        )}
                        {partner?.badge && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[9px] font-bold uppercase text-emerald-700 shrink-0">
                            {partner.badge}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="text-[11px] font-semibold text-slate-600">
                          {pct}% <span className="text-emerald-600 font-bold">(₹{commAmt.toFixed(2)})</span>
                        </span>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              const res = await adminMasterAppointmentService.removeSalesPartner(id, aIdx);
                              const savedList = Array.isArray(res?.data) ? res.data : [];
                              const mapped = savedList.map((sp) => ({
                                partnerUid: `${sp.partner_type}:${sp.partner_id}`,
                                servicePercentage: String(sp.service_percentage ?? ''),
                              }));
                              setSalesPartnerRows([...mapped, { partnerUid: '', servicePercentage: '' }]);
                              setOpenDropdownIdx(null);
                              toast.success('Partner removed.');
                            } catch (err) {
                              toast.error(err.response?.data?.message || 'Failed to remove partner.');
                            }
                          }}
                          title="Remove"
                          className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
      )
      ) : (
        salesPartnerRows.length > 1 && (
          <div className="bg-white rounded-3xl border border-slate-200/90 p-5 sm:p-6 shadow-xs space-y-3 text-xs">
            <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shadow-sm">
                <Users className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  Partner's Commission
                </h2>
                <p className="text-[11px] text-slate-400">
                  Assigned partners and their Service Commission (%) for this appointment.
                </p>
              </div>
            </div>

            <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/80 bg-slate-50/40 overflow-hidden">
              {salesPartnerRows.slice(0, -1).map((addedRow, aIdx) => {
                const partner = partnerOptions.find((p) => p.uid === addedRow.partnerUid) || null;
                const pct = parseFloat(addedRow.servicePercentage) || 0;
                const commAmt = (liveServicePayment * pct) / 100;
                return (
                  <div
                    key={aIdx}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                      <span className="font-semibold text-slate-800 truncate">
                        {partner ? partner.name : 'Partner'}
                      </span>
                      {partner?.code && (
                        <span className="text-[11px] text-slate-400 shrink-0">({partner.code})</span>
                      )}
                      {partner?.badge && (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[9px] font-bold uppercase text-emerald-700 shrink-0">
                          {partner.badge}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] font-semibold text-slate-600 shrink-0">
                      {pct}% <span className="text-emerald-600 font-bold">(₹{commAmt.toFixed(2)})</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )
      )}

      {/* ============================================================ */}
      {/* CARD 3: SERVICES & SESSION FEE ALLOCATION                    */}
      {/* ============================================================ */}
      </>
      )}
      {false && (
      <>
      <div className="bg-white rounded-3xl border border-slate-200/90 p-5 sm:p-6 shadow-xs space-y-4 text-xs">
        <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 to-blue-600 text-white flex items-center justify-center shadow-sm">
            <Layers className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800">
              Services &amp; Session Fee Allocation ({liveServiceAllocation.length})
            </h2>
            <p className="text-[11px] text-slate-400">
              Session-wise service fee breakdown and live collection allocation preview.
            </p>
          </div>
        </div>

        <div className="space-y-2">
          {sessions.length === 0 ? (
            <p className="text-[11px] text-slate-400 italic bg-slate-50 p-4 rounded-2xl border border-slate-200">
              No services / sessions found for this appointment.
            </p>
          ) : (
            <div className="border border-slate-200 rounded-2xl overflow-x-auto shadow-2xs">
              <table className="w-full text-left border-collapse min-w-[640px]">
                <thead>
                  <tr className="bg-slate-100/80 text-[10px] font-bold uppercase tracking-wider text-slate-600 border-b border-slate-200">
                    <th className="py-2.5 px-3">Session #</th>
                    <th className="py-2.5 px-3">Treatment / Procedure</th>
                    <th className="py-2.5 px-3 text-right">Fee (₹)</th>
                    <th className="py-2.5 px-3 text-right">Already Paid</th>
                    {hasServiceSettlement && (
                      <th className="py-2.5 px-3 text-right text-emerald-700 font-bold bg-emerald-50/50">
                        This Payment (+)
                      </th>
                    )}
                    <th className="py-2.5 px-3 text-right">New Balance</th>
                    <th className="py-2.5 px-3 text-center">Status</th>
                    {/* <th className="py-2.5 px-3 text-center">Commission</th> */}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {liveServiceAllocation.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="py-2.5 px-3 font-bold text-slate-700">#{item.session_number}</td>
                      <td className="py-2.5 px-3 font-semibold text-slate-900">{item.name}</td>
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
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${item.status === 'paid'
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
                        {(() => {
                          const sessPartners = salesPartnerRows
                            .slice(0, -1)
                            .filter((r) => Number(r.session_id) === Number(item.id));
                          const choice = sessionCommissionChoices[item.id];
                          const isGiven = sessPartners.length > 0;
                          const isNone = !isGiven && (choice === 'none' || Number(item.prevPaid || 0) > 0);

                          return (
                            <button
                              type="button"
                              onClick={() => {
                                setCommissionModalSession(item);
                                setShowPartnerCommission(isGiven || choice === 'give');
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
                              <Users className="w-3 h-3" />
                              <span>
                                {isGiven
                                  ? `Commission (${sessPartners.length})`
                                  : isNone
                                    ? 'No Commission'
                                    : 'Add Commission'}
                              </span>
                            </button>
                          );
                        })()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
        </>
      )}

      {/* {!isCounselling &&
        liveServiceAllocation.some((s) => {
          if (s.prevPaid > 0) return false;
          const hasStaff = salesPartnerRows.slice(0, -1).some((r) => Number(r.session_id) === Number(s.id));
          return !hasStaff && sessionCommissionChoices[s.id] !== 'none';
        }) && (
          <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2 shadow-2xs">
            <span>Please click &ldquo;Add Commission&rdquo; for each service to select Give Staff&apos;s Commission or No Staff&apos;s Commission.</span>
          </div>
        )} */}

      </>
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
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Service Received Amount + Service Discount */}
            <div className="p-4 rounded-2xl bg-indigo-50/40 border border-indigo-200/80 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-800 flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Service Payment &amp; Discount</span>
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-white text-indigo-700 border border-indigo-200">
                  Due: ₹{serviceBalanceRemaining.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-slate-600">
                      Service Received (₹)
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
                    Service Discount (₹)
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
                <span className="text-[10px] text-slate-500 font-semibold block">Service Received</span>
                <span className="text-xs font-mono font-bold text-indigo-700">
                  ₹{parsedServiceAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 font-semibold block">Service Discount</span>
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
                <div className="grid grid-cols-4 gap-1.5">
                  {[
                    { id: 'cash', label: 'Cash' },
                    { id: 'upi', label: 'UPI / QR' },
                    { id: 'card', label: 'Card' },
                    { id: 'bank', label: 'Bank' },
                  ].map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setPaymentMode(m.id)}
                      className={`py-2 px-1 text-center rounded-xl border text-[11px] font-bold transition-all cursor-pointer ${paymentMode === m.id
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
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
                  exceedsServiceDue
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

        {isLoadingHistory ? (
          <p className="text-[11px] text-slate-400 italic">Loading transaction history...</p>
        ) : paymentsHistory.length === 0 ? (
          <p className="text-[11px] text-slate-400 italic bg-slate-50 p-3.5 rounded-xl border border-slate-200">
            No payment transactions recorded yet. Use the New Payment Transaction card above to record collection.
          </p>
        ) : (
          <div className="border border-slate-200 rounded-2xl overflow-x-auto shadow-2xs">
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
                {paymentsHistory.map((p) => {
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
        )}
      </div>

      {/* Service-Wise Staff Commission Modal */}
      {commissionModalSession && (() => {
        const sessId = commissionModalSession.id;
        const sessPartnersWithIdx = salesPartnerRows
          .slice(0, -1)
          .map((r, realIdx) => ({ ...r, realIdx }))
          .filter((r) => Number(r.session_id) === Number(sessId));
        const activeRow = salesPartnerRows[salesPartnerRows.length - 1] || { partnerUid: '', servicePercentage: '' };
        const selectedPartner = partnerOptions.find((p) => p.uid === activeRow.partnerUid) || null;
        const svcPctVal = parseFloat(activeRow.servicePercentage) || 0;
        const sessBaseAmt = commissionModalSession.thisContribution > 0 ? commissionModalSession.thisContribution : commissionModalSession.fee;
        const svcCommissionRupees = (sessBaseAmt * svcPctVal) / 100;
        const addedUidsForSession = new Set(sessPartnersWithIdx.map((r) => r.partnerUid));
        const filteredPartners = partnerOptions.filter((p) => {
          if (addedUidsForSession.has(p.uid)) return false;
          if (!partnerSearch.trim()) return true;
          const q = partnerSearch.toLowerCase();
          return (
            (p.name && p.name.toLowerCase().includes(q)) ||
            (p.code && p.code.toLowerCase().includes(q)) ||
            (p.phone && p.phone.toLowerCase().includes(q)) ||
            (p.badge && p.badge.toLowerCase().includes(q))
          );
        });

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
                      Staff&apos;s Commission — Session #{commissionModalSession.session_number}
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      {commissionModalSession.name} (₹{Number(sessBaseAmt || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })})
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
                {/* Toggle Buttons inside Popup (editable while this service has not been paid) */}
                {Number(commissionModalSession.prevPaid || 0) <= 0 && (
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setShowPartnerCommission(true);
                        setSessionCommissionChoices((prev) => ({ ...prev, [sessId]: 'give' }));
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
                      disabled={sessPartnersWithIdx.length > 0}
                      onClick={() => {
                        if (sessPartnersWithIdx.length > 0) return;
                        setShowPartnerCommission(false);
                        setSessionCommissionChoices((prev) => ({ ...prev, [sessId]: 'none' }));
                      }}
                      className={`px-4 py-2 rounded-2xl text-xs font-bold border transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                        !showPartnerCommission && sessionCommissionChoices[sessId] === 'none'
                          ? 'bg-slate-800 text-white border-slate-800 shadow-sm'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                      }`}
                    >
                      No Staff&apos;s Commission
                    </button>
                  </div>
                )}

                {showPartnerCommission && Number(commissionModalSession.prevPaid || 0) <= 0 && (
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
                        <label className="text-[10px] font-semibold text-slate-600 block mb-1">Service Commission (%)</label>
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
                        <div className="text-[10px] text-slate-500 mt-1">
                          Comm: <strong className="text-emerald-600 font-mono">₹{svcCommissionRupees.toFixed(2)}</strong>
                        </div>
                      </div>

                      <div className="md:col-span-2 flex md:pt-5">
                        <button
                          type="button"
                          disabled={!activeRow.partnerUid}
                          onClick={async () => {
                            if (!activeRow.partnerUid || !selectedPartner) return;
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
                            try {
                              const res = await adminMasterAppointmentService.addSalesPartner(id, {
                                session_id: sessId,
                                partner_type: selectedPartner.partner_type,
                                partner_id: selectedPartner.partner_id,
                                name: selectedPartner.name,
                                code: selectedPartner.code || null,
                                service_percentage: newPct,
                                product_percentage: 0,
                              });
                              const savedList = Array.isArray(res?.data) ? res.data : [];
                              const mapped = savedList.map((sp) => ({
                                session_id: sp.session_id ?? null,
                                partnerUid: `${sp.partner_type}:${sp.partner_id}`,
                                servicePercentage: String(sp.service_percentage ?? ''),
                              }));
                              setSalesPartnerRows([...mapped, { partnerUid: '', servicePercentage: '' }]);
                              setOpenDropdownIdx(null);
                              toast.success('Staff commission added for this service.');
                            } catch (err) {
                              toast.error(err.response?.data?.message || 'Failed to add partner.');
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
                      Added Staff for Service #{commissionModalSession.session_number} ({sessPartnersWithIdx.length})
                    </div>
                    <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/80 bg-slate-50/40 overflow-hidden">
                      {sessPartnersWithIdx.map((addedRow) => {
                        const partner = partnerOptions.find((p) => p.uid === addedRow.partnerUid) || null;
                        const pct = parseFloat(addedRow.servicePercentage) || 0;
                        const commAmt = (sessBaseAmt * pct) / 100;
                        return (
                          <div
                            key={addedRow.realIdx}
                            className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                              <span className="font-semibold text-slate-800 truncate">
                                {partner ? partner.name : 'Staff'}
                              </span>
                              {partner?.code && <span className="text-[11px] text-slate-400">({partner.code})</span>}
                              {partner?.badge && (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[9px] font-bold uppercase text-emerald-700">
                                  {partner.badge}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-3 shrink-0">
                              <span className="text-[11px] font-semibold text-slate-600">
                                {pct}% <span className="text-emerald-600 font-bold">(₹{commAmt.toFixed(2)})</span>
                              </span>
                              {Number(commissionModalSession.prevPaid || 0) <= 0 && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    try {
                                      const res = await adminMasterAppointmentService.removeSalesPartner(id, addedRow.realIdx);
                                      const savedList = Array.isArray(res?.data) ? res.data : [];
                                      const mapped = savedList.map((sp) => ({
                                        session_id: sp.session_id ?? null,
                                        partnerUid: `${sp.partner_type}:${sp.partner_id}`,
                                        servicePercentage: String(sp.service_percentage ?? ''),
                                      }));
                                      setSalesPartnerRows([...mapped, { partnerUid: '', servicePercentage: '' }]);
                                      toast.success('Partner removed.');
                                    } catch (err) {
                                      toast.error(err.response?.data?.message || 'Failed to remove partner.');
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

                {!showPartnerCommission && sessPartnersWithIdx.length === 0 && (
                  <p className="text-xs text-slate-500 bg-slate-50 p-3 rounded-xl border border-slate-200">
                    No staff commission will be distributed for this service. Click &ldquo;Give Staff&apos;s Commission&rdquo; to assign staff.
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
            if (sessions.length > 0) {
              const latest = [...sessions].sort((a, b) => Number(b.session_number || 0) - Number(a.session_number || 0))[0];
              const latestName = latest.service?.name || latest.treatment_details || `Session #${latest.session_number}`;
              return `#${latest.session_number} — ${latestName}`;
            }
            return 'All Services';
          }
          const sess = sessions.find((s) => Number(s.id) === Number(sid));
          if (!sess) return `Session #${sid}`;
          const name = sess.service?.name || sess.treatment_details || `Session #${sess.session_number}`;
          return `#${sess.session_number} — ${name}`;
        };

        const partnerMap = new Map();
        savedPartners.forEach((sp) => {
          const sid = sp.session_id ? Number(sp.session_id) : 0;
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
            if (entry.sessionId === 0 && entry.paidComm > 0) {
              entry.totalComm = entry.paidComm;
            }
          });
        });

        sessions.forEach((s) => {
          if (s.status !== 'completed') return;
          const hasEntry = Array.from(partnerMap.values()).some((r) => {
            if (Number(r.sessionId) === Number(s.id)) return true;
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
    </div>
  );
}
