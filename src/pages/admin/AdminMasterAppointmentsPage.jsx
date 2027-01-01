import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Calendar,
  Plus,
  Eye,
  Edit3,
  Trash2,
  CalendarDays,
  Search,
  Layers,
  Clock,
  CheckCircle2,
  XCircle,
  Loader2,
  ReceiptIndianRupee,
  Wallet,
  Building2,
  RotateCcw,
  Package,
} from 'lucide-react';
import adminMasterAppointmentService from '../../services/adminMasterAppointmentService';
import adminInventoryService from '../../services/adminInventoryService';
import DataTable from '../../components/DataTable';
import ConfirmDialog from '../../components/ConfirmDialog';
import AppointmentReceiptModal from '../../components/admin/AppointmentReceiptModal';
import { useToast } from '../../context/ToastContext';
import { useAdminAuth } from '../../features/auth/AdminAuthContext';

export default function AdminMasterAppointmentsPage({ mode = 'appointment' }) {
  const isCounsellingMode = mode === 'counselling';
  const navigate = useNavigate();
  const toast = useToast();
  const { user, hasPermission, hasAnyPermission } = useAdminAuth();

  const canCreateBooking = hasPermission(isCounsellingMode ? 'counselling.create' : 'packages.book.create');
  const canEditBooking = hasPermission(isCounsellingMode ? 'counselling.edit' : 'packages.directory.edit');
  const canCollectPayment = hasPermission(isCounsellingMode ? 'counselling.collect_payment' : 'packages.directory.collect_payment');
  const canViewCalendar = hasAnyPermission(['packages.calendar.view', 'packages.calendar.book']);

  // State
  const [loading, setLoading] = useState(true);
  const [appointments, setAppointments] = useState([]);
  const [pagination, setPagination] = useState({
    current_page: 1,
    last_page: 1,
    per_page: 10,
    total: 0,
  });

  // Stats
  const [stats, setStats] = useState({
    total_master: 0,
    total_sessions: 0,
    pending_sessions: 0,
    in_progress_sessions: 0,
    completed_sessions: 0,
    cancelled_sessions: 0,
  });

  // Filter options
  const [options, setOptions] = useState({
    customers: [],
    sales_teams: [],
    staff: [],
    inventory_products: [],
    clinics: [],
  });
  const [clinics, setClinics] = useState([]);

  // Filters
  const [search, setSearch] = useState('');
  const [dateFilter, setDateFilter] = useState(isCounsellingMode ? 'today' : ''); // 'today' | 'upcoming' | 'previous' | 'current' | 'preview' | ''
  const [statusFilter, setStatusFilter] = useState(''); // 'pending', 'in_progress', 'completed', 'cancelled'
  const [clinicFilter, setClinicFilter] = useState(user?.clinic_id ? String(user.clinic_id) : '');
  const [customerIdFilter, setCustomerIdFilter] = useState('');
  const [salesTeamIdFilter, setSalesTeamIdFilter] = useState('');
  const [activeStatCard, setActiveStatCard] = useState('all');

  useEffect(() => {
    setSearch('');
    setDateFilter(isCounsellingMode ? 'today' : '');
    setStatusFilter('');
    setCustomerIdFilter('');
    setSalesTeamIdFilter('');
    setActiveStatCard('all');
  }, [isCounsellingMode]);

  // Delete modal state
  const [deleteId, setDeleteId] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // Receipt Modal State
  const [receiptModal, setReceiptModal] = useState({ isOpen: false, appointment: null, payment: null, type: 'master' });

  const isRowCounselling = (row) =>
    isCounsellingMode ||
    row?.booking_type === 'counselling' ||
    String(row?.appointment_number || '').startsWith('CNS-');

  const getRowBasePath = (row) => (isRowCounselling(row) ? '/admin/counselling' : '/admin/appointments');

  const getRowDirectoryPath = (row) => (isRowCounselling(row) ? '/admin/counselling' : '/admin/appointments');

  const handleOpenCollectionModal = (row) => {
    // if (!isRowCounselling(row) && Array.isArray(row.sessions) && row.sessions.length > 0 && !row.sessions.some((s) => s.status === 'completed')) {
    //   toast.warning('At least one service must be completed before collecting payment.');
    //   return;
    // }
    navigate(`${getRowBasePath(row)}/${row.id}/collection`, {
      state: { from: getRowDirectoryPath(row) },
    });
  };

  const handleOpenReceipt = (payment, appt) => {
    setReceiptModal({
      isOpen: true,
      appointment: appt,
      payment: payment || null,
      type: payment ? 'payment' : 'master',
    });
  };

  // Load dropdown options once
  useEffect(() => {
    adminMasterAppointmentService.getOptions()
      .then((res) => {
        if (res.success && res.data) {
          setOptions(res.data);
          if (Array.isArray(res.data.clinics) && res.data.clinics.length > 0) {
            setClinics(res.data.clinics);
          }
        }
      })
      .catch((err) => console.error(err));

    adminInventoryService.getClinicDropdown()
      .then((clinsRes) => {
        const clins = clinsRes?.clinics || clinsRes || [];
        if (Array.isArray(clins) && clins.length > 0) {
          setClinics((prev) => (prev.length > 0 ? prev : clins));
        }
      })
      .catch(() => { });
  }, []);

  // Fetch appointments list
  const fetchAppointments = useCallback(
    async (page = 1) => {
      setLoading(true);
      try {
        const params = {
          page,
          per_page: 10,
          booking_type: isCounsellingMode ? 'counselling' : 'appointment',
        };
        if (search.trim()) params.search = search.trim();
        if (dateFilter) params.date = dateFilter;
        if (statusFilter === 'running') {
          params.running_only = 1;
        } else if (statusFilter && statusFilter !== 'all') {
          params.status = statusFilter;
        }
        if (clinicFilter && clinicFilter !== 'all') params.clinic_id = clinicFilter;
        if (customerIdFilter) params.customer_id = customerIdFilter;
        if (salesTeamIdFilter) params.sales_team_id = salesTeamIdFilter;

        const res = await adminMasterAppointmentService.getMasterAppointments(params);
        if (res.success && res.data) {
          setAppointments(res.data.data || []);
          setPagination({
            current_page: res.data.current_page || 1,
            last_page: res.data.last_page || 1,
            per_page: res.data.per_page || 10,
            total: res.data.total || 0,
          });
        }
      } catch (err) {
        console.error(err);
        toast.error('Failed to load master appointments.');
      } finally {
        setLoading(false);
      }
    },
    [search, dateFilter, statusFilter, clinicFilter, customerIdFilter, salesTeamIdFilter, isCounsellingMode]
  );

  // Fetch aggregate stats
  const fetchStats = useCallback(async () => {
    try {
      const params = {
        booking_type: isCounsellingMode ? 'counselling' : 'appointment',
      };
      if (clinicFilter && clinicFilter !== 'all') params.clinic_id = clinicFilter;
      const res = await adminMasterAppointmentService.getStats(params);
      if (res.success && res.data) {
        setStats(res.data);
      }
    } catch (err) {
      console.error(err);
    }
  }, [clinicFilter, isCounsellingMode]);

  useEffect(() => {
    fetchAppointments(1);
    fetchStats();
  }, [fetchAppointments, fetchStats]);

  // Click on a stat card to filter
  const handleStatCardClick = (cardKey) => {
    setActiveStatCard(cardKey);
    if (cardKey === 'all') {
      setStatusFilter('');
    } else {
      setStatusFilter(cardKey);
    }
  };

  // Delete handler
  const handleDeleteConfirm = async () => {
    if (!deleteId) return;
    setDeleting(true);
    try {
      await adminMasterAppointmentService.delete(deleteId);
      toast.success('Master appointment and all associated sessions deleted successfully.');
      setDeleteId(null);
      fetchAppointments(pagination.current_page);
      fetchStats();
    } catch (err) {
      console.error(err);
      toast.error(err.response?.data?.message || 'Failed to delete master appointment.');
    } finally {
      setDeleting(false);
    }
  };

  const getRowTotalFee = (row) => {
    const baseFee = Number(row?.appointment_fees || 0);
    if (row?.is_custom_pricing || baseFee > 0) {
      return Number.isNaN(baseFee) ? 0 : baseFee;
    }
    const gstPct = Number(row?.gst_percentage || 0);
    if (Array.isArray(row?.package_services) && row.package_services.length > 0) {
      const pkgSum = row.package_services.reduce((acc, ps) => {
        const fee = Number(ps?.service_fee ?? ps?.service?.price ?? 0);
        return acc + (Number.isNaN(fee) ? 0 : fee);
      }, 0);
      const extraSessionsSum = Array.isArray(row?.sessions)
        ? row.sessions
            .filter((s) => !s.master_appointment_service_id)
            .reduce((acc, s) => acc + Number(s?.consultation_fee ?? s?.service?.price ?? 0), 0)
        : 0;
      const productSum = Array.isArray(row?.products)
        ? row.products.reduce((acc, p) => acc + Number(p?.total_price ?? 0), 0)
        : 0;
      const serviceSubtotal = pkgSum + extraSessionsSum;
      const gstAmt = gstPct > 0 ? Number(((serviceSubtotal * gstPct) / 100).toFixed(2)) : 0;
      const total = Number((serviceSubtotal + gstAmt + productSum).toFixed(2));
      if (total > 0) return total;
    }
    if (Array.isArray(row?.sessions) && row.sessions.length > 0) {
      const sessionsSum = row.sessions.reduce((acc, s) => {
        const fee = Number(s?.consultation_fee ?? s?.service?.price ?? s?.payment_amount ?? 0);
        return acc + (Number.isNaN(fee) ? 0 : fee);
      }, 0);
      const gstAmt = gstPct > 0 ? Number(((sessionsSum * gstPct) / 100).toFixed(2)) : 0;
      if (sessionsSum > 0) {
        return Number((sessionsSum + gstAmt).toFixed(2));
      }
    }
    return Number.isNaN(baseFee) ? 0 : baseFee;
  };

  // DataTable column definitions
  const columns = [
    {
      header: 'S.NO.',
      className: 'w-16 text-center text-xs font-semibold text-slate-500',
      render: (row, rowIndex) => (
        <span className="text-slate-500 font-medium">
          {(pagination.current_page - 1) * pagination.per_page + (rowIndex + 1)}
        </span>
      ),
    },
    {
      header: 'BOOKING DATE',
      className: 'whitespace-nowrap',
      render: (row) => {
        const d = row.appointment_date ? new Date(row.appointment_date) : null;
        return (
          <div className="text-xs">
            <span className="font-semibold text-slate-800">
              {d ? d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : 'N/A'}
            </span>
          </div>
        );
      },
    },
    {
      header: isCounsellingMode ? 'COUNSELLING #' : 'PACKAGE #',
      className: 'font-semibold text-xs',
      render: (row) => {
        const isCounselling = isRowCounselling(row);
        const rawNotes = String(row.notes || '').trim();
        const isLegacyImportNote = /^zenoti\b/i.test(rawNotes);
        let packageLabel = !isLegacyImportNote ? rawNotes : '';
        if (!packageLabel && Array.isArray(row.package_services) && row.package_services.length > 0) {
          const grouped = new Map();
          row.package_services.forEach((ps) => {
            const name = ps?.service?.name;
            if (!name) return;
            const qty = Math.max(1, Number(ps?.quantity || 1));
            grouped.set(name, (grouped.get(name) || 0) + qty);
          });
          packageLabel = Array.from(grouped.entries())
            .map(([name, qty]) => (qty > 1 ? `${name} x${qty}` : name))
            .join(', ');
        }
        if (!packageLabel && Array.isArray(row.sessions) && row.sessions.length > 0) {
          const uniqueNames = Array.from(
            new Set(row.sessions.map((s) => s?.service?.name || s?.treatment_details).filter(Boolean))
          );
          packageLabel = uniqueNames.join(', ');
        }

        return (
          <button
            onClick={() =>
              navigate(`${getRowBasePath(row)}/${row.id}`, {
                state: { from: getRowDirectoryPath(row) },
              })
            }
            className="text-left group cursor-pointer space-y-1"
          >
            <span
              className={`inline-block px-2.5 py-1 text-xs font-bold rounded-lg border transition-colors ${isCounselling
                  ? 'text-cyan-800 bg-cyan-50 border-cyan-200/80 group-hover:bg-cyan-100'
                  : 'text-blue-700 bg-blue-50 border-blue-200/80 group-hover:bg-blue-100 group-hover:border-blue-300'
                }`}
            >
              {row.appointment_number}
            </span>
            {isCounselling ? (
              <span className="block text-[10px] font-bold uppercase tracking-wider text-cyan-700">
                Counselling
              </span>
            ) : packageLabel ? (
              <span className="flex items-center gap-1 text-[11px] font-semibold text-indigo-700 max-w-[200px] truncate" title={packageLabel}>
                <Package className="w-3 h-3 text-indigo-500 shrink-0" />
                <span className="truncate">{packageLabel}</span>
              </span>
            ) : null}
          </button>
        );
      },
    },
    {
      header: 'CUSTOMER',
      render: (row) => (
        <div>
          <div className="font-semibold text-slate-900 text-sm">{row.customer?.name || 'N/A'}</div>
          <div className="text-xs text-slate-500 font-mono">{row.customer?.mobile || ''}</div>
        </div>
      ),
    },
    {
      header: 'FEES (₹)',
      className: 'text-right',
      render: (row) => {
        const totalFee = getRowTotalFee(row);
        const gstAmt = Number(row?.gst_amount || 0);
        const gstPct = Number(row?.gst_percentage || 0);
        return (
          <div className="flex flex-col items-end">
            <span className="font-bold text-slate-900 text-sm font-mono">
              ₹{totalFee.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </span>
            {gstAmt > 0 && (
              <span className="text-[10px] font-semibold text-slate-400 font-mono">
                Incl. {gstPct}% GST
              </span>
            )}
          </div>
        );
      },
    },
    {
      header: 'COLLECTION (₹)',
      className: 'text-right whitespace-nowrap',
      render: (row) => {
        const totalFee = getRowTotalFee(row);

        let paid = Number(row.total_paid || 0);
        if (row.total_paid === undefined) {
          if (Array.isArray(row.payments) && row.payments.length > 0) {
            paid = row.payments.reduce((acc, p) => acc + Number(p.amount || 0), 0);
          } else if (Array.isArray(row.sessions)) {
            paid = row.sessions.reduce((acc, s) => acc + Number(s.payment_amount || 0), 0);
          }
        }
        let discount = Number(row.total_discount || 0);
        if (row.total_discount === undefined && Array.isArray(row.payments) && row.payments.length > 0) {
          discount = row.payments.reduce(
            (acc, p) => acc + Number(p.service_discount || 0) + Number(p.product_discount || 0),
            0
          );
        }
        const settled = paid + discount;
        const balance = Math.max(0, Number((totalFee - settled).toFixed(2)));
        const hasCollectibleFee = totalFee > 0;
        const isPaid = balance <= 0 && hasCollectibleFee;
        const isPartial = settled > 0 && balance > 0;

        if (!hasCollectibleFee) {
          return (
            <div className="flex flex-col items-end gap-1">
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-50 text-slate-600 border border-slate-200">
                <span>No Fee</span>
                <span className="font-mono text-slate-500 text-[11px]">₹0.00</span>
              </span>
              <span className="text-[10px] font-medium text-slate-400">Free / No Dues</span>
            </div>
          );
        }

        return (
          <div className="flex flex-col items-end gap-1">
            {isPaid ? (
              <button
                type="button"
                onClick={() => canCollectPayment && handleOpenCollectionModal(row)}
                disabled={!canCollectPayment}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-50 text-emerald-800 border border-emerald-200/90 transition-all shadow-2xs group ${canCollectPayment ? 'hover:bg-emerald-100 hover:border-emerald-300 cursor-pointer' : 'opacity-80 cursor-default'}`}
                title={canCollectPayment ? 'View Payment Ledger & Receipts' : 'Paid'}
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                <span>Paid</span>
                <span className="font-mono text-emerald-700 bg-white px-1.5 py-0.5 rounded text-[11px] border border-emerald-200/70">
                  ₹{paid.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </span>
              </button>
            ) : isPartial ? (
              canCollectPayment ? (
                <button
                  type="button"
                  onClick={() => handleOpenCollectionModal(row)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-white bg-slate-900 hover:bg-emerald-700 transition-all shadow-xs cursor-pointer group"
                  title="Click to Collect Remaining Balance"
                >
                  <ReceiptIndianRupee className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Collect Due</span>
                  <span className="font-mono text-emerald-300 bg-slate-800 group-hover:bg-emerald-800 px-1.5 py-0.5 rounded text-[11px] transition-colors">
                    ₹{balance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </span>
                </button>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200">
                  Due ₹{balance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </span>
              )
            ) : canCollectPayment ? (
              <button
                type="button"
                onClick={() => handleOpenCollectionModal(row)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 transition-all shadow-xs cursor-pointer group"
                title="Click to Receive Payment Collection"
              >
                <ReceiptIndianRupee className="w-3.5 h-3.5 text-white" />
                <span>Collect Payment</span>
                <span className="font-mono text-white bg-emerald-700/80 px-1.5 py-0.5 rounded text-[11px]">
                  ₹{totalFee.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </span>
              </button>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200">
                Unpaid ₹{totalFee.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </span>
            )}
            <div className="flex items-center gap-1 text-[10px] font-mono">
              {isPaid ? (
                <span className="text-emerald-700 font-semibold flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                  {discount > 0
                    ? `Cleared ✓ (Disc: ₹${discount.toLocaleString('en-IN')})`
                    : 'Cleared in Full ✓'}
                </span>
              ) : isPartial ? (
                <>
                  <span className="text-emerald-700 font-bold">Paid: ₹{paid.toLocaleString('en-IN')}</span>
                  {discount > 0 && (
                    <>
                      <span className="text-slate-300">•</span>
                      <span className="text-amber-600 font-bold">Disc: ₹{discount.toLocaleString('en-IN')}</span>
                    </>
                  )}
                  <span className="text-slate-300">•</span>
                  <span className="text-rose-600 font-bold">Due: ₹{balance.toLocaleString('en-IN')}</span>
                </>
              ) : (
                <span className="text-rose-600 font-semibold flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-500"></span>
                  Total Due: ₹{balance.toLocaleString('en-IN')}
                </span>
              )}
            </div>
          </div>
        );
      },
    },
    {
      header: 'SERVICE BREAKDOWN',
      render: (row) => {
        const total = row.total_sessions_count || 0;
        const pending = row.pending_sessions_count || 0;
        const inProgress = row.in_progress_sessions_count || 0;
        const completed = row.completed_sessions_count || 0;
        const cancelled = row.cancelled_sessions_count || 0;
        const hasPkgServices = Array.isArray(row.package_services) && row.package_services.length > 0;
        const purchasedQty = Number(row.total_purchased_slots ?? 0);
        const usedQty = Number(row.scheduled_slots_count ?? 0);
        const balanceQty = Math.max(0, purchasedQty - usedQty);

        return (
          <div className="space-y-1">
            <div className="flex items-center space-x-1.5 text-xs font-semibold text-slate-700">
              <Layers className="w-3.5 h-3.5 text-indigo-500" />
              <span>
                {hasPkgServices
                  ? `${usedQty}/${purchasedQty} Qty (${balanceQty} Bal)`
                  : `${total} ${
                      isCounsellingMode
                        ? total === 1
                          ? 'Counselling'
                          : 'Counsellings'
                        : total === 1
                          ? 'Total Service'
                          : 'Total Services'
                    }`}
              </span>
            </div>
            <div className="flex flex-wrap gap-1">
              {!isRowCounselling(row) && row.is_running_package && (
                <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-blue-50 text-blue-700 border border-blue-200">
                  Running
                </span>
              )}
              {pending > 0 && (
                <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-amber-50 text-amber-700 border border-amber-200">
                  {pending} Pending
                </span>
              )}
              {inProgress > 0 && (
                <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-purple-50 text-purple-700 border border-purple-200">
                  {inProgress} Active
                </span>
              )}
              {completed > 0 && (
                <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                  {completed} Done
                </span>
              )}
              {cancelled > 0 && (
                <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-rose-50 text-rose-700 border border-rose-200">
                  {cancelled} Cancelled
                </span>
              )}
            </div>
          </div>
        );
      },
    },
    {
      header: 'ACTIONS',
      className: 'text-center w-28',
      render: (row) => (
        <div className="flex items-center justify-center space-x-1.5">
          <button
            onClick={() => handleOpenReceipt(null, row)}
            className="p-1.5 text-emerald-600 hover:text-emerald-800 hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer"
            title="Download / Print Payment Receipt (₹)"
          >
            <ReceiptIndianRupee className="w-4 h-4" />
          </button>
          <button
            onClick={() => {
              const primarySesId = row.sessions?.[0]?.id;
              if (isRowCounselling(row) && primarySesId) {
                navigate(`/admin/appointment-details/${primarySesId}`, {
                  state: { from: '/admin/counselling' },
                });
                return;
              }
              navigate(`${getRowBasePath(row)}/${row.id}`, {
                state: { from: getRowDirectoryPath(row) },
              });
            }}
            className="p-1.5 text-blue-600 hover:text-blue-800 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
            title={isCounsellingMode ? 'View & Update Counselling Status' : 'View Details & Sessions'}
          >
            <Eye className="w-4 h-4" />
          </button>
          {canEditBooking && (
            <button
              onClick={() =>
                navigate(`${getRowBasePath(row)}/${row.id}/edit`, {
                  state: { from: getRowDirectoryPath(row) },
                })
              }
              className="p-1.5 text-indigo-600 hover:text-indigo-800 hover:bg-indigo-50 rounded-lg transition-colors cursor-pointer"
              title={isCounsellingMode ? 'Edit Counselling' : 'Edit Master Appointment'}
            >
              <Edit3 className="w-4 h-4" />
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header Card */}
      <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <div className={`inline-flex items-center space-x-1.5 text-xs font-medium px-2.5 py-0.5 rounded-full border ${isCounsellingMode
                ? 'text-cyan-700 bg-cyan-50 border-cyan-200'
                : 'text-blue-600 bg-blue-50 border-blue-100'
              }`}>
              <Calendar className="w-3.5 h-3.5" />
              <span>{isCounsellingMode ? 'Patient Consultation & Counselling' : 'Schedule & Multiple Sessions Management'}</span>
            </div>
            {user?.clinic && (
              <span className="inline-flex items-center gap-1.5 px-3 py-0.5 text-xs font-bold rounded-full bg-teal-50 text-teal-700 border border-teal-200">
                <Building2 className="w-3 h-3 text-teal-600" />
                <span>{user.clinic.name} ({user.clinic.clinic_code})</span>
              </span>
            )}
          </div>
          <h1 className="text-2xl font-bold text-slate-900">
            {isCounsellingMode ? 'Counselling Directory' : 'Packages Directory'}
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {isCounsellingMode
              ? 'Manage patient counselling schedules, consultation fees, doctor assignments & payment receipts.'
              : 'Manage booked packages, dynamic service schedules, staff commissions, and reschedule history.'}
          </p>
        </div>

        <div className="flex items-center space-x-3 w-full md:w-auto">
          {canViewCalendar && (
            <button
              onClick={() => navigate('/admin/appointments/calendar')}
              className="flex-1 md:flex-initial inline-flex items-center justify-center space-x-2 px-4 py-2.5 text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors"
            >
              <CalendarDays className="w-4 h-4 text-slate-600" />
              <span>Calendar View</span>
            </button>
          )}
          {canCreateBooking && (
            <button
              onClick={() => navigate(isCounsellingMode ? '/admin/counselling/create' : '/admin/package/create')}
              className={`flex-1 md:flex-initial inline-flex items-center justify-center space-x-2 px-5 py-2.5 text-sm font-semibold text-white rounded-xl shadow-md transition-all cursor-pointer ${isCounsellingMode
                  ? 'bg-gradient-to-r from-teal-600 to-cyan-600 hover:from-teal-700 hover:to-cyan-700 shadow-cyan-500/20'
                  : 'bg-blue-600 hover:bg-blue-700 shadow-blue-500/20'
                }`}
            >
              <Plus className="w-4 h-4" />
              <span>{isCounsellingMode ? 'New Counselling' : 'Book Packages'}</span>
            </button>
          )}
        </div>
      </div>

      {/* 6 Clickable Stat Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3.5">
        {/* Total Master */}
        <div
          onClick={() => handleStatCardClick('all')}
          className={`cursor-pointer p-4 bg-white rounded-2xl border transition-all ${activeStatCard === 'all'
              ? 'border-blue-500 ring-2 ring-blue-500/20 shadow-md'
              : 'border-slate-100 hover:border-slate-300 shadow-xs'
            }`}
        >
          <div className="flex items-center justify-between mb-2">
            <div className="p-2 bg-blue-50 text-blue-600 rounded-xl">
              <Calendar className="w-4 h-4" />
            </div>
            <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Master</span>
          </div>
          <div className="text-2xl font-black text-slate-900">{stats.total_master}</div>
          <div className="text-xs font-semibold text-slate-600 mt-0.5">Total Bookings</div>
        </div>

        {/* Total Quantities / Sessions */}
        <div
          onClick={() => handleStatCardClick('all')}
          className={`cursor-pointer p-4 bg-white rounded-2xl border transition-all ${activeStatCard === 'all_sessions'
              ? 'border-indigo-500 ring-2 ring-indigo-500/20 shadow-md'
              : 'border-slate-100 hover:border-slate-300 shadow-xs'
            }`}
        >
          <div className="flex items-center justify-between mb-2">
            <div className="p-2 bg-indigo-50 text-indigo-600 rounded-xl">
              <Layers className="w-4 h-4" />
            </div>
            <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">
              {isCounsellingMode ? 'Sessions' : 'Quantities'}
            </span>
          </div>
          <div className="text-2xl font-black text-slate-900">
            {isCounsellingMode ? stats.total_sessions : (stats.total_quantities ?? stats.total_purchased_slots ?? 0)}
          </div>
          <div className="text-xs font-semibold text-slate-600 mt-0.5">
            {isCounsellingMode ? 'Total Sessions' : 'Total Quantities'}
          </div>
        </div>

        {/* Pending Quantities / Sessions */}
        <div
          onClick={() => handleStatCardClick('pending')}
          className={`cursor-pointer p-4 bg-white rounded-2xl border transition-all ${activeStatCard === 'pending'
              ? 'border-amber-500 ring-2 ring-amber-500/20 shadow-md'
              : 'border-slate-100 hover:border-slate-300 shadow-xs'
            }`}
        >
          <div className="flex items-center justify-between mb-2">
            <div className="p-2 bg-amber-50 text-amber-600 rounded-xl">
              <Clock className="w-4 h-4" />
            </div>
            <span className="text-[10px] uppercase font-bold text-amber-600 tracking-wider">Pending</span>
          </div>
          <div className="text-2xl font-black text-amber-700">
            {isCounsellingMode ? stats.pending_sessions : (stats.pending_quantities ?? stats.remaining_slots ?? 0)}
          </div>
          <div className="text-xs font-semibold text-slate-600 mt-0.5">
            {isCounsellingMode ? 'Pending Sessions' : 'Pending Quantities'}
          </div>
        </div>

        {/* In Progress Sessions */}
        <div
          onClick={() => handleStatCardClick('in_progress')}
          className={`cursor-pointer p-4 bg-white rounded-2xl border transition-all ${activeStatCard === 'in_progress'
              ? 'border-purple-500 ring-2 ring-purple-500/20 shadow-md'
              : 'border-slate-100 hover:border-slate-300 shadow-xs'
            }`}
        >
          <div className="flex items-center justify-between mb-2">
            <div className="p-2 bg-purple-50 text-purple-600 rounded-xl">
              <Loader2 className="w-4 h-4" />
            </div>
            <span className="text-[10px] uppercase font-bold text-purple-600 tracking-wider">Active</span>
          </div>
          <div className="text-2xl font-black text-purple-700">{stats.in_progress_sessions}</div>
          <div className="text-xs font-semibold text-slate-600 mt-0.5">In Progress</div>
        </div>

        {/* Completed Sessions */}
        <div
          onClick={() => handleStatCardClick('completed')}
          className={`cursor-pointer p-4 bg-white rounded-2xl border transition-all ${activeStatCard === 'completed'
              ? 'border-emerald-500 ring-2 ring-emerald-500/20 shadow-md'
              : 'border-slate-100 hover:border-slate-300 shadow-xs'
            }`}
        >
          <div className="flex items-center justify-between mb-2">
            <div className="p-2 bg-emerald-50 text-emerald-600 rounded-xl">
              <CheckCircle2 className="w-4 h-4" />
            </div>
            <span className="text-[10px] uppercase font-bold text-emerald-600 tracking-wider">Done</span>
          </div>
          <div className="text-2xl font-black text-emerald-700">{stats.completed_sessions}</div>
          <div className="text-xs font-semibold text-slate-600 mt-0.5">Completed</div>
        </div>

        {/* Cancelled Sessions */}
        <div
          onClick={() => handleStatCardClick('cancelled')}
          className={`cursor-pointer p-4 bg-white rounded-2xl border transition-all ${activeStatCard === 'cancelled'
              ? 'border-rose-500 ring-2 ring-rose-500/20 shadow-md'
              : 'border-slate-100 hover:border-slate-300 shadow-xs'
            }`}
        >
          <div className="flex items-center justify-between mb-2">
            <div className="p-2 bg-rose-50 text-rose-600 rounded-xl">
              <XCircle className="w-4 h-4" />
            </div>
            <span className="text-[10px] uppercase font-bold text-rose-600 tracking-wider">Cancel</span>
          </div>
          <div className="text-2xl font-black text-rose-700">{stats.cancelled_sessions}</div>
          <div className="text-xs font-semibold text-slate-600 mt-0.5">Cancelled</div>
        </div>
      </div>

      {/* Filter Bar & DataTable */}
      <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-100 space-y-4">
        {/* Filters Row */}
        {isCounsellingMode ? (
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setDateFilter('today')}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  dateFilter === 'today'
                    ? 'bg-cyan-600 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                Today&apos;s Counselling
              </button>
              <button
                type="button"
                onClick={() => setDateFilter('upcoming')}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  dateFilter === 'upcoming'
                    ? 'bg-cyan-600 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                Upcoming Counselling
              </button>
              <button
                type="button"
                onClick={() => setDateFilter('previous')}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  dateFilter === 'previous'
                    ? 'bg-cyan-600 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                Previous Counselling
              </button>

              <div className="h-5 w-px bg-slate-200 mx-1 hidden sm:block" />

              <select
                value={statusFilter}
                onChange={(e) => {
                  const val = e.target.value;
                  setStatusFilter(val);
                  setActiveStatCard(val || 'all');
                }}
                className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-cyan-500/20 transition-colors"
              >
                <option value="">All Statuses</option>
                <option value="pending">Pending</option>
                <option value="in_progress">In Progress</option>
                <option value="completed">Completed</option>
                <option value="cancelled">Cancelled</option>
              </select>

              {!user?.clinic && clinics.length > 0 && (
                <select
                  value={clinicFilter}
                  onChange={(e) => setClinicFilter(e.target.value)}
                  className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-cyan-500/20 transition-colors max-w-[200px] truncate"
                >
                  <option value="">All Clinics (Branches)</option>
                  {clinics.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} {c.branch_name ? `(${c.branch_name})` : (c.location ? `(${c.location})` : '')}
                    </option>
                  ))}
                </select>
              )}

              {(search || statusFilter || dateFilter !== 'today') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setDateFilter('today');
                    setStatusFilter('');
                    setActiveStatCard('all');
                  }}
                  className="px-2.5 py-2 text-xs font-semibold text-rose-600 hover:text-rose-700 bg-rose-50 hover:bg-rose-100/80 border border-rose-200/60 rounded-xl transition-all flex items-center gap-1 cursor-pointer shadow-2xs"
                  title="Reset all filters"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>
              )}
            </div>

            <div className="relative w-full lg:w-72">
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by counselling #, patient, treatment..."
                className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-500/20 focus:border-cyan-600 transition-colors"
              />
            </div>
          </div>
        ) : (
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
          {/* Search Input */}
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by appointment #, patient, sales team, treatment..."
              className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 transition-colors"
            />
          </div>

          {/* Dropdown Filters */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Date filter */}
            <select
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 transition-colors"
            >
              <option value="">All Dates</option>
              <option value="current">Current (Today)</option>
              <option value="preview">Preview (Other Days)</option>
            </select>

            {/* Customer filter */}
            <select
              value={customerIdFilter}
              onChange={(e) => setCustomerIdFilter(e.target.value)}
              className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 transition-colors max-w-[150px] truncate"
            >
              <option value="">All Patients</option>
              {options.customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            {/* Sales Team filter */}
            <select
              value={salesTeamIdFilter}
              onChange={(e) => setSalesTeamIdFilter(e.target.value)}
              className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 transition-colors max-w-[150px] truncate"
            >
              <option value="">All Sales Teams</option>
              {options.sales_teams.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.name}
                </option>
              ))}
            </select>

            {/* Status Filter (In place of circled clinic badge) */}
            <select
              value={statusFilter}
              onChange={(e) => {
                const val = e.target.value;
                setStatusFilter(val);
                setActiveStatCard(val || 'all');
              }}
              className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 transition-colors"
            >
              <option value="">All Statuses</option>
              <option value="running">Running Packages</option>
              <option value="pending">Pending</option>
              <option value="in_progress">In Progress</option>
              <option value="completed">Completed</option>
              <option value="cancelled">Cancelled</option>
            </select>

            {/* Clinic Filter (Only visible if multi-clinic without fixed admin clinic) */}
            {!user?.clinic && clinics.length > 0 && (
              <select
                value={clinicFilter}
                onChange={(e) => setClinicFilter(e.target.value)}
                className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 transition-colors max-w-[200px] truncate"
              >
                <option value="">All Clinics (Branches)</option>
                {clinics.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.branch_name ? `(${c.branch_name})` : (c.location ? `(${c.location})` : '')}
                  </option>
                ))}
              </select>
            )}

            {/* Reset Filter Button */}
            {(search || dateFilter || customerIdFilter || salesTeamIdFilter || statusFilter) && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setDateFilter('');
                  setCustomerIdFilter('');
                  setSalesTeamIdFilter('');
                  setStatusFilter('');
                  setActiveStatCard('all');
                }}
                className="px-2.5 py-2 text-xs font-semibold text-rose-600 hover:text-rose-700 bg-rose-50 hover:bg-rose-100/80 border border-rose-200/60 rounded-xl transition-all flex items-center gap-1 cursor-pointer shadow-2xs"
                title="Reset all filters"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>
        )}

        {/* Data Table */}
        <DataTable
          columns={columns}
          data={appointments}
          isLoading={loading}
          loadingMessage={
            isCounsellingMode
              ? 'Loading counselling directory...'
              : 'Loading packages directory...'
          }
          pagination={pagination}
          onPageChange={(page) => fetchAppointments(page)}
          emptyDescription={
            isCounsellingMode
              ? 'No counselling records found matching your search or filters.'
              : 'No master appointments found matching your search or filters.'
          }
        />
      </div>

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        isOpen={Boolean(deleteId)}
        title="Delete Master Appointment"
        message="Are you sure you want to delete this master appointment? All associated sessions, assigned slots, and reschedule records under this booking will also be removed."
        confirmText={deleting ? 'Deleting...' : 'Delete Appointment'}
        isDangerous={true}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setDeleteId(null)}
        isLoading={deleting}
      />

      {/* Master Appointment Payment Receipt Modal */}
      <AppointmentReceiptModal
        isOpen={receiptModal.isOpen}
        onClose={() => setReceiptModal({ isOpen: false, appointment: null, payment: null, type: 'master' })}
        appointment={receiptModal.appointment}
        payment={receiptModal.payment}
        type={receiptModal.type}
      />
    </div>
  );
}

