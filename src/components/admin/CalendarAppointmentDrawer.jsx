import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Repeat,
  FileText,
  CreditCard,
  Save,
  X,
  Plus,
  Trash2,
  Loader2,
  ExternalLink,
} from 'lucide-react';
import adminMasterAppointmentService from '../../services/adminMasterAppointmentService';
import AppointmentCollectionModal from './AppointmentCollectionModal';
import AppointmentReceiptModal from './AppointmentReceiptModal';
import { TableLoadingRows, TableFetchOverlay } from '../TableLoader';
import { useToast } from '../../context/ToastContext';

const DURATION_OPTIONS = [
  { value: 15, label: '15 mins' },
  { value: 30, label: '30 mins' },
  { value: 45, label: '45 mins' },
  { value: 60, label: '1 hour' },
  { value: 90, label: '1.5 hours' },
  { value: 120, label: '2 hours' },
];

const REQUEST_OPTIONS = ['Any', 'Specific Staff', 'Female Therapist', 'Male Therapist'];
const ROOM_OPTIONS = ['N/A', 'Room 1', 'Room 2', 'Room 3', 'Laser Suite', 'Consultation Room', 'OT Room'];

// Build 15-min time options from 07:00 to 21:45
const TIME_OPTIONS = (() => {
  const opts = [];
  for (let h = 7; h <= 21; h++) {
    for (let m = 0; m < 60; m += 15) {
      const val = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
      const period = h >= 12 ? 'PM' : 'AM';
      const h12 = h % 12 || 12;
      opts.push({ value: val, label: `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${period}` });
    }
  }
  return opts;
})();

const normalizeTime24 = (timeStr) => {
  if (!timeStr) return '10:00';
  const m = String(timeStr).trim().match(/^(\d{1,2}):(\d{2})/);
  if (!m) return '10:00';
  return `${String(parseInt(m[1], 10)).padStart(2, '0')}:${m[2]}`;
};

const addMinutesToTime12h = (timeStr, durationMins = 60) => {
  const norm = normalizeTime24(timeStr);
  const [h, m] = norm.split(':').map(Number);
  const total = h * 60 + m + Number(durationMins || 60);
  const endH24 = Math.floor(total / 60) % 24;
  const endM = total % 60;
  const period = endH24 >= 12 ? 'PM' : 'AM';
  const h12 = endH24 % 12 || 12;
  return `${String(h12).padStart(2, '0')}:${String(endM).padStart(2, '0')} ${period}`;
};

const addMinutesToTime24 = (timeStr, durationMins = 60) => {
  const norm = normalizeTime24(timeStr);
  const [h, m] = norm.split(':').map(Number);
  const total = Math.min(21 * 60 + 30, h * 60 + m + Number(durationMins || 60));
  const endH24 = Math.floor(total / 60) % 24;
  const endM = total % 60;
  return `${String(endH24).padStart(2, '0')}:${String(endM).padStart(2, '0')}`;
};

