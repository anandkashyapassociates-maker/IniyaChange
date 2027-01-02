import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import {
  Calendar,
  Clock,
  User,
  ArrowLeft,
  IndianRupee,
  Plus,
  Trash2,
  History,
  RotateCw,
  Package,
  Layers,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Loader2,
  ShieldCheck,
  ChevronRight,
  Sparkles,
  ReceiptIndianRupee,
  Wallet,
  Image as ImageIcon,
  ExternalLink,
  Upload,
  X,
  Check,
  Building2,
  MapPin,
  UserCheck,
  Edit3,
  FileText,
} from 'lucide-react';
import adminMasterAppointmentService from '../../services/adminMasterAppointmentService';
import SessionRescheduleModal from '../../components/admin/SessionRescheduleModal';
import SessionReassignStaffModal from '../../components/admin/SessionReassignStaffModal';
import SessionRescheduleHistoryModal from '../../components/admin/SessionRescheduleHistoryModal';
import ConfirmDialog from '../../components/ConfirmDialog';
import ProductMultiSelectDropdown from '../../components/admin/ProductMultiSelectDropdown';
import AppointmentReceiptModal from '../../components/admin/AppointmentReceiptModal';
import SessionProductsModal from '../../components/admin/SessionProductsModal';
import PackageAppointmentsModal from '../../components/admin/PackageAppointmentsModal';
import StaffAvatar from '../../components/StaffAvatar';
import TablePagination, { paginateRows } from '../../components/TablePagination';
import { useToast } from '../../context/ToastContext';
import { useAdminAuth } from '../../features/auth/AdminAuthContext';
import { getImageUrl } from '../../utils/imageUrl';
import { getPackageServiceQuantity, getPackageServiceSlotUsage, getSessionSlotContext } from '../../utils/appointmentSlots';

export default function AdminMasterAppointmentDetailsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const { user, hasPermission } = useAdminAuth();

  const isStaff =
    user?.role?.toLowerCase() === 'staff' ||
    user?.user_type?.toLowerCase() === 'staff' ||
    Boolean(user?.is_staff) ||
    user?.role === 'Staff Practitioner' ||
    Boolean(user?.staff_code);

  const [loading, setLoading] = useState(true);
  const [appointment, setAppointment] = useState(null);
  const isCounselling =
    appointment?.booking_type === 'counselling' ||
    String(appointment?.appointment_number || '').startsWith('CNS-') ||
    location.pathname.startsWith('/admin/counselling');

  const canCollectPayment = hasPermission(isCounselling ? 'counselling.collect_payment' : 'packages.directory.collect_payment');
  const canEditPackage = hasPermission(isCounselling ? 'counselling.edit' : 'packages.directory.edit');
  const canDeletePackage = hasPermission(isCounselling ? 'counselling.delete' : 'packages.directory.delete');
  const basePath = isCounselling ? '/admin/counselling' : '/admin/appointments';
  const directoryPath = isCounselling ? '/admin/counselling' : '/admin/appointments';
  const backTarget =
    location.state?.from &&
      !location.state.from.startsWith(`${basePath}/${id}`) &&
      !location.state.from.startsWith(`/admin/appointments/${id}`) &&
      !location.state.from.startsWith(`/admin/counselling/${id}`)
      ? location.state.from
      : directoryPath;
  const backLabel = backTarget.startsWith('/admin/appointments/calendar')
    ? 'Back to Service Calendar'
    : isCounselling
      ? 'Back to Counselling Directory'
      : 'Back to Packages Directory';
  const [staffList, setStaffList] = useState([]);
  const [inventoryProducts, setInventoryProducts] = useState([]);
  const [servicesTree, setServicesTree] = useState([]);

  // Modals state
  const [showNewAppointmentModal, setShowNewAppointmentModal] = useState(false);
  const [selectedPackageServiceId, setSelectedPackageServiceId] = useState(null);
  const [rescheduleSession, setRescheduleSession] = useState(null);
  const [reassignSession, setReassignSession] = useState(null);
  const [historySession, setHistorySession] = useState(null);
  const [deleteSessionId, setDeleteSessionId] = useState(null);
  const [deletingSession, setDeletingSession] = useState(false);
  const [receiptModal, setReceiptModal] = useState({ isOpen: false, type: 'master', session: null, payment: null });
  const [viewProductsSession, setViewProductsSession] = useState(null);
  const [sessionsPage, setSessionsPage] = useState(1);
  const [sessionsPerPage, setSessionsPerPage] = useState(10);

  // Receipt Handlers
  const handleOpenMasterReceipt = () => {
    setReceiptModal({ isOpen: true, type: 'master', session: null, payment: null });
  };

  const handleOpenSessionReceipt = (ses) => {
    setReceiptModal({ isOpen: true, type: 'session', session: ses, payment: null });
  };

  const handleCloseReceipt = () => {
    setReceiptModal({ isOpen: false, type: 'master', session: null, payment: null });
  };

  const handleOpenNewAppointmentModal = (pkgServiceId = null) => {
    setSelectedPackageServiceId(pkgServiceId);
    setShowNewAppointmentModal(true);
  };

  // Add extra session modal/form state
  const [showAddSessionModal, setShowAddSessionModal] = useState(false);
  const [addingSession, setAddingSession] = useState(false);
  const todayStr = new Date().toISOString().split('T')[0];
  const [newSessionData, setNewSessionData] = useState({
    category_id: '',
    sub_category_id: '',
    service_id: '',
    slots: '',
    service_price: '0',
    treatment_details: '',
    staff_id: '',
    staff_commission: '0',
    inventory_product_id: '',
    inventory_product_ids: [],
  });

  const handleNewSessionCategoryChange = (catId) => {
    setNewSessionData((prev) => ({
      ...prev,
      category_id: catId,
      sub_category_id: '',
      service_id: '',
      slots: '',
      service_price: '0',
    }));
  };

  const handleNewSessionSubCategoryChange = (subId) => {
    setNewSessionData((prev) => ({
      ...prev,
      sub_category_id: subId,
      service_id: '',
      slots: '',
      service_price: '0',
    }));
  };

  const handleNewSessionServiceChange = (serviceId) => {
    const cat = servicesTree.find((c) => String(c.id) === String(newSessionData.category_id));
    const sub = cat?.children?.find((s) => String(s.id) === String(newSessionData.sub_category_id));
    const svc = sub?.services?.find((s) => String(s.id) === String(serviceId));

    setNewSessionData((prev) => ({
      ...prev,
      service_id: serviceId,
      slots: svc ? String(svc.slots !== undefined && svc.slots !== null ? svc.slots : 1) : '',
      service_price: svc ? String(svc.price !== undefined && svc.price !== null ? svc.price : '0') : '0',
    }));
  };

  // Load appointment details
  const fetchDetails = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminMasterAppointmentService.get(id);
      if (res.success && res.data) {
        setAppointment(res.data);
      }
    } catch (err) {
      console.error(err);
      toast.error('Failed to load master appointment details.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  // Load options for staff, products, and services tree
  useEffect(() => {
    adminMasterAppointmentService.getOptions()
      .then((res) => {
        if (res.success && res.data) {
          setStaffList(res.data.staff || []);
          setInventoryProducts(res.data.inventory_products || []);
          setServicesTree(res.data.services_tree || []);
          if (res.data.staff?.length > 0) {
            setNewSessionData((prev) => ({ ...prev, staff_id: String(res.data.staff[0].id) }));
          }
        }
      })
      .catch((err) => console.error(err));

    fetchDetails();
  }, [fetchDetails]);

  // Update session status
  const handleStatusChange = async (sessionId, newStatus) => {
    try {
      const res = await adminMasterAppointmentService.updateSessionStatus(sessionId, newStatus);
      toast.success(res.message || 'Session status updated!');
      fetchDetails();
    } catch (err) {
      console.error(err);
      toast.error(err.response?.data?.message || 'Failed to update session status.');
    }
  };

  // Delete session
  const handleDeleteSessionConfirm = async () => {
    if (!deleteSessionId) return;
    setDeletingSession(true);
    try {
      await adminMasterAppointmentService.deleteSession(deleteSessionId);
      toast.success('Session deleted successfully.');
      setDeleteSessionId(null);
      fetchDetails();
    } catch (err) {
      console.error(err);
      toast.error('Failed to delete session.');
    } finally {
      setDeletingSession(false);
    }
  };

  // Add extra service submit
  const handleAddSessionSubmit = async (e) => {
    e.preventDefault();
    if (!newSessionData.category_id) {
      toast.error('Please select a Category.');
      return;
    }
    if (!newSessionData.sub_category_id) {
      toast.error('Please select a Sub-Category.');
      return;
    }
    if (!newSessionData.service_id) {
      toast.error('Please select a Service.');
      return;
    }
    if (
      newSessionData.service_price === '' ||
      newSessionData.service_price === null ||
      Number.isNaN(Number(newSessionData.service_price)) ||
      Number(newSessionData.service_price) < 0
    ) {
      toast.error('Please enter a valid Service Fee.');
      return;
    }
    if (!newSessionData.staff_id) {
      toast.error('Please assign a doctor / staff member.');
      return;
    }

    setAddingSession(true);
    try {
      let res;
      if (!isCounselling && (appointment?.package_services?.length ?? 0) > 0) {
        res = await adminMasterAppointmentService.addPackageService(id, {
          service_id: Number(newSessionData.service_id),
          slots: Math.max(1, Number(newSessionData.slots || 1)),
          service_fee: Number(newSessionData.service_price || 0),
          staff_id: Number(newSessionData.staff_id),
          treatment_details: (newSessionData.treatment_details || '').trim(),
        });
      } else {
        const pIds = (newSessionData.inventory_product_ids || []).map((pId) => Number(pId));
        const formData = new FormData();
        if (newSessionData.service_id) {
          formData.append('service_id', String(Number(newSessionData.service_id)));
        }
        if (newSessionData.service_price !== undefined && newSessionData.service_price !== '') {
          formData.append('consultation_fee', String(Number(newSessionData.service_price)));
        }
        const appointmentDateStr = appointment?.appointment_date
          ? String(appointment.appointment_date).split('T')[0]
          : todayStr;
        const now = new Date();
        const nowTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
        formData.append('treatment_details', (newSessionData.treatment_details || '').trim());
        formData.append('session_date', appointmentDateStr);
        formData.append('session_time', nowTime);
        formData.append('staff_id', String(Number(newSessionData.staff_id)));
        formData.append('staff_commission', String(Number(newSessionData.staff_commission || 0)));
        pIds.forEach((pId) => {
          formData.append('inventory_product_ids[]', String(pId));
        });
        if (pIds.length > 0) {
          formData.append('inventory_product_id', String(pIds[0]));
        }

        res = await adminMasterAppointmentService.addSession(id, formData);
      }

      toast.success(res.message || 'Extra service added successfully!');
      setShowAddSessionModal(false);
      setNewSessionData({
        category_id: '',
        sub_category_id: '',
        service_id: '',
        slots: '',
        service_price: '0',
        treatment_details: '',
        staff_id: staffList[0]?.id ? String(staffList[0].id) : '',
        staff_commission: '0',
        inventory_product_id: '',
        inventory_product_ids: [],
      });
      fetchDetails();
    } catch (err) {
      console.error(err);
      toast.error(err.response?.data?.message || 'Failed to add extra service.');
    } finally {
      setAddingSession(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-[400px] flex flex-col items-center justify-center text-slate-500">
        <Loader2 className="w-8 h-8 animate-spin text-blue-600 mb-2" />
        <p className="text-sm">Loading appointment details...</p>
      </div>
    );
  }

  if (!appointment) {
    return (
      <div className="bg-white rounded-2xl p-8 text-center max-w-md mx-auto mt-12 border border-slate-100 shadow-sm">
        <AlertCircle className="w-12 h-12 text-rose-500 mx-auto mb-3" />
        <h3 className="text-lg font-bold text-slate-900">
          {isCounselling ? 'Counselling Record Not Found' : 'Appointment Not Found'}
        </h3>
        <p className="text-sm text-slate-500 mt-1">
          {isCounselling
            ? 'The requested counselling record does not exist or has been removed.'
            : 'The requested master appointment record does not exist or has been removed.'}
        </p>
        <button
          onClick={() => navigate(directoryPath)}
          className="mt-5 px-5 py-2.5 bg-blue-600 text-white rounded-xl text-sm font-semibold hover:bg-blue-700 transition-colors cursor-pointer"
        >
          {isCounselling ? 'Back to Counselling Directory' : 'Back to Appointments'}
        </button>
      </div>
    );
  }

  const sessions = appointment.sessions || [];
  const packageServices = appointment.package_services || [];
  const products = appointment.products || [];
  const primarySession = sessions[0] || null;

  const totalPurchasedSlots = packageServices.reduce((acc, ps) => acc + getPackageServiceQuantity(ps), 0);
  const totalScheduledSlots = packageServices.length > 0
    ? packageServices.reduce((acc, ps) => acc + getPackageServiceSlotUsage(ps, sessions).usedSlots, 0)
    : sessions.filter((s) => s.status !== 'cancelled').length;

  const gstPercentage = Number(appointment?.gst_percentage || 0);

  const computedPackageServiceSubtotal = packageServices.length > 0
    ? packageServices.reduce((acc, ps) => acc + Number(ps.service_fee ?? ps.service?.price ?? 0), 0) +
      sessions
        .filter((s) => !s.master_appointment_service_id)
        .reduce((acc, s) => {
          const p = s.consultation_fee !== null && s.consultation_fee !== undefined
            ? Number(s.consultation_fee)
            : (s.service?.price !== undefined ? Number(s.service.price) : Number(s.payment_amount || 0));
          return acc + (isNaN(p) ? 0 : p);
        }, 0)
    : 0;

  const productsTotalFee = products.reduce((acc, p) => acc + Number(p.total_price || 0), 0);

  const computedSessionsFee = sessions.reduce((acc, s) => {
    const p = s.consultation_fee !== null && s.consultation_fee !== undefined
      ? Number(s.consultation_fee)
      : (s.service?.price !== undefined ? Number(s.service.price) : Number(s.payment_amount || 0));
    return acc + (isNaN(p) ? 0 : p);
  }, 0);

  const isCustomPricing = Boolean(appointment?.is_custom_pricing);
  const hasSavedMasterFee = Number(appointment?.appointment_fees || 0) > 0;

  const serviceSubtotalFee = (isCustomPricing || hasSavedMasterFee)
    ? Number(appointment?.subtotal_amount ?? appointment?.appointment_fees ?? 0)
    : packageServices.length > 0
      ? computedPackageServiceSubtotal
      : (computedSessionsFee > 0 ? computedSessionsFee : Number(appointment?.subtotal_amount ?? appointment?.appointment_fees ?? 0));

  const computedGstAmount = (isCustomPricing || hasSavedMasterFee)
    ? Number(appointment?.gst_amount ?? Math.max(0, Number(appointment?.appointment_fees || 0) - serviceSubtotalFee))
    : gstPercentage > 0
      ? Number(((serviceSubtotalFee * gstPercentage) / 100).toFixed(2))
      : Number(appointment?.gst_amount || 0);

  const totalAppointmentFees = (isCustomPricing || hasSavedMasterFee)
    ? Number(appointment?.appointment_fees || 0)
    : packageServices.length > 0
      ? Number((computedPackageServiceSubtotal + computedGstAmount + productsTotalFee).toFixed(2))
      : computedSessionsFee > 0
        ? Number((computedSessionsFee + computedGstAmount).toFixed(2))
        : Number(appointment?.appointment_fees || 0);

  const totalPaid = Number(appointment.total_paid || 0);
  const totalDiscount = Number(appointment.total_discount || 0);
  const totalSettled = totalPaid + totalDiscount;
  const dueBalance = Math.max(0, Number((Number(totalAppointmentFees) - totalSettled).toFixed(2)));
  const hasCollectibleFee = Number(totalAppointmentFees) > 0;
  const isPaidInFull = hasCollectibleFee && dueBalance <= 0;
  const isPartialPayment = hasCollectibleFee && totalSettled > 0 && dueBalance > 0;
  const { rows: paginatedSessions } = paginateRows(sessions, sessionsPage, sessionsPerPage);

  return (
    <div className="space-y-6 pb-12">
      {/* Top Header Card */}
      <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="min-w-0">
          <button
            onClick={() => navigate(backTarget)}
            className="inline-flex items-center space-x-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800 mb-2 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{backLabel}</span>
          </button>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold text-slate-900">
              {isCounselling ? 'Counselling' : 'Package'}: {appointment.appointment_number}
            </h1>
            <span
              className={`px-3 py-1 text-xs font-bold rounded-full border ${isCounselling
                ? 'bg-cyan-50 text-cyan-800 border-cyan-200'
                : 'bg-blue-50 text-blue-700 border-blue-200'
                }`}
            >
              {isCounselling
                ? 'Counselling'
                : packageServices.length > 0
                  ? `${totalScheduledSlots} / ${totalPurchasedSlots} Qty Scheduled`
                  : `${sessions.length} ${sessions.length === 1 ? 'Service' : 'Services'} Total`}
            </span>
            {!isCounselling && appointment.notes && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-bold rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200">
                <Package className="w-3.5 h-3.5 text-indigo-600" />
                <span>{appointment.notes}</span>
              </span>
            )}
            {appointment.clinic && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-bold rounded-full bg-teal-50 text-teal-700 border border-teal-200">
                <Building2 className="w-3.5 h-3.5 text-teal-600" />
                <span>{appointment.clinic.name} ({appointment.clinic.clinic_code})</span>
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Booked on {appointment.appointment_date ? new Date(appointment.appointment_date).toLocaleDateString() : 'N/A'} &bull; Managed by {appointment.admin?.name || 'Admin'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0 w-full md:w-auto">
          {canCollectPayment && (!isCounselling || hasCollectibleFee) && (
            <button
              type="button"
              onClick={() =>
                navigate(`${basePath}/${id}/collection`, {
                  state: { from: `${basePath}/${id}` },
                })
              }
              className="flex-1 md:flex-initial inline-flex items-center justify-center space-x-2 px-4 py-2.5 text-sm font-bold text-white bg-gradient-to-r from-emerald-600 via-teal-600 to-cyan-600 hover:from-emerald-700 hover:to-teal-700 rounded-xl transition-all shadow-xs hover:shadow cursor-pointer whitespace-nowrap"
            >
              <Wallet className="w-4 h-4" />
              <span>{isPaidInFull ? 'Payment Ledger (₹)' : 'Collect Payment (₹)'}</span>
            </button>
          )}
          {totalPaid > 0 && (
            <button
              type="button"
              onClick={handleOpenMasterReceipt}
              className="flex-1 md:flex-initial inline-flex items-center justify-center space-x-2 px-4 py-2.5 text-sm font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-xl transition-all shadow-xs cursor-pointer whitespace-nowrap"
            >
              <ReceiptIndianRupee className="w-4 h-4" />
              <span>Payment Receipt</span>
            </button>
          )}
          {isCounselling ? (
            canEditPackage && (
              <button
                type="button"
                onClick={() =>
                  navigate(`${basePath}/${id}/edit`, {
                    state: { from: `${basePath}/${id}` },
                  })
                }
                className="flex-1 md:flex-initial inline-flex items-center justify-center space-x-2 px-4 py-2.5 text-sm font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-xl transition-all shadow-xs cursor-pointer whitespace-nowrap"
              >
                <Edit3 className="w-4 h-4" />
                <span>Edit Counselling</span>
              </button>
            )
          ) : (
            canEditPackage && (
              <button
                type="button"
                onClick={() => handleOpenNewAppointmentModal(null)}
                className="flex-1 md:flex-initial inline-flex items-center justify-center space-x-2 px-4 py-2.5 text-sm font-bold text-white bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 hover:from-blue-700 hover:to-purple-700 rounded-xl transition-all shadow-md shadow-indigo-500/20 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>New Appointment</span>
              </button>
            )
          )}
        </div>
      </div>

      {/* Master Info Cards Grid */}
      <div className={`grid grid-cols-1 ${isCounselling ? 'md:grid-cols-3' : 'md:grid-cols-2'} gap-4`}>
        {/* Customer Card */}
        <div className="p-5 bg-white rounded-2xl border border-slate-100 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Patient Details</span>
            <div className="p-1.5 bg-blue-50 text-blue-600 rounded-lg">
              <User className="w-4 h-4" />
            </div>
          </div>
          <h3 className="font-bold text-slate-900 text-base">{appointment.customer?.name || 'N/A'}</h3>
          <p className="text-xs text-slate-600 font-mono mt-0.5">{appointment.customer?.mobile || ''}</p>
          <p className="text-xs text-slate-400 truncate mt-0.5">{appointment.customer?.email || 'No email registered'}</p>
          {(appointment.customer?.gender || appointment.customer?.age) && (
            <p className="text-[11px] text-slate-500 mt-1.5 capitalize">
              {appointment.customer?.gender || ''}
              {appointment.customer?.gender && appointment.customer?.age ? ' • ' : ''}
              {appointment.customer?.age ? `${appointment.customer.age} yrs` : ''}
            </p>
          )}
        </div>

        {/* Counselling Summary & Doctor Card */}
        {isCounselling && (
          <div className="p-5 bg-white rounded-2xl border border-slate-100 shadow-xs">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Counselling Schedule &amp; Doctor
              </span>
              <div className="p-1.5 bg-cyan-50 text-cyan-600 rounded-lg">
                <Calendar className="w-4 h-4" />
              </div>
            </div>
            <h3 className="font-bold text-slate-900 text-base truncate">
              {primarySession?.staff?.name || 'Unassigned Doctor'}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {primarySession?.staff?.department || 'Counsellor'}
              {primarySession?.session_time ? ` • ${primarySession.session_time}` : ''}
            </p>
            <p className="text-xs text-slate-600 mt-1.5 font-medium">
              {primarySession?.session_date ? String(primarySession.session_date).slice(0, 10) : appointment.appointment_date || 'N/A'}
              {' • '}
              {primarySession?.treatment_details || 'Counselling Consultation'}
            </p>
            {appointment.notes && (
              <div className="mt-2 pt-2 border-t border-slate-100 text-xs text-slate-600 line-clamp-2 flex items-start gap-1.5">
                <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                <span>{appointment.notes}</span>
              </div>
            )}
          </div>
        )}

        {/* Fees & Collection Card */}
        <div className="p-5 bg-white rounded-2xl border border-slate-100 shadow-xs">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Fees &amp; Collection</span>
            <div className="p-1.5 bg-emerald-50 text-emerald-600 rounded-lg">
              <ReceiptIndianRupee className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-baseline justify-between">
            <div>
              <div className="text-lg sm:text-xl font-black text-slate-900 font-mono tabular-numbers break-words">
                ₹{Number(totalAppointmentFees).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </div>
              {computedGstAmount > 0 && (
                <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                  Base: ₹{serviceSubtotalFee.toLocaleString('en-IN', { minimumFractionDigits: 2 })} + GST ({gstPercentage}%): ₹{computedGstAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </div>
              )}
            </div>
            {!hasCollectibleFee ? (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-slate-100 text-slate-600 border border-slate-200">
                Free / No Fee
              </span>
            ) : isPaidInFull ? (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-emerald-50 text-emerald-700 border border-emerald-200">
                Paid in Full ✓
              </span>
            ) : isPartialPayment ? (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-amber-50 text-amber-700 border border-amber-200">
                Partial Payment
              </span>
            ) : (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-rose-50 text-rose-700 border border-rose-200">
                Payment Due
              </span>
            )}
          </div>
          <div className="pt-2 mt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
            <span className="text-emerald-700 font-bold">
              Paid: ₹{totalPaid.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </span>
            {totalDiscount > 0 && (
              <span className="text-amber-600 font-bold">
                Disc: ₹{totalDiscount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </span>
            )}
            <span className={dueBalance > 0 ? 'text-rose-600 font-bold' : 'text-slate-500 font-semibold'}>
              Due: ₹{dueBalance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </span>
          </div>
        </div>
      </div>

      {/* Package Name Banner (for Packages) */}
      {!isCounselling && appointment.notes && (
        <div className="bg-gradient-to-r from-indigo-50/80 via-blue-50/50 to-white rounded-2xl px-5 py-3.5 border border-indigo-200/80 shadow-xs flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
              <Package className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-600 block">
                Package Name
              </span>
              <p className="text-sm font-bold text-slate-900 truncate">{appointment.notes}</p>
            </div>
          </div>
        </div>
      )}

      {/* Consultation Document Banner (Separate, sleek horizontal card) */}
      {appointment.image_url && (
        <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-100 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <a
              href={getImageUrl(appointment.image_url || appointment.image)}
              target="_blank"
              rel="noreferrer"
              className="relative w-14 h-14 sm:w-16 sm:h-16 rounded-xl overflow-hidden border border-slate-200 bg-slate-50 shrink-0 group block shadow-xs"
              title="Click to view full image"
            >
              <img
                src={getImageUrl(appointment.image_url || appointment.image)}
                alt="Consultation Document"
                className="w-full h-full object-cover group-hover:scale-105 transition-transform"
              />
              <div className="absolute inset-0 bg-slate-900/30 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white transition-opacity">
                <ExternalLink className="w-4 h-4" />
              </div>
            </a>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-slate-800">Consultation Document / Image</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-50 text-purple-700 border border-purple-200">
                  Uploaded Document
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5 truncate">
                Attached to appointment #{appointment.appointment_number} &bull; Click thumbnail or button to open full size
              </p>
            </div>
          </div>

          <a
            href={getImageUrl(appointment.image_url || appointment.image)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-purple-700 bg-purple-50 hover:bg-purple-100 border border-purple-200 rounded-xl transition-all shrink-0 cursor-pointer shadow-xs whitespace-nowrap"
          >
            <ImageIcon className="w-3.5 h-3.5" />
            <span>View Full Image &rarr;</span>
          </a>
        </div>
      )}

      {/* PACKAGE SERVICES & ITEMS OVERVIEW CARD (Services first, then Consumable Fillers) */}
      {!isCounselling && (packageServices.length > 0 || products.length > 0) && (
        <div className="bg-white rounded-2xl p-5 sm:p-6 shadow-sm border border-slate-100 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2.5">
              <div className="p-2 bg-indigo-50 text-indigo-600 rounded-xl">
                <Package className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900">Package Services &amp; Quantity</h2>
                <p className="text-xs text-slate-500">
                  Purchased services and consumable items inside this package. Appointments apply to services only.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {packageServices.length > 0 && (
                <span className="text-xs font-bold text-indigo-700 bg-indigo-50 px-3 py-1 rounded-full border border-indigo-200">
                  {totalScheduledSlots} / {totalPurchasedSlots} Qty Used
                </span>
              )}
              {products.length > 0 && (
                <span className="text-xs font-bold text-teal-700 bg-teal-50 px-3 py-1 rounded-full border border-teal-200">
                  {products.length} {products.length === 1 ? 'Consumable' : 'Consumables'}
                </span>
              )}
              {canEditPackage && (
                <button
                  type="button"
                  onClick={() => setShowAddSessionModal(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Extra Service</span>
                </button>
              )}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50/80 border-y border-slate-200/70 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 px-3 text-center w-10 whitespace-nowrap">S.NO.</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Type</th>
                  <th className="py-2.5 px-3 min-w-[170px]">Item / Service</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Quantity</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Doctor / Staff</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Price</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Discount</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">GST</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Total Amount</th>
                  <th className="py-2.5 px-3 text-center whitespace-nowrap">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {packageServices.map((ps, idx) => {
                  const {
                    totalSlots: totalQty,
                    usedSlots: usedQty,
                    remainingSlots: balanceQty,
                    slotsPerUnit,
                    totalSlotsPool,
                    usedSlotsPool,
                    balanceSlotsPool,
                    canBookMore,
                  } = getPackageServiceSlotUsage(ps, sessions);
                  const pct = slotsPerUnit > 1
                    ? Math.min(100, Math.round((usedSlotsPool / Math.max(1, totalSlotsPool)) * 100))
                    : Math.min(100, Math.round((usedQty / Math.max(1, totalQty)) * 100));
                  const netServiceFee = Number(ps.service_fee ?? 0);
                  const itemDiscount = Number(ps.discount ?? 0);
                  const grossServicePrice = ps.unit_price !== undefined && ps.unit_price !== null
                    ? Number(ps.unit_price) * totalQty
                    : netServiceFee + itemDiscount;
                  const svcGstPct =
                    ps.gst_rate !== null && ps.gst_rate !== undefined
                      ? Number(ps.gst_rate)
                      : ps.service?.gst_rate !== null && ps.service?.gst_rate !== undefined
                        ? Number(ps.service.gst_rate)
                        : gstPercentage;
                  const itemGst =
                    ps.gst_amount !== null && ps.gst_amount !== undefined
                      ? Number(ps.gst_amount)
                      : svcGstPct > 0
                        ? Number(((netServiceFee * svcGstPct) / 100).toFixed(2))
                        : 0;
                  const itemTotalAmount = Number((netServiceFee + itemGst).toFixed(2));

                  return (
                    <tr key={`svc-${ps.id}`} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-2.5 px-3 text-center font-bold text-slate-600">
                        {idx + 1}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                          Service
                        </span>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-bold text-slate-900">{ps.service?.name || 'Service'}</div>
                        {(ps.service?.category?.parent?.name || ps.service?.category?.name) && (
                          <div className="text-[11px] text-slate-500">
                            {ps.service?.category?.parent?.name ? `${ps.service.category.parent.name} • ` : ''}
                            {ps.service?.category?.name || ''}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-bold text-slate-800 text-xs">
                            {usedQty} / {totalQty}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                              balanceQty > 0
                                ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            }`}
                          >
                            {balanceQty > 0 ? `${balanceQty} Balance` : 'Completed'}
                          </span>
                        </div>
                        <div className="w-24 h-1.5 bg-slate-200 rounded-full overflow-hidden mt-1">
                          <div
                            className={`h-full rounded-full transition-all ${!canBookMore ? 'bg-emerald-500' : 'bg-indigo-600'}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        {slotsPerUnit > 1 && (
                          <div className="text-[10px] font-mono text-indigo-700 mt-1">
                            Slots: {usedSlotsPool}/{totalSlotsPool} ({balanceSlotsPool} Bal)
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-xs font-semibold text-slate-700 whitespace-nowrap">
                        {ps.staff?.name || 'Unassigned'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-slate-700 whitespace-nowrap">
                        ₹{grossServicePrice.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-amber-700 whitespace-nowrap">
                        {itemDiscount > 0
                          ? `-₹${itemDiscount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`
                          : <span className="text-slate-400">—</span>}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-indigo-700 whitespace-nowrap">
                        {itemGst > 0 ? (
                          <div>
                            <div>₹{itemGst.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</div>
                            <div className="text-[9px] text-slate-400">({svcGstPct}%)</div>
                          </div>
                        ) : (
                          <span className="text-slate-400">₹0.00</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-800 whitespace-nowrap">
                        ₹{itemTotalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-2.5 px-3 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleOpenNewAppointmentModal(ps.id)}
                          disabled={!canBookMore || !canEditPackage}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold rounded-lg border transition-all ${
                            canBookMore && canEditPackage
                              ? 'text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border-indigo-200 cursor-pointer'
                              : 'text-slate-400 bg-slate-100 border-slate-200 cursor-not-allowed opacity-70'
                          }`}
                        >
                          <Calendar className="w-3 h-3" />
                          <span>{canBookMore ? 'Book Appointment' : 'Completed'}</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}

                {products.map((pr, idx) => {
                  const qty = Number(pr.quantity || 1);
                  const grossProdPrice = Number((Number(pr.unit_price || 0) * qty).toFixed(2));
                  const netProdPrice = Number(pr.total_price || 0);
                  const prodDiscount = Number(Math.max(0, grossProdPrice - netProdPrice).toFixed(2));
                  const prodGstPct =
                    pr.gst_percentage !== null && pr.gst_percentage !== undefined
                      ? Number(pr.gst_percentage)
                      : pr.product?.gst_percentage !== null && pr.product?.gst_percentage !== undefined
                        ? Number(pr.product.gst_percentage)
                        : gstPercentage;
                  const prodGst = prodGstPct > 0
                    ? Number(((netProdPrice * prodGstPct) / 100).toFixed(2))
                    : 0;
                  const prodTotalAmount = Number((netProdPrice + prodGst).toFixed(2));

                  return (
                    <tr key={`prod-${pr.id || idx}`} className="hover:bg-slate-50/70 transition-colors bg-teal-50/15">
                      <td className="py-2.5 px-3 text-center font-bold text-slate-600">
                        {packageServices.length + idx + 1}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-teal-50 text-teal-700 border border-teal-200">
                          Consumable
                        </span>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-bold text-slate-900">{pr.product_name}</div>
                        {(pr.product?.category?.name || pr.notes) && (
                          <div className="text-[11px] text-slate-500">
                            {[pr.product?.category?.name, pr.notes].filter(Boolean).join(' • ')}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap font-mono font-bold text-slate-800">
                        {qty} {pr.business_unit || 'Unit'}
                      </td>
                      <td className="py-2.5 px-3 text-slate-400 whitespace-nowrap">—</td>
                      <td className="py-2.5 px-3 text-right font-mono text-slate-700 whitespace-nowrap">
                        ₹{grossProdPrice.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-amber-700 whitespace-nowrap">
                        {prodDiscount > 0
                          ? `-₹${prodDiscount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`
                          : <span className="text-slate-400">—</span>}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-indigo-700 whitespace-nowrap">
                        {prodGst > 0
                          ? `₹${prodGst.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`
                          : <span className="text-slate-400">₹0.00</span>}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-800 whitespace-nowrap">
                        ₹{prodTotalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-2.5 px-3 text-center whitespace-nowrap text-slate-400">
                        —
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* STAFF COMMISSION BREAKDOWN (Single Card for all staff) */}
      {(!isCounselling || Number(totalAppointmentFees) > 0) && (() => {
        const apptFees = Number(appointment?.appointment_fees || 0);
        const savedPartners = Array.isArray(appointment?.sales_partners) ? appointment.sales_partners : [];
        const payments = Array.isArray(appointment?.payments) ? appointment.payments : [];

        const getSessionFeeById = (sid) => {
          if (!sid) return apptFees;
          const sess = sessions.find((s) => Number(s.id) === Number(sid));
          if (!sess) return apptFees;
          const sameSvcSessions = sessions.filter((s) => {
            if (sess.master_appointment_service_id && s.master_appointment_service_id) {
              return Number(s.master_appointment_service_id) === Number(sess.master_appointment_service_id);
            }
            if (sess.service_id && s.service_id) {
              return Number(s.service_id) === Number(sess.service_id);
            }
            return Number(s.id) === Number(sid);
          });
          const completedForSvc = sameSvcSessions.filter(
            (s) => String(s.status || '').toLowerCase() === 'completed'
          );
          if (completedForSvc.length > 0) {
            return completedForSvc.reduce(
              (sum, s) => sum + Number(s.consultation_fee ?? s.service?.price ?? 0),
              0
            );
          }
          return Number(sess.consultation_fee ?? sess.service?.price ?? 0);
        };

        const getSessionLabelById = (sid) => {
          if (!sid) {
            return 'Package-Wide (All Services)';
          }
          const sess = sessions.find((s) => Number(s.id) === Number(sid));
          if (!sess) return `Session #${sid}`;
          const name = sess.service?.name || sess.treatment_details || `Session #${sess.session_number}`;
          return `#${sess.session_number} — ${name}`;
        };

        const partnerMap = new Map();
        savedPartners.forEach((sp) => {
          const sid = sp.session_id ? Number(sp.session_id) : 0;
          if (sp.partner_type === 'none' || sp.no_commission) {
            partnerMap.set(`none:${sid}`, {
              key: `none:${sid}`,
              sessionId: sid,
              staffKey: null,
              serviceLabel: getSessionLabelById(sp.session_id),
              name: 'No Staff Commission',
              code: '',
              pct: 0,
              totalComm: 0,
              paidComm: 0,
            });
            return;
          }
          const key = `${sid}:${sp.partner_type || 'staff'}:${sp.partner_id}`;
          const pct = Number(sp.service_percentage ?? sp.percentage ?? 0);
          const baseFee = getSessionFeeById(sp.session_id);
          const commForThisSession = Number(((baseFee * pct) / 100).toFixed(2));
          if (!partnerMap.has(key)) {
            partnerMap.set(key, {
              key,
              sessionId: sid,
              staffKey: `${sp.partner_type || 'staff'}:${sp.partner_id}`,
              serviceLabel: getSessionLabelById(sp.session_id),
              name: sp.name || 'Staff',
              code: sp.code || '',
              pct,
              totalComm: commForThisSession,
              paidComm: 0,
            });
          }
        });

        payments.forEach((p) => {
          if (!Array.isArray(p.sales_partner_commissions)) return;
          p.sales_partner_commissions.forEach((c) => {
            const pKeySuffix = `${c.partner_type || 'staff'}:${c.partner_id}`;
            let sid = c.session_id ? Number(c.session_id) : 0;
            let key = `${sid}:${pKeySuffix}`;
            if (!partnerMap.has(key) && sid === 0) {
              const existingKey = Array.from(partnerMap.keys()).find((k) => k.endsWith(`:${pKeySuffix}`));
              if (existingKey) key = existingKey;
            }
            const pct = Number(c.service_percentage ?? c.percentage ?? 0);
            if (!partnerMap.has(key)) {
              const baseFee = getSessionFeeById(c.session_id);
              partnerMap.set(key, {
                key,
                sessionId: sid,
                staffKey: pKeySuffix,
                serviceLabel: getSessionLabelById(c.session_id),
                name: c.name || 'Staff',
                code: c.code || '',
                pct,
                totalComm: Number(((baseFee * pct) / 100).toFixed(2)),
                paidComm: 0,
              });
            }
            const entry = partnerMap.get(key);
            entry.paidComm = Number((entry.paidComm + Number(c.commission_amount || 0)).toFixed(2));
          });
        });

        // Add "No Staff Commission" row only for completed services that have no commission entries
        sessions.forEach((s) => {
          if (s.status !== 'completed') return;
          const hasEntry = Array.from(partnerMap.values()).some((r) => {
            if (Number(r.sessionId) === 0 || Number(r.sessionId) === Number(s.id)) return true;
            const rSess = sessions.find((xs) => Number(xs.id) === Number(r.sessionId));
            if (!rSess) return false;
            if (s.master_appointment_service_id && rSess.master_appointment_service_id) {
              return Number(s.master_appointment_service_id) === Number(rSess.master_appointment_service_id);
            }
            if (s.service_id && rSess.service_id) {
              return Number(s.service_id) === Number(rSess.service_id);
            }
            return false;
          });
          if (!hasEntry) {
            const sName = s.service?.name || s.treatment_details || `Session #${s.session_number}`;
            partnerMap.set(`none:${s.id}`, {
              key: `none:${s.id}`,
              sessionId: s.id,
              staffKey: null,
              serviceLabel: `#${s.session_number} — ${sName}`,
              name: 'No Staff Commission',
              code: '',
              pct: 0,
              totalComm: 0,
              paidComm: 0,
            });
          }
        });

        const rows = Array.from(partnerMap.values()).sort((a, b) => {
          const sa = sessions.find((s) => Number(s.id) === Number(a.sessionId))?.session_number ?? 999;
          const sb = sessions.find((s) => Number(s.id) === Number(b.sessionId))?.session_number ?? 999;
          return sa - sb;
        });
        const uniqueStaffCount = new Set(rows.map((r) => r.staffKey).filter(Boolean)).size;
        if (rows.length === 0) return null;

        return (
          <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center space-x-2">
                <div className="p-2 bg-emerald-50 text-emerald-600 rounded-xl">
                  <IndianRupee className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">Staff Commission Breakdown</h2>
                  <p className="text-xs text-slate-500">
                    Staff-wise total commission, paid commission, and remaining balance.
                  </p>
                </div>
              </div>
              <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200">
                {uniqueStaffCount} {uniqueStaffCount === 1 ? 'Staff Member' : 'Staff Members'}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    <th className="py-2.5 px-4">Service</th>
                    <th className="py-2.5 px-4">Staff Member</th>
                    <th className="py-2.5 px-4 text-center">Commission %</th>
                    <th className="py-2.5 px-4 text-right">Biz Volume (₹)</th>
                    {/* <th className="py-2.5 px-4 text-right">Paid (₹)</th>
                    <th className="py-2.5 px-4 text-right">Balance (₹)</th> */}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((r) => {
                    const balanceComm = Math.max(0, Number((r.totalComm - r.paidComm).toFixed(2)));
                    return (
                      <tr key={r.key} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-4 font-semibold text-indigo-700">
                          {r.serviceLabel}
                        </td>
                        <td className="py-3 px-4 font-semibold text-slate-800">
                          {r.name} {r.code ? <span className="text-slate-400 font-mono text-[11px]">({r.code})</span> : null}
                        </td>
                        <td className="py-3 px-4 text-center font-mono font-bold text-indigo-600">
                          {r.pct}%
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-slate-900">
                          ₹{r.totalComm.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </td>
                        {/* <td className="py-3 px-4 text-right font-mono font-bold text-emerald-600">
                          ₹{r.paidComm.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-amber-600">
                          ₹{balanceComm.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </td> */}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        );
      })()}

      {/* USED PRODUCTS BREAKDOWN (Single Card, Session & Staff Wise) */}
      {(() => {
        const sessionsWithProducts = sessions.filter(
          (s) => Array.isArray(s.used_products) && s.used_products.length > 0
        );
        if (sessionsWithProducts.length === 0) return null;

        return (
          <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center space-x-2">
                <div className="p-2 bg-indigo-50 text-indigo-600 rounded-xl">
                  <Package className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">Used Products Breakdown</h2>
                  <p className="text-xs text-slate-500">
                    Session &amp; staff-wise consumables/fillers used during treatment.
                  </p>
                </div>
              </div>
              <span className="text-xs font-semibold text-indigo-700 bg-indigo-50 px-2.5 py-1 rounded-full border border-indigo-200">
                {sessionsWithProducts.length} {sessionsWithProducts.length === 1 ? 'Session' : 'Sessions'}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    <th className="py-2.5 px-4">Session &amp; Service</th>
                    <th className="py-2.5 px-4">Staff Member</th>
                    <th className="py-2.5 px-4">Used Products</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sessionsWithProducts.map((ses) => {
                    const staffName = ses.executed_by?.name || ses.staff?.name || 'Staff';
                    const serviceName = ses.service?.name || ses.treatment_details || `Session #${ses.session_number}`;
                    return (
                      <tr key={ses.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-4 font-semibold text-slate-800">
                          #{ses.session_number} — {serviceName}
                        </td>
                        <td className="py-3 px-4 font-medium text-slate-700">
                          {staffName}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex flex-wrap gap-1.5">
                            {ses.used_products.map((up, uIdx) => (
                              <span
                                key={uIdx}
                                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200/70"
                              >
                                {up.product_name} ({up.quantity} {up.unit || 'Unit'})
                              </span>
                            ))}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        );
      })()}

      {/* SESSIONS TABLE (Only shown when session/appointment data exists) */}
      {sessions.length > 0 && (
      <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center space-x-2">
            <div className="p-2 bg-indigo-50 text-indigo-600 rounded-xl">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {isCounselling ? 'Counselling Session Schedule' : 'Appointments'}
              </h2>
              <p className="text-xs text-slate-500">
                {isCounselling
                  ? 'Counselling slot, assigned doctor, status, staff reassignment & reschedule controls.'
                  : 'Each appointment operates independently. Reschedule is only permitted when status is Pending.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="text-xs font-semibold text-slate-500">
              {sessions.length} {sessions.length === 1 ? 'Appointment Registered' : 'Appointments Registered'}
            </span>
            {!isCounselling && packageServices.length === 0 && canEditPackage && (
              <button
                type="button"
                onClick={() => setShowAddSessionModal(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Extra Service</span>
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50/80 text-[11px] font-bold text-slate-500 uppercase tracking-wider border-y border-slate-200/70">
              <tr>
                <th className="py-3 px-3.5 text-center w-12 whitespace-nowrap">S.NO.</th>
                <th className="py-3 px-4 whitespace-nowrap">Date & Time</th>
                <th className="py-3 px-4 min-w-[180px]">
                  {isCounselling ? 'Counselling Topic' : 'Treatment / Procedure'}
                </th>
                <th className="py-3 px-4 min-w-[140px]">
                  {isCounselling ? 'Counsellor / Doctor' : 'Assigned Staff'}
                </th>
                {/* {!isCounselling && <th className="py-3 px-4 min-w-[140px]">Reassign Staff</th>} */}
                {/* <th className="py-3 px-4 min-w-[140px]">Executed By</th> */}
                {/* {!isCounselling && <th className="py-3 px-4 min-w-[150px] text-center">Used Products</th>} */}
                {/* <th className="py-3 px-4 min-w-[150px]">Clinic Branch</th> */}
                {/* {!isCounselling && <th className="py-3 px-4 whitespace-nowrap">Commission</th>} */}
                <th className="py-3 px-4 whitespace-nowrap">Status</th>
                <th className="py-3 px-4 text-center whitespace-nowrap">Reassign Staff</th>
                <th className="py-3 px-4 text-center whitespace-nowrap">Reschedule</th>
                {totalPaid > 0 && (
                  <th className="py-3 px-3 text-center whitespace-nowrap">View</th>
                )}
                {isCounselling && (
                  <th className="py-3 px-3 text-center whitespace-nowrap">Status Action</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paginatedSessions.map((ses) => {
                const isPending = ses.status === 'pending';
                const hasRescheduleHistories = (ses.reschedule_histories?.length ?? 0) > 0;

                return (
                  <tr key={ses.id} className="hover:bg-slate-50/60 transition-colors">
                    {/* # */}
                    <td className="py-3 px-3.5 text-center font-bold text-slate-700">
                      {ses.session_number}
                    </td>

                    {/* Date & Time */}
                    <td className="py-3 px-4 text-xs">
                      <div className="font-semibold text-slate-800">
                        {ses.session_date ? String(ses.session_date).slice(0, 10) : ''}
                      </div>
                      <div className="text-slate-500 flex items-center space-x-1 mt-0.5">
                        <Clock className="w-3 h-3 text-slate-400" />
                        <span>
                          {(() => {
                            const t = String(ses.session_time || '').trim();
                            const m = t.match(/^(\d{1,2}):(\d{2})/);
                            if (!m) return t;
                            let h = parseInt(m[1], 10);
                            const min = m[2];
                            const ampm = h >= 12 ? 'PM' : 'AM';
                            h = h % 12 || 12;
                            return `${String(h).padStart(2, '0')}:${min} ${ampm}`;
                          })()}
                        </span>
                      </div>
                    </td>

                    {/* Treatment / Service */}
                    <td className="py-3 px-4 font-semibold text-slate-900 max-w-xs">
                      <div>{ses.treatment_details || (ses.service ? ses.service.name : 'Clinical Procedure')}</div>
                      {(ses.slot_number || ses.master_appointment_service_id) && (() => {
                        const slotCtx = getSessionSlotContext(ses, appointment);
                        const endSlot = ses.status === 'completed'
                          ? Math.max(slotCtx.bookedSlot, Number(ses.slot_number || slotCtx.bookedSlot))
                          : slotCtx.bookedSlot;
                        const label = endSlot > slotCtx.bookedSlot
                          ? `Qty ${slotCtx.bookedSlot}-${endSlot}`
                          : `Qty ${endSlot}`;
                        return (
                          <div className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-md bg-indigo-50 border border-indigo-200/70 text-indigo-700 text-[10px] font-bold mt-1 mr-1.5">
                            <span>
                              {label}
                              {slotCtx.totalSlots ? ` of ${slotCtx.totalSlots}` : ''}
                            </span>
                          </div>
                        );
                      })()}
                      {ses.service && (
                        <div className="inline-flex items-center space-x-1.5 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200/60 text-emerald-700 text-[11px] font-semibold mt-1">
                          <Sparkles className="w-3 h-3 text-emerald-600" />
                          <span>
                            {ses.service.name} (₹{Number(ses.consultation_fee ?? ses.service.price ?? 0).toLocaleString('en-IN')})
                          </span>
                        </div>
                      )}
                      {hasRescheduleHistories && (
                        <div className="inline-flex items-center space-x-1 text-[10px] text-indigo-600 font-medium mt-1 block">
                          <History className="w-3 h-3" />
                          <span>Rescheduled ({ses.reschedule_histories.length}x)</span>
                        </div>
                      )}
                    </td>

                    {/* Staff */}
                    <td className="py-3 px-4 text-xs whitespace-nowrap">
                      <div className="flex items-center gap-2.5">
                        <StaffAvatar staff={ses.staff} size="sm" />
                        <div>
                          <div className="font-semibold text-slate-800">{ses.staff?.name || 'Unassigned'}</div>
                          <div className="text-slate-400 text-[11px]">{ses.staff?.department || ''}</div>
                        </div>
                      </div>
                    </td>

                    {/* Reassign Staff & Executed By (Hidden) */}
                    {false && !isCounselling && (
                      <td className="py-3 px-4 text-xs whitespace-nowrap">
                        {(() => {
                          const latestReschedule = ses.reschedule_histories?.[0];
                          const reassignStaff =
                            latestReschedule?.new_staff ||
                            latestReschedule?.newStaff ||
                            (hasRescheduleHistories ? (ses.executed_by || ses.executedBy) : null);

                          if (!hasRescheduleHistories || !reassignStaff) {
                            return <span className="text-slate-400 font-medium text-xs">—</span>;
                          }

                          return (
                            <div className="flex items-center gap-2.5">
                              <StaffAvatar staff={reassignStaff} size="sm" />
                              <div>
                                <div className="font-semibold text-slate-800">{reassignStaff.name}</div>
                                <div className="text-slate-400 text-[11px]">{reassignStaff.department || ''}</div>
                              </div>
                            </div>
                          );
                        })()}
                      </td>
                    )}

                    {/* Executive By (Hidden) */}
                    {false && (
                    <td className="py-3 px-4 text-xs whitespace-nowrap">
                      {(() => {
                        const isHandled = ['completed', 'in_progress', 'cancelled'].includes(ses.status);
                        const executedStaff = ses.executed_by || ses.executedBy || (isHandled ? (ses.staff || ses.assignedStaff) : null);

                        if (executedStaff && (isHandled || ses.executed_by || ses.executedBy)) {
                          const statusColor =
                            ses.status === 'cancelled'
                              ? 'text-rose-600'
                              : ses.status === 'in_progress'
                                ? 'text-indigo-600'
                                : 'text-emerald-600';

                          return (
                            <div className="flex items-center gap-2.5">
                              <StaffAvatar staff={executedStaff} size="sm" />
                              <div>
                                <div className="font-semibold text-slate-800">{executedStaff.name}</div>
                                <div className={`${statusColor} text-[11px] font-medium`}>
                                  {executedStaff.department || (ses.status === 'cancelled' ? 'Cancelled' : ses.status === 'in_progress' ? 'In Progress' : 'Completed')}
                                </div>
                              </div>
                            </div>
                          );
                        }

                        return (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 text-slate-400 text-[11px] font-medium">
                            Pending Execution
                          </span>
                        );
                      })()}
                    </td>
                    )}

                    {/* Used Products (Moved to separate card)
                    {!isCounselling && (
                      <td className="py-3.5 px-4 text-center">
                        {Array.isArray(ses.used_products) && ses.used_products.length > 0 ? (
                          <div className="flex flex-col items-center gap-1">
                            {ses.used_products.map((up, uIdx) => (
                              <span
                                key={uIdx}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200/70 w-fit whitespace-nowrap"
                              >
                                {up.product_name} ({up.quantity} {up.unit || 'Unit'})
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-slate-400 text-xs font-medium">--</span>
                        )}
                      </td>
                    )}
                    */}

                    {/* Clinic Branch (Hidden) */}
                    {false && (
                    <td className="py-3 px-4 text-xs">
                      {(() => {
                        const clinic = appointment?.clinic || ses.staff?.clinic;
                        if (!clinic) {
                          return <span className="text-slate-400 font-medium">N/A</span>;
                        }
                        const locationText = clinic.location || clinic.city || clinic.branch_name || clinic.address || '';
                        return (
                          <div className="space-y-0.5 min-w-[150px]">
                            <div className="flex items-center gap-1.5 font-bold text-slate-900 text-xs">
                              <Building2 className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                              <span className="truncate max-w-[170px]" title={clinic.name}>
                                {clinic.name}
                              </span>
                            </div>
                            {locationText && (
                              <div className="flex items-center gap-1 text-[11px] text-slate-500 pl-5">
                                <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                                <span className="truncate max-w-[160px]" title={locationText}>
                                  {locationText}
                                </span>
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </td>
                    )}

                    {/* Commission (Hidden)
                    {!isCounselling && (
                      <td className="py-3 px-4 text-xs font-bold text-slate-800 whitespace-nowrap">
                        {(() => {
                          const partnerComms = Array.isArray(appointment?.payments)
                            ? appointment.payments.flatMap((p) =>
                                Array.isArray(p.sales_partner_commissions) ? p.sales_partner_commissions : []
                              )
                            : [];

                          if (partnerComms.length > 0) {
                            return (
                              <div className="space-y-1">
                                {partnerComms.map((c, cIdx) => (
                                  <div key={cIdx} className="flex items-center gap-1.5 text-[11px]">
                                    <span className="font-semibold text-slate-700">{c.name || 'Partner'}</span>
                                    <span className="text-emerald-700 font-bold">
                                      ₹{Number(c.commission_amount || 0).toFixed(2)}
                                    </span>
                                    {c.percentage !== undefined && (
                                      <span className="text-[10px] text-slate-400 font-normal">({c.percentage}%)</span>
                                    )}
                                  </div>
                                ))}
                              </div>
                            );
                          }

                          return `₹${Number(ses.staff_commission || 0).toFixed(2)}`;
                        })()}
                      </td>
                    )}
                    */}

                    {/* Status Badge (Read-Only for Admin - power given to Staff) */}
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold uppercase tracking-wider ${ses.status === 'pending'
                          ? 'bg-amber-50 text-amber-700 border border-amber-200'
                          : ses.status === 'in_progress'
                            ? 'bg-purple-50 text-purple-700 border border-purple-200'
                            : ses.status === 'completed'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-rose-50 text-rose-700 border border-rose-200'
                          }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${ses.status === 'pending'
                            ? 'bg-amber-500'
                            : ses.status === 'in_progress'
                              ? 'bg-purple-500 animate-pulse'
                              : ses.status === 'completed'
                                ? 'bg-emerald-500'
                                : 'bg-rose-500'
                            }`}
                        />
                        <span>
                          {ses.status === 'pending'
                            ? 'Pending'
                            : ses.status === 'in_progress'
                              ? 'In Progress'
                              : ses.status === 'completed'
                                ? 'Completed'
                                : 'Cancelled'}
                        </span>
                      </span>
                    </td>

                    {/* Dedicated Column: Reassign Staff (Directly after Status) */}
                    <td className="py-3 px-4 text-center whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setReassignSession(ses)}
                        disabled={!isPending || !canEditPackage}
                        title={
                          !canEditPackage
                            ? 'Edit permission required'
                            : isPending
                              ? 'Reassign this session to another staff practitioner'
                              : `Reassignment locked: Status is ${ses.status}`
                        }
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-xl border transition-all whitespace-nowrap shadow-xs ${isPending && canEditPackage
                          ? 'text-teal-700 bg-teal-50 hover:bg-teal-100 hover:text-teal-800 border-teal-200 cursor-pointer'
                          : 'text-slate-400 bg-slate-100 border-slate-200 cursor-not-allowed opacity-60'
                          }`}
                      >
                        <UserCheck className="w-3.5 h-3.5 text-teal-600" />
                        <span>Reassign Staff</span>
                      </button>
                    </td>

                    {/* Dedicated Column: Reschedule & Audit Log */}
                    <td className="py-3 px-4 text-center whitespace-nowrap">
                      <div className="inline-flex items-center justify-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setRescheduleSession(ses)}
                          disabled={!isPending || !canEditPackage}
                          title={
                            !canEditPackage
                              ? 'Edit permission required'
                              : isPending
                                ? 'Reschedule Session to different date, time or doctor'
                                : `Reschedule locked: Status is ${ses.status}`
                          }
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-xl border transition-all whitespace-nowrap shadow-xs ${isPending && canEditPackage
                            ? 'text-indigo-700 bg-indigo-50 hover:bg-indigo-100 hover:text-indigo-800 border-indigo-200 cursor-pointer'
                            : 'text-slate-400 bg-slate-100 border-slate-200 cursor-not-allowed opacity-60'
                            }`}
                        >
                          <RotateCw className="w-3.5 h-3.5 text-indigo-500" />
                          <span>Reschedule</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setHistorySession(ses)}
                          disabled={!isPending}
                          title={
                            isPending
                              ? 'View Session Reschedule & Reassign History'
                              : `History locked: Status is ${ses.status}`
                          }
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-xl border transition-all whitespace-nowrap shadow-xs ${isPending
                            ? 'text-slate-600 bg-slate-50 hover:bg-slate-100 hover:text-slate-900 border-slate-200 cursor-pointer'
                            : 'text-slate-400 bg-slate-100 border-slate-200 cursor-not-allowed opacity-60'
                            }`}
                        >
                          <History className="w-3.5 h-3.5 text-slate-400" />
                          <span>History</span>
                        </button>
                      </div>
                    </td>

                    {/* Dedicated Column: View Receipt (Icon Only, shown once payment is made) */}
                    {totalPaid > 0 && (
                      <td className="py-3 px-3 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleOpenSessionReceipt(ses)}
                          title="View Payment Receipt (₹)"
                          className="p-1.5 text-emerald-600 hover:text-emerald-800 hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer"
                        >
                          <ReceiptIndianRupee className="w-4 h-4" />
                        </button>
                      </td>
                    )}
                    {isCounselling && (
                      <td className="py-3 px-3 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() =>
                            navigate(`/admin/appointment-details/${ses.id}`, {
                              state: { from: `${basePath}/${id}` },
                            })
                          }
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold rounded-xl bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 transition-colors cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{ses.status === 'completed' || ses.status === 'cancelled' ? 'View' : 'Update / Close'}</span>
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <TablePagination
          totalItems={sessions.length}
          page={sessionsPage}
          perPage={sessionsPerPage}
          onPageChange={setSessionsPage}
          onPerPageChange={setSessionsPerPage}
          itemLabel="sessions"
        />
      </div>
      )}

      {/* Package Appointments Modal (Existing + Multiple New Appointments) */}
      <PackageAppointmentsModal
        isOpen={showNewAppointmentModal}
        onClose={() => setShowNewAppointmentModal(false)}
        appointment={appointment}
        staffList={staffList}
        initialPackageServiceId={selectedPackageServiceId}
        onSuccess={() => fetchDetails()}
      />

      {/* Add Extra Session Modal */}
      {showAddSessionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs overflow-y-auto">
          <div className="relative w-full max-w-2xl bg-white rounded-3xl shadow-2xl border border-slate-100 overflow-hidden my-auto max-h-[92vh] flex flex-col animate-in fade-in">
            {/* Modal Header */}
            <div className="px-6 py-4 bg-gradient-to-r from-indigo-600 via-blue-600 to-indigo-700 text-white flex items-center justify-between shrink-0">
              <div className="flex items-center space-x-2.5">
                <div className="p-1.5 bg-white/20 rounded-xl">
                  <Plus className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-base font-display leading-tight">Add Extra Service</h3>
                  <p className="text-[11px] text-blue-100 font-normal">
                    Select service, slots, service fee, doctor &amp; optional procedure notes
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {Number(newSessionData.service_price || 0) > 0 && (
                  <span className="px-2.5 py-1 rounded-lg bg-white/20 text-white text-xs font-bold font-mono">
                    ₹{Number(newSessionData.service_price).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setShowAddSessionModal(false)}
                  className="p-1.5 text-white/80 hover:text-white hover:bg-white/10 rounded-xl transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Modal Body Form */}
            <form onSubmit={handleAddSessionSubmit} className="p-5 sm:p-6 space-y-4 overflow-y-auto flex-1">
              {/* SECTION: SERVICE PROCEDURE */}
              <div className="p-4 bg-slate-50/70 rounded-2xl border border-slate-200/80 space-y-3">
                <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Service Classification</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Category */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Category <span className="text-rose-500">*</span>
                    </label>
                    <select
                      value={newSessionData.category_id || ''}
                      onChange={(e) => handleNewSessionCategoryChange(e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-800 font-medium focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all cursor-pointer"
                    >
                      <option value="">-- Select Category --</option>
                      {servicesTree.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Sub-Category */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Sub-Category <span className="text-rose-500">*</span>
                    </label>
                    <select
                      value={newSessionData.sub_category_id || ''}
                      onChange={(e) => handleNewSessionSubCategoryChange(e.target.value)}
                      disabled={!newSessionData.category_id}
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-800 font-medium focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 disabled:opacity-50 disabled:bg-slate-100 transition-all cursor-pointer"
                    >
                      <option value="">-- Select Sub-Category --</option>
                      {servicesTree
                        .find((c) => String(c.id) === String(newSessionData.category_id))
                        ?.children?.map((sub) => (
                          <option key={sub.id} value={sub.id}>
                            {sub.name}
                          </option>
                        ))}
                    </select>
                  </div>

                  {/* Service */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Service <span className="text-rose-500">*</span>
                    </label>
                    <select
                      value={newSessionData.service_id || ''}
                      onChange={(e) => handleNewSessionServiceChange(e.target.value)}
                      disabled={!newSessionData.sub_category_id}
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-800 font-medium focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 disabled:opacity-50 disabled:bg-slate-100 transition-all cursor-pointer"
                    >
                      <option value="">-- Select Service --</option>
                      {servicesTree
                        .find((c) => String(c.id) === String(newSessionData.category_id))
                        ?.children?.find((s) => String(s.id) === String(newSessionData.sub_category_id))
                        ?.services?.map((svc) => (
                          <option key={svc.id} value={svc.id}>
                            {svc.name}
                          </option>
                        ))}
                    </select>
                  </div>

                  {/* Quantity */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Quantity
                    </label>
                    <input
                      type="number"
                      readOnly
                      value={newSessionData.slots ?? ''}
                      placeholder="0"
                      className="w-full px-3 py-2 bg-slate-100/90 border border-slate-200 rounded-xl text-xs sm:text-sm font-bold text-slate-800 font-mono cursor-not-allowed select-none focus:outline-none"
                    />
                  </div>

                  {/* Service Fee (Before GST) */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Service Price (Before GST) (₹) <span className="text-rose-500">*</span>
                    </label>
                    <div className="relative">
                      <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-500 font-bold text-xs sm:text-sm pointer-events-none select-none">
                        ₹
                      </span>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        required
                        value={newSessionData.service_price !== undefined ? newSessionData.service_price : ''}
                        onChange={(e) =>
                          setNewSessionData({ ...newSessionData, service_price: e.target.value })
                        }
                        placeholder="0.00"
                        className="w-full pl-7 pr-3 py-2 bg-white border border-slate-200 rounded-xl text-xs sm:text-sm font-bold text-slate-900 font-mono focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all"
                      />
                    </div>
                  </div>

                  {/* Assign to Doctor / Staff */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Assign to Doctor / Staff <span className="text-rose-500">*</span>
                    </label>
                    <select
                      required
                      value={newSessionData.staff_id}
                      onChange={(e) =>
                        setNewSessionData({ ...newSessionData, staff_id: e.target.value })
                      }
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-800 font-medium focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all cursor-pointer"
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
              </div>

              {/* SECTION: PROCEDURE DETAILS (OPTIONAL) */}
              <div>
                <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-2">
                  Procedure Details
                </div>
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Procedure / Details <span className="text-slate-400 font-normal">(Optional)</span>
                    </label>
                    <input
                      type="text"
                      value={newSessionData.treatment_details}
                      onChange={(e) =>
                        setNewSessionData({ ...newSessionData, treatment_details: e.target.value })
                      }
                      placeholder="Optional procedure details or clinical remarks..."
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-900 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all font-medium"
                    />
                  </div>

                  {/* <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Staff Commission (₹) <span className="text-rose-500">*</span>
                      </label>
                      <div className="relative">
                        <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-slate-500 font-bold text-xs pointer-events-none">
                          ₹
                        </span>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          required
                          value={newSessionData.staff_commission}
                          onChange={(e) =>
                            setNewSessionData({ ...newSessionData, staff_commission: e.target.value })
                          }
                          placeholder="0.00"
                          className="w-full pl-8 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-900 font-mono font-bold focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all"
                        />
                      </div>
                    </div> */}
                </div>
              </div>

              {/* SECTION: SCHEDULE & MEDICAL SUPPLIES */}
              {/* <div>
                <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-2">
                  Schedule &amp; Medical Supplies
                </div>
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5 flex items-center justify-between">
                      <span className="flex items-center gap-1.5 font-bold uppercase text-[11px]">
                        <Package className="w-3.5 h-3.5 text-indigo-600" />
                        <span>Consumables / Supplies (Optional)</span>
                      </span>
                      <span className="text-[10px] text-slate-400">Multiple Allowed</span>
                    </label>
                    <ProductMultiSelectDropdown
                      products={inventoryProducts}
                      selectedIds={newSessionData.inventory_product_ids || []}
                      onChange={(newIds) => {
                        setNewSessionData((prev) => ({
                          ...prev,
                          inventory_product_ids: newIds,
                          inventory_product_id: newIds[0] ? String(newIds[0]) : '',
                        }));
                      }}
                      placeholder="-- Allocate Supplies / Consumables --"
                    />
                  </div>
                </div>
              </div> */}

              {/* Modal Footer */}
              <div className="pt-3 flex justify-end space-x-3 border-t border-slate-100 sticky bottom-0 bg-white">
                <button
                  type="button"
                  onClick={() => setShowAddSessionModal(false)}
                  className="px-4 py-2 text-xs sm:text-sm font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={addingSession}
                  className="inline-flex items-center gap-2 px-5 py-2 text-xs sm:text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl disabled:opacity-50 transition-all cursor-pointer shadow-md shadow-indigo-600/20"
                >
                  {addingSession && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{addingSession ? 'Adding Service...' : 'Add Service'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reassign Staff Modal */}
      <SessionReassignStaffModal
        isOpen={Boolean(reassignSession)}
        onClose={() => setReassignSession(null)}
        session={reassignSession}
        staffList={staffList}
        isCounselling={isCounselling}
        onSuccess={() => fetchDetails()}
      />

      {/* Reschedule Modal */}
      <SessionRescheduleModal
        isOpen={Boolean(rescheduleSession)}
        onClose={() => setRescheduleSession(null)}
        session={rescheduleSession}
        staffList={staffList}
        inventoryProducts={inventoryProducts}
        isCounselling={isCounselling}
        onSuccess={() => fetchDetails()}
      />

      {/* Reschedule History Modal */}
      <SessionRescheduleHistoryModal
        isOpen={Boolean(historySession)}
        onClose={() => setHistorySession(null)}
        session={historySession}
      />

      {/* Delete Session Confirm Dialog */}
      <ConfirmDialog
        isOpen={Boolean(deleteSessionId)}
        title="Delete Session"
        message="Are you sure you want to delete this session? This action cannot be undone."
        confirmLabel={deletingSession ? 'Deleting...' : 'Delete Session'}
        onConfirm={handleDeleteSessionConfirm}
        onCancel={() => setDeleteSessionId(null)}
        isLoading={deletingSession}
      />

      {/* Appointment & Session Payment Receipt Modal */}
      <AppointmentReceiptModal
        isOpen={receiptModal.isOpen}
        onClose={handleCloseReceipt}
        appointment={appointment}
        session={receiptModal.session}
        payment={receiptModal.payment}
        type={receiptModal.type}
      />

      {/* Allocated Products / Supplies Details Modal */}
      <SessionProductsModal
        isOpen={Boolean(viewProductsSession)}
        onClose={() => setViewProductsSession(null)}
        session={viewProductsSession}
      />
    </div>
  );
}

