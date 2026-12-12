import React, { useState, useEffect, useCallback } from 'react';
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
} from 'lucide-react';
import { useAdminAuth } from '../../../features/auth/AdminAuthContext';
import staffAppointmentService from '../../../services/staffAppointmentService';
import adminMasterAppointmentService from '../../../services/adminMasterAppointmentService';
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

  // If logged-in user is not staff, redirect to admin appointments
  if (user && !isStaff && !hideTopStatusButton) {
    return <Navigate to="/admin/appointments" replace />;
  }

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

  // Staff Commission Modal states (Admin View)
  const [commissionModalSession, setCommissionModalSession] = useState(null);
  const [staffOptions, setStaffOptions] = useState([]);
  const [commissionMode, setCommissionMode] = useState('give'); // 'give' | 'none'
  const [selectedCommStaffId, setSelectedCommStaffId] = useState('');
  const [commissionPct, setCommissionPct] = useState('');
  const [isSavingCommission, setIsSavingCommission] = useState(false);
  const [commissionError, setCommissionError] = useState('');
  const [noCommissionSessions, setNoCommissionSessions] = useState({});
  const [slotNumber, setSlotNumber] = useState('');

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
      .catch(() => { });
  }, [hideTopStatusButton]);

  // Status & Payment Modal state
  const [isStatusModalOpen, setIsStatusModalOpen] = useState(false);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);

  // Form State inside Modal
  const [modalStatus, setModalStatus] = useState('completed');
  const [paymentNotes, setPaymentNotes] = useState('');

  const fetchDetails = useCallback(async () => {
    setIsLoading(true);
    setSlotNumber('');
    try {
      const res = await staffAppointmentService.getAppointmentDetails(id);
      if (res) {
        setSessionData(res.session || null);
        setAppointmentData(res.appointment || res.session?.master_appointment || null);

        // Pre-fill modal states
        if (res.session?.status) {
          setModalStatus(res.session.status === 'completed' ? 'completed' : res.session.status);
        }
        if (res.session?.payment_notes) {
          setPaymentNotes(res.session.payment_notes);
        }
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
    const counsellingFee = Number(session?.consultation_fee ?? master?.appointment_fees ?? 0);
    const requiresCommissionChoice =
      hideTopStatusButton && !isStaff && (!isCounselling || counsellingFee > 0) && Boolean(session?.id);
    if (requiresCommissionChoice) {
      const hasPartners = (Array.isArray(appointmentData?.sales_partners) ? appointmentData.sales_partners : []).some(
        (sp) => Number(sp.session_id) === Number(session.id)
      );
      if (!hasPartners && !noCommissionSessions[session.id]) {
        toast.error(
          isCounselling
            ? 'Please click "Add Commission" for this counselling to select Give Staff\'s Commission or No Staff\'s Commission.'
            : 'Please click "Add Commission" for this service to select Give Staff\'s Commission or No Staff\'s Commission.'
        );
        return;
      }
    }
    const current = sessionData?.status || 'pending';
    if (current === 'completed' || current === 'cancelled') {
      toast.warning(`Session status is already ${current === 'completed' ? 'Completed' : 'Cancelled'} and cannot be modified.`);
      return;
    }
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

      if (paymentNotes && paymentNotes.trim()) {
        payload.payment_notes = paymentNotes.trim();
      }
      if (noCommissionSessions[sessionData.id]) {
        payload.no_commission = true;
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

      {/* Consumables Fillers Product Usage (Searchable - hidden for Counselling Consultation) */}
      {!isCounselling && (
        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs space-y-4">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <Package className="w-4 h-4 text-indigo-600" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                Use Consumables Fillers Product
              </h3>
            </div>
            <span className="text-[11px] text-slate-400">
              Auto-deducts from clinic inventory
            </span>
          </div>

          {hideTopStatusButton && session.status !== 'completed' && session.status !== 'cancelled' && (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              <div className="md:col-span-7 relative">
                <label className="text-[11px] font-semibold text-slate-600 block mb-1">
                  Select Product (Consumables Fillers)
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setIsProductDropdownOpen((prev) => !prev);
                    if (consumableProducts.length === 0) {
                      staffAppointmentService.getConsumableProducts().then((res) => {
                        if (res?.success && Array.isArray(res.data)) {
                          setConsumableProducts(res.data);
                        }
                      }).catch(() => { });
                    }
                  }}
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between text-left hover:border-indigo-400 cursor-pointer"
                >
                  <span className="truncate font-medium text-slate-800">
                    {(() => {
                      const sel = consumableProducts.find((p) => String(p.id) === String(selectedProductId));
                      return sel ? `${sel.product_name} (Stock: ${sel.quantity} ${sel.business_unit || ''})` : 'Search & select product...';
                    })()}
                  </span>
                  <span className="text-[10px] text-slate-400">▼</span>
                </button>

                {isProductDropdownOpen && (
                  <div className="absolute left-0 right-0 mt-1.5 bg-white border border-slate-200 rounded-xl shadow-xl z-30 overflow-hidden">
                    <div className="p-2 border-b border-slate-100 bg-slate-50">
                      <input
                        type="text"
                        value={productSearch}
                        onChange={(e) => setProductSearch(e.target.value)}
                        placeholder="Search product name..."
                        autoFocus
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20"
                      />
                    </div>
                    <div className="max-h-48 overflow-y-auto divide-y divide-slate-100">
                      {(() => {
                        const usedProductIds = new Set(
                          (Array.isArray(session.used_products) ? session.used_products : []).map((up) => Number(up.product_id))
                        );
                        const filteredProducts = consumableProducts.filter(
                          (p) =>
                            !usedProductIds.has(Number(p.id)) &&
                            (!productSearch.trim() || p.product_name.toLowerCase().includes(productSearch.toLowerCase()))
                        );
                        if (filteredProducts.length === 0) {
                          return (
                            <div className="p-3 text-center text-[11px] text-slate-400">
                              {consumableProducts.length > 0 && consumableProducts.every((p) => usedProductIds.has(Number(p.id)))
                                ? 'All available products have already been added.'
                                : 'No Consumables Fillers products found.'}
                            </div>
                          );
                        }
                        return filteredProducts.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => {
                              setSelectedProductId(String(p.id));
                              setIsProductDropdownOpen(false);
                              setProductSearch('');
                            }}
                            className="w-full px-3 py-2 text-left text-xs hover:bg-indigo-50 flex items-center justify-between gap-2 cursor-pointer"
                          >
                            <span className="font-medium text-slate-800 truncate">{p.product_name}</span>
                            <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded shrink-0">
                              Stock: {p.quantity} {p.business_unit || ''}
                            </span>
                          </button>
                        ));
                      })()}
                    </div>
                  </div>
                )}
              </div>

              <div className="md:col-span-2">
                <label className="text-[11px] font-semibold text-slate-600 block mb-1">Qty</label>
                <input
                  type="number"
                  min="1"
                  value={usedQty}
                  onChange={(e) => setUsedQty(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>

              <div className="md:col-span-3">
                <button
                  type="button"
                  disabled={!selectedProductId || isAddingProduct}
                  onClick={async () => {
                    if (!selectedProductId) return;
                    setIsAddingProduct(true);
                    try {
                      const res = await staffAppointmentService.addUsedProduct(id, {
                        product_id: Number(selectedProductId),
                        quantity: Math.max(1, parseInt(usedQty, 10) || 1),
                      });
                      if (res?.success) {
                        toast.success(res.message || 'Product deducted & recorded.');
                        setSessionData((prev) => (prev ? { ...prev, used_products: res.used_products } : prev));
                        setSelectedProductId('');
                        setUsedQty('1');
                        const prodRes = await staffAppointmentService.getConsumableProducts();
                        if (prodRes?.success && Array.isArray(prodRes.data)) {
                          setConsumableProducts(prodRes.data);
                        }
                      }
                    } catch (err) {
                      toast.error(err.response?.data?.message || 'Failed to add product.');
                    } finally {
                      setIsAddingProduct(false);
                    }
                  }}
                  className="w-full px-4 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isAddingProduct ? 'Saving...' : '+ Add Product'}
                </button>
              </div>
            </div>
          )}

          {!hideTopStatusButton && (!Array.isArray(session.used_products) || session.used_products.length === 0) && (
            <div className="p-3 rounded-xl border border-slate-200/80 bg-slate-50/50 text-xs text-slate-500">
              No consumable products recorded for this appointment yet.
            </div>
          )}

          {Array.isArray(session.used_products) && session.used_products.length > 0 && (
            <div className="pt-2 border-t border-slate-100 space-y-1.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Used Products ({session.used_products.length})
              </div>
              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200/80 bg-slate-50/50 overflow-hidden">
                {session.used_products.map((up, idx) => (
                  <div key={idx} className="px-3 py-2 flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800">{up.product_name}</span>
                    <div className="flex items-center gap-2.5">
                      <span className="text-[11px] font-bold text-indigo-700">
                        {up.quantity} {up.unit || 'Unit'}
                      </span>
                      {hideTopStatusButton && session.status !== 'completed' && session.status !== 'cancelled' && (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              const res = await staffAppointmentService.removeUsedProduct(id, idx);
                              if (res?.success) {
                                toast.success(res.message || 'Product removed & stock restored.');
                                setSessionData((prev) => (prev ? { ...prev, used_products: res.used_products } : prev));
                                const prodRes = await staffAppointmentService.getConsumableProducts();
                                if (prodRes?.success && Array.isArray(prodRes.data)) {
                                  setConsumableProducts(prodRes.data);
                                }
                              }
                            } catch (err) {
                              toast.error(err.response?.data?.message || 'Failed to remove product.');
                            }
                          }}
                          title="Remove & Restore Stock"
                          className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Clinical Treatment & Consumables Allocated */}
      <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs space-y-4">
        <div className="flex items-center justify-between pb-2 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <Stethoscope className="w-4 h-4 text-emerald-600" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
              Clinical Treatment Details &amp; Allocated Supplies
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
          const { totalSlots, usedSlots, balanceSlots, bookedSlot } = getSessionSlotContext(session, appointmentData);
          const activeSlotVal = isStatusLocked
            ? Number(session.slot_number || bookedSlot)
            : Math.min(totalSlots, Math.max(bookedSlot, Number(slotNumber || bookedSlot)));
          const slotsSelected = Math.max(1, activeSlotVal - bookedSlot + 1);
          return (
            <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Service Slot</span>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Total Slots: <strong className="text-slate-800">{totalSlots}</strong> &bull; Used Slots: <strong className="text-slate-800">{usedSlots}</strong> &bull; Balance Slots: <strong className="text-slate-800">{balanceSlots}</strong>
                </p>
              </div>
              <div className="flex items-center gap-2">
                <label className="text-xs font-semibold text-slate-600">Slot No.</label>
                {hideTopStatusButton && !isStatusLocked ? (
                  <>
                    <input
                      type="number"
                      min={bookedSlot}
                      max={totalSlots}
                      value={activeSlotVal}
                      onChange={(e) => {
                        const val = parseInt(e.target.value, 10);
                        if (isNaN(val)) {
                          setSlotNumber(String(bookedSlot));
                          return;
                        }
                        const clamped = Math.min(totalSlots, Math.max(bookedSlot, val));
                        setSlotNumber(String(clamped));
                      }}
                      className="w-20 px-2.5 py-1.5 text-center text-xs font-bold font-mono bg-white border border-slate-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20"
                    />
                    <span className="text-[11px] font-medium text-slate-500 whitespace-nowrap">
                      ({slotsSelected} {slotsSelected === 1 ? 'slot' : 'slots'})
                    </span>
                  </>
                ) : (
                  <span className="px-3 py-1.5 text-xs font-bold font-mono bg-white border border-slate-200 rounded-lg text-slate-800">
                    {slotsSelected > 1 ? `${bookedSlot} - ${activeSlotVal} (${slotsSelected} slots)` : activeSlotVal}
                  </span>
                )}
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

      {/* Services & Session Fee Allocation (Admin View) */}
      {hideTopStatusButton &&
        (!isCounselling || Number(session.consultation_fee ?? master.appointment_fees ?? 0) > 0) &&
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
                  {isCounselling ? 'Counselling Fee Allocation' : 'Service Fee Allocation'}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {isCounselling
                    ? 'Counselling fee and staff commission allocation.'
                    : 'Slot-wise service fee breakdown and payment status.'}
                </p>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50/80 text-slate-500 border-b border-slate-200/80 uppercase font-semibold text-[10px] tracking-wider">
                  <th className="py-2.5 px-3">{isCounselling ? 'Counselling #' : 'Slot #'}</th>
                  <th className="py-2.5 px-3">{isCounselling ? 'Counselling / Topic' : 'Treatment / Procedure'}</th>
                  <th className="py-2.5 px-3 text-right">Fee (₹)</th>
                  {/* <th className="py-2.5 px-3 text-right">Already Paid</th>
                  <th className="py-2.5 px-3 text-right">Balance</th>
                  <th className="py-2.5 px-3 text-center">Status</th> */}
                  {!isStaff && <th className="py-2.5 px-3 text-center">Commission</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {appointmentData.sessions
                  .filter((s) => Number(s.id) === Number(session.id))
                  .map((s) => {
                    const { pkgSvc, totalSlots, bookedSlot, perSlotFee, completedFeeByOthers } = getSessionSlotContext(s, appointmentData);
                    const activeSlots = isStatusLocked
                      ? Number(s.slot_number || bookedSlot)
                      : Math.min(totalSlots, Math.max(bookedSlot, Number(slotNumber || bookedSlot)));
                    const slotsCovered = Math.max(1, activeSlots - bookedSlot + 1);
                    const fee = isCounselling
                      ? Number(s.consultation_fee ?? master.appointment_fees ?? 0)
                      : s.status === 'completed'
                        ? Number(s.consultation_fee ?? perSlotFee)
                        : pkgSvc && activeSlots >= totalSlots && pkgSvc.service_fee !== null && pkgSvc.service_fee !== undefined
                          ? Math.max(0, Number(pkgSvc.service_fee) - completedFeeByOthers)
                          : perSlotFee * slotsCovered;
                    const paid = Number(s.payment_amount ?? 0);
                    const bal = Math.max(0, fee - paid);
                    const payStatus = bal <= 0 && fee > 0 ? 'PAID' : paid > 0 ? 'PARTIAL' : 'UNPAID';
                    const rowPartners = (Array.isArray(appointmentData?.sales_partners) ? appointmentData.sales_partners : []).filter(
                      (sp) => Number(sp.session_id) === Number(s.id)
                    );
                    const isNoComm = rowPartners.length === 0 && Boolean(noCommissionSessions[s.id]);
                    return (
                      <tr key={s.id} className="hover:bg-slate-50/60">
                        <td className="py-2.5 px-3 font-mono font-bold text-slate-700">
                          {isCounselling
                            ? `Counselling #${s.session_number}`
                            : slotsCovered > 1
                              ? `Slots ${bookedSlot} - ${activeSlots}`
                              : `Slot ${activeSlots}`}
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-slate-900">
                          {s.treatment_details || s.service?.name || 'Clinical Procedure'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900">
                          ₹{fee.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </td>
                        {/* <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-600">
                        ₹{paid.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-rose-600">
                        ₹{bal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            payStatus === 'PAID'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : payStatus === 'PARTIAL'
                                ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                : 'bg-slate-100 text-slate-600 border border-slate-200'
                          }`}
                        >
                          {payStatus}
                        </span>
                      </td> */}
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
                (sp) => Number(sp.session_id) === Number(s.id)
              );
              return rp.length > 0 || Boolean(noCommissionSessions[s.id]);
            }) && (
              <div className="p-3 rounded-xl bg-rose-50/70 border border-rose-200/80 text-rose-700 text-xs font-medium">
                Please click &ldquo;Add Commission&rdquo; for this {isCounselling ? 'counselling' : 'service'} to select Give Staff&apos;s Commission or No Staff&apos;s Commission.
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

      {/* Staff Commission Modal (Admin View) */}
      {commissionModalSession && (() => {
        const sessId = commissionModalSession.id;
        const sessFee = Number(commissionModalSession.consultation_fee ?? commissionModalSession.service?.price ?? 0);
        const allPartners = Array.isArray(appointmentData?.sales_partners) ? appointmentData.sales_partners : [];
        const sessPartners = allPartners
          .map((sp, idx) => ({ ...sp, _idx: idx }))
          .filter((sp) => Number(sp.session_id) === Number(sessId));
        const commRupees = (sessFee * (parseFloat(commissionPct) || 0)) / 100;

        return (
          <div className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden border border-slate-200">
              <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wide">
                    Staff&apos;s Commission &mdash;{' '}
                    {isCounselling
                      ? `Counselling #${commissionModalSession.session_number}`
                      : `Slot #${commissionModalSession.status === 'completed'
                          ? (commissionModalSession.slot_number || commissionModalSession.session_number)
                          : getSessionSlotContext(commissionModalSession, appointmentData).bookedSlot}`}
                  </h3>
                  {/* <p className="text-xs text-slate-500 mt-0.5">
                    {commissionModalSession.treatment_details || commissionModalSession.service?.name} (₹{sessFee.toLocaleString('en-IN', { minimumFractionDigits: 2 })})
                  </p> */}
                </div>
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
                                (sp) =>
                                  Number(sp.partner_id || sp.staff_id || 0) === Number(st.id) ||
                                  (sp.name && st.name && sp.name.trim().toLowerCase() === st.name.trim().toLowerCase())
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
                          if (pct < 1) {
                            setCommissionError('Please enter at least 1% commission.');
                            return;
                          }
                          if (pct > 100) {
                            setCommissionError('Commission percentage cannot exceed 100%.');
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
    </div>
  );
}
