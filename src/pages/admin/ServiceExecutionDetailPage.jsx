import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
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
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  X,
  ZoomIn,
  Stethoscope,
  Activity,
  PlayCircle,
  CheckCircle,
  XCircle,
  Wallet,
  Building2,
  Lock,
  Printer,
  Users,
  UserCheck,
  Plus,
  Trash2,
  Star,
  PenTool,
  MessageSquare,
  ClipboardCheck,
  Save,
  ArrowDownToLine,
  ArrowUpFromLine,
} from 'lucide-react';
import { useAdminAuth } from '../../features/auth/AdminAuthContext';
import serviceExecutionService from '../../services/serviceExecutionService';
import adminMasterAppointmentService from '../../services/adminMasterAppointmentService';
import staffAppointmentService from '../../services/staffAppointmentService';
import AppointmentReceiptModal from '../../components/admin/AppointmentReceiptModal';
import SignaturePad from '../../components/admin/SignaturePad';
import { useToast } from '../../context/ToastContext';
import { getImageUrl } from '../../utils/imageUrl';
import { getSessionSlotContext } from '../../utils/appointmentSlots';

const RATING_LABELS = {
  1: 'Poor',
  2: 'Fair',
  3: 'Good',
  4: 'Very Good',
  5: 'Excellent',
};