const formatTime12h = (timeStr) => {
  if (!timeStr) return '—';
  const norm = normalizeTime24(timeStr);
  const [h, m] = norm.split(':').map(Number);
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${period}`;
};

const formatDurationLabel = (mins) => {
  const found = DURATION_OPTIONS.find((d) => Number(d.value) === Number(mins));
  return found ? found.label : `${mins || 60} mins`;
};

export default function CalendarAppointmentDrawer({
  session,
  staffList = [],
  servicesTree = [],
  isStaff = false,
  onClose,
  onRefresh,
  onSelectSession,
}) {
  const navigate = useNavigate();
  const toast = useToast();

  const [activeSubTab, setActiveSubTab] = useState('service'); // 'service' | 'package'
  const [saving, setSaving] = useState(false);

  // Full master appointment details (for payments, package summary, sessions table)
  const [masterDetail, setMasterDetail] = useState(null);
  const [loadingMaster, setLoadingMaster] = useState(false);

  // Editable form states
  const [serviceId, setServiceId] = useState('');
  const [price, setPrice] = useState('0');
  const [requestPref, setRequestPref] = useState('Any');
  const [staffId, setStaffId] = useState('');
  const [startTime, setStartTime] = useState('10:00');
  const [durationMins, setDurationMins] = useState(60);
  const [room, setRoom] = useState('N/A');
  const [status, setStatus] = useState('pending');

  // Guest editable fields
  const [guestMobile, setGuestMobile] = useState('');
  const [guestEmail, setGuestEmail] = useState('');
  const [guestGender, setGuestGender] = useState('');

  // Action Modals
  const [showRepeatModal, setShowRepeatModal] = useState(false);
  const [repeatForm, setRepeatForm] = useState({
    repeat_date: '',
    repeat_time: '10:00',
    staff_id: '',
    repeat_count: 1,
    interval_days: 7,
  });
  const [repeating, setRepeating] = useState(false);

  const [showNoteModal, setShowNoteModal] = useState(false);
  const [noteForm, setNoteForm] = useState({ master_notes: '', session_notes: '' });
  const [savingNote, setSavingNote] = useState(false);

  // Collection & Receipt Modals
  const [showCollectionModal, setShowCollectionModal] = useState(false);
  const [receiptModal, setReceiptModal] = useState({ isOpen: false, payment: null, type: 'payment' });

  // Flatten active services for dropdown
  const flatServices = useMemo(() => {
    const list = [];
    (servicesTree || []).forEach((cat) => {
      (cat.children || []).forEach((sub) => {
        (sub.services || []).forEach((svc) => {
          list.push({
            id: svc.id,
            name: svc.name,
            price: svc.price,
            categoryName: cat.name,
            subCategoryName: sub.name,
          });
        });
      });
    });
    return list;
  }, [servicesTree]);

  // Sync form states when active session changes
  useEffect(() => {
    if (!session) return;
    const customer = session.master_appointment?.customer || {};
    const feeVal = session.consultation_fee ?? session.service?.price ?? session.payment_amount ?? 0;
    const activeStaff = session.executed_by_staff_id || session.staff_id || '';
    const normStart = normalizeTime24(session.session_time);

    setServiceId(session.service_id ? String(session.service_id) : '');
    setPrice(String(feeVal));
    setRequestPref(session.request_preference || 'Any');
    setStaffId(activeStaff ? String(activeStaff) : '');
    setStartTime(normStart);
    setDurationMins(Number(session.duration_minutes || 60));
    setRoom(session.room || 'N/A');
    setStatus(session.status || 'pending');

    setGuestMobile(customer.mobile || '');
    setGuestEmail(customer.email || '');
    setGuestGender(customer.gender || '');

    setNoteForm({
      master_notes: session.master_appointment?.notes || '',
      session_notes: session.session_notes || '',
    });

    const baseDate = session.session_date ? String(session.session_date).slice(0, 10) : new Date().toISOString().split('T')[0];
    const nextWeekDate = (() => {
      const d = new Date(`${baseDate}T00:00:00`);
      d.setDate(d.getDate() + 7);
      return d.toISOString().split('T')[0];
    })();
    setRepeatForm({
      repeat_date: nextWeekDate,
      repeat_time: normStart,
      staff_id: activeStaff ? String(activeStaff) : '',
      repeat_count: 1,
      interval_days: 7,
    });
  }, [session]);

  // Load full master appointment details when master_appointment_id changes
  useEffect(() => {
    const masterId = session?.master_appointment_id;
    if (!masterId || isStaff) {
      setMasterDetail(null);
      return;
    }
    let mounted = true;
    setLoadingMaster(true);
    adminMasterAppointmentService.get(masterId)
      .then((res) => {
        if (mounted && res?.success && res.data) {
          setMasterDetail(res.data);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (mounted) setLoadingMaster(false);
      });
    return () => {
      mounted = false;
    };
  }, [session?.master_appointment_id, isStaff]);

  // Build time dropdown ensuring current startTime is always present even if off-15m grid
  const timeDropdownOptions = useMemo(() => {
    if (TIME_OPTIONS.some((t) => t.value === startTime)) return TIME_OPTIONS;
    return [{ value: startTime, label: formatTime12h(startTime) }, ...TIME_OPTIONS];
  }, [startTime]);

  if (!session) return null;

  const master = masterDetail || session.master_appointment || {};
  const customer = master.customer || session.master_appointment?.customer || {};
  const nameParts = String(customer.name || 'Patient').trim().split(/\s+/);
  const firstName = nameParts[0] || '';
  const lastName = nameParts.slice(1).join(' ') || '—';
  const masterSessions = Array.isArray(master.sessions) && master.sessions.length > 0
    ? master.sessions
    : (session.master_appointment?.sessions || [session]);

  const totalServicesFee = masterSessions.reduce(
    (sum, s) => sum + Number(s.consultation_fee ?? s.service?.price ?? s.payment_amount ?? 0),
    0
  );
  const totalPaid = Number(master.total_paid ?? 0);
  const totalDiscount = Number(master.total_discount ?? 0);
  const balanceRemaining = Math.max(0, Number((totalServicesFee - (totalPaid + totalDiscount)).toFixed(2)));
  const endTimeLabel = addMinutesToTime12h(startTime, durationMins);

  const handleServiceSelect = (newSvcId) => {
    setServiceId(newSvcId);
    const found = flatServices.find((sv) => String(sv.id) === String(newSvcId));
    if (found && found.price !== undefined) {
      setPrice(String(found.price));
    }
  };

  // SAVE edits to session + guest details
  const handleSave = async () => {
    if (isStaff) return;
    setSaving(true);
    try {
      const selectedSvc = flatServices.find((sv) => String(sv.id) === String(serviceId));
      const payload = {
        service_id: serviceId ? Number(serviceId) : session.service_id,
        treatment_details: selectedSvc ? selectedSvc.name : session.treatment_details,
        consultation_fee: Number(price || 0),
        request_preference: requestPref || 'Any',
        staff_id: staffId ? Number(staffId) : session.staff_id,
        session_time: startTime,
        duration_minutes: Number(durationMins || 60),
        room: room === 'N/A' ? null : room,
        status,
        customer_mobile: guestMobile || undefined,
        customer_email: guestEmail || undefined,
        customer_gender: guestGender || undefined,
      };
      const res = await adminMasterAppointmentService.updateSession(session.id, payload);
      toast.success(res.message || 'Appointment details saved.');
      if (onRefresh) await onRefresh();
      // Reload masterDetail too
      if (session.master_appointment_id) {
        const refreshedMaster = await adminMasterAppointmentService.get(session.master_appointment_id).catch(() => null);
        if (refreshedMaster?.success) setMasterDetail(refreshedMaster.data);
      }
    } catch (err) {
      console.error(err);
      toast.error(err.response?.data?.message || 'Failed to save appointment changes.');
    } finally {
      setSaving(false);
    }
  };

  // DELETE a session row from the table
  const handleDeleteRowSession = async (targetSessionId) => {
    if (masterSessions.length <= 1) {
      toast.warning('Cannot delete the only service on this appointment. Use Cancelled status or delete the Master Appointment instead.');
      return;
    }
    try {
      await adminMasterAppointmentService.deleteSession(targetSessionId);
      toast.success('Service removed from appointment.');
      if (onRefresh) await onRefresh();
      if (String(targetSessionId) === String(session.id)) {
        onClose();
      } else if (session.master_appointment_id) {
        const refreshed = await adminMasterAppointmentService.get(session.master_appointment_id).catch(() => null);
        if (refreshed?.success) setMasterDetail(refreshed.data);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to remove service.');
    }
  };

  // OPEN DEDICATED ADD SERVICE PAGE
  const handleOpenAddServicePage = () => {
    const lastSes = masterSessions[masterSessions.length - 1] || session;
    const suggestedStart = addMinutesToTime24(lastSes.session_time || startTime, lastSes.duration_minutes || durationMins || 60);
    const dateParam = session.session_date ? String(session.session_date).slice(0, 10) : '';
    const params = new URLSearchParams({
      master_id: String(session.master_appointment_id),
      date: dateParam,
      time: suggestedStart,
      staff_id: String(staffId || session.staff_id || ''),
    });
    navigate(`/admin/appointments/calendar/add-service?${params.toString()}`);
  };

  // REPEAT SESSION SUBMIT
  const handleRepeatSubmit = async (e) => {
    e.preventDefault();
    if (!repeatForm.repeat_date) {
      toast.error('Please pick a repeat date.');
      return;
    }
    setRepeating(true);
    try {
      const res = await adminMasterAppointmentService.repeatSession(session.id, {
        repeat_date: repeatForm.repeat_date,
        repeat_time: repeatForm.repeat_time,
        staff_id: repeatForm.staff_id ? Number(repeatForm.staff_id) : undefined,
        repeat_count: Number(repeatForm.repeat_count || 1),
        interval_days: Number(repeatForm.interval_days || 7),
        duration_minutes: Number(durationMins || 60),
        room: room === 'N/A' ? null : room,
      });
      toast.success(res.message || 'Repeated session(s) scheduled.');
      setShowRepeatModal(false);
      if (onRefresh) await onRefresh();
      if (session.master_appointment_id) {
        const refreshed = await adminMasterAppointmentService.get(session.master_appointment_id).catch(() => null);
        if (refreshed?.success) setMasterDetail(refreshed.data);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to repeat appointment.');
    } finally {
      setRepeating(false);
    }
  };

  // ADD NOTE SUBMIT
  const handleSaveNote = async (e) => {
    e.preventDefault();
    setSavingNote(true);
    try {
      await adminMasterAppointmentService.updateSession(session.id, {
        session_notes: noteForm.session_notes,
        master_notes: noteForm.master_notes,
      });
      toast.success('Notes saved successfully.');
      setShowNoteModal(false);
      if (onRefresh) await onRefresh();
      if (session.master_appointment_id) {
        const refreshed = await adminMasterAppointmentService.get(session.master_appointment_id).catch(() => null);
        if (refreshed?.success) setMasterDetail(refreshed.data);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save notes.');
    } finally {
      setSavingNote(false);
    }
  };

  const guestStats = session.guest_stats || {};

  return (
    <>
      <div className="bg-white rounded-2xl border border-slate-200 shadow-lg overflow-hidden animate-in slide-in-from-bottom-4 duration-200">
        {/* TOP HEADER BAR (Matches Image 1) */}
        <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Guest</span>
            <span className="h-4 w-px bg-slate-300" />
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-900">Appointment Info</span>
              <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
                #{master.appointment_number || `APT-${session.master_appointment_id}`} • S#{session.session_number}
              </span>
              {!isStaff && (
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  className="text-[11px] font-bold uppercase px-2 py-0.5 rounded border border-slate-200 bg-white text-slate-700 focus:outline-none focus:ring-1 focus:ring-blue-500"
                >
                  <option value="pending">Pending</option>
                  <option value="in_progress">In Progress</option>
                  <option value="completed">Completed</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              )}
            </div>
          </div>

          {/* RIGHT ACTION BUTTONS: Repeat, Add Note, Take Payment, Save, Close */}
          <div className="flex flex-wrap items-center gap-2">
            {!isStaff && (
              <>
                <button
                  type="button"
                  onClick={() => setShowRepeatModal(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-md shadow-xs transition-colors cursor-pointer"
                >
                  <Repeat className="w-3.5 h-3.5" />
                  <span>Repeat</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowNoteModal(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-md shadow-xs transition-colors cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Add Note</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowCollectionModal(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-md shadow-xs transition-colors cursor-pointer"
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  <span>Take Payment</span>
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md shadow-xs transition-colors disabled:opacity-60 cursor-pointer"
                >
                  {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  <span>Save</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              title="Close Appointment Info"
              className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-200/70 rounded-md transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 3-COLUMN SPLIT BODY (Matches Image 1 - Zero Overflow) */}
        <div className="grid grid-cols-1 lg:grid-cols-[232px_244px_minmax(0,1fr)] divide-y lg:divide-y-0 lg:divide-x divide-slate-200 text-xs">
          {/* LEFT COLUMN: GUEST INFO */}
          <div className="min-w-0 p-3 space-y-2 bg-white">
            <div className="grid grid-cols-[54px_minmax(0,1fr)] items-center gap-x-2 gap-y-1">
              <label className="text-[11px] font-medium text-slate-600 truncate">Mobile <span className="text-rose-500">*</span></label>
              <input
                type="text"
                value={guestMobile}
                onChange={(e) => setGuestMobile(e.target.value)}
                disabled={isStaff}
                className="w-full min-w-0 px-2 py-1 border border-slate-200 rounded text-[11px] text-slate-800 bg-slate-50/70 focus:bg-white focus:outline-none focus:border-blue-500"
              />
              <label className="text-[11px] font-medium text-slate-600 truncate">First <span className="text-rose-500">*</span></label>
              <input
                type="text"
                value={firstName}
                readOnly
                className="w-full min-w-0 px-2 py-1 border border-slate-200 rounded text-[11px] text-slate-700 bg-slate-50"
              />
              <label className="text-[11px] font-medium text-slate-600 truncate">Last <span className="text-rose-500">*</span></label>
              <input
                type="text"
                value={lastName}
                readOnly
                className="w-full min-w-0 px-2 py-1 border border-slate-200 rounded text-[11px] text-slate-700 bg-slate-50"
              />
              <label className="text-[11px] font-medium text-slate-600 truncate">Code</label>
              <input
                type="text"
                value={customer.id ? `PAT-${String(customer.id).padStart(4, '0')}` : '—'}
                readOnly
                className="w-full min-w-0 px-2 py-1 border border-slate-200 rounded text-[11px] font-mono text-slate-700 bg-slate-50"
              />
              <label className="text-[11px] font-medium text-slate-600 truncate">Email</label>
              <input
                type="email"
                value={guestEmail}
                onChange={(e) => setGuestEmail(e.target.value)}
                disabled={isStaff}
                className="w-full min-w-0 px-2 py-1 border border-slate-200 rounded text-[11px] text-slate-800 bg-slate-50/70 focus:bg-white focus:outline-none focus:border-blue-500"
              />
              <label className="text-[11px] font-medium text-slate-600 truncate">Gender</label>
              <select
                value={guestGender}
                onChange={(e) => setGuestGender(e.target.value)}
                disabled={isStaff}
                className="w-full min-w-0 px-2 py-1 border border-slate-200 rounded text-[11px] text-slate-800 bg-white focus:outline-none focus:border-blue-500"
              >
                <option value="">Select</option>
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Other">Other</option>
              </select>
              <label className="text-[11px] font-medium text-slate-600 truncate">Referral</label>
              <input
                type="text"
                value={master.sales_team?.name ? `${master.sales_team.name}` : 'Walk-in / Direct'}
                readOnly
                className="w-full min-w-0 px-2 py-1 border border-slate-200 rounded text-[11px] text-slate-700 bg-slate-50"
              />
            </div>

            <div className="pt-1.5 border-t border-slate-100 grid grid-cols-[72px_minmax(0,1fr)] gap-y-0.5 text-[11px]">
              <span className="text-slate-500">Total Visits</span>
              <span className="font-bold text-slate-800 truncate">{guestStats.total_visits ?? 1}</span>
              <span className="text-slate-500">Last Visit</span>
              <span className="font-medium text-blue-600 truncate">{guestStats.last_visit || session.session_date?.slice(0, 10) || '—'}</span>
              <span className="text-slate-500">Consultant</span>
              <span className="font-semibold text-slate-800 truncate">{session.staff?.name || 'Unassigned'}</span>
              <span className="text-slate-500">Open Apps</span>
              <span className="font-bold text-slate-800 truncate">{guestStats.open_apps ?? masterSessions.filter((s) => ['pending', 'in_progress'].includes(s.status)).length}</span>
            </div>

            {!isStaff && (
              <div className="pt-1 flex items-center gap-4 text-[11px] font-semibold">
                {customer.id && (
                  <button
                    type="button"
                    onClick={() => navigate(`/admin/customers/${customer.id}/edit`)}
                    className="text-blue-600 hover:underline cursor-pointer"
                  >
                    Profile
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const isCns =
                      master?.booking_type === 'counselling' ||
                      session?.master_appointment?.booking_type === 'counselling' ||
                      String(master?.appointment_number || '').startsWith('CNS-');
                    navigate(
                      `${isCns ? '/admin/counselling' : '/admin/appointments'}/${session.master_appointment_id}`,
                      { state: { from: '/admin/appointments/calendar' } }
                    );
                  }}
                  className="text-blue-600 hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>Master File</span>
                  <ExternalLink className="w-3 h-3" />
                </button>
              </div>
            )}
          </div>

          {/* MIDDLE COLUMN: SERVICE / PACKAGE FORM */}
          <div className="min-w-0 p-3 bg-white flex flex-col justify-between">
            <div>
              {/* Tabs: Service | Package */}
              <div className="flex items-center border-b border-slate-200 mb-2">
                <button
                  type="button"
                  onClick={() => setActiveSubTab('service')}
                  className={`flex-1 pb-1.5 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
                    activeSubTab === 'service'
                      ? 'border-blue-600 text-blue-700'
                      : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Service
                </button>
                <button
                  type="button"
                  onClick={() => setActiveSubTab('package')}
                  className={`flex-1 pb-1.5 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
                    activeSubTab === 'package'
                      ? 'border-blue-600 text-blue-700'
                      : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Package
                </button>
              </div>

              {activeSubTab === 'service' ? (
                <div className="grid grid-cols-[64px_minmax(0,1fr)] items-center gap-x-2 gap-y-1">
                  <label className="text-[11px] font-medium text-slate-600 truncate">Service</label>
                  <select
                    value={serviceId}
                    onChange={(e) => handleServiceSelect(e.target.value)}
                    disabled={isStaff}
                    className="w-full min-w-0 px-2 py-1 border border-slate-200 rounded text-[11px] text-slate-800 bg-white focus:outline-none focus:border-blue-500"
                  >
                    <option value="">{session.treatment_details || 'Select Service'}</option>
                    {flatServices.map((sv) => (
                      <option key={sv.id} value={sv.id}>
                        {sv.name}
                      </option>
                    ))}
                  </select>

                  <label className="text-[11px] font-medium text-slate-600 truncate">Price (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    disabled={isStaff}
                    className="w-full min-w-0 px-2 py-1 border border-slate-200 rounded text-[11px] font-semibold text-slate-800 bg-white focus:outline-none focus:border-blue-500"
                  />

                  <label className="text-[11px] font-medium text-slate-600 truncate">Request</label>
                  <select
                    value={requestPref}
                    onChange={(e) => setRequestPref(e.target.value)}
                    disabled={isStaff}
                    className="w-full min-w-0 px-2 py-1 border border-slate-200 rounded text-[11px] text-slate-800 bg-white focus:outline-none focus:border-blue-500"
                  >
                    {REQUEST_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>

                  <label className="text-[11px] font-medium text-slate-600 truncate">Consultant</label>
                  <select
                    value={staffId}
                    onChange={(e) => setStaffId(e.target.value)}
                    disabled={isStaff}
                    className="w-full min-w-0 px-2 py-1 border border-slate-200 rounded text-[11px] text-slate-800 bg-white focus:outline-none focus:border-blue-500"
                  >
                    <option value="">Select Consultant</option>
                    {staffList.map((st) => (
                      <option key={st.id} value={st.id}>{st.name}</option>
                    ))}
                  </select>

                  <label className="text-[11px] font-medium text-slate-600 truncate">Start</label>
                  <select
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    disabled={isStaff}
                    className="w-full min-w-0 px-2 py-1 border border-slate-200 rounded text-[11px] text-slate-800 bg-white focus:outline-none focus:border-blue-500"
                  >
                    {timeDropdownOptions.map((t) => (
                      <option key={t.value} value={t.value}>{t.label}</option>
                    ))}
                  </select>

                  <label className="text-[11px] font-medium text-slate-600 truncate">Duration</label>
                  <select
                    value={durationMins}
                    onChange={(e) => setDurationMins(Number(e.target.value))}
                    disabled={isStaff}
                    className="w-full min-w-0 px-2 py-1 border border-slate-200 rounded text-[11px] text-slate-800 bg-white focus:outline-none focus:border-blue-500"
                  >
                    {DURATION_OPTIONS.map((d) => (
                      <option key={d.value} value={d.value}>{d.label}</option>
                    ))}
                  </select>

                  <label className="text-[11px] font-medium text-slate-600 truncate">End</label>
                  <input
                    type="text"
                    value={endTimeLabel}
                    readOnly
                    className="w-full min-w-0 px-2 py-1 border border-slate-200 rounded text-[11px] text-slate-500 bg-slate-50"
                  />

                  <label className="text-[11px] font-medium text-slate-600 truncate">Room</label>
                  <select
                    value={room}
                    onChange={(e) => setRoom(e.target.value)}
                    disabled={isStaff}
                    className="w-full min-w-0 px-2 py-1 border border-slate-200 rounded text-[11px] text-slate-800 bg-white focus:outline-none focus:border-blue-500"
                  >
                    {ROOM_OPTIONS.map((r) => (
                      <option key={r} value={r}>{r}</option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="space-y-2.5 text-xs">
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Appointment Date</span>
                      <span className="font-semibold text-slate-800">{master.appointment_date || session.session_date?.slice(0, 10)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Total Sessions</span>
                      <span className="font-bold text-slate-800">{masterSessions.length}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Total Package Value</span>
                      <span className="font-bold text-slate-900">₹{totalServicesFee.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Total Paid</span>
                      <span className="font-bold text-emerald-700">₹{totalPaid.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                    </div>
                    <div className="flex justify-between border-t border-slate-200 pt-1">
                      <span className="font-semibold text-slate-700">Balance Due</span>
                      <span className="font-bold text-rose-600">₹{balanceRemaining.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                    </div>
                  </div>
                  {(master.notes || session.session_notes) && (
                    <div className="p-2.5 rounded-lg bg-amber-50/70 border border-amber-200 text-[11px] text-amber-900">
                      <span className="font-bold block mb-0.5">Notes:</span>
                      <p>{session.session_notes || master.notes}</p>
                    </div>
                  )}
                </div>
              )}
            </div>

            {!isStaff && (
              <button
                type="button"
                onClick={handleOpenAddServicePage}
                className="mt-3 w-full py-2 px-3 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-md shadow-xs transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Service</span>
              </button>
            )}
          </div>

          {/* RIGHT COLUMN: BOOKED SERVICES TABLE FOR THIS APPOINTMENT */}
          <div className="min-w-0 p-3 bg-white flex flex-col justify-between">
            <div className="min-w-0">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Scheduled Services in #{master.appointment_number || session.master_appointment_id}
                </span>
                {loadingMaster && <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />}
              </div>

              <div className="relative overflow-x-auto">
                <TableFetchOverlay isLoading={loadingMaster && masterSessions.length > 0} message="Fetching package services..." accent="blue" compact />
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead>
                    <tr className="border-b border-slate-200 font-bold text-slate-600 whitespace-nowrap">
                      {!isStaff && <th className="py-1.5 pr-1 w-6" />}
                      <th className="py-1.5 px-1.5">Service</th>
                      <th className="py-1.5 px-1">Request</th>
                      <th className="py-1.5 px-1">Consultant</th>
                      <th className="py-1.5 px-1 text-right">Price</th>
                      <th className="py-1.5 px-1">Room</th>
                      <th className="py-1.5 px-1">Start</th>
                      <th className="py-1.5 px-1">Duration</th>
                      <th className="py-1.5 pl-1">End</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {loadingMaster && masterSessions.length === 0 ? (
                      <TableLoadingRows colSpan={isStaff ? 8 : 9} message="Fetching package services..." rows={3} accent="blue" compact />
                    ) : (
                      masterSessions.map((row) => {
                      const isActiveRow = String(row.id) === String(session.id);
                      const rowFee = Number(row.consultation_fee ?? row.service?.price ?? row.payment_amount ?? 0);
                      const rowStaff = row.executed_by?.name || row.executedBy?.name || row.staff?.name || 'Unassigned';
                      const rowDur = row.duration_minutes || 60;
                      return (
                        <tr
                          key={row.id}
                          onClick={() => onSelectSession && onSelectSession(row)}
                          className={`cursor-pointer transition-colors ${
                            isActiveRow ? 'bg-blue-50/70 font-semibold' : 'hover:bg-slate-50'
                          }`}
                        >
                          {!isStaff && (
                            <td className="py-2 pr-1.5">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDeleteRowSession(row.id);
                                }}
                                title="Remove service"
                                className="p-1 text-slate-400 hover:text-rose-600 rounded cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          )}
                          <td className="py-2 px-1.5 text-slate-800 max-w-[125px]">
                            <div className="truncate font-semibold" title={row.service?.name || row.treatment_details}>
                              {row.service?.name || row.treatment_details || `Session #${row.session_number}`}
                            </div>
                            <div className="text-[10px] text-slate-400 uppercase whitespace-nowrap">{row.session_date?.slice(0, 10)} • {row.status?.replace('_', ' ')}</div>
                          </td>
                          <td className="py-2 px-1 text-slate-600 whitespace-nowrap">{row.request_preference || 'Any'}</td>
                          <td className="py-2 px-1 text-slate-700 max-w-[100px] truncate" title={rowStaff}>{rowStaff}</td>
                          <td className="py-2 px-1 text-right font-semibold text-slate-800 whitespace-nowrap">
                            {rowFee.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </td>
                          <td className="py-2 px-1 text-slate-600 whitespace-nowrap">{row.room || 'N/A'}</td>
                          <td className="py-2 px-1 text-slate-700 whitespace-nowrap">{formatTime12h(row.session_time)}</td>
                          <td className="py-2 px-1 text-slate-600 whitespace-nowrap">{formatDurationLabel(rowDur)}</td>
                          <td className="py-2 pl-1 text-slate-700 whitespace-nowrap">{addMinutesToTime12h(row.session_time, rowDur)}</td>
                        </tr>
                      );
                    }))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-slate-200 font-bold text-xs">
                      {!isStaff && <td />}
                      <td className="pt-2.5 px-1.5 text-slate-900">Total</td>
                      <td colSpan={2} />
                      <td className="pt-2.5 px-1.5 text-right text-rose-600 whitespace-nowrap">
                        ₹{totalServicesFee.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>
                      <td colSpan={4} className="pt-2.5 pl-1.5 text-right text-[11px] font-semibold whitespace-nowrap">
                        <span className={balanceRemaining <= 0 ? 'text-emerald-600' : 'text-amber-600'}>
                          {balanceRemaining <= 0 ? 'PAID IN FULL' : `Balance: ₹${balanceRemaining.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`}
                        </span>
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            {!isStaff && (master.notes || session.session_notes) && (
              <div className="mt-3 pt-2 border-t border-slate-100 text-[11px] text-slate-600 flex items-center justify-between">
                <span className="truncate">
                  <strong className="text-slate-800">Note:</strong> {session.session_notes || master.notes}
                </span>
                <button
                  type="button"
                  onClick={() => setShowNoteModal(true)}
                  className="text-blue-600 font-semibold hover:underline shrink-0 ml-2 cursor-pointer"
                >
                  Edit Note
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* REPEAT APPOINTMENT MODAL */}
      {showRepeatModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden">
            <div className="px-5 py-3.5 bg-blue-600 text-white flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-sm">
                <Repeat className="w-4 h-4" />
                <span>Repeat Service Session</span>
              </div>
              <button type="button" onClick={() => setShowRepeatModal(false)} className="p-1 hover:bg-white/10 rounded-lg cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleRepeatSubmit} className="p-5 space-y-3.5 text-xs">
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-700">
                Cloning <strong>{session.service?.name || session.treatment_details}</strong> for <strong>{customer.name}</strong>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Start Date</label>
                  <input
                    type="date"
                    min={new Date().toISOString().split('T')[0]}
                    value={repeatForm.repeat_date}
                    onChange={(e) => setRepeatForm((p) => ({ ...p, repeat_date: e.target.value }))}
                    required
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Time</label>
                  <select
                    value={repeatForm.repeat_time}
                    onChange={(e) => setRepeatForm((p) => ({ ...p, repeat_time: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
                  >
                    {timeDropdownOptions.map((t) => (
                      <option key={t.value} value={t.value}>{t.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Repeat Count</label>
                  <input
                    type="number"
                    min="1"
                    max="12"
                    value={repeatForm.repeat_count}
                    onChange={(e) => setRepeatForm((p) => ({ ...p, repeat_count: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Interval (Days)</label>
                  <input
                    type="number"
                    min="1"
                    max="90"
                    value={repeatForm.interval_days}
                    onChange={(e) => setRepeatForm((p) => ({ ...p, interval_days: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Consultant / Staff</label>
                <select
                  value={repeatForm.staff_id}
                  onChange={(e) => setRepeatForm((p) => ({ ...p, staff_id: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
                >
                  {staffList.map((st) => (
                    <option key={st.id} value={st.id}>{st.name}</option>
                  ))}
                </select>
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setShowRepeatModal(false)} className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={repeating} className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60">
                  {repeating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Schedule Repeat</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ADD NOTE MODAL */}
      {showNoteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden">
            <div className="px-5 py-3.5 bg-blue-600 text-white flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-sm">
                <FileText className="w-4 h-4" />
                <span>Appointment &amp; Session Notes</span>
              </div>
              <button type="button" onClick={() => setShowNoteModal(false)} className="p-1 hover:bg-white/10 rounded-lg cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveNote} className="p-5 space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Session Note (Service #{session.session_number})</label>
                <textarea
                  rows={3}
                  value={noteForm.session_notes}
                  onChange={(e) => setNoteForm((p) => ({ ...p, session_notes: e.target.value }))}
                  placeholder="Enter clinical instructions or session note..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Master Appointment Note</label>
                <textarea
                  rows={3}
                  value={noteForm.master_notes}
                  onChange={(e) => setNoteForm((p) => ({ ...p, master_notes: e.target.value }))}
                  placeholder="Overall appointment note..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setShowNoteModal(false)} className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={savingNote} className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60">
                  {savingNote && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Save Notes</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* TAKE PAYMENT MODAL (Uses Existing AppointmentCollectionModal) */}
      {!isStaff && showCollectionModal && (
        <AppointmentCollectionModal
          isOpen={showCollectionModal}
          onClose={() => setShowCollectionModal(false)}
          appointment={masterDetail || session.master_appointment}
          onPaymentSuccess={async (res) => {
            if (res?.appointment) setMasterDetail(res.appointment);
            if (onRefresh) await onRefresh();
          }}
          onOpenReceipt={(paymentData, apptData) => {
            setShowCollectionModal(false);
            setReceiptModal({
              isOpen: true,
              payment: paymentData,
              appointment: apptData || masterDetail || session.master_appointment,
              type: 'payment',
            });
          }}
        />
      )}

      {/* PAYMENT RECEIPT MODAL */}
      {receiptModal.isOpen && (
        <AppointmentReceiptModal
          isOpen={receiptModal.isOpen}
          onClose={() => setReceiptModal({ isOpen: false, payment: null, type: 'payment' })}
          appointment={receiptModal.appointment || masterDetail || session.master_appointment}
          payment={receiptModal.payment}
          type={receiptModal.type}
        />
      )}
    </>
  );
}
