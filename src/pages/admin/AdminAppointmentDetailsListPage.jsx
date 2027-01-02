import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Calendar,
  Clock,
  Search,
  RefreshCw,
  Eye,
  User,
  CheckCircle2,
  AlertCircle,
  XCircle,
  Filter,
  Star,
} from 'lucide-react';
import adminMasterAppointmentService from '../../services/adminMasterAppointmentService';
import { TableLoadingRows, TableFetchOverlay } from '../../components/TableLoader';
import TablePagination, { paginateRows } from '../../components/TablePagination';
import { useToast } from '../../context/ToastContext';
import { getSessionSlotContext } from '../../utils/appointmentSlots';

const formatTime12h = (timeStr) => {
  const t = String(timeStr || '').trim();
  const m = t.match(/^(\d{1,2}):(\d{2})/);
  if (!m) return t || '-';
  let h = parseInt(m[1], 10);
  const min = m[2];
  const ampm = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${String(h).padStart(2, '0')}:${min} ${ampm}`;
};

const getStatusOrder = (status) => {
  const s = String(status || '').toLowerCase();
  if (s === 'pending') return 1;
  if (s === 'in_progress') return 2;
  if (s === 'completed' || s === 'closed') return 3;
  if (s === 'cancelled') return 4;
  return 5;
};

export default function AdminAppointmentDetailsListPage() {
  const navigate = useNavigate();
  const toast = useToast();

  const [appointments, setAppointments] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [dateScope, setDateScope] = useState('today'); // 'today' | 'all'
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'pending' | 'in_progress' | 'completed' | 'cancelled'
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(10);

  const todayStr = useMemo(() => {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }, []);

  const fetchAppointments = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await adminMasterAppointmentService.getMasterAppointments({ per_page: 500 });
      const list = Array.isArray(res?.data?.data)
        ? res.data.data
        : Array.isArray(res?.data)
          ? res.data
          : [];
      setAppointments(list);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load appointment details.');
    } finally {
      setIsLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchAppointments();
  }, [fetchAppointments]);

  // Flatten all sessions from master appointments
  const allRows = useMemo(() => {
    const rows = [];
    appointments.forEach((appt) => {
      const sessions = Array.isArray(appt.sessions) ? appt.sessions : [];
      sessions.forEach((ses) => {
        const slotCtx = getSessionSlotContext(ses, appt);
        const endSlot = ses.status === 'completed'
          ? Math.max(slotCtx.bookedSlot, Number(ses.slot_number || slotCtx.bookedSlot))
          : slotCtx.bookedSlot;
        const slotLabel = (ses.slot_number || ses.master_appointment_service_id)
          ? (endSlot > slotCtx.bookedSlot ? `Slots ${slotCtx.bookedSlot}-${endSlot}` : `Slot ${endSlot}`)
          : null;
        rows.push({
          ...ses,
          slot_display_label: slotLabel,
          master_id: appt.id,
          appointment_number: appt.appointment_number,
          customer: appt.customer,
          patient_name: appt.customer?.name || appt.patient_name || 'Walk-in Patient',
          patient_mobile: appt.customer?.mobile || appt.patient_mobile || '',
        });
      });
    });
    return rows;
  }, [appointments]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allRows
      .filter((row) => {
        const sesDate = row.session_date ? String(row.session_date).slice(0, 10) : '';
        if (dateScope === 'today' && sesDate !== todayStr) return false;
        if (dateScope === 'upcoming' && !(sesDate > todayStr)) return false;
        if (dateScope === 'previous' && !(sesDate && sesDate < todayStr)) return false;
        if (statusFilter !== 'all') {
          if (String(row.status || '').toLowerCase() !== statusFilter) return false;
        }
        if (q) {
          const hay = [
            row.appointment_number,
            row.patient_name,
            row.patient_mobile,
            row.treatment_details,
            row.service?.name,
            row.staff?.name,
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const orderDiff = getStatusOrder(a.status) - getStatusOrder(b.status);
        if (orderDiff !== 0) return orderDiff;
        const dateA = String(a.session_date || '').slice(0, 10);
        const dateB = String(b.session_date || '').slice(0, 10);
        if (dateA !== dateB) return dateB.localeCompare(dateA);
        return String(a.session_time || '').localeCompare(String(b.session_time || ''));
      });
  }, [allRows, dateScope, statusFilter, search, todayStr]);

  useEffect(() => {
    setPage(1);
  }, [dateScope, statusFilter, search]);

  const { rows: paginatedRows, startIndex } = useMemo(
    () => paginateRows(filteredRows, page, perPage),
    [filteredRows, page, perPage]
  );

  const counts = useMemo(() => {
    const base = allRows.filter((r) => {
      const sesDate = r.session_date ? String(r.session_date).slice(0, 10) : '';
      if (dateScope === 'today') return sesDate === todayStr;
      if (dateScope === 'upcoming') return sesDate > todayStr;
      if (dateScope === 'previous') return Boolean(sesDate && sesDate < todayStr);
      return true;
    });
    return {
      total: base.length,
      pending: base.filter((r) => r.status === 'pending').length,
      completed: base.filter((r) => r.status === 'completed').length,
      cancelled: base.filter((r) => r.status === 'cancelled').length,
    };
  }, [allRows, dateScope, todayStr]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-indigo-600 to-violet-600 text-white flex items-center justify-center shadow-md shadow-indigo-500/20">
            <Calendar className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900">Appointment Details</h1>
            <p className="text-xs text-slate-500">
              View today&apos;s and all scheduled appointments sorted by Pending, Completed, and Cancelled.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={fetchAppointments}
          disabled={isLoading}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-xl shadow-xs transition-all cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setDateScope('today')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              dateScope === 'today'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Today Appointments
          </button>
          <button
            type="button"
            onClick={() => setDateScope('upcoming')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              dateScope === 'upcoming'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Upcoming Appointments
          </button>
          <button
            type="button"
            onClick={() => setDateScope('previous')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              dateScope === 'previous'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Previous Appointments
          </button>

          <div className="h-5 w-px bg-slate-200 mx-1 hidden sm:block" />

          <div className="flex items-center gap-1.5">
            <Filter className="w-3.5 h-3.5 text-slate-400" />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-700 focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20"
            >
              <option value="all">All Statuses ({counts.total})</option>
              <option value="pending">Pending ({counts.pending})</option>
              <option value="in_progress">In Progress</option>
              <option value="completed">Completed / Closed ({counts.completed})</option>
              <option value="cancelled">Cancelled ({counts.cancelled})</option>
            </select>
          </div>
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search patient, package #, service, staff..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
          />
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-indigo-500" />
            <h2 className="text-sm font-semibold text-slate-800">
              {dateScope === 'today'
                ? "Today's Appointments"
                : dateScope === 'upcoming'
                  ? 'Upcoming Appointments'
                  : 'Previous Appointments'}
            </h2>
            <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-medium">
              {filteredRows.length} records
            </span>
          </div>
        </div>

        <div className="relative overflow-x-auto">
          <TableFetchOverlay isLoading={isLoading && filteredRows.length > 0} message="Fetching appointments..." accent="blue" />
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50/80 text-slate-600 border-b border-slate-200/80 uppercase font-semibold text-[10px] tracking-wider">
                <th className="py-3 px-3 w-12 text-center">S.No.</th>
                <th className="py-3 px-4">Date &amp; Time</th>
                <th className="py-3 px-4">Package #</th>
                <th className="py-3 px-4">Patient</th>
                <th className="py-3 px-4">Service / Treatment</th>
                <th className="py-3 px-4">Assigned Staff</th>
                <th className="py-3 px-4 text-center">Status</th>
                <th className="py-3 px-4 text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading && filteredRows.length === 0 ? (
                <TableLoadingRows colSpan={8} message="Fetching appointments..." rows={5} accent="blue" />
              ) : filteredRows.length === 0 ? (
                <tr>
                  <td colSpan="8" className="py-12 text-center text-slate-400">
                    No appointments found.
                  </td>
                </tr>
              ) : (
                paginatedRows.map((row, idx) => {
                  const st = String(row.status || 'pending').toLowerCase();
                  return (
                    <tr key={row.id || idx} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-3 text-center text-slate-400 font-mono text-[11px]">
                        {startIndex + idx + 1}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-semibold text-slate-800">
                          {row.session_date ? String(row.session_date).slice(0, 10) : '-'}
                        </div>
                        <div className="text-slate-500 flex items-center gap-1 mt-0.5">
                          <Clock className="w-3 h-3 text-slate-400" />
                          <span>{formatTime12h(row.session_time)}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono font-bold text-indigo-700 whitespace-nowrap">
                        {row.appointment_number || `#${row.master_id}`}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <div>
                            <div className="font-bold text-slate-900">{row.patient_name}</div>
                            {row.patient_mobile && (
                              <div className="text-[10px] text-slate-400 font-mono">{row.patient_mobile}</div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-800">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span>{row.treatment_details || row.service?.name || 'Clinical Procedure'}</span>
                          {Number(row.patient_rating || 0) > 0 && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                              <Star className="w-2.5 h-2.5 fill-amber-400 text-amber-500" />
                              <span>{row.patient_rating}/5</span>
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-700 font-medium">
                        {row.staff?.name || <span className="text-slate-400">-</span>}
                      </td>
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        {st === 'completed' || st === 'closed' ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Completed</span>
                          </span>
                        ) : st === 'cancelled' ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                            <XCircle className="w-3 h-3" />
                            <span>Cancelled</span>
                          </span>
                        ) : st === 'in_progress' ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                            <Clock className="w-3 h-3" />
                            <span>In Progress</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                            <AlertCircle className="w-3 h-3" />
                            <span>Pending</span>
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <button
                          type="button"
                          onClick={() => navigate(`/admin/appointment-details/${row.id}`)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-[11px] font-bold bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200 transition-colors cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>View</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <TablePagination
          totalItems={filteredRows.length}
          page={page}
          perPage={perPage}
          onPageChange={setPage}
          onPerPageChange={setPerPage}
          itemLabel="appointments"
        />
      </div>
    </div>
  );
}