export default function ServiceExecutionDetailPage({ role = 'admin' }) {
  const { sessionId: paramSessionId, executionId: paramExecutionId, id: legacySessionId } = useParams();
  const sessionId = paramSessionId || legacySessionId;
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, hasPermission } = useAdminAuth();
  const toast = useToast();

  const isSuperAdmin = role === 'superadmin';
  const baseRoute = isSuperAdmin ? '/superadmin/service-execution' : '/admin/service-execution';
  const canExecute = !isSuperAdmin && hasPermission('service_execution.execute');
  const queryCustomerId = searchParams.get('customer_id') || '';
  const queryClinicId = isSuperAdmin ? searchParams.get('clinic_id') || '' : '';

  const [activeExecutionId, setActiveExecutionId] = useState(paramExecutionId || 'new');
  const justCreatedIdRef = useRef(null);
  const [executionData, setExecutionData] = useState(null);
  const [nextExecutionNumber, setNextExecutionNumber] = useState(1);

  const [sessionData, setSessionData] = useState(null);
  const [appointmentData, setAppointmentData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [lightboxImage, setLightboxImage] = useState(null);

  // Staff Commission & Counselling Commission states
  const [staffOptions, setStaffOptions] = useState([]);
  const [execCommRows, setExecCommRows] = useState([]);
  const [selectedExecStaffId, setSelectedExecStaffId] = useState('');
  const [isSavingExecStaff, setIsSavingExecStaff] = useState(false);
  const [commissionQty, setCommissionQty] = useState('1');
  const qtySyncTimerRef = useRef(null);

  // Counselor assignment (no commission)
  const [counselorRows, setCounselorRows] = useState([]);
  const [selectedCounselorId, setSelectedCounselorId] = useState('');
  const [isSavingCounselor, setIsSavingCounselor] = useState(false);

  // Counselling commission modal state
  const [commissionModalSession, setCommissionModalSession] = useState(null);
  const [commissionMode, setCommissionMode] = useState('give');
  const [selectedCommStaffId, setSelectedCommStaffId] = useState('');
  const [commissionPct, setCommissionPct] = useState('');
  const [isSavingCommission, setIsSavingCommission] = useState(false);
  const [commissionError, setCommissionError] = useState('');
  const [noCommissionSessions, setNoCommissionSessions] = useState({});

  // Save Execution (1-click direct complete & save)
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  const [receiptModal, setReceiptModal] = useState({ isOpen: false, appointment: null });
  const [isLoadingReceipt, setIsLoadingReceipt] = useState(false);

  const [slotNumber, setSlotNumber] = useState('');
  const [paymentNotes, setPaymentNotes] = useState('');

  // Mandatory Rating (1-5), Feedback Input, and Digital Signature
  const [patientRating, setPatientRating] = useState(0);
  const [hoverRating, setHoverRating] = useState(0);
  const [patientFeedback, setPatientFeedback] = useState('');
  const [digitalSignature, setDigitalSignature] = useState('');
  const [resignMode, setResignMode] = useState(false);
  const [feedbackErrorHighlight, setFeedbackErrorHighlight] = useState(false);
  const feedbackSectionRef = useRef(null);

  // IN Result & OUT Result cards state
  const [inResult, setInResult] = useState('');
  const [totalInMeasurement, setTotalInMeasurement] = useState('');
  const [inTreaty, setInTreaty] = useState([]);
  const [inTreatyDetail, setInTreatyDetail] = useState('');
  const [inTreatyQty, setInTreatyQty] = useState('');

  const [outResult, setOutResult] = useState('');
  const [totalOutMeasurement, setTotalOutMeasurement] = useState('');
  const [outTreaty, setOutTreaty] = useState([]);

  const [savingSide, setSavingSide] = useState(null); // 'in' | 'out' | null

  // Align OUT Treaty rows 1-to-1 with IN Treaty items so OUT never has separate Add items
  const alignOutTreatyWithIn = useCallback((inList, outList, defaultEmpty = false) => {
    const safeIn = Array.isArray(inList) ? inList : [];
    const safeOut = Array.isArray(outList) ? outList : [];
    const usedOutIndices = new Set();

    return safeIn.map((inItem, idx) => {
      const targetDetail = String(inItem?.detail || '').trim().toLowerCase();
      let matchedIdx = -1;

      if (
        safeOut[idx] &&
        !usedOutIndices.has(idx) &&
        String(safeOut[idx]?.detail || '').trim().toLowerCase() === targetDetail
      ) {
        matchedIdx = idx;
      } else {
        matchedIdx = safeOut.findIndex(
          (o, oIdx) =>
            !usedOutIndices.has(oIdx) &&
            String(o?.detail || '').trim().toLowerCase() === targetDetail
        );
      }

      if (matchedIdx !== -1) {
        usedOutIndices.add(matchedIdx);
        const existingQty = safeOut[matchedIdx]?.qty;
        return {
          detail: inItem.detail,
          qty:
            existingQty === '' || existingQty === null || existingQty === undefined
              ? defaultEmpty
                ? ''
                : 0
              : existingQty,
        };
      }

      return {
        detail: inItem.detail,
        qty: defaultEmpty ? '' : 0,
      };
    });
  }, []);

  const syncCreatedExecutionIfNew = useCallback(
    (res) => {
      if (res?.execution) {
        setExecutionData(res.execution);
      }
      if (res?.execution_id && activeExecutionId === 'new') {
        const nextId = String(res.execution_id);
        justCreatedIdRef.current = nextId;
        setActiveExecutionId(nextId);
        const custId = appointmentData?.customer?.id || appointmentData?.customer_id || queryCustomerId;
        const custQuery = custId ? `?customer_id=${custId}` : '';
        navigate(`/admin/service-execution/session/${sessionId}/execution/${nextId}${custQuery}`, {
          replace: true,
        });
      }
    },
    [activeExecutionId, appointmentData, navigate, queryCustomerId, sessionId]
  );

  const scheduleQtySync = useCallback(
    (nextQty, ratingOverride = null) => {
      if (!sessionData?.id || !canExecute) return;
      if (!Array.isArray(execCommRows) || execCommRows.length === 0) return;
      if (qtySyncTimerRef.current) clearTimeout(qtySyncTimerRef.current);
      const staffIds = execCommRows.map((r) => Number(r.staff_id));
      const effRating = ratingOverride ?? (Number(patientRating) >= 1 ? Number(patientRating) : null);
      qtySyncTimerRef.current = setTimeout(async () => {
        try {
          const payload = {
            staff_ids: staffIds,
            quantity_used: Math.max(1, Number(nextQty || 1)),
          };
          if (effRating) {
            payload.patient_rating = effRating;
          }
          const res = await serviceExecutionService.syncExecutionStaffForRun(
            sessionData.id,
            activeExecutionId,
            payload
          );
          if (res?.success) {
            syncCreatedExecutionIfNew(res);
            if (Array.isArray(res.staff_commissions)) {
              setExecCommRows(res.staff_commissions);
            }
          }
        } catch (err) {
          console.error('Failed to sync quantity execution commission:', err);
        }
      }, 350);
    },
    [sessionData?.id, canExecute, execCommRows, patientRating, activeExecutionId, syncCreatedExecutionIfNew]
  );

  const handleSelectRating = async (star) => {
    setPatientRating(star);
    setFeedbackErrorHighlight(false);
    if (!sessionData?.id || !canExecute) return;
    const isLocked = executionData?.status === 'completed' || executionData?.status === 'cancelled';
    if (!isLocked && Array.isArray(execCommRows) && execCommRows.length > 0) {
      const staffIds = execCommRows.map((r) => Number(r.staff_id));
      const qtyVal = Math.max(1, parseInt(commissionQty || '1', 10) || 1);
      try {
        const res = await serviceExecutionService.syncExecutionStaffForRun(
          sessionData.id,
          activeExecutionId,
          {
            staff_ids: staffIds,
            quantity_used: qtyVal,
            patient_rating: star,
          }
        );
        if (res?.success) {
          syncCreatedExecutionIfNew(res);
          if (Array.isArray(res.staff_commissions)) {
            setExecCommRows(res.staff_commissions);
          }
        }
      } catch (err) {
        console.error('Failed to sync rating commission:', err);
      }
    }
  };

  useEffect(() => {
    return () => {
      if (qtySyncTimerRef.current) clearTimeout(qtySyncTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!canExecute) return;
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
  }, [canExecute]);

  const fetchDetails = useCallback(async () => {
    const targetExecId = paramExecutionId || 'new';
    setIsLoading(true);
    setSlotNumber('');
    try {
      const res = await serviceExecutionService.getExecution(sessionId, targetExecId, role);
      if (res) {
        const exec = res.execution || null;
        setSessionData(res.session || null);
        setAppointmentData(res.appointment || res.session?.master_appointment || null);
        setExecutionData(exec);
        setNextExecutionNumber(Number(res.next_execution_number || 1));
        setActiveExecutionId(exec?.id ? String(exec.id) : 'new');

        const savedExecRows = Array.isArray(exec?.staff_commissions)
          ? exec.staff_commissions
          : [];
        setExecCommRows(savedExecRows);
        setCounselorRows(Array.isArray(exec?.counselors) ? exec.counselors : []);
        setSelectedCounselorId('');

        setPaymentNotes(exec?.payment_notes || '');

        const savedQty = Number(savedExecRows[0]?.quantity_used || exec?.quantity_used || 0);
        setCommissionQty(savedQty > 0 ? String(savedQty) : '1');

        setPatientRating(Number(exec?.patient_rating || 0));
        setPatientFeedback(exec?.patient_feedback || '');
        const loadedInTreaty = Array.isArray(exec?.in_treaty) ? exec.in_treaty : [];
        const loadedOutTreaty = Array.isArray(exec?.out_treaty) ? exec.out_treaty : [];
        setInResult(exec?.in_result || '');
        setTotalInMeasurement(exec?.total_in_measurement || '');
        setInTreaty(loadedInTreaty);
        setOutResult(exec?.out_result || '');
        setTotalOutMeasurement(exec?.total_out_measurement || '');
        setOutTreaty(
          loadedOutTreaty.length > 0
            ? alignOutTreatyWithIn(loadedInTreaty, loadedOutTreaty, false)
            : alignOutTreatyWithIn(loadedInTreaty, [], true)
        );
        setInTreatyDetail('');
        setInTreatyQty('');
        setDigitalSignature('');
        setResignMode(false);
        setFeedbackErrorHighlight(false);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load service execution details.');
    } finally {
      setIsLoading(false);
    }
  }, [sessionId, paramExecutionId, role, alignOutTreatyWithIn, toast]);

  useEffect(() => {
    const incomingExecId = paramExecutionId || 'new';
    if (justCreatedIdRef.current && justCreatedIdRef.current === incomingExecId) {
      justCreatedIdRef.current = null;
      return;
    }
    fetchDetails();
  }, [fetchDetails, paramExecutionId]);

  const formatCurrency = (amount) =>
    new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 2,
    }).format(Number(amount || 0));

  const formatTimeSlot = (timeStr) => {
    if (!timeStr) return '-';
    if (timeStr.toLowerCase().includes('am') || timeStr.toLowerCase().includes('pm')) {
      return timeStr;
    }
    const parts = timeStr.split(':');
    if (parts.length < 2) return timeStr;
    let hr = parseInt(parts[0], 10);
    const min = parts[1];
    const ampm = hr >= 12 ? 'PM' : 'AM';
    hr = hr % 12 || 12;
    return `${hr}:${min} ${ampm}`;
  };

  const handleSaveExecution = async () => {
    if (!sessionData?.id || isUpdatingStatus) return;

    if (!canExecute) {
      toast.error('You do not have permission to execute services.');
      return;
    }

    const counsellingFee = Number(sessionData?.consultation_fee ?? appointmentData?.appointment_fees ?? 0);
    const isCounsellingBooking =
      appointmentData?.booking_type === 'counselling' ||
      String(appointmentData?.appointment_number || '').startsWith('CNS-') ||
      String(sessionData?.treatment_details || '').trim().toLowerCase() === 'counselling consultation';
    if (isCounsellingBooking && counsellingFee > 0 && sessionData?.id) {
      const hasPartners = (Array.isArray(appointmentData?.sales_partners) ? appointmentData.sales_partners : []).some(
        (sp) => Number(sp.session_id) === Number(sessionData.id)
      );
      if (!hasPartners && !noCommissionSessions[sessionData.id]) {
        toast.error('Please click "Add Commission" for this counselling to select Give Staff\'s Commission or No Staff\'s Commission.');
        return;
      }
    }

    const current = executionData?.status || 'pending';
    if (current === 'completed' || current === 'cancelled') {
      toast.warning(`This execution is already ${current === 'completed' ? 'Completed' : 'Cancelled'} and cannot be modified.`);
      return;
    }

    const hasValidRating = Number(patientRating) >= 1 && Number(patientRating) <= 5;
    const hasSavedSignature = Boolean(executionData?.digital_signature) && !resignMode;
    const hasSignature = Boolean(digitalSignature) || hasSavedSignature;

    if (!hasValidRating) {
      setFeedbackErrorHighlight(true);
      feedbackSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      toast.error('Please ask the patient for a 1 to 5 Star Rating before saving execution.');
      return;
    }

    if (!hasSignature) {
      setFeedbackErrorHighlight(true);
      feedbackSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      toast.error('Please add Digital Signature before saving execution.');
      return;
    }

    const safeInList = Array.isArray(inTreaty) ? inTreaty : [];
    const syncedOutRows = alignOutTreatyWithIn(safeInList, outTreaty, false).map((r) => ({
      detail: r.detail,
      qty: r.qty === '' || r.qty === null || r.qty === undefined ? 0 : Number(r.qty),
    }));

    for (let i = 0; i < safeInList.length; i += 1) {
      const inVal = Number(safeInList[i]?.qty || 0);
      const outVal = Number(syncedOutRows[i]?.qty || 0);
      if (Number.isNaN(outVal) || outVal < 0) {
        toast.error(`Please enter a valid non-negative OUT Qty for "${safeInList[i]?.detail || 'Item'}".`);
        return;
      }
      if (outVal > inVal + 0.0001) {
        toast.error(
          `OUT Qty (${outVal}) for "${safeInList[i]?.detail || 'Item'}" cannot exceed IN Qty (${inVal}).`
        );
        return;
      }
    }

    const totalInQtyCheck = Math.round(safeInList.reduce((s, r) => s + (Number(r?.qty) || 0), 0) * 1000) / 1000;
    const totalOutQtyCheck = Math.round(syncedOutRows.reduce((s, r) => s + (Number(r?.qty) || 0), 0) * 1000) / 1000;
    if (totalOutQtyCheck > totalInQtyCheck + 0.0001) {
      toast.error(
        `OUT Used Qty (${totalOutQtyCheck}) cannot exceed Total IN Qty (${totalInQtyCheck}). Please reduce OUT Used Qty.`
      );
      return;
    }

    setFeedbackErrorHighlight(false);
    setIsUpdatingStatus(true);
    try {
      const payload = { status: 'completed' };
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
      const parsedCommQty = parseInt(commissionQty || '1', 10);
      if (parsedCommQty > 0) {
        payload.commission_qty = parsedCommQty;
      }
      payload.patient_rating = Number(patientRating);
      payload.patient_feedback = patientFeedback ? patientFeedback.trim() : '';
      payload.in_result = inResult ? inResult.trim() : '';
      payload.total_in_measurement = totalInMeasurement ? totalInMeasurement.trim() : '';
      payload.in_treaty = safeInList;
      payload.out_result = outResult ? outResult.trim() : '';
      payload.total_out_measurement = totalOutMeasurement ? totalOutMeasurement.trim() : '';
      payload.out_treaty = syncedOutRows;
      if (digitalSignature) {
        payload.digital_signature = digitalSignature;
        if (user?.name) {
          payload.signed_by_name = user.name;
        }
      }

      const res = await serviceExecutionService.updateExecutionStatus(
        sessionData.id,
        activeExecutionId,
        payload
      );
      if (res && res.success) {
        toast.success('Service execution saved successfully!');
        navigate(`${baseRoute}/details`);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save service execution.');
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  if (isLoading) {
    return (
      <div className="max-w-7xl mx-auto p-6 space-y-6 animate-pulse">
        <div className="h-16 bg-slate-200 rounded-2xl w-full" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="h-48 bg-slate-200 rounded-2xl" />
          <div className="h-48 bg-slate-200 rounded-2xl" />
          <div className="h-48 bg-slate-200 rounded-2xl" />
        </div>
        <div className="h-64 bg-slate-200 rounded-2xl" />
      </div>
    );
  }

  if (!sessionData) {
    return (
      <div className="max-w-3xl mx-auto my-12 bg-white p-8 rounded-2xl border border-slate-200 text-center space-y-4">
        <AlertCircle className="w-12 h-12 text-rose-500 mx-auto" />
        <h2 className="text-xl font-bold text-slate-900">Service Execution Record Not Found</h2>
        <p className="text-sm text-slate-500">This service session could not be loaded or belongs to another branch.</p>
        <button
          onClick={() => navigate(baseRoute)}
          className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white rounded-xl text-sm font-semibold hover:bg-emerald-700 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Service Execution
        </button>
      </div>
    );
  }

  const session = sessionData;
  const master = appointmentData || session.master_appointment || {};
  const customer = master.customer || {};
  const masterImage = getImageUrl(master.image_url || master.image);
  const backTargetCustomerId = customer.id || master.customer_id || queryCustomerId;
  const backParams = new URLSearchParams();
  if (queryClinicId) backParams.set('clinic_id', queryClinicId);
  if (backTargetCustomerId) backParams.set('customer_id', backTargetCustomerId);
  const backQuery = backParams.toString();
  const activeExecStatus = executionData?.status || 'pending';
  const activeExecNumber = executionData?.execution_number || nextExecutionNumber;
  const isStatusLocked = activeExecStatus === 'completed' || activeExecStatus === 'cancelled';
  const fromDetails = searchParams.get('from') === 'details';
  const backUrl = (isStatusLocked || fromDetails)
    ? `${baseRoute}/details${queryClinicId ? `?clinic_id=${queryClinicId}` : ''}`
    : `${baseRoute}${backQuery ? `?${backQuery}` : ''}`;
  const isCounselling =
    master.booking_type === 'counselling' ||
    String(master.appointment_number || '').startsWith('CNS-') ||
    String(session.treatment_details || '').trim().toLowerCase() === 'counselling consultation';

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-6 py-4 space-y-6 pb-12">
      {/* Top Bar */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate(backUrl)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-600 bg-slate-50 hover:bg-slate-100 border border-slate-200 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 font-mono text-xs font-bold border border-emerald-200">
                <ClipboardCheck className="w-3.5 h-3.5" />
                Exec #{activeExecNumber}
              </span>
              <h1 className="text-base sm:text-lg font-bold text-slate-900">
                {session.service?.name || session.treatment_details || 'Service Execution'}
              </h1>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                  activeExecStatus === 'completed'
                    ? 'bg-teal-50 text-teal-700 border border-teal-200'
                    : activeExecStatus === 'in_progress'
                      ? 'bg-blue-50 text-blue-700 border border-blue-200'
                      : activeExecStatus === 'cancelled'
                        ? 'bg-rose-50 text-rose-700 border border-rose-200'
                        : 'bg-amber-50 text-amber-700 border border-amber-200'
                }`}
              >
                {activeExecStatus === 'completed' ? 'Closed / Completed' : activeExecStatus}
              </span>
            </div>
            <p className="text-xs text-slate-500 font-mono mt-1">
              {isCounselling ? 'Counselling' : 'Package'}: <strong>{master.appointment_number}</strong> • Service #{session.session_number} • Patient: <strong>{customer.name || 'Walk-in'}</strong>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {isStatusLocked && (
            <div
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-xl border shadow-xs ${
                activeExecStatus === 'completed'
                  ? 'bg-teal-50 text-teal-800 border-teal-200'
                  : 'bg-rose-50 text-rose-800 border-rose-200'
              }`}
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Executed ({activeExecStatus === 'completed' ? 'Completed' : 'Cancelled'})</span>
            </div>
          )}

          {!isSuperAdmin && master?.id && (
            <button
              type="button"
              disabled={isLoadingReceipt}
              onClick={async () => {
                setIsLoadingReceipt(true);
                try {
                  const res = await staffAppointmentService.getReceipt(master.id);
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
            type="button"
            onClick={fetchDetails}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5 text-slate-500" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Patient, Schedule & Package Overview Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {/* Patient */}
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
              <span className="font-mono text-slate-800 font-semibold">{customer.mobile || 'No contact provided'}</span>
            </p>
            {customer.email && (
              <p className="flex items-center gap-2">
                <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span className="truncate">{customer.email}</span>
              </p>
            )}
            {customer.address && (
              <p className="flex items-start gap-2 pt-1">
                <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                <span className="text-[11px] leading-relaxed">{customer.address}</span>
              </p>
            )}
          </div>
        </div>

        {/* Service Schedule */}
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
                {session.session_date
                  ? new Date(session.session_date).toLocaleDateString('en-IN', {
                      day: '2-digit',
                      month: 'short',
                      year: 'numeric',
                    })
                  : '-'}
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
              <strong className="text-slate-900 truncate max-w-[160px] text-right">
                {session.service?.name || session.treatment_details || 'Clinical Slot'}
              </strong>
            </p>
            {(session.consultation_fee || session.service?.price) && (
              <p className="flex items-center justify-between">
                <span className="text-slate-500">Service Fee:</span>
                <span className="font-mono text-slate-700 font-semibold">
                  {formatCurrency(session.consultation_fee ?? session.service?.price)}
                </span>
              </p>
            )}
          </div>
        </div>

        {/* Package Overview */}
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
            <p className="flex items-center justify-between">
              <span className="text-slate-500">Booking Date:</span>
              <strong className="text-slate-900 font-mono">{master.appointment_date || '-'}</strong>
            </p>
            <p className="flex items-center justify-between">
              <span className="text-slate-500">Total Package Fees:</span>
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
            {master.notes && (
              <div className="pt-2 border-t border-slate-100">
                <span className="text-[10px] uppercase font-bold text-slate-400 block mb-1">
                  Doctor / Reception Notes:
                </span>
                <p className="text-slate-700 bg-slate-50 p-2 rounded-lg border border-slate-200 italic text-[11px]">
                  &ldquo;{master.notes}&rdquo;
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ======================================================== */}
      {/* IN RESULT & OUT RESULT (SIDE-BY-SIDE 2 CARDS IN 1 ROW)   */}
      {/* ======================================================== */}
      {(() => {
        const canEditInOut = canExecute && activeExecStatus !== 'cancelled';
        const sumTreatyQty = (list) =>
          Math.round((Array.isArray(list) ? list : []).reduce((s, r) => s + (Number(r?.qty) || 0), 0) * 1000) / 1000;
        const safeInList = Array.isArray(inTreaty) ? inTreaty : [];
        const syncedOutList = alignOutTreatyWithIn(safeInList, outTreaty, true);
        const toNumericOutRows = (rows) =>
          rows.map((r) => ({
            detail: r.detail,
            qty: r.qty === '' || r.qty === null || r.qty === undefined ? 0 : Math.max(0, Number(r.qty)),
          }));

        const totalInTreatyQty = sumTreatyQty(safeInList);
        const totalOutTreatyQty = sumTreatyQty(syncedOutList);
        const remainingTreatyQty = Math.max(0, Math.round((totalInTreatyQty - totalOutTreatyQty) * 1000) / 1000);

        const persistInOut = async (side, overrides = {}) => {
          if (!canEditInOut || !session?.id) return false;
          const effInList = overrides.in_treaty ?? safeInList;
          const effOutRaw = overrides.out_treaty ?? syncedOutList;
          const effOutList = toNumericOutRows(effOutRaw);

          for (let i = 0; i < effInList.length; i += 1) {
            const inMax = Number(effInList[i]?.qty || 0);
            const outVal = Number(effOutList[i]?.qty || 0);
            if (Number.isNaN(outVal) || outVal < 0) {
              toast.error(`Please enter a valid non-negative OUT Qty for "${effInList[i]?.detail || 'Item'}".`);
              return false;
            }
            if (outVal > inMax + 0.0001) {
              toast.error(
                `OUT Qty (${outVal}) for "${effInList[i]?.detail || 'Item'}" cannot exceed IN Qty (${inMax}).`
              );
              return false;
            }
          }

          const effIn = sumTreatyQty(effInList);
          const effOut = sumTreatyQty(effOutList);
          if (effOut > effIn + 0.0001) {
            toast.error(`OUT Used Qty (${effOut}) cannot exceed Total IN Qty (${effIn}).`);
            return false;
          }
          setSavingSide(side);
          try {
            const payload =
              side === 'in'
                ? {
                    in_result: overrides.in_result ?? inResult,
                    total_in_measurement: overrides.total_in_measurement ?? totalInMeasurement,
                    in_treaty: effInList,
                    ...(overrides.out_treaty ? { out_treaty: effOutList } : {}),
                  }
                : {
                    out_result: overrides.out_result ?? outResult,
                    total_out_measurement: overrides.total_out_measurement ?? totalOutMeasurement,
                    out_treaty: effOutList,
                  };
            const res = await serviceExecutionService.saveInOutResultsForRun(
              session.id,
              activeExecutionId,
              payload
            );
            if (res?.success) {
              syncCreatedExecutionIfNew(res);
              if (!overrides.silent) {
                toast.success(`${side === 'in' ? 'IN Result' : 'OUT Result'} saved successfully.`);
              }
              return true;
            }
          } catch (err) {
            toast.error(err.response?.data?.message || `Failed to save ${side === 'in' ? 'IN Result' : 'OUT Result'}.`);
          } finally {
            setSavingSide(null);
          }
          return false;
        };

        const handleOutRowQtyChange = (idx, rawVal) => {
          const inItem = safeInList[idx];
          const maxQty = Number(inItem?.qty || 0);
          let nextVal = rawVal;

          if (rawVal !== '') {
            const parsed = Number(rawVal);
            if (Number.isNaN(parsed) || parsed < 0) {
              toast.error('Quantity cannot be negative.');
              return;
            }
            if (parsed > maxQty) {
              toast.error(`OUT Qty for "${inItem?.detail || 'Item'}" cannot exceed IN Qty (${maxQty}).`);
              nextVal = String(maxQty);
            }
          }

          const updatedOut = syncedOutList.map((row, rIdx) =>
            rIdx === idx ? { detail: inItem?.detail || row.detail, qty: nextVal } : row
          );
          setOutTreaty(updatedOut);
        };

        const cardsConfig = [
          {
            side: 'in',
            title: 'IN Result',
            subtitle: 'Pre-execution measurement & initial treaty quantity details',
            icon: ArrowDownToLine,
            iconBg: 'bg-blue-50 text-blue-600 border-blue-200',
            badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
            btnClass: 'bg-blue-600 hover:bg-blue-700',
            resultLabel: 'IN Result',
            resultPlaceholder: 'Enter IN result / initial observation...',
            resultValue: inResult,
            onResultChange: setInResult,
            measurementLabel: 'Total IN Measurement',
            measurementPlaceholder: 'Enter total IN measurement...',
            measurementValue: totalInMeasurement,
            onMeasurementChange: setTotalInMeasurement,
            treatyLabel: 'IN Treaty',
            treatySummary: `Total IN Qty: ${totalInTreatyQty}`,
            treatyList: safeInList,
            treatyDetailValue: inTreatyDetail,
            onTreatyDetailChange: setInTreatyDetail,
            treatyQtyValue: inTreatyQty,
            onTreatyQtyChange: setInTreatyQty,
            treatyDetailPlaceholder: 'Detail / Product / Qty item',
            treatyQtyPlaceholder: 'Qty',
            qtyBadgePrefix: 'Qty',
            allowAdd: true,
            onAddTreaty: async () => {
              const detail = inTreatyDetail.trim();
              if (!detail) {
                toast.error('Please enter IN Treaty detail.');
                return;
              }
              const qtyVal = inTreatyQty !== '' ? Number(inTreatyQty) : 0;
              if (Number.isNaN(qtyVal) || qtyVal < 0) {
                toast.error('Please enter a valid non-negative IN Qty.');
                return;
              }
              const nextInList = [...safeInList, { detail, qty: qtyVal }];
              const nextOutList = [...syncedOutList, { detail, qty: '' }];
              setInTreaty(nextInList);
              setOutTreaty(nextOutList);
              setInTreatyDetail('');
              setInTreatyQty('');
              await persistInOut('in', {
                in_treaty: nextInList,
                out_treaty: nextOutList,
                silent: true,
              });
              toast.success('Added to IN Treaty and synced to OUT Treaty.');
            },
            onRemoveTreaty: async (idx) => {
              const nextInList = safeInList.filter((_, i) => i !== idx);
              const nextOutList = syncedOutList.filter((_, i) => i !== idx);
              setInTreaty(nextInList);
              setOutTreaty(nextOutList);
              await persistInOut('in', {
                in_treaty: nextInList,
                out_treaty: nextOutList,
                silent: true,
              });
            },
          },
          {
            side: 'out',
            title: 'OUT Result',
            subtitle: 'Post-execution measurement & final OUT quantity (max = IN Qty)',
            icon: ArrowUpFromLine,
            iconBg: 'bg-emerald-50 text-emerald-600 border-emerald-200',
            badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
            btnClass: 'bg-emerald-600 hover:bg-emerald-700',
            resultLabel: 'OUT Result',
            resultPlaceholder: 'Enter OUT result / post-execution observation...',
            resultValue: outResult,
            onResultChange: setOutResult,
            measurementLabel: 'Total OUT Measurement',
            measurementPlaceholder: 'Enter total OUT measurement...',
            measurementValue: totalOutMeasurement,
            onMeasurementChange: setTotalOutMeasurement,
            treatyLabel: 'OUT Treaty',
            treatySummary: `OUT: ${totalOutTreatyQty} / IN: ${totalInTreatyQty} (Diff: ${remainingTreatyQty})`,
            treatyList: syncedOutList,
            allowAdd: false,
            onOutQtyChange: handleOutRowQtyChange,
          },
        ];

        return (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {cardsConfig.map((card) => {
              const CardIcon = card.icon;
              const isSaving = savingSide === card.side;

              return (
                <div
                  key={card.side}
                  className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs flex flex-col justify-between space-y-4"
                >
                  <div className="space-y-4">
                    {/* Card Header */}
                    <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                      <div className="flex items-center gap-2.5">
                        <div className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 ${card.iconBg}`}>
                          <CardIcon className="w-4 h-4" />
                        </div>
                        <div>
                          <h3 className="text-xs sm:text-sm font-bold uppercase tracking-wider text-slate-900">
                            {card.title}
                          </h3>
                          <p className="text-[11px] text-slate-500">{card.subtitle}</p>
                        </div>
                      </div>

                      {canEditInOut && (
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={() => persistInOut(card.side)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-bold text-white transition-colors cursor-pointer disabled:opacity-50 ${card.btnClass}`}
                        >
                          <Save className="w-3.5 h-3.5" />
                          <span>{isSaving ? 'Saving...' : `Save ${card.side.toUpperCase()}`}</span>
                        </button>
                      )}
                    </div>

                    {/* Field 1: IN Result / OUT Result */}
                    <div className="space-y-1.5">
                      <label className="text-[11px] font-bold text-slate-700 block">
                        {card.resultLabel}
                      </label>
                      <textarea
                        rows={3}
                        value={card.resultValue}
                        disabled={!canEditInOut}
                        onChange={(e) => card.onResultChange(e.target.value)}
                        placeholder={card.resultPlaceholder}
                        className="w-full px-3.5 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20 focus:bg-white disabled:opacity-70 resize-y min-h-[76px]"
                      />
                    </div>

                    {/* Field 2: Total IN Measurement / Total OUT Measurement */}
                    <div className="space-y-1.5">
                      <label className="text-[11px] font-bold text-slate-700 block">
                        {card.measurementLabel}
                      </label>
                      <textarea
                        rows={3}
                        value={card.measurementValue}
                        disabled={!canEditInOut}
                        onChange={(e) => card.onMeasurementChange(e.target.value)}
                        placeholder={card.measurementPlaceholder}
                        className="w-full px-3.5 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20 focus:bg-white disabled:opacity-70 resize-y min-h-[76px]"
                      />
                    </div>

                    {/* Field 3: IN Treaty (Add + List) / OUT Treaty (Auto-Synced Qty Input Only) */}
                    <div className="space-y-2.5 pt-1 border-t border-slate-100">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <label className="text-[11px] font-bold text-slate-700">
                          {card.treatyLabel}
                        </label>
                        <div className="flex items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-600 border border-slate-200 font-mono">
                            {card.treatySummary}
                          </span>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${card.badgeClass}`}>
                            {card.treatyList.length} {card.allowAdd ? 'Added' : 'Items'}
                          </span>
                        </div>
                      </div>

                      {canEditInOut && card.allowAdd && (
                        <div className="grid grid-cols-12 gap-2 items-center">
                          <input
                            type="text"
                            value={card.treatyDetailValue}
                            onChange={(e) => card.onTreatyDetailChange(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                card.onAddTreaty();
                              }
                            }}
                            placeholder={card.treatyDetailPlaceholder}
                            className="col-span-6 px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20 focus:bg-white"
                          />
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={card.treatyQtyValue}
                            onChange={(e) => card.onTreatyQtyChange(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                card.onAddTreaty();
                              }
                            }}
                            placeholder={card.treatyQtyPlaceholder}
                            className="col-span-3 px-2.5 py-2 text-xs font-mono font-bold bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20 focus:bg-white text-center"
                          />
                          <button
                            type="button"
                            disabled={isSaving || !card.treatyDetailValue.trim()}
                            onClick={card.onAddTreaty}
                            className={`col-span-3 inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl text-xs font-bold text-white transition-colors cursor-pointer disabled:opacity-40 ${card.btnClass}`}
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>ADD</span>
                          </button>
                        </div>
                      )}

                      {card.treatyList.length > 0 ? (
                        <div className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5">
                          {card.treatyList.map((item, idx) => {
                            if (!card.allowAdd) {
                              const matchingInQty = Number(safeInList[idx]?.qty || 0);
                              return (
                                <div
                                  key={idx}
                                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200/80 text-xs"
                                >
                                  <div className="min-w-0 flex-1">
                                    <p className="font-semibold text-slate-800 truncate">{item.detail}</p>
                                    <p className="text-[10px] font-mono text-slate-500">
                                      Starting IN Qty: <strong className="text-blue-700">{matchingInQty}</strong>
                                    </p>
                                  </div>
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <span className="text-[10px] font-bold text-slate-500">OUT Qty:</span>
                                    <input
                                      type="number"
                                      min="0"
                                      max={matchingInQty}
                                      step="any"
                                      disabled={!canEditInOut || isSaving}
                                      value={item.qty ?? ''}
                                      onChange={(e) => card.onOutQtyChange(idx, e.target.value)}
                                      placeholder={`0-${matchingInQty}`}
                                      className="w-24 px-2.5 py-1.5 text-xs font-mono font-bold bg-white border border-emerald-300 rounded-lg text-emerald-800 text-center focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 disabled:opacity-60"
                                    />
                                  </div>
                                </div>
                              );
                            }

                            return (
                              <div
                                key={idx}
                                className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200/80 text-xs"
                              >
                                <span className="font-semibold text-slate-800 truncate">{item.detail}</span>
                                <div className="flex items-center gap-2 shrink-0">
                                  <span className={`px-2 py-0.5 rounded-md font-mono font-bold text-[11px] border ${card.badgeClass}`}>
                                    {card.qtyBadgePrefix}: {item.qty ?? 0}
                                  </span>
                                  {canEditInOut && (
                                    <button
                                      type="button"
                                      disabled={isSaving}
                                      onClick={() => card.onRemoveTreaty(idx)}
                                      className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer disabled:opacity-40"
                                      title="Remove"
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
                        <p className="text-[11px] text-slate-400 italic bg-slate-50/70 px-3 py-2 rounded-xl border border-dashed border-slate-200">
                          {card.allowAdd
                            ? `No ${card.treatyLabel} items added yet.`
                            : 'Add items in IN Treaty — they will appear here automatically with quantity input.'}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        );
      })()}

      {/* 1. SERVICE EXECUTED BY (STAFF COMMISSION) */}
      {(() => {
        const activeQtyMultiplier = isCounselling
          ? 1
          : isStatusLocked
            ? Math.max(1, Number(execCommRows[0]?.quantity_used || executionData?.quantity_used || 1))
            : Math.max(1, parseInt(commissionQty || '1', 10) || 1);

        const hasRatingSelected = isStatusLocked
          ? Number(executionData?.patient_rating || 0) >= 1
          : Number(patientRating || 0) >= 1;
        const selectedRatingNum = isStatusLocked
          ? Number(executionData?.patient_rating || 0)
          : Number(patientRating || 0);
        const isEligibleRating = !hasRatingSelected || selectedRatingNum >= 3;
        const activeRatingFactor = isEligibleRating ? 1 : 0;

        const baseExecComm = Number(session.service?.execution_commission ?? 0);
        const liveTotalPool = Number((baseExecComm * activeQtyMultiplier * activeRatingFactor).toFixed(2));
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
        const availableStaff = staffOptions.filter((st) => !assignedIds.includes(Number(st.id)));

        const syncExecStaffToServer = async (nextStaffIds, nextQty) => {
          setIsSavingExecStaff(true);
          try {
            const payload = {
              staff_ids: nextStaffIds,
              quantity_used: Math.max(1, Number(nextQty || 1)),
            };
            if (Number(patientRating) >= 1) {
              payload.patient_rating = Number(patientRating);
            }
            const res = await serviceExecutionService.syncExecutionStaffForRun(
              session.id,
              activeExecutionId,
              payload
            );
            if (res?.success) {
              syncCreatedExecutionIfNew(res);
              setExecCommRows(Array.isArray(res.staff_commissions) ? res.staff_commissions : []);
              return true;
            }
          } catch (err) {
            toast.error(err.response?.data?.message || 'Failed to update execution staff.');
          } finally {
            setIsSavingExecStaff(false);
          }
          return false;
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
          const nextIds = assignedIds.filter((x) => x !== Number(sid));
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
                    Service Executed By (Staff Commission)
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Service:{' '}
                    <strong className="text-slate-700">
                      {session.service?.name || session.treatment_details || 'Clinical Service'}
                    </strong>
                    {baseExecComm > 0 && (
                      <span>
                        {' '}
                        • Service Comm: <strong className="text-indigo-700 font-mono">{formatCurrency(baseExecComm)}</strong> × Qty{' '}
                        <strong className="text-slate-800">{activeQtyMultiplier}</strong>
                        {hasRatingSelected ? (
                          <>
                            {' '}• Rating <strong className={isEligibleRating ? 'text-amber-600 font-mono' : 'text-rose-600 font-mono'}>{selectedRatingNum}★</strong>{' '}
                            <span className={isEligibleRating ? 'text-emerald-700 font-semibold' : 'text-rose-600 font-semibold'}>
                              ({isEligibleRating ? '3★-5★ Eligible' : '<3★ No Comm'})
                            </span>
                          </>
                        ) : null}{' '}
                        ={' '}
                        <strong className={isEligibleRating ? 'text-emerald-700 font-mono' : 'text-rose-600 font-mono'}>
                          {formatCurrency(liveTotalPool)}
                        </strong>
                        {!hasRatingSelected && !isStatusLocked && (
                          <span className="ml-1 text-[10px] text-amber-700 font-semibold">(3★-5★: Full Comm • Below 3★: ₹0)</span>
                        )}
                      </span>
                    )}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {!isCounselling && canExecute && !isStatusLocked && (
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

            {canExecute && !isStatusLocked && (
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
                        {canExecute && !isStatusLocked && (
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

      {/* COUNSELOR ASSIGNED (NO COMMISSION) */}
      {(() => {
        const assignedCounselorIds = counselorRows.map((c) => Number(c.id));
        const availableCounselors = staffOptions.filter(
          (st) => !assignedCounselorIds.includes(Number(st.id))
        );

        const syncCounselorsToServer = async (nextIds) => {
          setIsSavingCounselor(true);
          try {
            const res = await serviceExecutionService.syncCounselorsForRun(
              session.id,
              activeExecutionId,
              {
                counselor_ids: nextIds,
              }
            );
            if (res?.success) {
              syncCreatedExecutionIfNew(res);
              setCounselorRows(Array.isArray(res.counselors) ? res.counselors : []);
              return true;
            }
          } catch (err) {
            toast.error(err.response?.data?.message || 'Failed to update counselor.');
          } finally {
            setIsSavingCounselor(false);
          }
          return false;
        };

        const handleAddCounselor = async () => {
          const cid = Number(selectedCounselorId);
          if (!cid || assignedCounselorIds.includes(cid)) return;
          const ok = await syncCounselorsToServer([...assignedCounselorIds, cid]);
          if (ok) {
            setSelectedCounselorId('');
            toast.success('Counselor added.');
          }
        };

        const handleRemoveCounselor = async (cid) => {
          const nextIds = assignedCounselorIds.filter((x) => x !== Number(cid));
          const ok = await syncCounselorsToServer(nextIds);
          if (ok) {
            toast.success('Counselor removed.');
          }
        };

        return (
          <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-2.5 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-teal-50 text-teal-600 border border-teal-200 flex items-center justify-center">
                  <UserCheck className="w-3.5 h-3.5" />
                </div>
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                    Counselor
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Select &amp; add counselor(s) for this service execution
                  </p>
                </div>
              </div>

              {counselorRows.length > 0 && (
                <span className="px-3 py-1 rounded-full text-[11px] font-bold bg-teal-50 text-teal-700 border border-teal-200 font-mono">
                  {counselorRows.length} Counselor{counselorRows.length > 1 ? 's' : ''}
                </span>
              )}
            </div>

            {canExecute && !isStatusLocked && (
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <select
                  value={selectedCounselorId}
                  onChange={(e) => setSelectedCounselorId(e.target.value)}
                  disabled={isSavingCounselor}
                  className="flex-1 min-w-0 px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-teal-500/20 focus:bg-white font-medium cursor-pointer"
                >
                  <option value="">-- Select Counselor --</option>
                  {availableCounselors.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.name} {st.designation ? `(${st.designation})` : st.department ? `(${st.department})` : ''}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleAddCounselor}
                  disabled={!selectedCounselorId || isSavingCounselor}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold transition-colors disabled:opacity-40 cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{isSavingCounselor ? 'Saving...' : 'Add Counselor'}</span>
                </button>
              </div>
            )}

            {counselorRows.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {counselorRows.map((c) => (
                  <div
                    key={c.id}
                    className="p-3 rounded-xl border border-teal-200/80 bg-teal-50/40 flex items-center justify-between gap-2.5"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-teal-100 text-teal-700 font-bold text-xs flex items-center justify-center shrink-0">
                        {String(c.name || 'CN').slice(0, 2).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 truncate">{c.name || `Staff #${c.id}`}</p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {[c.designation || c.department, c.staff_code].filter(Boolean).join(' • ') || 'Counselor'}
                        </p>
                      </div>
                    </div>

                    {canExecute && !isStatusLocked && (
                      <button
                        type="button"
                        onClick={() => handleRemoveCounselor(c.id)}
                        disabled={isSavingCounselor}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer disabled:opacity-40 shrink-0"
                        title="Remove Counselor"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500 italic bg-slate-50 px-3.5 py-2.5 rounded-xl border border-slate-200/70">
                No counselor selected yet. Select counselor above to add.
              </p>
            )}
          </div>
        );
      })()}

      {/* Paid Counselling Commission Allocation */}
      {isCounselling &&
        Number(session.consultation_fee ?? master.appointment_fees ?? 0) > 0 &&
        appointmentData &&
        Array.isArray(appointmentData.sessions) &&
        appointmentData.sessions.length > 0 && (
          <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs space-y-4">
            <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
              <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                <Wallet className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  Counselling Fee Commission Allocation
                </h3>
                <p className="text-[11px] text-slate-500">Counselling fee and staff commission allocation.</p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50/80 text-slate-500 border-b border-slate-200/80 uppercase font-semibold text-[10px] tracking-wider">
                    <th className="py-2.5 px-3">Counselling #</th>
                    <th className="py-2.5 px-3">Counselling / Topic</th>
                    <th className="py-2.5 px-3 text-right">Fee (₹)</th>
                    {canExecute && <th className="py-2.5 px-3 text-center">Commission</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {appointmentData.sessions
                    .filter((s) => Number(s.id) === Number(session.id))
                    .map((s) => {
                      const fee = Number(s.consultation_fee ?? master.appointment_fees ?? 0);
                      const rowPartners = (Array.isArray(appointmentData?.sales_partners)
                        ? appointmentData.sales_partners
                        : []
                      ).filter(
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
                            {formatCurrency(fee)}
                          </td>
                          {canExecute && (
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
                                className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                                  rowPartners.length > 0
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
          </div>
        )}

      {/* 3. PATIENT SERVICE RATING (1-5 STARS), FEEDBACK INPUT & DIGITAL SIGNATURE */}
      {(() => {
        const savedSigUrl = getImageUrl(executionData?.digital_signature_url || executionData?.digital_signature);
        const displayRating = isStatusLocked ? Number(executionData?.patient_rating || 0) : Number(patientRating || 0);
        const showSavedSignaturePreview = Boolean(savedSigUrl) && (!resignMode || isStatusLocked) && !digitalSignature;
        const isRatedReady = Number(patientRating || 0) >= 1;
        const isSignedReady = Boolean(digitalSignature) || (Boolean(executionData?.digital_signature) && !resignMode);
        const isBothReady = isRatedReady && isSignedReady;
        const activeDisplayStar = hoverRating || patientRating;
        const readOnlyFeedback = isStatusLocked || !canExecute;

        return (
          <div
            ref={feedbackSectionRef}
            className={`bg-white rounded-3xl p-5 sm:p-6 border shadow-xs space-y-5 transition-all ${
              feedbackErrorHighlight ? 'border-rose-400 ring-2 ring-rose-500/20' : 'border-slate-200/80'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 shadow-sm shadow-amber-500/25 flex items-center justify-center text-white shrink-0">
                  <Star className="w-4 h-4 fill-white text-white" />
                </div>
                <div>
                  <h3 className="text-xs sm:text-sm font-bold uppercase tracking-wider text-slate-900">
                    Patient Service Rating, Feedback &amp; Digital Signature
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {readOnlyFeedback
                      ? 'Recorded patient service rating, feedback, and authorized digital signature.'
                      : 'Ask the patient for their service rating (1-5 stars), feedback, and digitally sign before saving execution.'}
                  </p>
                </div>
              </div>

              {!readOnlyFeedback && (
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
                      <span>Ready to Save Execution (2/2)</span>
                    </>
                  ) : (
                    <span>{(isRatedReady ? 1 : 0) + (isSignedReady ? 1 : 0)}/2 Required Before Save Execution</span>
                  )}
                </span>
              )}
            </div>

            <div className="space-y-4">
              {/* Row 1: 5-Star Rating + Larger Patient Feedback Input Directly Below */}
              <div className="flex flex-col justify-between p-4 sm:p-5 rounded-2xl bg-gradient-to-br from-amber-50/60 via-white to-orange-50/40 border border-amber-200/70 space-y-4">
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <div className="w-7 h-7 rounded-lg bg-amber-100 text-amber-700 border border-amber-200 flex items-center justify-center shrink-0">
                        <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-600" />
                      </div>
                      <div>
                        <span className="text-xs font-bold text-slate-900 block">
                          Patient Service Rating {!readOnlyFeedback && <span className="text-rose-500">*</span>}
                        </span>
                        <span className="text-[10px] text-slate-500">Ask patient to rate this service</span>
                      </div>
                    </div>
                    {displayRating > 0 && (
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300 shrink-0">
                        {displayRating}/5 {RATING_LABELS[displayRating] ? `• ${RATING_LABELS[displayRating]}` : ''}
                      </span>
                    )}
                  </div>

                  {readOnlyFeedback ? (
                    displayRating > 0 ? (
                      <div className="flex items-center justify-center py-4 bg-white rounded-xl border border-amber-100 shadow-2xs">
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
                      <div className="flex items-center justify-center p-4 bg-white rounded-xl border border-slate-200 text-xs text-slate-400 italic">
                        No patient rating recorded.
                      </div>
                    )
                  ) : (
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-1.5 px-3 py-3.5 rounded-xl bg-white border border-amber-200/80 shadow-inner">
                        {[1, 2, 3, 4, 5].map((star) => {
                          const active = star <= activeDisplayStar;
                          return (
                            <button
                              key={star}
                              type="button"
                              onClick={() => handleSelectRating(star)}
                              onMouseEnter={() => setHoverRating(star)}
                              onMouseLeave={() => setHoverRating(0)}
                              title={`${star} Star${star > 1 ? 's' : ''} - ${RATING_LABELS[star]}`}
                              className={`flex-1 py-2 rounded-xl flex flex-col items-center justify-center gap-1 transition-all cursor-pointer focus:outline-hidden ${
                                active ? 'bg-amber-50/90 scale-105' : 'hover:bg-slate-50'
                              }`}
                            >
                              <Star
                                className={`w-7 h-7 sm:w-8 sm:h-8 transition-all ${
                                  active
                                    ? 'text-amber-400 fill-amber-400 drop-shadow-xs'
                                    : 'text-slate-300 hover:text-amber-300'
                                }`}
                              />
                              <span className={`text-[10px] font-bold ${active ? 'text-amber-700' : 'text-slate-400'}`}>
                                {star}★
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] px-1">
                        <span className="text-slate-500">
                          {activeDisplayStar > 0 ? (
                            <strong className={activeDisplayStar >= 3 ? 'text-emerald-700' : 'text-rose-600'}>
                              Selected: {activeDisplayStar} Star{activeDisplayStar > 1 ? 's' : ''} ({RATING_LABELS[activeDisplayStar]}) •{' '}
                              {activeDisplayStar >= 3 ? 'Full Commission Eligible' : 'Below 3★ (₹0 Commission)'}
                            </strong>
                          ) : (
                            '3★, 4★, 5★ = Full Service Commission • Below 3★ = ₹0 Commission'
                          )}
                        </span>
                        {isRatedReady && (
                          <span className="inline-flex items-center gap-1 font-bold text-emerald-700">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Selected
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Patient Feedback Input (Larger box directly below Rating) */}
                <div className="pt-3 border-t border-amber-200/70 space-y-1.5">
                  <label className="text-[11px] font-bold text-slate-800 flex items-center gap-1.5">
                    <MessageSquare className="w-3.5 h-3.5 text-amber-600" />
                    <span>Patient Feedback</span>
                    <span className="text-[10px] font-normal text-slate-400">(Optional)</span>
                  </label>
                  {readOnlyFeedback ? (
                    <div className="p-3.5 rounded-xl bg-white border border-slate-200 text-xs text-slate-700 min-h-[96px]">
                      {executionData?.patient_feedback ? (
                        <p className="leading-relaxed">&ldquo;{executionData.patient_feedback}&rdquo;</p>
                      ) : (
                        <span className="text-slate-400 italic">No patient feedback recorded.</span>
                      )}
                    </div>
                  ) : (
                    <textarea
                      rows={4}
                      value={patientFeedback}
                      onChange={(e) => setPatientFeedback(e.target.value)}
                      placeholder="Write patient's feedback about this service..."
                      className="w-full min-h-[110px] px-3.5 py-3 text-xs bg-white border border-amber-200/90 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 text-slate-800 placeholder:text-slate-400 resize-y"
                    />
                  )}
                </div>
              </div>

              {/* Row 2: Digital Signature */}
              <div className="flex flex-col justify-between p-4 sm:p-5 rounded-2xl bg-slate-50/70 border border-slate-200/80 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-lg bg-indigo-100 text-indigo-700 border border-indigo-200 flex items-center justify-center shrink-0">
                      <PenTool className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <span className="text-xs font-bold text-slate-900 block">
                        Digital Signature {!readOnlyFeedback && <span className="text-rose-500">*</span>}
                      </span>
                      <span className="text-[10px] text-slate-500">
                        Sign in the box below using mouse or touch
                      </span>
                    </div>
                  </div>
                  {showSavedSignaturePreview && !readOnlyFeedback && (
                    <button
                      type="button"
                      onClick={() => {
                        setResignMode(true);
                        setDigitalSignature('');
                      }}
                      className="px-2.5 py-1 rounded-lg bg-white hover:bg-indigo-50 border border-indigo-200 text-indigo-700 text-[10px] font-bold cursor-pointer transition-colors"
                    >
                      Re-sign
                    </button>
                  )}
                </div>

                {showSavedSignaturePreview ? (
                  <div className="flex-1 flex flex-col justify-between gap-2">
                    <div className="p-3 bg-white rounded-xl border border-emerald-200 flex items-center justify-center min-h-[148px]">
                      <img src={savedSigUrl} alt="Digital Signature" className="max-h-32 w-auto object-contain" />
                    </div>
                    {(executionData?.signed_by_name || executionData?.signed_at) && (
                      <div className="text-[11px] text-slate-500 flex items-center justify-between px-1">
                        <span>
                          Signed by: <strong className="text-slate-700">{executionData.signed_by_name || 'Authorized'}</strong>
                        </span>
                        {executionData.signed_at && (
                          <span className="font-mono text-[10px]">
                            {new Date(executionData.signed_at).toLocaleString('en-IN')}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                ) : readOnlyFeedback ? (
                  <div className="flex-1 flex items-center justify-center p-4 bg-white rounded-xl border border-slate-200 text-xs text-slate-400 italic min-h-[148px]">
                    No digital signature recorded.
                  </div>
                ) : (
                  <div className="flex-1">
                    <SignaturePad
                      value={digitalSignature}
                      onChange={(dataUrl) => {
                        setDigitalSignature(dataUrl);
                        if (dataUrl) setFeedbackErrorHighlight(false);
                      }}
                    />
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* 4. SAVE EXECUTION ACTION BAR */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-200 flex items-center justify-center shrink-0">
            <ClipboardCheck className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900">
              {isCounselling ? 'Save Counselling Execution' : 'Save Service Execution'}
            </h4>
            <p className="text-xs text-slate-500">
              {isStatusLocked ? (
                <>
                  Execution Status:{' '}
                  <strong className="text-slate-800 capitalize">
                    {activeExecStatus === 'completed' ? 'Saved / Completed' : activeExecStatus}
                  </strong>
                  <span className="text-slate-400 ml-1.5 font-medium">(Finalized)</span>
                </>
              ) : (
                'Complete Rating & Digital Signature above and click Save to record this execution.'
              )}
            </p>
          </div>
        </div>

        {isStatusLocked ? (
          <div className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-xl bg-slate-100 text-slate-500 border border-slate-200 shadow-xs cursor-not-allowed">
            <Lock className="w-4 h-4 text-slate-400" />
            <span>Execution Saved ({activeExecStatus === 'completed' ? 'Completed' : 'Cancelled'})</span>
          </div>
        ) : canExecute ? (
          <button
            type="button"
            disabled={isUpdatingStatus}
            onClick={handleSaveExecution}
            className="inline-flex items-center justify-center gap-2 px-6 py-2.5 text-xs font-bold text-white bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 rounded-xl transition-all shadow-sm cursor-pointer disabled:opacity-50"
          >
            {isUpdatingStatus ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>{isUpdatingStatus ? 'Saving...' : 'Save Execution'}</span>
          </button>
        ) : (
          <span className="text-xs text-slate-400 italic">
            {isSuperAdmin
              ? 'SuperAdmin View-Only (Executions are created/updated from Clinic Admin Panel)'
              : 'View-only access (Execute permission required)'}
          </span>
        )}
      </div>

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
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                      commissionMode === 'give' ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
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
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                      commissionMode === 'none' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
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
                          .filter((st) => !sessPartners.some((sp) => Number(sp.partner_id || sp.staff_id || 0) === Number(st.id)))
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
                    <div className="text-[11px] font-bold text-slate-600">Added Staff ({sessPartners.length})</div>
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

      {/* Lightbox Image Zoom */}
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
            <img src={lightboxImage} alt="Zoomed Record" className="w-full h-auto max-h-[85vh] object-contain rounded-xl" />
          </div>
        </div>
      )}

      {/* Package Invoice Modal */}
      <AppointmentReceiptModal
        isOpen={receiptModal.isOpen}
        onClose={() => setReceiptModal({ isOpen: false, appointment: null })}
        appointment={receiptModal.appointment}
        type="master"
      />
    </div>
  );
}
