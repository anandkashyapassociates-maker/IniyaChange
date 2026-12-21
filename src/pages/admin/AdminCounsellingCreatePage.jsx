import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate, useLocation, useSearchParams, Link, Navigate } from 'react-router-dom';
import {
  Stethoscope,
  User,
  ArrowLeft,
  Layers,
  AlertCircle,
  Loader2,
  Coins,
  HeartPulse,
  UserPlus,
  Save,
  Building2,
} from 'lucide-react';
import adminMasterAppointmentService from '../../services/adminMasterAppointmentService';
import PatientSelectDropdown from '../../components/admin/PatientSelectDropdown';
import { useToast } from '../../context/ToastContext';
import { useAdminAuth } from '../../features/auth/AdminAuthContext';

const getDefaultFutureTime = (offsetHours = 1) => {
  const d = new Date();
  d.setHours(d.getHours() + offsetHours);
  d.setMinutes(0);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
};

export default function AdminCounsellingCreatePage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const toast = useToast();
  const { user } = useAdminAuth();

  const isStaff =
    user?.role?.toLowerCase() === 'staff' ||
    user?.user_type?.toLowerCase() === 'staff' ||
    Boolean(user?.is_staff) ||
    user?.role === 'Staff Practitioner' ||
    Boolean(user?.staff_code);

  const [todayStr] = useState(() => new Date().toISOString().split('T')[0]);
  const preDate = location.state?.date || searchParams.get('date') || '';
  const preTime = location.state?.time || searchParams.get('time') || '';
  const preStaffId = location.state?.staff_id || searchParams.get('staff_id') || '';
  const fromCalendar = searchParams.get('from') === 'calendar' || Boolean(preTime);

  const [optionsLoading, setOptionsLoading] = useState(true);
  const [customers, setCustomers] = useState([]);
  const [staffList, setStaffList] = useState([]);
  const [gstPercentage, setGstPercentage] = useState(0);

  const [customerId, setCustomerId] = useState('');
  const [appointmentDate, setAppointmentDate] = useState(
    preDate && preDate >= todayStr ? preDate : todayStr
  );
  const [notes, setNotes] = useState('');

  const [sessions, setSessions] = useState(() => [
    {
      service_price: '0',
      session_time: preTime || getDefaultFutureTime(1),
      staff_id: preStaffId || '',
    },
  ]);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const selectedCustomer = useMemo(
    () => customers.find((c) => String(c.id) === String(customerId)) || null,
    [customers, customerId]
  );

  const subtotalCounsellingFee = useMemo(
    () => Number(sessions.reduce((sum, s) => sum + Number(s.service_price || 0), 0).toFixed(2)),
    [sessions]
  );

  const gstAmount = useMemo(
    () => (subtotalCounsellingFee > 0 ? Number(((subtotalCounsellingFee * Number(gstPercentage || 0)) / 100).toFixed(2)) : 0),
    [subtotalCounsellingFee, gstPercentage]
  );

  const totalCounsellingFee = useMemo(
    () => Number((subtotalCounsellingFee + gstAmount).toFixed(2)),
    [subtotalCounsellingFee, gstAmount]
  );

  useEffect(() => {
    if (isStaff) return;
    let isMounted = true;
    adminMasterAppointmentService.getOptions()
      .then((res) => {
        if (!isMounted) return;
        if (res.success && res.data) {
          const custs = res.data.customers || [];
          const stfs = res.data.staff || [];

          setCustomers(custs);
          setStaffList(stfs);
          if (res.data.service_gst_percentage !== undefined && res.data.service_gst_percentage !== null) {
            const g = Number(res.data.service_gst_percentage);
            if (!Number.isNaN(g)) setGstPercentage(g);
          }

          if (custs.length > 0) setCustomerId(String(custs[0].id));
          if (stfs.length > 0) {
            setSessions((prev) =>
              prev.map((s) => ({
                ...s,
                staff_id: s.staff_id || String(stfs[0].id),
              }))
            );
          }
        }
      })
      .catch((err) => {
        if (!isMounted) return;
        console.error('Failed to load counselling options:', err);
        toast.error('Failed to load patients and counsellor list.');
      })
      .finally(() => {
        if (isMounted) setOptionsLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [isStaff, toast]);

  if (isStaff) {
    return <Navigate to="/admin/my-appointments" replace />;
  }

  const handleSlotChange = (index, field, value) => {
    setSessions((prev) => {
      const copy = [...prev];
      copy[index] = { ...copy[index], [field]: value };
      return copy;
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!customerId) {
      setError('Please select a patient.');
      return;
    }
    if (!appointmentDate) {
      setError('Please select the Counselling Date.');
      return;
    }
    if (sessions.length === 0) {
      setError('Please add at least one counselling session.');
      return;
    }

    const now = new Date();
    for (let i = 0; i < sessions.length; i++) {
      const s = sessions[i];
      if (s.service_price === '' || isNaN(s.service_price) || Number(s.service_price) < 0) {
        setError(`Counselling #${i + 1}: Consultation Fee must be 0 or greater.`);
        return;
      }
      if (!s.staff_id) {
        setError(`Counselling #${i + 1}: Please assign a Doctor / Staff.`);
        return;
      }
      if (!s.session_time) {
        setError(`Counselling #${i + 1}: Please choose a time.`);
        return;
      }
      if (appointmentDate === todayStr) {
        const [h, m] = s.session_time.split(':').map(Number);
        const sessionTimeObj = new Date();
        sessionTimeObj.setHours(h, m, 0, 0);
        if (sessionTimeObj < now) {
          setError(`Counselling #${i + 1}: Time (${s.session_time}) cannot be in the past for today.`);
          return;
        }
      }
    }

    setSaving(true);
    try {
      const processedSessions = sessions.slice(0, 1).map((s) => ({
        service_id: null,
        consultation_fee: s.service_price !== '' ? Number(s.service_price) : 0,
        treatment_details: 'Counselling Consultation',
        session_date: appointmentDate,
        session_time: s.session_time,
        duration_minutes: 30,
        room: null,
        request_preference: 'Any',
        staff_id: Number(s.staff_id),
        staff_commission: 0,
      }));

      const formData = new FormData();
      formData.append('booking_type', 'counselling');
      formData.append('customer_id', String(Number(customerId)));
      formData.append('appointment_date', appointmentDate);
      formData.append('appointment_fees', String(totalCounsellingFee));
      formData.append('apply_gst', '1');
      formData.append('gst_percentage', String(gstPercentage));
      if (notes && notes.trim()) {
        formData.append('notes', notes.trim());
      }
      formData.append('sessions', JSON.stringify(processedSessions));

      const res = await adminMasterAppointmentService.create(formData);
      toast.success(res.message || 'Counselling session scheduled successfully!');

      if (fromCalendar) {
        const firstSesId = res?.data?.sessions?.[0]?.id || '';
        navigate(`/admin/appointments/calendar?date=${appointmentDate}${firstSesId ? `&session_id=${firstSesId}` : ''}`);
      } else {
        navigate('/admin/counselling');
      }
    } catch (err) {
      console.error('Counselling booking error:', err);
      let msg = 'Failed to schedule counselling session. Please check all fields.';
      if (err.response?.data?.errors) {
        const errorList = Object.values(err.response.data.errors).flat();
        if (errorList.length > 0) msg = errorList.join(' • ');
      } else if (err.response?.data?.message) {
        msg = err.response.data.message;
      }
      setError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  if (optionsLoading) {
    return (
      <div className="min-h-[400px] sm:min-h-[500px] flex flex-col items-center justify-center text-slate-500 px-4">
        <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-gradient-to-br from-teal-500 via-cyan-600 to-blue-600 shadow-lg shadow-cyan-500/25 flex items-center justify-center text-white animate-pulse">
          <HeartPulse className="w-6 h-6 sm:w-7 sm:h-7 drop-shadow" />
        </div>
        <p className="text-sm sm:text-base font-bold text-slate-800 mt-4 font-display">Loading Counselling Form...</p>
        <p className="text-xs text-slate-400 mt-1 text-center">Fetching patients, counsellors, and clinical options</p>
      </div>
    );
  }

  return (
    <div className="w-full space-y-4 pb-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-2xl bg-gradient-to-br from-teal-500 via-cyan-600 to-blue-600 shadow-md shadow-cyan-500/25 ring-2 ring-cyan-50 flex items-center justify-center text-white shrink-0">
            <Stethoscope className="w-5 h-5 sm:w-6 sm:h-6 drop-shadow-md" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight font-display">
                Create Counselling
              </h1>
              {user?.clinic && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 text-xs font-semibold rounded-full bg-teal-50 text-teal-700 border border-teal-200">
                  <Building2 className="w-3 h-3 text-teal-600" />
                  <span>{user.clinic.name} ({user.clinic.clinic_code})</span>
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5 truncate sm:whitespace-normal">
              Schedule patient consultation &amp; pre-treatment counselling sessions
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => navigate(fromCalendar ? `/admin/appointments/calendar?date=${appointmentDate}` : '/admin/counselling')}
          className="inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200/90 bg-white hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-semibold shadow-xs hover:shadow transition-all cursor-pointer w-full sm:w-auto"
        >
          <ArrowLeft className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-500" />
          <span>{fromCalendar ? 'Back to Service Calendar' : 'Back to Counselling Directory'}</span>
        </button>
      </div>

      {error && (
        <div className="p-3 bg-rose-50 border border-rose-200/90 rounded-2xl flex items-start gap-2.5 text-rose-800 shadow-xs">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <div className="text-xs sm:text-sm font-medium leading-relaxed">{error}</div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* SECTION 1: PATIENT, DATE & TIME */}
        <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/80 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.03)] space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-slate-100 gap-2.5">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-teal-500 via-cyan-600 to-blue-600 shadow-md shadow-cyan-500/25 ring-2 ring-cyan-50 flex items-center justify-center text-white shrink-0">
                <User className="w-4 h-4 drop-shadow-sm" />
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="text-sm sm:text-base font-bold text-slate-900 font-display">
                  1. Patient &amp; Counselling Details
                </h2>
                <p className="text-[11px] sm:text-xs text-slate-500">
                  Select patient, counselling date, and time
                </p>
              </div>
            </div>

            <Link
              to="/admin/customers/create"
              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-teal-700 bg-teal-50/80 hover:bg-teal-100 border border-teal-200/80 rounded-xl transition-all cursor-pointer self-start sm:self-center"
            >
              <UserPlus className="w-3.5 h-3.5 text-teal-600" />
              <span>+ New Patient</span>
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
            <div className="md:col-span-6">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Patient <span className="text-rose-500">*</span>
              </label>
              <PatientSelectDropdown
                patients={customers}
                value={customerId}
                onChange={(val) => setCustomerId(val)}
                placeholder="-- Select Patient --"
              />
              {selectedCustomer && (
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-600 bg-cyan-50/60 border border-cyan-100 rounded-xl px-2.5 py-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-cyan-600 shrink-0" />
                  <span className="font-semibold text-slate-900 truncate max-w-[160px] sm:max-w-none">{selectedCustomer.name}</span>
                  {selectedCustomer.mobile && <span className="text-slate-500">• {selectedCustomer.mobile}</span>}
                  {selectedCustomer.gender && <span className="text-slate-500 capitalize">• {selectedCustomer.gender}</span>}
                </div>
              )}
            </div>

            <div className="md:col-span-3">
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Counselling Date <span className="text-rose-500">*</span>
                </label>
                <button
                  type="button"
                  onClick={() => setAppointmentDate(todayStr)}
                  className="text-xs font-semibold text-teal-600 hover:text-teal-700 transition-colors cursor-pointer"
                >
                  Set Today
                </button>
              </div>
              <input
                type="date"
                min={todayStr}
                value={appointmentDate}
                onChange={(e) => setAppointmentDate(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 bg-slate-50/70 hover:bg-slate-50 border border-slate-200/90 rounded-xl text-xs sm:text-sm text-slate-800 font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-cyan-500/20 focus:border-cyan-500 transition-all cursor-pointer shadow-xs"
              />
            </div>

            <div className="md:col-span-3">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Counselling Time <span className="text-rose-500">*</span>
              </label>
              <input
                type="time"
                value={sessions[0]?.session_time || ''}
                onChange={(e) => handleSlotChange(0, 'session_time', e.target.value)}
                required
                className="w-full px-3.5 py-2.5 bg-slate-50/70 hover:bg-slate-50 border border-slate-200/90 rounded-xl text-xs sm:text-sm text-slate-900 font-mono focus:bg-white focus:outline-none focus:ring-2 focus:ring-cyan-500/20 focus:border-cyan-500 transition-all cursor-pointer shadow-xs"
              />
            </div>
          </div>
        </div>

        {/* SECTION 2: COUNSELLING SESSIONS */}
        <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/80 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.03)] space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-slate-100 gap-2.5">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-cyan-500 via-teal-600 to-emerald-600 shadow-md shadow-teal-500/25 ring-2 ring-teal-50 flex items-center justify-center text-white shrink-0">
                <Layers className="w-4 h-4 drop-shadow-sm" />
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="text-sm sm:text-base font-bold text-slate-900 font-display">
                  2. Counselling Schedule &amp; Counsellor Assignment
                </h2>
                <p className="text-[11px] sm:text-xs text-slate-500">
                  Consultation fee, doctor assignment, and counselling notes
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-4">
            {sessions.slice(0, 1).map((ses, index) => (
              <div
                key={index}
                className="p-4 sm:p-5 rounded-2xl border border-slate-200/90 bg-white hover:border-cyan-300 shadow-xs transition-all space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-teal-500 to-cyan-600 text-white flex items-center justify-center font-bold text-xs shrink-0">
                      #{index + 1}
                    </div>
                    <div>
                      <h3 className="font-bold text-sm text-slate-900 font-display">
                        Counselling Session
                      </h3>
                      <span className="text-[11px] text-cyan-700 font-semibold">Pending Counselling</span>
                    </div>
                  </div>

                  <div className="px-3 py-1 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs sm:text-sm font-bold font-mono">
                    ₹{Number(ses.service_price || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </div>
                </div>

                <div className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* 1. Consultation Fee (Before GST) */}
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Consultation Fee (Before GST) (₹) <span className="text-rose-500">*</span>
                      </label>
                      <div className="relative">
                        <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-slate-500 font-bold text-xs sm:text-sm pointer-events-none select-none">
                          ₹
                        </span>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          required
                          value={ses.service_price !== undefined ? ses.service_price : ''}
                          onChange={(e) => handleSlotChange(index, 'service_price', e.target.value)}
                          placeholder="0.00"
                          className="w-full pl-8 pr-3.5 py-2.5 bg-slate-50/80 hover:bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm font-bold text-slate-900 font-mono focus:bg-white focus:outline-none focus:ring-2 focus:ring-cyan-500/20 focus:border-cyan-500 transition-all"
                        />
                      </div>
                    </div>

                    {/* 2. Assign to Doctor / Staff */}
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Assign to Doctor / Staff <span className="text-rose-500">*</span>
                      </label>
                      <select
                        value={ses.staff_id}
                        onChange={(e) => handleSlotChange(index, 'staff_id', e.target.value)}
                        required
                        className="w-full px-3.5 py-2.5 bg-slate-50/80 hover:bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-900 font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-cyan-500/20 focus:border-cyan-500 transition-all cursor-pointer"
                      >
                        <option value="">-- Assign Doctor --</option>
                        {staffList.map((st) => (
                          <option key={st.id} value={st.id}>
                            {st.name} {st.department ? `(${st.department})` : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* 3. Chief Concern / Counselling Notes (Single-line Input) */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Chief Concern / Counselling Notes (Optional)
                    </label>
                    <input
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Patient expectations, medical history, skin/hair concern, or consultation remarks..."
                      className="w-full px-3.5 py-2.5 bg-slate-50/80 hover:bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-800 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-cyan-500/20 focus:border-cyan-500 transition-all"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* STICKY BOTTOM BAR */}
        <div className="sticky bottom-3 z-20 bg-white/98 rounded-2xl p-3.5 sm:p-4 border border-slate-200/90 shadow-xl shadow-slate-900/10 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl bg-gradient-to-br from-teal-400 via-cyan-500 to-blue-600 shadow-md flex items-center justify-center text-white shrink-0">
              <Coins className="w-5 h-5 sm:w-6 sm:h-6 drop-shadow" />
            </div>
            <div>
              <div className="text-[11px] sm:text-xs text-slate-500 font-medium">
                Total Counselling Fee {subtotalCounsellingFee > 0 && gstPercentage > 0 ? `(Incl. ${gstPercentage}% GST)` : ''}
              </div>
              <div className="text-base sm:text-xl font-bold text-slate-900 font-mono">
                ₹{totalCounsellingFee.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                <span className="text-[11px] sm:text-xs font-normal text-slate-500 ml-1.5">
                  ({sessions.length} {sessions.length === 1 ? 'session' : 'sessions'})
                </span>
              </div>
              {subtotalCounsellingFee > 0 && gstAmount > 0 && (
                <div className="text-[11px] text-slate-500 font-mono">
                  Base: ₹{subtotalCounsellingFee.toLocaleString('en-IN', { minimumFractionDigits: 2 })} + GST ({gstPercentage}%): ₹{gstAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-3 sm:flex items-center gap-2 sm:gap-3 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => navigate(fromCalendar ? `/admin/appointments/calendar?date=${appointmentDate}` : '/admin/counselling')}
              className="col-span-1 px-3 sm:px-5 py-2.5 text-xs sm:text-sm font-semibold text-slate-600 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 rounded-xl sm:rounded-2xl border border-slate-200/80 transition-all cursor-pointer text-center"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="col-span-2 inline-flex items-center justify-center gap-1.5 sm:gap-2 px-4 sm:px-7 py-2.5 sm:py-3 text-xs sm:text-sm font-bold text-white bg-gradient-to-r from-teal-600 via-cyan-600 to-blue-600 hover:from-teal-700 hover:to-blue-700 rounded-xl sm:rounded-2xl shadow-md shadow-cyan-500/25 transition-all disabled:opacity-50 cursor-pointer text-center"
            >
              {saving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  <span>Scheduling...</span>
                </>
              ) : (
                <>
                  <Save className="w-4 h-4 shrink-0" />
                  <span>Confirm Counselling</span>
                </>
              )}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
