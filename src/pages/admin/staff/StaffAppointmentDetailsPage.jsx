import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useNavigate, useLocation, Navigate } from 'react-router-dom';
import {
  ArrowLeft,
  Calendar,
  Clock,
  User,
  Phone,
  Mail,
  MapPin,
  FileText,
  Package,
  IndianRupee,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  X,
  ZoomIn,
  Stethoscope,
  Image as ImageIcon,
  Activity,
  PlayCircle,
  CheckCircle,
  XCircle,
  CreditCard,
  Receipt,
  Wallet,
  Building2,
  Lock,
  Eye,
  Printer,
  Users,
  Plus,
  Trash2,
  Star,
  PenTool,
} from 'lucide-react';
import { useAdminAuth } from '../../../features/auth/AdminAuthContext';
import staffAppointmentService from '../../../services/staffAppointmentService';
import adminMasterAppointmentService from '../../../services/adminMasterAppointmentService';
import AppointmentReceiptModal from '../../../components/admin/AppointmentReceiptModal';
import SignaturePad from '../../../components/admin/SignaturePad';
import { useToast } from '../../../context/ToastContext';
import { getImageUrl } from '../../../utils/imageUrl';
import { getSessionSlotContext } from '../../../utils/appointmentSlots';

export default function StaffAppointmentDetailsPage({ hideTopStatusButton = false }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAdminAuth();
  const toast = useToast();

  const isStaff =
    user?.role?.toLowerCase() === 'staff' ||
    user?.user_type?.toLowerCase() === 'staff' ||
    Boolean(user?.is_staff) ||
    user?.role === 'Staff Practitioner' ||
    Boolean(user?.staff_code);

  const shouldRedirectAdmin = Boolean(user && !isStaff && !hideTopStatusButton);

  const [sessionData, setSessionData] = useState(null);
  const [appointmentData, setAppointmentData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [lightboxImage, setLightboxImage] = useState(null);

  // Consumables Fillers Product Usage State
  const [consumableProducts, setConsumableProducts] = useState([]);
  const [productSearch, setProductSearch] = useState('');
  const [isProductDropdownOpen, setIsProductDropdownOpen] = useState(false);
  const [selectedProductId, setSelectedProductId] = useState('');
  const [usedQty, setUsedQty] = useState('1');
  const [isAddingProduct, setIsAddingProduct] = useState(false);

  // Counselling Commission Modal states (Counselling View only; Package commission moved to Collect Payment)
  const [commissionModalSession, setCommissionModalSession] = useState(null);
  const [staffOptions, setStaffOptions] = useState([]);
  const [commissionMode, setCommissionMode] = useState('give');
  const [selectedCommStaffId, setSelectedCommStaffId] = useState('');
  const [commissionPct, setCommissionPct] = useState('');
  const [isSavingCommission, setIsSavingCommission] = useState(false);
  const [commissionError, setCommissionError] = useState('');
  const [noCommissionSessions, setNoCommissionSessions] = useState({});
  const [slotNumber, setSlotNumber] = useState('');

  // Execution Commission Staff Assignment (stored in separate staff_commissions table)
  const [execCommRows, setExecCommRows] = useState([]);
  const [selectedExecStaffId, setSelectedExecStaffId] = useState('');
  const [isSavingExecStaff, setIsSavingExecStaff] = useState(false);
  const [commissionQty, setCommissionQty] = useState('1');
  const qtySyncTimerRef = useRef(null);

  const scheduleQtySync = useCallback(
    (nextQty) => {
      if (!sessionData?.id || !hideTopStatusButton || isStaff) return;
      if (!Array.isArray(execCommRows) || execCommRows.length === 0) return;
      if (qtySyncTimerRef.current) clearTimeout(qtySyncTimerRef.current);
      const staffIds = execCommRows.map((r) => Number(r.staff_id));
      qtySyncTimerRef.current = setTimeout(async () => {
        try {
          const res = await staffAppointmentService.syncExecutionStaff(sessionData.id, {
            staff_ids: staffIds,
            quantity_used: Math.max(1, Number(nextQty || 1)),
          });
          if (res?.success && Array.isArray(res.staff_commissions)) {
            setExecCommRows(res.staff_commissions);
          }
        } catch (err) {
          console.error('Failed to sync quantity execution commission:', err);
        }
      }, 350);
    },
    [sessionData?.id, hideTopStatusButton, isStaff, execCommRows]
  );

  useEffect(() => {
    return () => {
      if (qtySyncTimerRef.current) clearTimeout(qtySyncTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!hideTopStatusButton || isStaff) return;
    adminMasterAppointmentService
      .getOptions()
      .then((res) => {
        const list = Array.isArray(res?.data?.staff)
          ? res.data.staff
          : Array.isArray(res?.staff)
            ? res.staff
            : [];
        setStaffOptions(list);
      })
      .catch(() => {});
  }, [hideTopStatusButton, isStaff]);

  // Status & Payment Modal state
  const [isStatusModalOpen, setIsStatusModalOpen] = useState(false);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  const [receiptModal, setReceiptModal] = useState({ isOpen: false, appointment: null });
  const [isLoadingReceipt, setIsLoadingReceipt] = useState(false);

  // Form State inside Modal
  const [modalStatus, setModalStatus] = useState('completed');
  const [quantityUsed, setQuantityUsed] = useState('1');
  const [slotsUsed, setSlotsUsed] = useState('1');
  const [paymentNotes, setPaymentNotes] = useState('');

  // Mandatory Patient Service Rating (1-5) & Digital Signature before Status Update
  const [patientRating, setPatientRating] = useState(0);
  const [hoverRating, setHoverRating] = useState(0);
  const [digitalSignature, setDigitalSignature] = useState('');
  const [resignMode, setResignMode] = useState(false);
  const [feedbackErrorHighlight, setFeedbackErrorHighlight] = useState(false);
  const feedbackSectionRef = useRef(null);

  const RATING_LABELS = {
    1: 'Poor',
    2: 'Fair',
    3: 'Good',
    4: 'Very Good',
    5: 'Excellent',
  };

  const fetchDetails = useCallback(async () => {
    setIsLoading(true);
    setSlotNumber('');
    try {
      const res = await staffAppointmentService.getAppointmentDetails(id);
      if (res) {
        setSessionData(res.session || null);
        setAppointmentData(res.appointment || res.session?.master_appointment || null);
        const savedExecRows = Array.isArray(res.session?.staff_commissions) ? res.session.staff_commissions : [];
        setExecCommRows(savedExecRows);

        // Pre-fill modal states
        if (res.session?.status) {
          setModalStatus(res.session.status === 'completed' ? 'completed' : res.session.status);
        }
        if (res.session?.payment_notes) {
          setPaymentNotes(res.session.payment_notes);
        }
        const savedQty = Number(savedExecRows[0]?.quantity_used || res.session?.quantity_used || 0);
        if (savedQty > 0) {
          setQuantityUsed(String(savedQty));
          setCommissionQty(String(savedQty));
        } else {
          setQuantityUsed('1');
          setCommissionQty('1');
        }
        const savedSlots = Number(res.session?.slots_used || 0);
        if (savedSlots > 0) {
          setSlotsUsed(String(savedSlots));
        }
        setPatientRating(Number(res.session?.patient_rating || 0));
        setDigitalSignature('');
        setResignMode(false);
        setFeedbackErrorHighlight(false);
      }
    } catch (err) {
      console.error('Failed to load session details:', err);
      toast.error('Failed to load appointment session details.');
    } finally {
      setIsLoading(false);
    }
  }, [id, toast]);

  useEffect(() => {
    fetchDetails();
  }, [fetchDetails]);

  // Open the Status Popup Modal (Only allowed for pending or in_progress sessions)
  const handleOpenStatusModal = () => {
    const counsellingFee = Number(sessionData?.consultation_fee ?? appointmentData?.appointment_fees ?? 0);
    const isCounsellingBooking =
      appointmentData?.booking_type === 'counselling' ||
      String(appointmentData?.appointment_number || '').startsWith('CNS-') ||
      String(sessionData?.treatment_details || '').trim().toLowerCase() === 'counselling consultation';
    if (hideTopStatusButton && !isStaff && isCounsellingBooking && counsellingFee > 0 && sessionData?.id) {
      const hasPartners = (Array.isArray(appointmentData?.sales_partners) ? appointmentData.sales_partners : []).some(
        (sp) => Number(sp.session_id) === Number(sessionData.id)
      );
      if (!hasPartners && !noCommissionSessions[sessionData.id]) {
        toast.error('Please click "Add Commission" for this counselling to select Give Staff\'s Commission or No Staff\'s Commission.');
        return;
      }
    }
    const current = sessionData?.status || 'pending';
    if (current === 'completed' || current === 'cancelled') {
      toast.warning(`Session status is already ${current === 'completed' ? 'Completed' : 'Cancelled'} and cannot be modified.`);
      return;
    }

    const hasValidRating = Number(patientRating) >= 1 && Number(patientRating) <= 5;
    const hasSavedSignature = Boolean(sessionData?.digital_signature) && !resignMode;
    const hasSignature = Boolean(digitalSignature) || hasSavedSignature;

    if (!hasValidRating) {
      setFeedbackErrorHighlight(true);
      feedbackSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      toast.error('Please ask the patient for a 1 to 5 Star Rating before updating status.');
      return;
    }

    if (!hasSignature) {
      setFeedbackErrorHighlight(true);
      feedbackSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      toast.error('Please add your Digital Signature before updating status.');
      return;
    }

    setFeedbackErrorHighlight(false);
    setModalStatus(current);
    if (sessionData?.payment_notes) {
      setPaymentNotes(sessionData.payment_notes);
    } else {
      setPaymentNotes('');
    }
    setIsStatusModalOpen(true);
  };

  // Submit Status Change from Modal
  const handleSaveStatusAndPayment = async (e) => {
    e.preventDefault();
    if (!sessionData?.id || isUpdatingStatus) return;

    if (sessionData?.status === 'completed' || sessionData?.status === 'cancelled') {
      toast.error(`This session is already ${sessionData.status} and cannot be modified.`);
      setIsStatusModalOpen(false);
      return;
    }

    setIsUpdatingStatus(true);
    try {
      const payload = {
        status: modalStatus,
      };

      const slotCtx = getSessionSlotContext(sessionData, appointmentData);
      const activeSlotVal = Math.min(
        slotCtx.totalSlots,
        Math.max(slotCtx.bookedSlot, Number(slotNumber || slotCtx.bookedSlot || 1))
      );
      if (activeSlotVal > 0) {
        payload.slot_number = activeSlotVal;
      }

      if (modalStatus === 'completed') {
        if (slotCtx.slotsPerUnit > 1) {
          const sUsed = Math.min(
            Math.max(1, slotCtx.balanceSlotsPool),
            Math.max(1, parseInt(slotsUsed || '1', 10) || 1)
          );
          const qUsed =
            Math.floor((slotCtx.usedSlotsPool + sUsed) / slotCtx.slotsPerUnit) -
            Math.floor(slotCtx.usedSlotsPool / slotCtx.slotsPerUnit);
          payload.slots_used = sUsed;
          payload.quantity_used = Math.max(0, qUsed);
        } else {
          const qUsed = Math.min(
            Math.max(1, slotCtx.balanceSlots),
            Math.max(1, parseInt(quantityUsed || '1', 10) || 1)
          );
          payload.quantity_used = qUsed;
          payload.slots_used = qUsed;
        }
      }

      if (paymentNotes && paymentNotes.trim()) {
        payload.payment_notes = paymentNotes.trim();
      }
      if (noCommissionSessions[sessionData.id]) {
        payload.no_commission = true;
      }
      const parsedCommQty = parseInt(commissionQty || '1', 10);
      if (parsedCommQty > 0) {
        payload.commission_qty = parsedCommQty;
      }
      if (Number(patientRating) >= 1 && Number(patientRating) <= 5) {
        payload.patient_rating = Number(patientRating);
      }
      if (digitalSignature) {
        payload.digital_signature = digitalSignature;
        if (user?.name) {
          payload.signed_by_name = user.name;
        }
      }

      const res = await staffAppointmentService.updateSessionStatus(sessionData.id, payload);
      if (res && res.success) {
        const statusLabel =
          modalStatus === 'completed'
            ? 'Completed (Session Closed)'
            : modalStatus === 'in_progress'
              ? 'In Progress'
              : modalStatus === 'cancelled'
                ? 'Cancelled'
                : 'Pending';

        toast.success(`Session status successfully updated to ${statusLabel}!`);
        setIsStatusModalOpen(false);
        if (hideTopStatusButton) {
          navigate(location.state?.from || (isStaff ? '/admin/appointments/calendar' : '/admin/appointment-details'));
          return;
        }
        await fetchDetails();
      }
    } catch (err) {
      console.error('Failed to update session status:', err);
      toast.error(err.response?.data?.message || 'Failed to update session status.');
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const formatCurrency = (amount) => {
    const val = Number(amount || 0);
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 2,
    }).format(val);
  };

  const formatTimeSlot = (timeStr) => {
    if (!timeStr) return '-';
    if (timeStr.toLowerCase().includes('am') || timeStr.toLowerCase().includes('pm')) {
      return timeStr;
    }
    const [hh, mm] = timeStr.split(':');
    if (hh !== undefined && mm !== undefined) {
      const hour = parseInt(hh, 10);
      const ampm = hour >= 12 ? 'PM' : 'AM';
      const formattedHour = hour % 12 || 12;
      return `${formattedHour}:${mm} ${ampm}`;
    }
    return timeStr;
  };

  if (shouldRedirectAdmin) {
    return <Navigate to="/admin/appointments" replace />;
  }

  if (isLoading) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center gap-3">
        <RefreshCw className="w-8 h-8 animate-spin text-emerald-600" />
        <p className="text-xs font-semibold text-slate-600">
          Loading appointment session &amp; clinical details...
        </p>
      </div>
    );
  }

  if (!sessionData && !appointmentData) {
    return (
      <div className="max-w-4xl mx-auto py-12 px-4 text-center">
        <div className="bg-white rounded-3xl p-8 border border-slate-200/80 shadow-xs">
          <Stethoscope className="w-12 h-12 text-slate-300 mx-auto mb-3" />
          <h2 className="text-base font-bold text-slate-900">Appointment Slot Not Found</h2>
          <p className="text-xs text-slate-500 mt-1 mb-6">
            The requested session does not exist or you are not authorized to view it.
          </p>
          <button
            onClick={() => navigate('/admin/my-appointments')}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to My Appointments</span>
          </button>
        </div>
      </div>
    );
  }

  const session = sessionData || {};
  const master = appointmentData || session.master_appointment || {};
  const customer = master.customer || session.customer || {};
  const sessionImage = getImageUrl(session.image_url || session.image);
  const masterImage = getImageUrl(master.image_url || master.image);
  const isStatusLocked = session.status === 'completed' || session.status === 'cancelled';
  const isCounselling =
    master.booking_type === 'counselling' ||
    String(master.appointment_number || '').startsWith('CNS-') ||
    String(session.treatment_details || '').trim().toLowerCase() === 'counselling consultation' ||
    String(session.service?.name || '').trim().toLowerCase() === 'counselling consultation';

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-6 py-4 space-y-6">
      {/* Top Navigation & Header Bar */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate(location.state?.from || (hideTopStatusButton && !isStaff ? '/admin/appointment-details' : isStaff ? '/admin/my-appointments' : '/admin/appointment-details'))}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-600 bg-slate-50 hover:bg-slate-100 border border-slate-200 transition-colors cursor-pointer"
            title="Back"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 font-mono text-xs font-bold border border-emerald-200">
                {isCounselling ? `Counselling #${session.session_number}` : `Service #${session.session_number}`}
              </span>
              <h1 className="text-base sm:text-lg font-bold text-slate-900">
                {session.service?.name || session.treatment_details || 'Clinical Slot Details'}
              </h1>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${session.status === 'completed'
                  ? 'bg-teal-50 text-teal-700 border border-teal-200'
                  : session.status === 'in_progress'
                    ? 'bg-blue-50 text-blue-700 border border-blue-200'
                    : session.status === 'cancelled'
                      ? 'bg-rose-50 text-rose-700 border border-rose-200'
                      : 'bg-amber-50 text-amber-700 border border-amber-200'
                  }`}
              >
                {session.status === 'completed' ? 'Closed / Completed' : session.status}
              </span>
            </div>
            <p className="text-xs text-slate-500 font-mono mt-1">
              {isCounselling ? 'Counselling' : 'Package'}: <strong>{master.appointment_number}</strong>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap self-start sm:self-auto">
          {/* Action Button: Opens Status & Payment Popup or shows Finalized Locked Badge */}
          {isStatusLocked ? (
            <div
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-xl border shadow-xs ${session.status === 'completed'
                ? 'bg-teal-50 text-teal-800 border-teal-200'
                : 'bg-rose-50 text-rose-800 border-rose-200'
                }`}
              title="This session has been finalized and cannot be modified."
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Status Finalized ({session.status === 'completed' ? 'Completed' : 'Cancelled'})</span>
            </div>
          ) : null}

          {master?.id && (
            <button
              type="button"
              disabled={isLoadingReceipt}
              onClick={async () => {
                setIsLoadingReceipt(true);
                try {
                  const res = isStaff
                    ? await staffAppointmentService.getReceipt(master.id)
                    : await adminMasterAppointmentService.getReceipt(master.id);
                  const appt = res?.data?.appointment || null;
                  if (appt) {
                    setReceiptModal({ isOpen: true, appointment: appt });
                  } else {
                    toast.error('Invoice details could not be loaded.');
                  }
                } catch (err) {
                  toast.error(err.response?.data?.message || 'Failed to load package invoice.');
                } finally {
                  setIsLoadingReceipt(false);
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{isLoadingReceipt ? 'Loading...' : isCounselling ? 'Invoice' : 'Package Invoice'}</span>
            </button>
          )}

          <button
            onClick={fetchDetails}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5 text-slate-500" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Grid: Patient Details + Session Schedule + Package */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {/* Card 1: Patient Information */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <User className="w-3.5 h-3.5 text-emerald-600" />
              Patient Details
            </span>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 capitalize">
              {customer.gender || 'Patient'}
            </span>
          </div>

          <div className="space-y-1">
            <p className="text-base font-bold text-slate-900">{customer.name || 'Walk-in Patient'}</p>
            {customer.age !== null && customer.age !== undefined && customer.age !== '' && (
              <p className="text-xs text-slate-500">
                Age: <span className="font-semibold text-slate-700">{customer.age} Years</span>
              </p>
            )}
          </div>

          <div className="pt-2 border-t border-slate-100 space-y-2 text-xs text-slate-600">
            <p className="flex items-center gap-2">
              <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <a href={`tel:${customer.mobile}`} className="font-mono text-slate-800 hover:text-emerald-600 font-semibold">
                {customer.mobile || 'No contact provided'}
              </a>
            </p>
            {customer.email && (
              <p className="flex items-center gap-2">
                <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <a href={`mailto:${customer.email}`} className="text-slate-600 hover:text-emerald-600 truncate">
                  {customer.email}
                </a>
              </p>
            )}
            {customer.address && (
              <p className="flex items-start gap-2 pt-1">
                <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                <span className="text-slate-600 text-[11px] leading-relaxed">{customer.address}</span>
              </p>
            )}
          </div>
        </div>

        {/* Card 2: Session Schedule & Practitioner Commission */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-blue-600" />
              Service Schedule
            </span>
            <span className="px-2 py-0.5 rounded-md font-mono text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
              Service #{session.session_number}
            </span>
          </div>

          <div className="space-y-2 text-xs">
            {master.clinic && (
              <p className="flex items-center justify-between pb-1.5 border-b border-slate-100">
                <span className="text-slate-500">Clinic Branch:</span>
                <span className="text-teal-800 font-semibold flex items-center gap-1">
                  <Building2 className="w-3.5 h-3.5 text-teal-600" />
                  {master.clinic.name} ({master.clinic.clinic_code})
                </span>
              </p>
            )}
            <p className="flex items-center justify-between">
              <span className="text-slate-500 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-slate-400" /> Date:
              </span>
              <strong className="text-slate-900 font-mono">
                {session.session_date ? new Date(session.session_date).toLocaleDateString('en-IN', {
                  day: '2-digit',
                  month: 'short',
                  year: 'numeric',
                }) : '-'}
              </strong>
            </p>

            <p className="flex items-center justify-between">
              <span className="text-slate-500 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-slate-400" /> Time Slot:
              </span>
              <strong className="text-slate-900 font-mono">{formatTimeSlot(session.session_time)}</strong>
            </p>

            <p className="flex items-center justify-between">
              <span className="text-slate-500 flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5 text-slate-400" /> Service:
              </span>
              <strong className="text-slate-900 truncate max-w-[140px] text-right">
                {session.service?.name || session.treatment_details || 'Clinical Slot'}
              </strong>
            </p>

            {(session.consultation_fee || session.service?.price) && (
              <p className="flex items-center justify-between">
                <span className="text-slate-500">Service Fee:</span>
                <span className="font-mono text-slate-700 font-semibold">{formatCurrency(session.consultation_fee ?? session.service?.price)}</span>
              </p>
            )}

            <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
              <span className="text-slate-500">Practitioner:</span>
              <div className="flex items-center gap-1.5">
                {(() => {
                  const execStaff = session.executed_by || session.executedBy || session.staff || user;
                  const img = execStaff?.image_url || execStaff?.profile_photo || execStaff?.image;
                  return (
                    <>
                      {img ? (
                        <img
                          src={getImageUrl(img)}
                          alt={execStaff?.name}
                          className="w-5 h-5 rounded-md object-cover border border-slate-200 shrink-0"
                          onError={(e) => { e.currentTarget.style.display = 'none'; }}
                        />
                      ) : null}
                      <span className="font-semibold text-slate-800">{execStaff?.name || 'Assigned Staff'}</span>
                    </>
                  );
                })()}
              </div>
            </div>

            {/* <div className="pt-2 border-t border-slate-100 flex items-center justify-between bg-emerald-50/60 p-2.5 rounded-xl border border-emerald-200/60">
              <span className="text-xs font-semibold text-emerald-800 flex items-center gap-1.5">
                <IndianRupee className="w-3.5 h-3.5 text-emerald-600" /> Your Commission{Number(session.staff_percentage) > 0 ? ` (${session.staff_percentage}%)` : ''}:
              </span>
              <span className="text-base font-bold font-mono text-emerald-700">
                {formatCurrency(session.earned_commission ?? session.staff_commission)}
              </span>
            </div> */}
          </div>
        </div>

        {/* Card 3: Package Overview */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5 text-purple-600" />
              {isCounselling ? 'Counselling' : 'Package'}
            </span>
            <span className="font-mono font-bold text-xs text-slate-900 bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200">
              {master.appointment_number}
            </span>
          </div>

          <div className="space-y-2 text-xs">
            {master.clinic && (
              <p className="flex items-center justify-between pb-1.5 border-b border-slate-100">
                <span className="text-slate-500">Clinic Branch:</span>
                <span className="text-teal-800 font-semibold flex items-center gap-1">
                  <Building2 className="w-3.5 h-3.5 text-teal-600" />
                  {master.clinic.name} ({master.clinic.clinic_code})
                </span>
              </p>
            )}
            <p className="flex items-center justify-between">
              <span className="text-slate-500">Booking Date:</span>
              <strong className="text-slate-900 font-mono">{master.appointment_date || '-'}</strong>
            </p>
            <p className="flex items-center justify-between">
              <span className="text-slate-500">Total Consultation Fees:</span>
              <strong className="text-slate-900 font-mono">{formatCurrency(master.appointment_fees)}</strong>
            </p>
            <p className="flex items-center justify-between">
              <span className="text-slate-500">Consultation Image:</span>
              {masterImage ? (
                <button
                  type="button"
                  onClick={() => setLightboxImage(masterImage)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200 transition-colors cursor-pointer"
                >
                  <ZoomIn className="w-3 h-3" />
                  <span>View</span>
                </button>
              ) : (
                <span className="text-[11px] text-slate-400">Not Attached</span>
              )}
            </p>
            {master.sales_team && (
              <p className="flex items-center justify-between">
                <span className="text-slate-500">Referred by:</span>
                <span className="text-slate-800 font-medium">
                  {master.sales_team.name} ({master.sales_team.sales_code})
                </span>
              </p>
            )}
            {master.notes && (
              <div className="pt-2 border-t border-slate-100">
                <span className="text-[10px] uppercase font-bold text-slate-400 block mb-1">
                  Doctor / Reception Notes:
                </span>
                <p className="text-slate-700 bg-slate-50 p-2 rounded-lg border border-slate-200 italic text-[11px]">
                  "{master.notes}"
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Service Execution Staff & Commission (Admin assigns staff; adjusts live with Quantity & divides equally) */}
      {(() => {
        const activeQtyMultiplier = isCounselling
          ? 1
          : isStatusLocked
            ? Math.max(1, Number(execCommRows[0]?.quantity_used || session.quantity_used || 1))
            : Math.max(1, parseInt(commissionQty || '1', 10) || 1);

        const baseExecComm = Number(session.service?.execution_commission ?? 0);
        const liveTotalPool = Number((baseExecComm * activeQtyMultiplier).toFixed(2));
        const count = execCommRows.length;
        const baseShare = count > 0 ? Math.floor((liveTotalPool / count) * 100) / 100 : 0;
        const remainder = count > 0 ? Number((liveTotalPool - baseShare * count).toFixed(2)) : 0;
        const sharePct = count > 0 ? Number((100 / count).toFixed(2)) : 0;

        const liveRows = execCommRows.map((row, idx) => ({
          ...row,
          live_amount: idx === 0 ? Number((baseShare + remainder).toFixed(2)) : Number(baseShare.toFixed(2)),
          live_share_pct: sharePct,
        }));

        const assignedIds = execCommRows.map((r) => Number(r.staff_id));
        const availableStaff = staffOptions.filter((s) => !assignedIds.includes(Number(s.id)));

        const syncExecStaffToServer = async (nextStaffIds, nextQty) => {
          setIsSavingExecStaff(true);
          try {
            const res = await staffAppointmentService.syncExecutionStaff(session.id, {
              staff_ids: nextStaffIds,
              quantity_used: nextQty,
            });
            if (res?.success && Array.isArray(res.staff_commissions)) {
              setExecCommRows(res.staff_commissions);
              return true;
            }
            return false;
          } catch (err) {
            console.error('Failed to update execution staff commission:', err);
            toast.error(err.response?.data?.message || 'Failed to save staff execution commission.');
            return false;
          } finally {
            setIsSavingExecStaff(false);
          }
        };

        const handleAddExecStaff = async () => {
          const sid = Number(selectedExecStaffId);
          if (!sid || assignedIds.includes(sid)) return;
          const ok = await syncExecStaffToServer([...assignedIds, sid], activeQtyMultiplier);
          if (ok) {
            setSelectedExecStaffId('');
            toast.success('Staff added to execution commission.');
          }
        };

        const handleRemoveExecStaff = async (sid) => {
          const nextIds = assignedIds.filter((id) => id !== Number(sid));
          const ok = await syncExecStaffToServer(nextIds, activeQtyMultiplier);
          if (ok) {
            toast.success('Staff removed from execution commission.');
          }
        };

        const handleCommissionQtyChange = (nextVal) => {
          const clean = Math.max(1, parseInt(nextVal || '1', 10) || 1);
          setCommissionQty(String(clean));
          scheduleQtySync(clean);
        };

        return (
          <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-2.5 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-200 flex items-center justify-center">
                  <Users className="w-3.5 h-3.5" />
                </div>
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                    Service Executed By
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Service: <strong className="text-slate-700">{session.service?.name || session.treatment_details || 'Clinical Service'}</strong>
                    {baseExecComm > 0 && (
                      <span>
                        {' '}• Commission: <strong className="text-indigo-700 font-mono">{formatCurrency(baseExecComm)}</strong> × Qty <strong className="text-slate-800">{activeQtyMultiplier}</strong> = <strong className="text-emerald-700 font-mono">{formatCurrency(liveTotalPool)}</strong>
                      </span>
                    )}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {!isCounselling && hideTopStatusButton && !isStaff && !isStatusLocked && (
                  <div className="inline-flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2 py-1">
                    <span className="text-[10px] font-bold uppercase text-slate-500">Qty:</span>
                    <button
                      type="button"
                      onClick={() => handleCommissionQtyChange(activeQtyMultiplier - 1)}
                      disabled={activeQtyMultiplier <= 1 || isSavingExecStaff}
                      className="w-6 h-6 rounded-lg bg-white border border-slate-200 text-slate-700 font-bold text-xs hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                    >
                      -
                    </button>
                    <input
                      type="number"
                      min={1}
                      value={commissionQty}
                      onChange={(e) => {
                        const raw = e.target.value;
                        if (raw === '') {
                          setCommissionQty('');
                          return;
                        }
                        const val = Math.max(1, parseInt(raw, 10) || 1);
                        setCommissionQty(String(val));
                        scheduleQtySync(val);
                      }}
                      onBlur={() => {
                        if (!commissionQty || parseInt(commissionQty, 10) < 1) {
                          handleCommissionQtyChange(1);
                        }
                      }}
                      className="w-12 text-center text-xs font-bold font-mono bg-white border border-slate-200 rounded-lg py-1 focus:outline-hidden"
                    />
                    <button
                      type="button"
                      onClick={() => handleCommissionQtyChange(activeQtyMultiplier + 1)}
                      disabled={isSavingExecStaff}
                      className="w-6 h-6 rounded-lg bg-white border border-slate-200 text-slate-700 font-bold text-xs hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                    >
                      +
                    </button>
                  </div>
                )}
                {liveRows.length > 0 && (
                  <span className="px-3 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 font-mono">
                    {liveRows.length} Staff • {formatCurrency(liveTotalPool)}
                  </span>
                )}
              </div>
            </div>

            {hideTopStatusButton && !isStaff && !isStatusLocked && (
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <select
                  value={selectedExecStaffId}
                  onChange={(e) => setSelectedExecStaffId(e.target.value)}
                  disabled={isSavingExecStaff}
                  className="flex-1 min-w-0 px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20 focus:bg-white font-medium cursor-pointer"
                >
                  <option value="">-- Select Staff / Doctor / Therapist --</option>
                  {availableStaff.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.name} {st.designation ? `(${st.designation})` : st.department ? `(${st.department})` : ''}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleAddExecStaff}
                  disabled={!selectedExecStaffId || isSavingExecStaff}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition-colors disabled:opacity-40 cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{isSavingExecStaff ? 'Saving...' : 'Add Staff'}</span>
                </button>
              </div>
            )}

            {liveRows.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {liveRows.map((row) => {
                  const st = row.staff || {};
                  return (
                    <div
                      key={row.staff_id}
                      className="p-3 rounded-xl border border-indigo-200/80 bg-indigo-50/40 flex items-center justify-between gap-2.5"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-indigo-100 text-indigo-700 font-bold text-xs flex items-center justify-center shrink-0">
                          {String(st.name || 'ST').slice(0, 2).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 truncate">{st.name || `Staff #${row.staff_id}`}</p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {[st.designation || st.department, st.staff_code].filter(Boolean).join(' • ') || 'Therapist / Staff'}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <div className="text-right">
                          <p className="text-sm font-black font-mono text-emerald-700">
                            {formatCurrency(row.live_amount)}
                          </p>
                          <p className="text-[10px] font-semibold text-slate-500">
                            {row.live_share_pct}% share
                          </p>
                        </div>
                        {hideTopStatusButton && !isStaff && !isStatusLocked && (
                          <button
                            type="button"
                            onClick={() => handleRemoveExecStaff(row.staff_id)}
                            disabled={isSavingExecStaff}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer disabled:opacity-40"
                            title="Remove Staff"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-slate-500 italic bg-slate-50 px-3.5 py-2.5 rounded-xl border border-slate-200/70">
                No staff selected yet. Select staff above to assign and divide service execution commission.
              </p>
            )}
          </div>
        );
      })()}

      {/* Clinical Treatment & Consumables Allocated */}
      <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs space-y-4">
        <div className="flex items-center justify-between pb-2 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <Stethoscope className="w-4 h-4 text-emerald-600" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
              Clinical Treatment Details
            </h3>
          </div>
          <span
            className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${session.status === 'completed'
              ? 'bg-teal-50 text-teal-700 border border-teal-200'
              : session.status === 'in_progress'
                ? 'bg-blue-50 text-blue-700 border border-blue-200'
                : session.status === 'cancelled'
                  ? 'bg-rose-50 text-rose-700 border border-rose-200'
                  : 'bg-amber-50 text-amber-700 border border-amber-200'
              }`}
          >
            Execution Status: {session.status === 'completed' ? 'Closed' : session.status}
          </span>
        </div>

        {session.treatment_details && (
          <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 text-xs text-slate-800 leading-relaxed font-medium">
            <span className="text-[10px] uppercase font-bold text-slate-400 block mb-1">Treatment Description:</span>
            {session.treatment_details}
          </div>
        )}

        {!isCounselling && (() => {
          const {
            totalSlots: totalQty,
            usedSlots: usedQty,
            balanceSlots: balanceQty,
            slotsPerUnit,
            totalSlotsPool,
            usedSlotsPool,
            balanceSlotsPool,
          } = getSessionSlotContext(session, appointmentData);

          const isMultiSlot = slotsPerUnit > 1;
          const displaySlotsUsed = isStatusLocked
            ? Math.max(1, Number(session.slots_used || 1))
            : isMultiSlot
              ? Math.min(Math.max(1, balanceSlotsPool), Math.max(1, parseInt(slotsUsed || '1', 10) || 1))
              : Math.min(Math.max(1, balanceQty), Math.max(1, parseInt(quantityUsed || '1', 10) || 1));

          const displayQtyUsed = isStatusLocked
            ? Number(session.quantity_used ?? (isMultiSlot ? 0 : 1))
            : isMultiSlot
              ? Math.floor((usedSlotsPool + displaySlotsUsed) / slotsPerUnit) - Math.floor(usedSlotsPool / slotsPerUnit)
              : displaySlotsUsed;

          return (
            <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Service Quantity */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Service Quantity</span>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Total Qty: <strong className="text-slate-800">{totalQty}</strong> &bull; Completed: <strong className="text-slate-800">{usedQty}</strong> &bull; Balance: <strong className="text-indigo-700">{balanceQty}</strong>
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <label className="text-xs font-semibold text-slate-600">
                    {isMultiSlot ? 'Qty (Auto)' : 'Qty Used'}
                  </label>
                  {hideTopStatusButton && !isStatusLocked && !isMultiSlot ? (
                    <input
                      type="number"
                      min={1}
                      max={Math.max(1, balanceQty)}
                      value={quantityUsed}
                      onChange={(e) => {
                        const raw = e.target.value;
                        if (raw === '') {
                          setQuantityUsed('');
                          return;
                        }
                        const val = parseInt(raw, 10);
                        if (isNaN(val)) return;
                        const clamped = Math.min(Math.max(1, balanceQty), Math.max(1, val));
                        setQuantityUsed(String(clamped));
                        setCommissionQty(String(clamped));
                        scheduleQtySync(clamped);
                      }}
                      onBlur={() => {
                        if (!quantityUsed || parseInt(quantityUsed, 10) < 1) {
                          setQuantityUsed('1');
                        }
                      }}
                      className="w-20 px-2.5 py-1.5 text-center text-xs font-bold font-mono bg-white border border-slate-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20"
                    />
                  ) : (
                    <span className="px-3 py-1.5 text-xs font-bold font-mono bg-white border border-slate-200 rounded-lg text-slate-800">
                      {displayQtyUsed}
                    </span>
                  )}
                </div>
              </div>

              {/* Service Slots */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 md:border-l md:border-slate-200 md:pl-4">
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Service Slots</span>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {isMultiSlot ? (
                      <>Total Pool: <strong className="text-slate-800">{totalSlotsPool}</strong> &bull; Used: <strong className="text-slate-800">{usedSlotsPool}</strong> &bull; Bal: <strong className="text-indigo-700">{balanceSlotsPool}</strong></>
                    ) : (
                      <>Slots per Service: <strong className="text-slate-800">1</strong></>
                    )}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <label className="text-xs font-semibold text-slate-600">Slots Used</label>
                  {hideTopStatusButton && !isStatusLocked && isMultiSlot ? (
                    <input
                      type="number"
                      min={1}
                      max={Math.max(1, balanceSlotsPool)}
                      value={slotsUsed}
                      onChange={(e) => {
                        const raw = e.target.value;
                        if (raw === '') {
                          setSlotsUsed('');
                          return;
                        }
                        const val = parseInt(raw, 10);
                        if (isNaN(val)) return;
                        const clamped = Math.min(Math.max(1, balanceSlotsPool), Math.max(1, val));
                        setSlotsUsed(String(clamped));
                        setCommissionQty(String(clamped));
                        scheduleQtySync(clamped);
                      }}
                      onBlur={() => {
                        if (!slotsUsed || parseInt(slotsUsed, 10) < 1) {
                          setSlotsUsed('1');
                        }
                      }}
                      className="w-20 px-2.5 py-1.5 text-center text-xs font-bold font-mono bg-white border border-slate-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20"
                    />
                  ) : (
                    <span className="px-3 py-1.5 text-xs font-bold font-mono bg-slate-100 border border-slate-200 rounded-lg text-slate-800">
                      {displaySlotsUsed}
                    </span>
                  )}
                </div>
              </div>
            </div>
          );
        })()}

        {session.selected_products && session.selected_products.length > 0 && (
          <div className="space-y-2">
            <span className="text-[10px] uppercase font-bold text-slate-400 block">
              Inventory Supplies &amp; Consumables Allocated for this Session:
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
              {session.selected_products.map((prod) => (
                <div
                  key={prod.id}
                  className="flex items-center gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                >
                  <div className="w-8 h-8 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-500 shrink-0">
                    <Package className="w-4 h-4 text-emerald-600" />
                  </div>
                  <div className="overflow-hidden">
                    <p className="font-bold text-slate-900 truncate">{prod.product_name}</p>
                    <p className="text-[10px] text-slate-500 font-mono">
                      Unit: {prod.business_unit || 'Standard Unit'}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Paid Counselling Fee Allocation (Package Service Fee Allocation lives on Collect Payment) */}
      {hideTopStatusButton &&
        isCounselling &&
        Number(session.consultation_fee ?? master.appointment_fees ?? 0) > 0 &&
        appointmentData &&
        Array.isArray(appointmentData.sessions) &&
        appointmentData.sessions.length > 0 && (
        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                <Wallet className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  Counselling Fee Allocation
                </h3>
                <p className="text-[11px] text-slate-500">
                  Counselling fee and staff commission allocation.
                </p>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50/80 text-slate-500 border-b border-slate-200/80 uppercase font-semibold text-[10px] tracking-wider">
                  <th className="py-2.5 px-3">Counselling #</th>
                  <th className="py-2.5 px-3">Counselling / Topic</th>
                  <th className="py-2.5 px-3 text-right">Fee (₹)</th>
                  {!isStaff && <th className="py-2.5 px-3 text-center">Commission</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {appointmentData.sessions
                  .filter((s) => Number(s.id) === Number(session.id))
                  .map((s) => {
                    const fee = Number(s.consultation_fee ?? master.appointment_fees ?? 0);
                    const rowPartners = (Array.isArray(appointmentData?.sales_partners) ? appointmentData.sales_partners : []).filter(
                      (sp) => Number(sp.session_id) === Number(s.id) && sp.partner_type !== 'none' && !sp.no_commission
                    );
                    const isNoComm = rowPartners.length === 0 && Boolean(noCommissionSessions[s.id]);
                    return (
                      <tr key={s.id} className="hover:bg-slate-50/60">
                        <td className="py-2.5 px-3 font-mono font-bold text-slate-700">
                          Counselling #{s.session_number}
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-slate-900">
                          {s.treatment_details || s.service?.name || 'Counselling Consultation'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900">
                          ₹{fee.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </td>
                        {!isStaff && (
                          <td className="py-2.5 px-3 text-center">
                            <button
                              type="button"
                              onClick={() => {
                                setCommissionModalSession(s);
                                setCommissionMode(isNoComm ? 'none' : 'give');
                                setSelectedCommStaffId('');
                                setCommissionPct('');
                                setCommissionError('');
                              }}
                              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${rowPartners.length > 0
                                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                                : isNoComm
                                  ? 'bg-slate-900 text-white hover:bg-slate-800'
                                  : 'bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200'
                                }`}
                            >
                              <span>
                                {rowPartners.length > 0
                                  ? `Commission (${rowPartners.length})`
                                  : isNoComm
                                    ? 'No Commission'
                                    : 'Add Commission'}
                              </span>
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
          {!isStaff && !appointmentData.sessions
            .filter((s) => Number(s.id) === Number(session.id))
            .every((s) => {
              const rp = (Array.isArray(appointmentData?.sales_partners) ? appointmentData.sales_partners : []).filter(
                (sp) => Number(sp.session_id) === Number(s.id) && sp.partner_type !== 'none' && !sp.no_commission
              );
              return rp.length > 0 || Boolean(noCommissionSessions[s.id]);
            }) && (
              <div className="p-3 rounded-xl bg-rose-50/70 border border-rose-200/80 text-rose-700 text-xs font-medium">
                Please click &ldquo;Add Commission&rdquo; for this counselling to select Give Staff&apos;s Commission or No Staff&apos;s Commission.
              </div>
            )}
        </div>
      )}

      {/* ======================================================== */}
      {/* IMAGES SECTION: VIEW & ZOOM ONLY (VIEW-ONLY FOR STAFF)   */}
      {/* ======================================================== */}
      {false && !isCounselling && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Session Clinical Image (appointment_sessions.image) */}
          {/* Service Clinical Photo Card (Hidden)
        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs space-y-3 flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <ImageIcon className="w-4 h-4 text-emerald-600" />
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                    Service Clinical Photo
                  </h4>
                </div>
              </div>
              {sessionImage ? (
                <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                  Attached
                </span>
              ) : (
                <span className="text-[10px] font-semibold text-slate-400 italic">
                </span>
              )}
            </div>

            {sessionImage ? (
              <div className="space-y-3">
                <div className="relative group rounded-2xl overflow-hidden border border-slate-200 bg-slate-900 shadow-xs flex items-center justify-center">
                  <img
                    src={sessionImage}
                    alt="Session Clinical Photo"
                    className="w-full h-64 object-contain group-hover:scale-105 transition-transform duration-300"
                  />
                  <button
                    type="button"
                    onClick={() => setLightboxImage(sessionImage)}
                    className="absolute inset-0 bg-slate-950/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white gap-2 font-semibold text-xs cursor-pointer"
                  >
                    <ZoomIn className="w-5 h-5" />
                    <span>Click to View Full Size</span>
                  </button>
                </div>

                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => setLightboxImage(sessionImage)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-xl transition-colors cursor-pointer"
                  >
                    <ZoomIn className="w-4 h-4" />
                    <span>View / Zoom Photo</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="py-12 px-4 bg-slate-50 rounded-2xl border border-dashed border-slate-300 text-center text-slate-400 space-y-1.5">
                <ImageIcon className="w-8 h-8 mx-auto text-slate-300" />
                <p className="text-xs font-semibold text-slate-700">No clinical photo attached</p>
                <p className="text-[11px] text-slate-400 max-w-xs mx-auto">
                  Clinical photo will be visible here once uploaded in session management.
                </p>
              </div>
            )}
          </div>
        </div>
        */}

          {/* Package Image (master_appointments.image) */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs space-y-3 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <ImageIcon className="w-4 h-4 text-purple-600" />
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                      Package Photo / Prescription
                    </h4>
                  </div>
                </div>
                {masterImage ? (
                  <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200">
                    Attached
                  </span>
                ) : (
                  <span className="text-[10px] font-semibold text-slate-400 italic">
                  </span>
                )}
              </div>

              {masterImage ? (
                <div className="space-y-3">
                  <div className="relative group rounded-2xl overflow-hidden border border-slate-200 bg-slate-900 shadow-xs flex items-center justify-center">
                    <img
                      src={masterImage}
                      alt="Package Photo"
                      className="w-full h-64 object-contain group-hover:scale-105 transition-transform duration-300"
                    />
                    <button
                      type="button"
                      onClick={() => setLightboxImage(masterImage)}
                      className="absolute inset-0 bg-slate-950/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white gap-2 font-semibold text-xs cursor-pointer"
                    >
                      <ZoomIn className="w-5 h-5" />
                      <span>Click to View Full Size</span>
                    </button>
                  </div>

                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => setLightboxImage(masterImage)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-purple-700 bg-purple-50 hover:bg-purple-100 border border-purple-200 rounded-xl transition-colors cursor-pointer"
                    >
                      <ZoomIn className="w-4 h-4" />
                      <span>View / Zoom Master Prescription</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="py-12 px-4 bg-slate-50 rounded-2xl border border-dashed border-slate-300 text-center text-slate-400 space-y-1.5">
                  <ImageIcon className="w-8 h-8 mx-auto text-slate-300" />
                  <p className="text-xs font-semibold text-slate-700">No master photo or prescription attached</p>
                  <p className="text-[11px] text-slate-400 max-w-xs mx-auto">
                    Initial consultation prescription or clinical referral scan from the master appointment record.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* PATIENT RATING (5-STAR) & DIGITAL SIGNATURE SECTION      */}
      {/* ======================================================== */}
      {(() => {
        const savedSigUrl = getImageUrl(session.digital_signature_url || session.digital_signature);
        const displayRating = isStatusLocked ? Number(session.patient_rating || 0) : Number(patientRating || 0);
        const showSavedSignaturePreview = Boolean(savedSigUrl) && (!resignMode || isStatusLocked) && !digitalSignature;
        const isRatedReady = Number(patientRating || 0) >= 1;
        const isSignedReady = Boolean(digitalSignature) || (Boolean(session.digital_signature) && !resignMode);
        const isBothReady = isRatedReady && isSignedReady;
        const activeDisplayStar = hoverRating || patientRating;

        return (
          <div
            ref={feedbackSectionRef}
            className={`bg-white rounded-3xl p-5 sm:p-6 border shadow-xs space-y-5 transition-all ${
              feedbackErrorHighlight
                ? 'border-rose-400 ring-2 ring-rose-500/20'
                : 'border-slate-200/80'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 shadow-sm shadow-amber-500/25 flex items-center justify-center text-white shrink-0">
                  <Star className="w-4 h-4 fill-white text-white" />
                </div>
                <div>
                  <h3 className="text-xs sm:text-sm font-bold uppercase tracking-wider text-slate-900">
                    Patient Service Rating &amp; Digital Signature
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {isStatusLocked
                      ? 'Recorded patient service feedback and authorized digital signature.'
                      : 'Ask the patient for their service rating (1-5 stars) and digitally sign before updating status.'}
                  </p>
                </div>
              </div>

              {!isStatusLocked && (
                <span
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider border ${
                    isBothReady
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-amber-50 text-amber-800 border-amber-200'
                  }`}
                >
                  {isBothReady ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Ready to Update Status (2/2)</span>
                    </>
                  ) : (
                    <span>
                      {(isRatedReady ? 1 : 0) + (isSignedReady ? 1 : 0)}/2 Required Before Update Status
                    </span>
                  )}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
              {/* 5-Star Rating Column */}
              <div className="lg:col-span-5 h-full flex flex-col justify-between p-4 rounded-2xl bg-gradient-to-br from-amber-50/60 via-white to-orange-50/40 border border-amber-200/70 space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-lg bg-amber-100 text-amber-700 border border-amber-200 flex items-center justify-center shrink-0">
                      <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-600" />
                    </div>
                    <div>
                      <span className="text-xs font-bold text-slate-900 block">
                        Patient Service Rating {!isStatusLocked && <span className="text-rose-500">*</span>}
                      </span>
                      <span className="text-[10px] text-slate-500">
                        Ask patient to rate this service
                      </span>
                    </div>
                  </div>
                  {displayRating > 0 && (
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300 shrink-0">
                      {displayRating}/5 {RATING_LABELS[displayRating] ? `• ${RATING_LABELS[displayRating]}` : ''}
                    </span>
                  )}
                </div>

                {isStatusLocked ? (
                  displayRating > 0 ? (
                    <div className="flex-1 flex items-center justify-center py-4 bg-white rounded-xl border border-amber-100 shadow-2xs">
                      <div className="flex items-center gap-2">
                        {[1, 2, 3, 4, 5].map((star) => (
                          <Star
                            key={star}
                            className={`w-8 h-8 ${
                              star <= displayRating
                                ? 'text-amber-400 fill-amber-400 drop-shadow-2xs'
                                : 'text-slate-200 fill-slate-100'
                            }`}
                          />
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="flex-1 flex items-center justify-center p-4 bg-white rounded-xl border border-slate-200 text-xs text-slate-400 italic">
                      No patient rating recorded.
                    </div>
                  )
                ) : (
                  <div className="flex-1 flex flex-col justify-between gap-3">
                    <div className="flex items-center justify-between gap-1.5 px-3 py-4 rounded-xl bg-white border border-amber-200/80 shadow-inner">
                      {[1, 2, 3, 4, 5].map((star) => {
                        const active = star <= activeDisplayStar;
                        return (
                          <button
                            key={star}
                            type="button"
                            onClick={() => {
                              setPatientRating(star);
                              setFeedbackErrorHighlight(false);
                            }}
                            onMouseEnter={() => setHoverRating(star)}
                            onMouseLeave={() => setHoverRating(0)}
                            title={`${star} Star${star > 1 ? 's' : ''} - ${RATING_LABELS[star]}`}
                            className={`flex-1 py-2 rounded-xl flex flex-col items-center justify-center gap-1 transition-all cursor-pointer focus:outline-hidden ${
                              active
                                ? 'bg-amber-50/90 scale-105'
                                : 'hover:bg-slate-50'
                            }`}
                          >
                            <Star
                              className={`w-8 h-8 sm:w-9 sm:h-9 transition-all ${
                                active
                                  ? 'text-amber-400 fill-amber-400 drop-shadow-xs'
                                  : 'text-slate-300 hover:text-amber-300'
                              }`}
                            />
                            <span
                              className={`text-[10px] font-bold ${
                                active ? 'text-amber-700' : 'text-slate-400'
                              }`}
                            >
                              {star}★
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center justify-between text-[11px] px-1">
                      <span className="text-slate-500">
                        {activeDisplayStar > 0 ? (
                          <strong className="text-amber-700">
                            Selected: {activeDisplayStar} Star{activeDisplayStar > 1 ? 's' : ''} ({RATING_LABELS[activeDisplayStar]})
                          </strong>
                        ) : (
                          'Tap a star (1 to 5) based on patient feedback'
                        )}
                      </span>
                      {isRatedReady && (
                        <span className="inline-flex items-center gap-1 font-bold text-emerald-700">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Saved
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Digital Signature Column */}
              <div className="lg:col-span-7 h-full">
                {showSavedSignaturePreview ? (
                  <div className="h-full flex flex-col justify-between p-4 rounded-2xl bg-gradient-to-br from-slate-50 via-white to-indigo-50/40 border border-slate-200/90 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <div className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-200 flex items-center justify-center">
                          <PenTool className="w-3.5 h-3.5" />
                        </div>
                        <span className="text-xs font-bold text-slate-900">Authorized Digital Signature</span>
                      </div>
                      {!isStatusLocked && (
                        <button
                          type="button"
                          onClick={() => setResignMode(true)}
                          className="px-2.5 py-1 rounded-xl text-[11px] font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 cursor-pointer"
                        >
                          Re-sign
                        </button>
                      )}
                    </div>
                    <div className="flex-1 p-4 rounded-xl border border-slate-200 bg-white shadow-inner flex flex-col items-center justify-center">
                      <img
                        src={savedSigUrl}
                        alt="Digital Signature"
                        className="max-h-32 object-contain"
                      />
                      {(session.signed_by_name || session.signed_at) && (
                        <p className="text-[10px] text-slate-500 font-mono mt-2 pt-2 border-t border-slate-100 w-full text-center">
                          Signed{session.signed_by_name ? ` by ${session.signed_by_name}` : ''}
                          {session.signed_at ? ` on ${new Date(session.signed_at).toLocaleString('en-IN')}` : ''}
                        </p>
                      )}
                    </div>
                  </div>
                ) : isStatusLocked ? (
                  <div className="h-full flex items-center justify-center p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-400 italic">
                    No digital signature recorded for this session.
                  </div>
                ) : (
                  <SignaturePad
                    value={digitalSignature}
                    onChange={(dataUrl) => {
                      setDigitalSignature(dataUrl);
                      if (dataUrl) setFeedbackErrorHighlight(false);
                    }}
                  />
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* ======================================================== */}
      {/* BOTTOM ACTION BAR: EASY ACCESS TO UPDATE STATUS / CLOSE  */}
      {/* ======================================================== */}
      <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/80 shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center">
            {isStatusLocked ? <Lock className="w-5 h-5 text-slate-500" /> : <Activity className="w-5 h-5" />}
          </div>
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900">
              {isCounselling ? 'Counselling Action Center' : 'Service Action Center'}
            </h4>
            <p className="text-xs text-slate-500">
              Current Status:{' '}
              <strong className="text-slate-800 capitalize">
                {session.status === 'completed' ? 'Closed / Completed' : session.status}
              </strong>
              {isStatusLocked && (
                <span className="text-slate-400 ml-1.5 font-medium">
                  (Finalized • Cannot be modified)
                </span>
              )}
            </p>
          </div>
        </div>

        {isStatusLocked ? (
          <div className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-xl bg-slate-100 text-slate-500 border border-slate-200 shadow-xs cursor-not-allowed">
            <Lock className="w-4 h-4 text-slate-400" />
            <span>Status Locked ({session.status === 'completed' ? 'Completed' : 'Cancelled'})</span>
          </div>
        ) : hideTopStatusButton ? (
          <button
            type="button"
            onClick={handleOpenStatusModal}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-bold text-white bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 rounded-xl transition-all shadow-sm cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>Update Status</span>
          </button>
        ) : null}
      </div>

      {/* ======================================================== */}
      {/* POPUP MODAL: UPDATE SESSION STATUS                       */}
      {/* ======================================================== */}
      {isStatusModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/70 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-xl overflow-hidden border border-slate-200 max-h-[92vh] flex flex-col">
            {/* Modal Header */}
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center border border-emerald-500/30">
                  <CheckCircle2 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-sm tracking-wide">
                    {isCounselling ? 'Update Counselling Status' : 'Update Service Status'}
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    {isCounselling ? `Counselling #${session.session_number}` : `Service #${session.session_number}`} • {master.appointment_number} • {customer.name || 'Patient'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsStatusModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Form */}
            <form onSubmit={handleSaveStatusAndPayment} className="p-6 overflow-y-auto space-y-5 text-xs">
              <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold">
                <span className="inline-flex items-center gap-1.5">
                  <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
                  Patient Rating: {patientRating} / 5 ({RATING_LABELS[patientRating] || ''})
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  Digital Signature Verified
                </span>
              </div>

              {/* 1. Status Selection */}
              <div className="space-y-2">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-700 block">
                  Select Service Status *
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  {/* Pending */}
                  <button
                    type="button"
                    onClick={() => setModalStatus('pending')}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex items-center gap-2.5 ${modalStatus === 'pending'
                      ? 'bg-amber-50 border-amber-300 ring-2 ring-amber-500/20 font-bold text-amber-900'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                  >
                    <AlertCircle className={`w-4 h-4 ${modalStatus === 'pending' ? 'text-amber-600' : 'text-slate-400'}`} />
                    <span>Pending</span>
                  </button>

                  {/* In Progress */}
                  <button
                    type="button"
                    onClick={() => setModalStatus('in_progress')}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex items-center gap-2.5 ${modalStatus === 'in_progress'
                      ? 'bg-blue-50 border-blue-300 ring-2 ring-blue-500/20 font-bold text-blue-900'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                  >
                    <PlayCircle className={`w-4 h-4 ${modalStatus === 'in_progress' ? 'text-blue-600' : 'text-slate-400'}`} />
                    <span>In Progress</span>
                  </button>

                  {/* Completed (Close Session) */}
                  <button
                    type="button"
                    onClick={() => setModalStatus('completed')}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex items-center gap-2.5 ${modalStatus === 'completed'
                      ? 'bg-teal-50 border-teal-300 ring-2 ring-teal-500/20 font-bold text-teal-900'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                  >
                    <CheckCircle className={`w-4 h-4 ${modalStatus === 'completed' ? 'text-teal-600' : 'text-slate-400'}`} />
                    <span>Close (Completed)</span>
                  </button>

                  {/* Cancelled */}
                  <button
                    type="button"
                    onClick={() => setModalStatus('cancelled')}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex items-center gap-2.5 ${modalStatus === 'cancelled'
                      ? 'bg-rose-50 border-rose-300 ring-2 ring-rose-500/20 font-bold text-rose-900'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                  >
                    <XCircle className={`w-4 h-4 ${modalStatus === 'cancelled' ? 'text-rose-600' : 'text-slate-400'}`} />
                    <span>Cancelled</span>
                  </button>
                </div>

                {(modalStatus === 'completed' || modalStatus === 'cancelled') && (
                  <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-[11px] flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>
                      Note: Once saved as <strong>{modalStatus === 'completed' ? 'Completed' : 'Cancelled'}</strong>, this session will be finalized and its status cannot be modified again.
                    </span>
                  </div>
                )}
              </div>

              {/* Quantity & Slots Used when Closing (Completed) */}
              {modalStatus === 'completed' && (() => {
                const {
                  balanceSlots: balanceQty,
                  slotsPerUnit,
                  usedSlotsPool,
                  balanceSlotsPool,
                } = getSessionSlotContext(session, appointmentData);
                const isMultiSlot = slotsPerUnit > 1;
                const currentSlotsUsed = isMultiSlot
                  ? Math.min(Math.max(1, balanceSlotsPool), Math.max(1, parseInt(slotsUsed || '1', 10) || 1))
                  : Math.min(Math.max(1, balanceQty), Math.max(1, parseInt(quantityUsed || '1', 10) || 1));
                const autoQtyUsed = isMultiSlot
                  ? Math.floor((usedSlotsPool + currentSlotsUsed) / slotsPerUnit) - Math.floor(usedSlotsPool / slotsPerUnit)
                  : currentSlotsUsed;

                return (
                  <div className="grid grid-cols-2 gap-3 p-3 rounded-xl bg-teal-50/50 border border-teal-200/80">
                    {isMultiSlot ? (
                      <>
                        <div>
                          <label className="text-[11px] font-bold uppercase tracking-wider text-teal-800 block mb-1">
                            Slots Used (Bal: {balanceSlotsPool})
                          </label>
                          <input
                            type="number"
                            min="1"
                            max={Math.max(1, balanceSlotsPool)}
                            value={slotsUsed}
                            onChange={(e) => {
                              const val = parseInt(e.target.value, 10);
                              if (isNaN(val)) {
                                setSlotsUsed('1');
                                return;
                              }
                              setSlotsUsed(String(Math.min(Math.max(1, balanceSlotsPool), Math.max(1, val))));
                            }}
                            className="w-full px-3 py-2 text-xs font-mono font-bold bg-white border border-teal-300 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 text-slate-900"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-bold uppercase tracking-wider text-teal-800 block mb-1">
                            Qty Completed (Auto)
                          </label>
                          <input
                            type="number"
                            readOnly
                            value={autoQtyUsed}
                            className="w-full px-3 py-2 text-xs font-mono font-bold bg-slate-100 border border-slate-200 rounded-xl text-slate-700 cursor-not-allowed"
                          />
                        </div>
                      </>
                    ) : (
                      <>
                        <div>
                          <label className="text-[11px] font-bold uppercase tracking-wider text-teal-800 block mb-1">
                            Quantity Used (Bal: {balanceQty})
                          </label>
                          <input
                            type="number"
                            min="1"
                            max={Math.max(1, balanceQty)}
                            value={quantityUsed}
                            onChange={(e) => {
                              const val = parseInt(e.target.value, 10);
                              if (isNaN(val)) {
                                setQuantityUsed('1');
                                return;
                              }
                              setQuantityUsed(String(Math.min(Math.max(1, balanceQty), Math.max(1, val))));
                            }}
                            className="w-full px-3 py-2 text-xs font-mono font-bold bg-white border border-teal-300 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 text-slate-900"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-bold uppercase tracking-wider text-teal-800 block mb-1">
                            Slots Used (Auto)
                          </label>
                          <input
                            type="number"
                            readOnly
                            value={currentSlotsUsed}
                            className="w-full px-3 py-2 text-xs font-mono font-bold bg-slate-100 border border-slate-200 rounded-xl text-slate-700 cursor-not-allowed"
                          />
                        </div>
                      </>
                    )}
                  </div>
                );
              })()}

              {/* 2. Receipt Remark (Optional) */}
              <div className="space-y-2">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-700 block">
                  Receipt Remark (Optional)
                </label>
                <input
                  type="text"
                  value={paymentNotes}
                  onChange={(e) => setPaymentNotes(e.target.value)}
                  placeholder="e.g. Session 1 Receipt Remark"
                  className="w-full px-3.5 py-2.5 text-xs bg-white border border-slate-300 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 text-slate-700 placeholder:text-slate-400 font-medium"
                />
              </div>

              {/* Modal Footer Buttons */}
              <div className="pt-2 flex items-center justify-end gap-2.5 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsStatusModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isUpdatingStatus}
                  className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl transition-colors shadow-sm disabled:opacity-50 cursor-pointer"
                >
                  {isUpdatingStatus ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {isUpdatingStatus ? 'Saving...' : 'Save Status Update'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Lightbox Modal for Full Image Zoom */}
      {lightboxImage && (
        <div
          onClick={() => setLightboxImage(null)}
          className="fixed inset-0 z-60 bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-4 cursor-pointer"
        >
          <div className="relative max-w-4xl max-h-[90vh] overflow-hidden rounded-2xl">
            <button
              onClick={() => setLightboxImage(null)}
              className="absolute top-3 right-3 p-2 rounded-full bg-slate-900/80 text-white hover:bg-slate-900 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <img
              src={lightboxImage}
              alt="Zoomed Record"
              className="w-full h-auto max-h-[85vh] object-contain rounded-xl"
            />
          </div>
        </div>
      )}

      {/* Paid Counselling Commission Modal */}
      {commissionModalSession && (() => {
        const sessId = commissionModalSession.id;
        const allPartners = Array.isArray(appointmentData?.sales_partners) ? appointmentData.sales_partners : [];
        const sessPartners = allPartners
          .map((sp, idx) => ({ ...sp, _idx: idx }))
          .filter((sp) => Number(sp.session_id) === Number(sessId) && sp.partner_type !== 'none' && !sp.no_commission);

        return (
          <div className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden border border-slate-200">
              <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wide">
                  Staff&apos;s Commission &mdash; Counselling #{commissionModalSession.session_number}
                </h3>
                <button
                  type="button"
                  onClick={() => setCommissionModalSession(null)}
                  className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-4">
                {commissionError && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                    {commissionError}
                  </div>
                )}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCommissionMode('give')}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${commissionMode === 'give'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                  >
                    Give Staff&apos;s Commission
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCommissionMode('none');
                      setNoCommissionSessions((prev) => ({ ...prev, [sessId]: true }));
                    }}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${commissionMode === 'none'
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                  >
                    No Staff&apos;s Commission
                  </button>
                </div>

                {commissionMode === 'give' && (
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end p-3.5 bg-slate-50 rounded-xl border border-slate-200">
                    <div className="sm:col-span-6">
                      <label className="text-[10px] font-semibold text-slate-600 block mb-1">Select Staff</label>
                      <select
                        value={selectedCommStaffId}
                        onChange={(e) => setSelectedCommStaffId(e.target.value)}
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl text-slate-800"
                      >
                        <option value="">Select Staff...</option>
                        {staffOptions
                          .filter(
                            (st) =>
                              !sessPartners.some(
                                (sp) => Number(sp.partner_id || sp.staff_id || 0) === Number(st.id)
                              )
                          )
                          .map((st) => (
                            <option key={st.id} value={st.id}>
                              {st.name} {st.staff_code ? `(${st.staff_code})` : ''}
                            </option>
                          ))}
                      </select>
                    </div>
                    <div className="sm:col-span-4">
                      <label className="text-[10px] font-semibold text-slate-600 block mb-1">Service Commission (%)</label>
                      <input
                        type="number"
                        min="1"
                        max="100"
                        value={commissionPct}
                        onChange={(e) => setCommissionPct(e.target.value)}
                        placeholder="0"
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl font-mono font-bold"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <button
                        type="button"
                        disabled={isSavingCommission || !selectedCommStaffId}
                        onClick={async () => {
                          const pct = parseFloat(commissionPct) || 0;
                          if (pct < 1 || pct > 100) {
                            setCommissionError('Commission percentage must be between 1 and 100.');
                            return;
                          }
                          setCommissionError('');
                          const st = staffOptions.find((x) => String(x.id) === String(selectedCommStaffId));
                          if (!st) return;
                          setIsSavingCommission(true);
                          try {
                            await adminMasterAppointmentService.addSalesPartner(appointmentData.id, {
                              session_id: sessId,
                              partner_type: 'staff',
                              partner_id: st.id,
                              name: st.name,
                              code: st.staff_code || null,
                              service_percentage: pct,
                              product_percentage: 0,
                            });
                            setNoCommissionSessions((prev) => ({ ...prev, [sessId]: false }));
                            toast.success('Staff commission added.');
                            setSelectedCommStaffId('');
                            setCommissionPct('');
                            await fetchDetails();
                          } catch (err) {
                            const msg = err.response?.data?.message || 'Failed to add commission.';
                            setCommissionError(msg);
                            toast.error(msg);
                          } finally {
                            setIsSavingCommission(false);
                          }
                        }}
                        className="w-full px-3 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl disabled:opacity-50 cursor-pointer"
                      >
                        + Add
                      </button>
                    </div>
                  </div>
                )}

                {sessPartners.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-bold text-slate-600">
                      Added Staff ({sessPartners.length})
                    </div>
                    {sessPartners.map((sp) => (
                      <div
                        key={sp._idx}
                        className="flex items-center justify-between px-3 py-2 bg-slate-50 rounded-xl border border-slate-200 text-xs"
                      >
                        <span className="font-semibold text-slate-800">
                          {sp.name} ({sp.service_percentage}%)
                        </span>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await adminMasterAppointmentService.removeSalesPartner(appointmentData.id, sp._idx);
                              toast.success('Removed.');
                              await fetchDetails();
                            } catch (err) {
                              toast.error(err.response?.data?.message || 'Failed to remove.');
                            }
                          }}
                          className="text-rose-600 hover:text-rose-700 font-bold text-[11px] cursor-pointer"
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="px-5 py-3 border-t border-slate-100 flex justify-end bg-slate-50">
                <button
                  type="button"
                  onClick={() => setCommissionModalSession(null)}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-900 text-white hover:bg-slate-800 cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Package / Appointment Invoice Modal */}
      <AppointmentReceiptModal
        isOpen={receiptModal.isOpen}
        onClose={() => setReceiptModal({ isOpen: false, appointment: null })}
        appointment={receiptModal.appointment}
        type="master"
      />
    </div>
  );
}
