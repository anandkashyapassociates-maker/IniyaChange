import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Plus,
  RefreshCw,
  ClipboardCheck,
  Calendar,
  Clock,
  User,
  Phone,
  Users,
  UserCheck,
  Star,
  PenTool,
  MessageSquare,
  CheckCircle2,
  AlertCircle,
  PlayCircle,
  XCircle,
  Eye,
  Building2,
  ArrowDownToLine,
  ArrowUpFromLine,
} from 'lucide-react';
import serviceExecutionService from '../../services/serviceExecutionService';
import { useAdminAuth } from '../../features/auth/AdminAuthContext';
import { useToast } from '../../context/ToastContext';
import { TableLoadingRows, TableFetchOverlay } from '../../components/TableLoader';

const formatCurrency = (val) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(Number(val || 0));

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

export default function ServiceExecutionHistoryPage({ role = 'admin' }) {
  const { sessionId } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const toast = useToast();
  const { hasPermission } = useAdminAuth();

  const isSuperAdmin = role === 'superadmin';
  const baseRoute = isSuperAdmin ? '/superadmin/service-execution' : '/admin/service-execution';
  const canExecute = !isSuperAdmin && hasPermission('service_execution.execute');
  const queryCustomerId = searchParams.get('customer_id') || '';
  const queryClinicId = isSuperAdmin ? searchParams.get('clinic_id') || '' : '';

  const [sessionData, setSessionData] = useState(null);
  const [appointmentData, setAppointmentData] = useState(null);
  const [executions, setExecutions] = useState([]);
  const [summary, setSummary] = useState({
    total_executions: 0,
    completed_count: 0,
    pending_count: 0,
    in_progress_count: 0,
    cancelled_count: 0,
    total_commission_pool: 0,
  });
  const [isLoading, setIsLoading] = useState(true);

  const fetchExecutions = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await serviceExecutionService.getSessionExecutions(sessionId, role);
      setSessionData(res?.session || null);
      setAppointmentData(res?.appointment || res?.session?.master_appointment || null);
      setExecutions(Array.isArray(res?.executions) ? res.executions : []);
      setSummary(
        res?.summary || {
          total_executions: 0,
          completed_count: 0,
          pending_count: 0,
          in_progress_count: 0,
          cancelled_count: 0,
          total_commission_pool: 0,
        }
      );
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load executions for this service.');
    } finally {
      setIsLoading(false);
    }
  }, [sessionId, toast]);

  useEffect(() => {
    fetchExecutions();
  }, [fetchExecutions]);

  const master = appointmentData || sessionData?.master_appointment || {};
  const customer = master.customer || {};
  const resolvedCustomerId = customer.id || master.customer_id || queryCustomerId;
  const backSearch = new URLSearchParams();
  if (queryClinicId) backSearch.set('clinic_id', queryClinicId);
  if (resolvedCustomerId) backSearch.set('customer_id', resolvedCustomerId);
  const queryStr = backSearch.toString();
  const customerQuery = queryStr ? `?${queryStr}` : '';
  const backUrl = `${baseRoute}${customerQuery}`;

  const serviceName =
    sessionData?.service?.name || sessionData?.treatment_details || 'Clinical Service';
  const isCounselling =
    master.booking_type === 'counselling' ||
    String(master.appointment_number || '').startsWith('CNS-') ||
    String(sessionData?.treatment_details || '').trim().toLowerCase() === 'counselling consultation';

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-6 py-4 space-y-6 pb-12">
      {/* Top Header with Back + New Execution Button (Top Right) */}
      <div className="bg-white rounded-3xl p-5 sm:p-6 border border-slate-200/80 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={() => navigate(backUrl)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-600 bg-slate-50 hover:bg-slate-100 border border-slate-200 transition-colors cursor-pointer shrink-0 mt-0.5"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>

          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold uppercase tracking-wider">
                <ClipboardCheck className="w-3 h-3" />
                {isCounselling ? `Counselling #${sessionData?.session_number || ''}` : `Service #${sessionData?.session_number || ''}`}
              </span>
              {master.appointment_number && (
                <span className="px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 font-mono text-[10px] font-bold">
                  {master.appointment_number}
                </span>
              )}
            </div>
            <h1 className="text-lg sm:text-xl font-bold font-display text-slate-900 tracking-tight mt-1">
              {serviceName} — Executions
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Patient: <strong className="text-slate-700">{customer.name || 'Patient'}</strong>
              {customer.mobile ? ` • ${customer.mobile}` : ''}
              {sessionData?.service?.execution_commission > 0 && (
                <span>
                  {' '}• 1★ Base Commission:{' '}
                  <strong className="text-indigo-700 font-mono">
                    {formatCurrency(sessionData.service.execution_commission)}
                  </strong>
                </span>
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap self-start md:self-auto">
          <button
            type="button"
            onClick={fetchExecutions}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          {canExecute && sessionData && (
            <button
              type="button"
              onClick={() =>
                navigate(`${baseRoute}/session/${sessionId}/execution/new${customerQuery}`)
              }
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold text-white bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 rounded-xl shadow-md shadow-emerald-500/20 transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>New Execution</span>
            </button>
          )}
        </div>
      </div>

      {/* Patient & Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
            Total Executions
          </span>
          <p className="text-2xl font-black font-mono text-slate-900 mt-1">{summary.total_executions}</p>
          <p className="text-[11px] text-slate-500 mt-0.5">All runs recorded</p>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-emerald-200/80 shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 block">
            Completed
          </span>
          <p className="text-2xl font-black font-mono text-emerald-700 mt-1">{summary.completed_count}</p>
          <p className="text-[11px] text-slate-500 mt-0.5">Closed executions</p>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-amber-200/80 shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-amber-600 block">
            Pending / In Progress
          </span>
          <p className="text-2xl font-black font-mono text-amber-700 mt-1">
            {(summary.pending_count || 0) + (summary.in_progress_count || 0)}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Open executions</p>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-indigo-200/80 shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-600 block">
            Total Staff Commission
          </span>
          <p className="text-2xl font-black font-mono text-indigo-700 mt-1">
            {formatCurrency(summary.total_commission_pool)}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Rating-based pool across executions</p>
        </div>
      </div>

      {/* Patient & Service Context Strip */}
      {sessionData && (
        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-2xs flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
              <User className="w-3.5 h-3.5 text-emerald-600" />
              {customer.name || 'Walk-in Patient'}
            </span>
            {customer.mobile && (
              <span className="inline-flex items-center gap-1.5 font-mono text-slate-600">
                <Phone className="w-3.5 h-3.5 text-slate-400" />
                {customer.mobile}
              </span>
            )}
            {master.clinic?.name && (
              <span className="inline-flex items-center gap-1.5 text-slate-600">
                <Building2 className="w-3.5 h-3.5 text-teal-600" />
                {master.clinic.name}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-4 text-slate-600">
            <span className="inline-flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5 text-slate-400" />
              {sessionData.session_date || '-'}
            </span>
            {sessionData.session_time && (
              <span className="inline-flex items-center gap-1 font-mono">
                <Clock className="w-3.5 h-3.5 text-slate-400" />
                {formatTime12h(sessionData.session_time)}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Executions List Table */}
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Recorded Service Executions</h2>
            <p className="text-[11px] text-slate-500">
              Each execution has its own IN/OUT Result, Staff Commission, Counselor, Rating, Feedback &amp; Digital Signature.
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 text-[11px] font-bold">
            {executions.length} record{executions.length === 1 ? '' : 's'}
          </span>
        </div>

        <div className="relative overflow-x-auto">
          <TableFetchOverlay isLoading={isLoading && executions.length > 0} message="Loading service executions..." accent="emerald" />
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50/80 text-slate-500 border-b border-slate-200/80 uppercase font-semibold text-[10px] tracking-wider">
                <th className="py-3 px-4">Execution #</th>
                <th className="py-3 px-4">IN Result &amp; Treaty</th>
                <th className="py-3 px-4">OUT Result &amp; Treaty</th>
                <th className="py-3 px-4">Staff &amp; Commission</th>
                <th className="py-3 px-4">Counselor</th>
                <th className="py-3 px-4">Rating, Feedback &amp; Sign</th>
                <th className="py-3 px-4 text-center">Status</th>
                <th className="py-3 px-4 text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading && executions.length === 0 ? (
                <TableLoadingRows colSpan={8} message="Loading executions..." rows={3} accent="emerald" />
              ) : executions.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-14 text-center space-y-3">
                    <ClipboardCheck className="w-10 h-10 mx-auto text-slate-300" />
                    <p className="text-sm font-bold text-slate-700">No executions recorded for this service yet</p>
                    <p className="text-xs text-slate-400">
                      {isSuperAdmin
                        ? 'Executions are created from the Clinic Admin panel.'
                        : 'Click "New Execution" at the top right to start the first execution.'}
                    </p>
                    {canExecute && sessionData && (
                      <button
                        type="button"
                        onClick={() =>
                          navigate(`${baseRoute}/session/${sessionId}/execution/new${customerQuery}`)
                        }
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>New Execution</span>
                      </button>
                    )}
                  </td>
                </tr>
              ) : (
                executions.map((exec) => {
                  const st = String(exec.status || 'pending').toLowerCase();
                  const comms = Array.isArray(exec.staff_commissions) ? exec.staff_commissions : [];
                  const counselors = Array.isArray(exec.counselors) ? exec.counselors : [];
                  const inTreatyCount = Array.isArray(exec.in_treaty) ? exec.in_treaty.length : 0;
                  const outTreatyCount = Array.isArray(exec.out_treaty) ? exec.out_treaty.length : 0;

                  return (
                    <tr key={exec.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 font-mono font-bold text-[11px]">
                          Exec #{exec.execution_number}
                        </span>
                        <div className="text-[11px] text-slate-500 mt-1 flex items-center gap-1">
                          <Calendar className="w-3 h-3 text-slate-400" />
                          <span>{exec.execution_date || (exec.created_at ? String(exec.created_at).slice(0, 10) : '-')}</span>
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                          Qty: {exec.quantity_used || 1}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 max-w-[180px]">
                        {exec.in_result || exec.total_in_measurement || inTreatyCount > 0 ? (
                          <div className="space-y-1 text-[11px]">
                            {exec.in_result && (
                              <p className="font-semibold text-slate-800 truncate flex items-center gap-1" title={exec.in_result}>
                                <ArrowDownToLine className="w-3 h-3 text-blue-500 shrink-0" />
                                <span className="truncate">{exec.in_result}</span>
                              </p>
                            )}
                            {exec.total_in_measurement && (
                              <p className="text-[10px] text-slate-500 truncate">Meas: {exec.total_in_measurement}</p>
                            )}
                            {inTreatyCount > 0 && (
                              <span className="inline-block px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-bold">
                                {inTreatyCount} IN item{inTreatyCount > 1 ? 's' : ''}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400 italic text-[11px]">—</span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 max-w-[180px]">
                        {exec.out_result || exec.total_out_measurement || outTreatyCount > 0 ? (
                          <div className="space-y-1 text-[11px]">
                            {exec.out_result && (
                              <p className="font-semibold text-slate-800 truncate flex items-center gap-1" title={exec.out_result}>
                                <ArrowUpFromLine className="w-3 h-3 text-emerald-500 shrink-0" />
                                <span className="truncate">{exec.out_result}</span>
                              </p>
                            )}
                            {exec.total_out_measurement && (
                              <p className="text-[10px] text-slate-500 truncate">Meas: {exec.total_out_measurement}</p>
                            )}
                            {outTreatyCount > 0 && (
                              <span className="inline-block px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                                {outTreatyCount} OUT item{outTreatyCount > 1 ? 's' : ''}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400 italic text-[11px]">—</span>
                        )}
                      </td>

                      <td className="py-3.5 px-4">
                        {comms.length > 0 ? (
                          <div className="space-y-1">
                            {comms.map((sc) => (
                              <div
                                key={sc.id}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-indigo-50 text-indigo-800 border border-indigo-200 text-[10px] font-semibold mr-1"
                              >
                                <Users className="w-3 h-3 text-indigo-500" />
                                <span>{sc.staff?.name || `Staff #${sc.staff_id}`}</span>
                                <span className="font-mono font-bold text-emerald-700">
                                  {formatCurrency(sc.commission_amount)}
                                </span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <span className="text-slate-400 italic text-[11px]">No staff</span>
                        )}
                      </td>

                      <td className="py-3.5 px-4">
                        {counselors.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {counselors.map((c) => (
                              <span
                                key={c.id}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-teal-50 text-teal-800 border border-teal-200 text-[10px] font-semibold"
                              >
                                <UserCheck className="w-3 h-3 text-teal-600" />
                                <span>{c.name}</span>
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-slate-400 italic text-[11px]">—</span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 max-w-[200px]">
                        {exec.patient_rating || exec.patient_feedback || exec.digital_signature_url ? (
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-1">
                              {Number(exec.patient_rating || 0) > 0 && (
                                <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold">
                                  <Star className="w-3 h-3 fill-amber-400 text-amber-500" />
                                  <span>{exec.patient_rating}/5</span>
                                </span>
                              )}
                              {exec.digital_signature_url && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                                  <PenTool className="w-2.5 h-2.5" />
                                  <span>Signed</span>
                                </span>
                              )}
                            </div>
                            {exec.patient_feedback && (
                              <p className="text-[11px] text-slate-600 truncate flex items-center gap-1" title={exec.patient_feedback}>
                                <MessageSquare className="w-3 h-3 text-slate-400 shrink-0" />
                                <span className="truncate">{exec.patient_feedback}</span>
                              </p>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400 italic text-[11px]">Pending</span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-center whitespace-nowrap">
                        {st === 'completed' ? (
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
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                            <PlayCircle className="w-3 h-3" />
                            <span>In Progress</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                            <AlertCircle className="w-3 h-3" />
                            <span>Pending</span>
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() =>
                            navigate(
                              `${baseRoute}/session/${sessionId}/execution/${exec.id}${customerQuery}`
                            )
                          }
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-600 text-indigo-700 hover:text-white border border-indigo-200 text-[11px] font-bold transition-all cursor-pointer"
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
      </div>
    </div>
  );
}
