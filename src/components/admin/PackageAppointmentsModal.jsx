import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Calendar,
  Loader2,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import adminMasterAppointmentService from '../../services/adminMasterAppointmentService';
import { useToast } from '../../context/ToastContext';
import { getPackageServiceSlotUsage } from '../../utils/appointmentSlots';

const getDefaultFutureTime = (offsetHours = 1) => {
  const d = new Date();
  d.setHours(d.getHours() + offsetHours);
  d.setMinutes(0);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

export default function PackageAppointmentsModal({
  isOpen,
  onClose,
  appointment,
  staffList = [],
  initialPackageServiceId = null,
  onSuccess,
}) {
  const toast = useToast();
  const todayStr = new Date().toISOString().split('T')[0];

  const [sessionDate, setSessionDate] = useState(todayStr);
  const [sessionTime, setSessionTime] = useState(() => getDefaultFutureTime(1));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const sessions = useMemo(() => appointment?.sessions || [], [appointment]);
  const rawPackageServices = useMemo(() => appointment?.package_services || [], [appointment]);

  const packageServiceItems = useMemo(() => {
    if (rawPackageServices.length > 0) {
      return rawPackageServices.map((ps) => {
        const { totalSlots, usedSlots, remainingSlots } = getPackageServiceSlotUsage(ps, sessions);
        return {
          id: ps.id,
          service_id: ps.service_id,
          staff_id: ps.staff_id || staffList[0]?.id || null,
          totalSlots,
          usedCount: usedSlots,
          remainingSlots,
          isEnforcedQuota: true,
        };
      });
    }

    const map = new Map();
    sessions.forEach((s) => {
      if (!s.service_id || map.has(s.service_id)) return;
      map.set(s.service_id, {
        id: null,
        service_id: s.service_id,
        staff_id: s.staff_id || staffList[0]?.id || null,
        totalSlots: null,
        usedCount: 0,
        remainingSlots: null,
        isEnforcedQuota: false,
      });
    });
    return Array.from(map.values());
  }, [rawPackageServices, sessions, staffList]);

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setSessionDate(todayStr);
    setSessionTime(getDefaultFutureTime(1));
  }, [isOpen, todayStr]);

  const isSingleServiceMode = Boolean(initialPackageServiceId);

  const targetServices = useMemo(() => {
    if (isSingleServiceMode) {
      return packageServiceItems.filter((it) => Number(it.id) === Number(initialPackageServiceId));
    }
    return packageServiceItems.filter((it) => !it.isEnforcedQuota || it.remainingSlots > 0);
  }, [isSingleServiceMode, initialPackageServiceId, packageServiceItems]);

  const allSlotsExhausted = packageServiceItems.length > 0 && targetServices.length === 0;

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (allSlotsExhausted || targetServices.length === 0) {
      setError('No remaining quantity available to book.');
      return;
    }
    if (!sessionDate) {
      setError('Please select a date.');
      return;
    }
    if (!sessionTime) {
      setError('Please select a time.');
      return;
    }

    if (sessionDate === todayStr) {
      const now = new Date();
      const [h, m] = sessionTime.split(':').map(Number);
      const dt = new Date();
      dt.setHours(h, m, 0, 0);
      if (dt < now) {
        setError(`Time (${sessionTime}) cannot be in the past for today.`);
        return;
      }
    }

    setSubmitting(true);
    try {
      let payload;
      if (rawPackageServices.length > 0) {
        payload = {
          session_date: sessionDate,
          session_time: sessionTime,
          ...(isSingleServiceMode ? { master_appointment_service_id: Number(initialPackageServiceId) } : {}),
        };
      } else {
        payload = {
          appointments: targetServices.map((svc) => ({
            master_appointment_service_id: null,
            service_id: Number(svc.service_id),
            staff_id: Number(svc.staff_id),
            session_date: sessionDate,
            session_time: sessionTime,
            treatment_details: '',
          })),
        };
      }

      const res = await adminMasterAppointmentService.addPackageAppointments(appointment.id, payload);
      toast.success(res.message || 'Appointment scheduled successfully!');
      onSuccess?.();
      onClose?.();
    } catch (err) {
      console.error('Failed to schedule appointment:', err);
      let msg = 'Failed to schedule appointment. Please check date & time.';
      if (err.response?.data?.errors) {
        const list = Object.values(err.response.data.errors).flat();
        if (list.length > 0) msg = list.join(' • ');
      } else if (err.response?.data?.message) {
        msg = err.response.data.message;
      }
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/70 backdrop-blur-xs">
      <div className="relative w-full max-w-lg bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-100 overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-indigo-600 via-blue-600 to-indigo-700 text-white flex items-center justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 bg-white/20 rounded-xl shrink-0">
              <Calendar className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-base font-display leading-tight truncate">
                {isSingleServiceMode ? 'Book Appointment' : 'New Appointment'} &bull; {appointment?.appointment_number}
              </h3>
              <p className="text-[11px] text-blue-100 truncate">
                Patient: {appointment?.customer?.name || 'N/A'} ({appointment?.customer?.mobile || ''})
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-white/80 hover:text-white hover:bg-white/10 rounded-xl transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body: Only Date & Time */}
        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4">
          {error && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-2 text-rose-700 text-xs font-medium">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {packageServiceItems.length === 0 ? (
            <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-800">
              No package services found on this record. Use &quot;Add Extra Service&quot; first.
            </div>
          ) : allSlotsExhausted ? (
            <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>All quantities for this package have already been scheduled.</span>
            </div>
          ) : (
            <div className="space-y-4">
              {targetServices.length > 0 && (
                <div className="p-3 bg-indigo-50/70 border border-indigo-200/80 rounded-xl space-y-1.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-700">
                    Scheduled Service Duration
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {targetServices.map((ts) => {
                      const dur = Number(ts.service?.duration_minutes || 30);
                      return (
                        <span
                          key={ts.id}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-indigo-200 text-[11px] font-semibold text-slate-800 shadow-2xs"
                        >
                          <span>{ts.service?.name || 'Service'}</span>
                          <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 font-mono text-[10px] font-bold">
                            {dur} mins
                          </span>
                        </span>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Date <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="date"
                    min={todayStr}
                    required
                    value={sessionDate}
                    onChange={(e) => setSessionDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 font-mono focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 cursor-pointer"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Time <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="time"
                    required
                    value={sessionTime}
                    onChange={(e) => setSessionTime(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 font-mono focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 cursor-pointer"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Modal Footer */}
          <div className="pt-3 flex justify-end gap-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs sm:text-sm font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
            >
              Close
            </button>
            {!allSlotsExhausted && packageServiceItems.length > 0 && (
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 px-5 py-2 text-xs sm:text-sm font-bold text-white bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 hover:from-blue-700 hover:to-purple-700 rounded-xl disabled:opacity-50 transition-all cursor-pointer shadow-md shadow-indigo-600/20"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{submitting ? 'Saving...' : 'Save Appointment'}</span>
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
