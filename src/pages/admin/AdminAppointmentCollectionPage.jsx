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

  const backTarget = location.state?.from || `/admin/appointments/${id}`;

  const [appointment, setAppointment] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  const [amount, setAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [paymentMode, setPaymentMode] = useState('cash');
  const [paymentNotes, setPaymentNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [paymentsHistory, setPaymentsHistory] = useState([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);

  // Combined Sales Team + Staff options & dynamic partner commission rows
  const [partnerOptions, setPartnerOptions] = useState([]);
  const [isLoadingPartners, setIsLoadingPartners] = useState(false);
  const [salesPartnerRows, setSalesPartnerRows] = useState([
    { partnerUid: '', percentage: '' },
  ]);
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

  const totalFees = useMemo(() => {
    if (!appointment) return 0;
    if (sessions.length > 0) {
      const sum = sessions.reduce((acc, s) => {
        const p = s.consultation_fee ?? s.service?.price ?? s.payment_amount ?? 0;
        return acc + Number(p || 0);
      }, 0);
      if (sum > 0) return sum;
    }
    return Number(appointment.appointment_fees || 0);
  }, [appointment, sessions]);

  const totalPaid = useMemo(() => {
    if (!appointment) return 0;
    if (appointment.total_paid !== undefined) {
      return Number(appointment.total_paid || 0);
    }
    if (Array.isArray(appointment.payments) && appointment.payments.length > 0) {
      return appointment.payments.reduce((acc, p) => acc + Number(p.amount || 0), 0);
    }
    return sessions.reduce((acc, s) => acc + Number(s.payment_amount || 0), 0);
  }, [appointment, sessions]);

  const balanceRemaining = useMemo(() => {
    return Math.max(0, totalFees - totalPaid);
  }, [totalFees, totalPaid]);

  const computeBalance = (appt) => {
    if (!appt) return 0;
    const sess = Array.isArray(appt.sessions) ? appt.sessions : [];
    let fees = Number(appt.appointment_fees || 0);
    if (sess.length > 0) {
      const sum = sess.reduce(
        (acc, s) => acc + Number(s.consultation_fee ?? s.service?.price ?? s.payment_amount ?? 0),
        0
      );
      if (sum > 0) fees = sum;
    }
    let paid = 0;
    if (appt.total_paid !== undefined) {
      paid = Number(appt.total_paid || 0);
    } else if (Array.isArray(appt.payments) && appt.payments.length > 0) {
      paid = appt.payments.reduce((acc, p) => acc + Number(p.amount || 0), 0);
    } else {
      paid = sess.reduce((acc, s) => acc + Number(s.payment_amount || 0), 0);
    }
    return Math.max(0, fees - paid);
  };

  const fetchCollectionData = useCallback(async (showPageLoader = true) => {
    if (showPageLoader) setIsLoading(true);
    setIsLoadingHistory(true);
    try {
      const [apptRes, paymentsRes] = await Promise.all([
        adminMasterAppointmentService.get(id),
        adminMasterAppointmentService.getPayments(id).catch(() => null),
      ]);

      if (apptRes?.success && apptRes.data) {
        setAppointment(apptRes.data);
        const rem = computeBalance(apptRes.data);
        setAmount(rem > 0 ? String(rem) : '');
      } else {
        toast.error('Appointment not found.');
        navigate('/admin/appointments');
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
  }, [id, navigate, toast]);

  useEffect(() => {
    fetchCollectionData(true);
  }, [fetchCollectionData]);

  useEffect(() => {
    setIsLoadingPartners(true);
    Promise.all([
      adminClinicManagementService.getSalesMembers({ per_page: 200 }).catch(() => null),
      adminClinicManagementService.getStaff({ per_page: 200 }).catch(() => null),
    ])
      .then(([salesRes, staffRes]) => {
        const extractList = (res) => {
          if (!res) return [];
          if (Array.isArray(res.data)) return res.data;
          if (Array.isArray(res.data?.data)) return res.data.data;
          if (Array.isArray(res)) return res;
          return [];
        };
        const salesList = extractList(salesRes).map((m) => ({
          uid: `sales_team:${m.id}`,
          partner_type: 'sales_team',
          partner_id: m.id,
          name: m.name || 'Unnamed',
          code: m.sales_code || m.code || '',
          phone: m.mobile || m.phone || '',
          badge: 'Sales Team',
        }));
        const staffList = extractList(staffRes).map((s) => ({
          uid: `staff:${s.id}`,
          partner_type: 'staff',
          partner_id: s.id,
          name: s.name || 'Unnamed',
          code: s.staff_code || s.code || '',
          phone: s.mobile || s.phone || '',
          badge: 'Staff',
        }));
        setPartnerOptions([...salesList, ...staffList]);
      })
      .finally(() => {
        setIsLoadingPartners(false);
      });
  }, []);

  // Live Real-Time Cascade FIFO Simulation
  const liveAllocation = useMemo(() => {
    const inputVal = parseFloat(amount) || 0;
    const newCumulative = totalPaid + inputVal;
    let unallocated = newCumulative;

    return sessions.map((s) => {
      const fee = Number(s.consultation_fee ?? s.service?.price ?? s.payment_amount ?? 0);
      const prevPaid = Number(s.payment_amount || 0);
      const allocated = Math.min(unallocated, fee);
      const balance = Math.max(0, fee - allocated);
      unallocated = Math.max(0, unallocated - allocated);

      const thisContribution = Math.max(0, allocated - prevPaid);

      return {
        id: s.id,
        session_number: s.session_number,
        name: s.service?.name || s.treatment_details || `Session #${s.session_number}`,
        fee,
        prevPaid,
        thisContribution,
        totalAllocated: allocated,
        balance,
        status: allocated >= fee && fee > 0 ? 'paid' : allocated > 0 ? 'partial' : 'unpaid',
      };
    });
  }, [amount, totalPaid, sessions]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const numAmount = parseFloat(amount);
    if (!numAmount || numAmount <= 0) {
      toast.warning('Please enter a valid payment amount greater than 0.');
      return;
    }

    if (numAmount > balanceRemaining + 0.01 && balanceRemaining > 0) {
      toast.warning(`Amount cannot exceed the remaining balance of ₹${balanceRemaining.toLocaleString('en-IN')}`);
      return;
    }

    // Build sales_partners payload from filled rows
    const filledPartners = [];
    for (const row of salesPartnerRows) {
      if (!row.partnerUid && (row.percentage === '' || row.percentage === null)) {
        continue;
      }
      if (!row.partnerUid) {
        toast.warning('Please select a Sales Partner for all commission rows.');
        return;
      }
      const pct = parseFloat(row.percentage || 0);
      if (Number.isNaN(pct) || pct < 0 || pct > 100) {
        toast.warning('Commission percentage must be between 0 and 100.');
        return;
      }
      const partner = partnerOptions.find((p) => p.uid === row.partnerUid);
      if (partner) {
        filledPartners.push({
          partner_type: partner.partner_type,
          partner_id: partner.partner_id,
          name: partner.name,
          code: partner.code,
          percentage: pct,
        });
      }
    }

    setIsSubmitting(true);
    try {
      const payload = {
        amount: numAmount,
        payment_date: paymentDate || new Date().toISOString().split('T')[0],
        payment_mode: paymentMode,
        payment_notes: paymentNotes.trim() || undefined,
        sales_partners: filledPartners.length > 0 ? filledPartners : undefined,
      };

      const res = await adminMasterAppointmentService.collectPayment(id, payload);
      if (res?.success) {
        toast.success(res.message || 'Payment recorded successfully!');
        setPaymentNotes('');
        setSalesPartnerRows([{ partnerUid: '', percentage: '' }]);
        setOpenDropdownIdx(null);
        setPartnerSearch('');
        await fetchCollectionData(false);
      }
    } catch (err) {
      console.error('Failed to collect payment:', err);
      toast.error(err.response?.data?.message || 'Failed to record payment collection.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading) {
    return <LoadingState message="Loading patient collection ledger..." />;
  }

  if (!appointment) {
    return null;
  }

  const customer = appointment.customer || {};

  return (
    <div className="w-full space-y-6 animate-in fade-in duration-300">
      {/* Top Navigation & Actions Bar */}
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
            to={`/admin/appointments/${id}`}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-all shadow-2xs"
          >
            <Eye className="w-3.5 h-3.5 text-indigo-600" />
            <span>Appointment Details</span>
          </Link>
          <button
            type="button"
            onClick={() => setReceiptModal({ isOpen: true, payment: null, type: 'master' })}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold transition-all shadow-2xs cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Master Receipt</span>
          </button>
        </div>
      </div>

      {/* Page Header Banner */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-6 py-5 bg-gradient-to-r from-slate-900 via-slate-800 to-emerald-950 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center border border-emerald-500/30 shadow-inner shrink-0">
              <ReceiptIndianRupee className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="font-bold text-lg tracking-wide font-display">Receive Patient Collection</h1>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                  OPD Desk
                </span>
              </div>
              <p className="text-xs text-slate-300 mt-0.5">
                {appointment.appointment_number} &bull; Patient:{' '}
                <strong className="text-white">{customer.name || 'N/A'}</strong> ({customer.mobile || 'No mobile'})
              </p>
            </div>
          </div>

          {appointment.clinic && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 border border-white/15 text-xs font-semibold text-emerald-200 w-fit">
              <Building2 className="w-3.5 h-3.5 text-emerald-300" />
              <span>
                {appointment.clinic.name} ({appointment.clinic.clinic_code})
              </span>
            </span>
          )}
        </div>

        {/* Page Content */}
        <div className="p-5 sm:p-6 space-y-6 text-xs">
          {/* 1. FINANCIAL SUMMARY CARDS */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200/90 shadow-2xs">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                Total Consultation Fees
              </span>
              <div className="text-xl font-black text-slate-900 font-mono mt-1">
                ₹{totalFees.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </div>
              <span className="text-[11px] text-slate-400 block mt-0.5">
                {sessions.length} {sessions.length === 1 ? 'Session' : 'Sessions'} registered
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
                {totalFees > 0 ? `${Math.round((totalPaid / totalFees) * 100)}% Settled` : '0%'}
              </span>
            </div>

            <div
              className={`p-4 rounded-2xl border shadow-2xs ${
                balanceRemaining <= 0
                  ? 'bg-slate-50 border-slate-200 text-slate-700'
                  : 'bg-gradient-to-br from-rose-50 to-amber-50/50 border-rose-200'
              }`}
            >
              <div className="flex items-center justify-between">
                <span
                  className={`text-[10px] font-bold uppercase tracking-wider ${
                    balanceRemaining <= 0 ? 'text-slate-600' : 'text-rose-800'
                  }`}
                >
                  Outstanding Due Balance
                </span>
                <Clock className={`w-4 h-4 ${balanceRemaining <= 0 ? 'text-slate-400' : 'text-rose-600'}`} />
              </div>
              <div
                className={`text-xl font-black font-mono mt-1 ${
                  balanceRemaining <= 0 ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                ₹{balanceRemaining.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </div>
              <span
                className={`text-[11px] block mt-0.5 font-medium ${
                  balanceRemaining <= 0 ? 'text-emerald-600' : 'text-rose-600'
                }`}
              >
                {balanceRemaining <= 0 ? '✓ Fully Cleared' : 'Payment Pending'}
              </span>
            </div>
          </div>

          {/* 2. COLLECTION FORM */}
          {balanceRemaining > 0 ? (
            <form onSubmit={handleSubmit} className="bg-slate-50/70 p-5 rounded-2xl border border-slate-200 space-y-5">
              {/* Sales Partner & Commission (%) Dynamic Section */}
              <div className="space-y-2.5 pb-3 border-b border-slate-200/80">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-emerald-600" />
                    <label className="text-[11px] font-bold uppercase tracking-wider text-slate-700">
                      Sales Partner * <span className="text-slate-400 font-normal normal-case">(Sales Team &amp; Staff)</span>
                    </label>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSalesPartnerRows((prev) => [...prev, { partnerUid: '', percentage: '' }]);
                      setOpenDropdownIdx(null);
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-[11px] font-bold text-emerald-700 bg-emerald-100/80 hover:bg-emerald-200 rounded-lg transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Sales Partner</span>
                  </button>
                </div>

                <div className="space-y-2.5">
                  {salesPartnerRows.map((row, idx) => {
                    const selectedPartner = partnerOptions.find((p) => p.uid === row.partnerUid) || null;
                    const pctVal = parseFloat(row.percentage) || 0;
                    const amtVal = parseFloat(amount) || 0;
                    const commissionRupees = (amtVal * pctVal) / 100;
                    const filteredPartners = partnerOptions.filter((p) => {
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
                        className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start bg-white p-3 rounded-xl border border-slate-200"
                      >
                        {/* Searchable Sales Partner Selector */}
                        <div className="sm:col-span-7 relative">
                          <label className="text-[10px] font-semibold text-slate-500 block mb-1">
                            Sales Partner *
                          </label>
                          <button
                            type="button"
                            onClick={() => {
                              setOpenDropdownIdx(openDropdownIdx === idx ? null : idx);
                              setPartnerSearch('');
                            }}
                            className="w-full px-3 py-2 text-xs bg-slate-50/70 border border-slate-300 rounded-xl flex items-center justify-between gap-2 text-left hover:border-emerald-400 focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 cursor-pointer"
                          >
                            <span className="truncate font-medium text-slate-800">
                              {selectedPartner
                                ? `${selectedPartner.name}${selectedPartner.code ? ` (${selectedPartner.code})` : ''}`
                                : isLoadingPartners
                                  ? 'Loading partners...'
                                  : 'Select Sales Partner...'}
                            </span>
                            <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          </button>

                          {selectedPartner && (
                            <div className="mt-1.5 flex items-center gap-1.5 text-[10px] text-emerald-700 bg-emerald-50 px-2 py-1 rounded-md">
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
                                      className={`w-full px-3 py-2 text-left text-xs hover:bg-emerald-50 flex items-center justify-between gap-2 cursor-pointer ${
                                        row.partnerUid === p.uid ? 'bg-emerald-50/80 font-bold text-emerald-800' : 'text-slate-700'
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

                        {/* Commission (%) Input */}
                        <div className="sm:col-span-4">
                          <label className="text-[10px] font-semibold text-slate-500 block mb-1">
                            Commission (%) *
                          </label>
                          <div className="relative">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              max="100"
                              value={row.percentage}
                              onChange={(e) => {
                                const val = e.target.value;
                                setSalesPartnerRows((prev) =>
                                  prev.map((r, rIdx) => (rIdx === idx ? { ...r, percentage: val } : r))
                                );
                              }}
                              placeholder="0"
                              className="w-full pl-3 pr-7 py-2 text-xs bg-white border border-slate-300 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 font-mono font-bold text-slate-800"
                            />
                            <Percent className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2" />
                          </div>
                          <div className="mt-1 text-[10px] text-slate-500 font-mono">
                            Commission:{' '}
                            <strong className="text-emerald-700">
                              ₹{commissionRupees.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </strong>
                          </div>
                        </div>

                        {/* Remove Row */}
                        <div className="sm:col-span-1 flex sm:justify-end sm:pt-5">
                          <button
                            type="button"
                            onClick={() => {
                              setSalesPartnerRows((prev) =>
                                prev.length > 1 ? prev.filter((_, rIdx) => rIdx !== idx) : [{ partnerUid: '', percentage: '' }]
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
                  })}
                </div>
              </div>

              <div className="flex items-center gap-2 pb-1 border-b border-slate-200/80">
                <Wallet className="w-4 h-4 text-emerald-600" />
                <h2 className="font-bold text-xs uppercase tracking-wider text-slate-800">
                  New Payment Transaction
                </h2>
              </div>

              {/* Amount Input & Quick Fill Pills */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-700 block">
                  Payment Amount to Collect (₹) *
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-sm">
                    ₹
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    max={balanceRemaining}
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    required
                    placeholder="0.00"
                    className="w-full pl-8 pr-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 font-mono font-bold text-slate-900"
                  />
                </div>

                {/* Quick Fill Pills */}
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-[10px] text-slate-500 font-medium">Quick Fill:</span>
                  <button
                    type="button"
                    onClick={() => setAmount(String(balanceRemaining))}
                    className="px-2.5 py-1 text-[11px] font-bold text-emerald-700 bg-emerald-100/70 hover:bg-emerald-200 rounded-lg transition-colors cursor-pointer"
                  >
                    Full Balance (₹{balanceRemaining.toLocaleString('en-IN')})
                  </button>
                  {balanceRemaining > 500 && (
                    <button
                      type="button"
                      onClick={() => setAmount('500')}
                      className="px-2 py-1 text-[11px] font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                    >
                      ₹500
                    </button>
                  )}
                  {balanceRemaining > 1000 && (
                    <button
                      type="button"
                      onClick={() => setAmount('1000')}
                      className="px-2 py-1 text-[11px] font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                    >
                      ₹1,000
                    </button>
                  )}
                  {balanceRemaining > 2000 && (
                    <button
                      type="button"
                      onClick={() => setAmount('2000')}
                      className="px-2 py-1 text-[11px] font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                    >
                      ₹2,000
                    </button>
                  )}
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
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 text-slate-800 font-medium"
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
                        className={`py-2 px-1 text-center rounded-xl border text-[11px] font-bold transition-all cursor-pointer ${
                          paymentMode === m.id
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
                  placeholder="e.g. Received via GPay, 1st installment for sessions"
                  className="w-full px-3.5 py-2 text-xs bg-white border border-slate-300 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 text-slate-700"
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
                  disabled={isSubmitting || !parseFloat(amount) || parseFloat(amount) <= 0}
                  className="inline-flex items-center gap-2 px-6 py-2.5 text-xs font-bold text-white bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 rounded-xl transition-all shadow-sm hover:shadow disabled:opacity-50 cursor-pointer"
                >
                  <ReceiptIndianRupee className="w-4 h-4" />
                  <span>
                    {isSubmitting
                      ? 'Recording...'
                      : `Record Payment of ₹${(parseFloat(amount) || 0).toLocaleString('en-IN')}`}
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
                  Total consultation fee of ₹{totalFees.toLocaleString('en-IN')} has been fully collected. No balance is pending.
                </p>
              </div>
            </div>
          )}

          {/* 3. LIVE SESSION ALLOCATION PREVIEW (FIFO CASCADE) */}
          {sessions.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-1.5">
                  <Layers className="w-4 h-4 text-indigo-600" />
                  <h2 className="font-bold text-xs uppercase tracking-wider text-slate-800">
                    Session Payment Allocation Breakdown (Sequential FIFO)
                  </h2>
                </div>
                <span className="text-[11px] text-slate-500 font-medium">
                  Payments cascade session-by-session
                </span>
              </div>

              <div className="border border-slate-200 rounded-2xl overflow-x-auto shadow-2xs">
                <table className="w-full text-left border-collapse min-w-[640px]">
                  <thead>
                    <tr className="bg-slate-100/80 text-[10px] font-bold uppercase tracking-wider text-slate-600 border-b border-slate-200">
                      <th className="py-2.5 px-3">Session #</th>
                      <th className="py-2.5 px-3">Treatment / Procedure</th>
                      <th className="py-2.5 px-3 text-right">Fee (₹)</th>
                      <th className="py-2.5 px-3 text-right">Already Paid</th>
                      {parseFloat(amount) > 0 && (
                        <th className="py-2.5 px-3 text-right text-emerald-700 font-bold bg-emerald-50/50">
                          This Payment (+)
                        </th>
                      )}
                      <th className="py-2.5 px-3 text-right">New Balance</th>
                      <th className="py-2.5 px-3 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {liveAllocation.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-50/60 transition-colors">
                        <td className="py-2.5 px-3 font-bold text-slate-700">#{item.session_number}</td>
                        <td className="py-2.5 px-3 font-semibold text-slate-900">{item.name}</td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-800">
                          ₹{item.fee.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-slate-600">
                          ₹{item.prevPaid.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </td>
                        {parseFloat(amount) > 0 && (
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
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 4. PREVIOUS PAYMENT TRANSACTIONS & RECEIPTS */}
          <div className="space-y-2 pt-3 border-t border-slate-200">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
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
                No payment transactions recorded yet. Use the form above to record collection.
              </p>
            ) : (
              <div className="border border-slate-200 rounded-2xl overflow-x-auto shadow-2xs">
                <table className="w-full text-left border-collapse min-w-[640px]">
                  <thead>
                    <tr className="bg-slate-100/80 text-[10px] font-bold uppercase tracking-wider text-slate-600 border-b border-slate-200">
                      <th className="py-2.5 px-3">Receipt #</th>
                      <th className="py-2.5 px-3">Date</th>
                      <th className="py-2.5 px-3">Mode</th>
                      <th className="py-2.5 px-3 text-right">Amount (₹)</th>
                      <th className="py-2.5 px-3 text-right">Balance After</th>
                      <th className="py-2.5 px-3">Notes</th>
                      <th className="py-2.5 px-3 text-center">Receipt</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {paymentsHistory.map((p) => (
                      <tr key={p.id} className="hover:bg-slate-50 transition-colors">
                        <td className="py-2.5 px-3 font-mono font-bold text-blue-700">{p.receipt_number}</td>
                        <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">{p.payment_date}</td>
                        <td className="py-2.5 px-3">
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-slate-100 text-slate-700 border border-slate-200">
                            {p.payment_mode || 'Cash'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-700">
                          ₹{Number(p.amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </td>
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
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>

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
