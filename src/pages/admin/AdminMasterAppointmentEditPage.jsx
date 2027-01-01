import React, { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import {
  Calendar,
  Clock,
  User,
  Save,
  ArrowLeft,
  DollarSign,
  Package,
  Layers,
  FileText,
  AlertCircle,
  Loader2,
  CheckCircle2,
  Eye,
  ShieldCheck,
  Lock,
  Plus,
  Trash2,
} from 'lucide-react';
import adminMasterAppointmentService from '../../services/adminMasterAppointmentService';
import { useToast } from '../../context/ToastContext';
import { getPackageServiceQuantity, getPackageServiceSlotUsage } from '../../utils/appointmentSlots';

export default function AdminMasterAppointmentEditPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [appointment, setAppointment] = useState(null);
  const isCounselling =
    appointment?.booking_type === 'counselling' ||
    String(appointment?.appointment_number || '').startsWith('CNS-') ||
    location.pathname.startsWith('/admin/counselling') ||
    location.state?.from === '/admin/counselling';
  const basePath = isCounselling ? '/admin/counselling' : '/admin/appointments';
  const directoryPath = isCounselling ? '/admin/counselling' : '/admin/appointments';

  // Dropdown options
  const [customers, setCustomers] = useState([]);
  const [staffList, setStaffList] = useState([]);
  const [servicesList, setServicesList] = useState([]);
  const [defaultGstRate, setDefaultGstRate] = useState(0);

  // Form states
  const [customerId, setCustomerId] = useState('');
  const [appointmentDate, setAppointmentDate] = useState('');
  const [appointmentFees, setAppointmentFees] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  // Editable package services & removed standalone sessions
  const [editableServices, setEditableServices] = useState([]);
  const [removedStandaloneIds, setRemovedStandaloneIds] = useState([]);
  const [newServiceId, setNewServiceId] = useState('');
  const [newStaffId, setNewStaffId] = useState('');
  const [newRemainingQty, setNewRemainingQty] = useState('1');
  const [newUnitPrice, setNewUnitPrice] = useState('');
  const [newDiscount, setNewDiscount] = useState('0');
  const [newGstRate, setNewGstRate] = useState('');

  useEffect(() => {
    // 1. Fetch options
    adminMasterAppointmentService.getOptions()
      .then((res) => {
        if (res.success && res.data) {
          setCustomers(res.data.customers || []);
          setStaffList(res.data.staff || []);
          const gstDefault = Number(res.data.service_gst_percentage || 0);
          setDefaultGstRate(gstDefault);
          setNewGstRate(String(gstDefault));

          const flatServices = [];
          (res.data.services_tree || []).forEach((parentCat) => {
            (parentCat.children || []).forEach((subCat) => {
              (subCat.services || []).forEach((svc) => {
                flatServices.push({
                  ...svc,
                  categoryLabel: `${parentCat.name} / ${subCat.name}`,
                });
              });
            });
          });
          setServicesList(flatServices);
        }
      })
      .catch((err) => console.error(err));

    // 2. Fetch master appointment
    adminMasterAppointmentService.get(id)
      .then((res) => {
        if (res.success && res.data) {
          const appt = res.data;
          setAppointment(appt);
          setCustomerId(String(appt.customer_id || ''));
          setAppointmentDate(appt.appointment_date ? String(appt.appointment_date).slice(0, 10) : '');
          setAppointmentFees(String(appt.appointment_fees || ''));
          setNotes(appt.notes || '');

          const pkgSvcs = appt.package_services || [];
          const sess = appt.sessions || [];
          const mapped = pkgSvcs.map((ps) => {
            const totalQty = getPackageServiceQuantity(ps);
            const usage = getPackageServiceSlotUsage(ps, sess);
            const linkedSessions = sess.filter((s) => Number(s.master_appointment_service_id) === Number(ps.id));
            const hasInProgressOrCompleted = linkedSessions.some(
              (s) => s.status !== 'cancelled' && (s.status !== 'pending' || Number(s.quantity_used || 0) > 0 || Number(s.slots_used || 0) > 0)
            );
            const usedQty = usage.slotsPerUnit > 1
              ? (usage.usedSlotsPool > 0 ? Math.max(1, Math.ceil(usage.usedSlotsPool / usage.slotsPerUnit)) : 0)
              : usage.usedSlots;
            const remainingQty = Math.max(0, totalQty - usedQty);
            const unitPrice = ps.unit_price !== null && ps.unit_price !== undefined
              ? Number(ps.unit_price)
              : Number((Number(ps.service_fee || 0) / Math.max(1, totalQty)).toFixed(2));

            return {
              localKey: `existing-${ps.id}`,
              id: ps.id,
              service_id: String(ps.service_id),
              serviceName: ps.service?.name || ps.treatment_details || 'Service',
              categoryLabel: ps.service?.category?.parent?.name
                ? `${ps.service.category.parent.name} / ${ps.service.category.name}`
                : (ps.service?.category?.name || ''),
              staff_id: String(ps.staff_id || ''),
              usedQty,
              remainingQty,
              canRemove: usedQty === 0 && !hasInProgressOrCompleted,
              unitPrice,
              discount: Number(ps.discount || 0),
              gstRate: Number(ps.gst_rate ?? appt.gst_percentage ?? 0),
              treatment_details: ps.treatment_details || ps.service?.name || '',
            };
          });
          setEditableServices(mapped);
        }
      })
      .catch((err) => {
        console.error(err);
        toast.error('Failed to load master appointment details.');
      })
      .finally(() => {
        setLoading(false);
      });
  }, [id]);

  // Compute live totals whenever editableServices or removedStandaloneIds change
  const livePricing = useMemo(() => {
    if (!appointment) return { serviceSubtotal: 0, gstTotal: 0, productTotal: 0, grandTotal: 0 };

    let serviceSubtotal = 0;
    let gstTotal = 0;

    editableServices.forEach((item) => {
      const totalQty = Math.max(1, Number(item.usedQty || 0) + Number(item.remainingQty || 0));
      const unitP = Math.max(0, Number(item.unitPrice || 0));
      const gross = unitP * totalQty;
      const disc = Math.min(gross, Math.max(0, Number(item.discount || 0)));
      const net = Math.max(0, gross - disc);
      const gstAmt = (net * Math.max(0, Number(item.gstRate || 0))) / 100;
      serviceSubtotal += net;
      gstTotal += gstAmt;
    });

    const masterGstPct = Math.max(0, Number(appointment.gst_percentage || 0));
    (appointment.sessions || [])
      .filter((s) => !s.master_appointment_service_id && s.status !== 'cancelled' && !removedStandaloneIds.includes(s.id))
      .forEach((ss) => {
        const fee = ss.consultation_fee !== null && Number(ss.consultation_fee) >= 0
          ? Number(ss.consultation_fee)
          : Number(ss.service?.price ?? ss.payment_amount ?? 0);
        serviceSubtotal += fee;
        gstTotal += (fee * masterGstPct) / 100;
      });

    const productTotal = (appointment.products || []).reduce((sum, p) => sum + Number(p.total_price || 0), 0);
    const grandTotal = serviceSubtotal + gstTotal + productTotal;

    return {
      serviceSubtotal: Number(serviceSubtotal.toFixed(2)),
      gstTotal: Number(gstTotal.toFixed(2)),
      productTotal: Number(productTotal.toFixed(2)),
      grandTotal: Number(grandTotal.toFixed(2)),
    };
  }, [appointment, editableServices, removedStandaloneIds]);

  const effectiveAppointmentFees = isCounselling
    ? Number(appointmentFees || 0)
    : livePricing.grandTotal;

  const handleSelectNewService = (svcId) => {
    setNewServiceId(svcId);
    const found = servicesList.find((s) => String(s.id) === String(svcId));
    if (found) {
      setNewUnitPrice(String(found.price ?? 0));
      setNewGstRate(String(found.gst_rate ?? defaultGstRate ?? 0));
      if (!newStaffId && staffList.length > 0) {
        setNewStaffId(String(staffList[0].id));
      }
    }
  };

  const handleAddServiceRow = () => {
    if (!newServiceId) {
      toast.warning('Please select a service to add.');
      return;
    }
    if (!newStaffId) {
      toast.warning('Please select a staff member for the new service.');
      return;
    }
    const qty = Math.max(1, parseInt(newRemainingQty || '1', 10) || 1);
    const found = servicesList.find((s) => String(s.id) === String(newServiceId));
    if (!found) return;

    const unitP = Math.max(0, Number(newUnitPrice !== '' ? newUnitPrice : found.price || 0));
    const disc = Math.max(0, Number(newDiscount || 0));
    const gstR = Math.max(0, Math.min(100, Number(newGstRate !== '' ? newGstRate : (found.gst_rate ?? defaultGstRate ?? 0))));

    setEditableServices((prev) => [
      ...prev,
      {
        localKey: `new-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        id: null,
        service_id: String(found.id),
        serviceName: found.name,
        categoryLabel: found.categoryLabel || '',
        staff_id: String(newStaffId),
        usedQty: 0,
        remainingQty: qty,
        canRemove: true,
        unitPrice: unitP,
        discount: disc,
        gstRate: gstR,
        treatment_details: found.name,
      },
    ]);

    setNewServiceId('');
    setNewRemainingQty('1');
    setNewUnitPrice('');
    setNewDiscount('0');
    setNewGstRate(String(defaultGstRate || 0));
  };

  const handleUpdateServiceRow = (localKey, field, rawVal) => {
    setEditableServices((prev) =>
      prev.map((item) => {
        if (item.localKey !== localKey) return item;
        if (field === 'remainingQty') {
          if (rawVal === '') {
            return { ...item, remainingQty: '' };
          }
          const parsed = parseInt(rawVal, 10);
          const minRest = item.usedQty > 0 ? 0 : 1;
          return { ...item, remainingQty: Number.isNaN(parsed) ? minRest : Math.max(minRest, parsed) };
        }
        if (field === 'unitPrice' || field === 'discount' || field === 'gstRate') {
          if (rawVal === '') {
            return { ...item, [field]: '' };
          }
          const num = Number(rawVal);
          return { ...item, [field]: Number.isNaN(num) ? 0 : Math.max(0, num) };
        }
        return { ...item, [field]: rawVal };
      })
    );
  };

  const handleRemoveServiceRow = (item) => {
    if (!item.canRemove) {
      toast.warning('Used or in-progress service cannot be removed.');
      return;
    }
    setEditableServices((prev) => prev.filter((x) => x.localKey !== item.localKey));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!customerId) {
      setError('Please select a customer.');
      return;
    }
    if (!appointmentDate) {
      setError('Please choose an appointment date.');
      return;
    }
    if (appointmentFees === '' || Number(appointmentFees) < 0) {
      setError('Please enter a valid appointment fee.');
      return;
    }

    if (!isCounselling && editableServices.length === 0 && (appointment?.sessions || []).filter((s) => !removedStandaloneIds.includes(s.id)).length === 0) {
      setError('At least one service must remain in the package.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        customer_id: Number(customerId),
        appointment_date: appointmentDate,
        appointment_fees: Number(effectiveAppointmentFees),
        notes: notes || undefined,
      };

      if (!isCounselling) {
        payload.package_services = editableServices.map((item) => ({
          id: item.id || null,
          service_id: Number(item.service_id),
          staff_id: Number(item.staff_id),
          quantity: Math.max(1, Number(item.usedQty || 0) + Number(item.remainingQty || 0)),
          unit_price: Number(item.unitPrice || 0),
          discount: Number(item.discount || 0),
          gst_rate: Number(item.gstRate || 0),
          treatment_details: item.treatment_details || item.serviceName || '',
        }));
        if (removedStandaloneIds.length > 0) {
          payload.removed_standalone_session_ids = removedStandaloneIds;
        }
      }

      const res = await adminMasterAppointmentService.update(id, payload);
      toast.success(res.message || (isCounselling ? 'Counselling details updated successfully!' : 'Master appointment updated successfully!'));
      navigate(`${basePath}/${id}`, { state: { from: directoryPath } });
    } catch (err) {
      console.error(err);
      const msg = err.response?.data?.message || 'Failed to update master appointment.';
      setError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-[450px] flex flex-col items-center justify-center text-slate-500">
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
          {isCounselling ? 'The requested counselling record could not be found.' : 'The requested appointment could not be found.'}
        </p>
        <button
          onClick={() => navigate(directoryPath)}
          className="mt-5 px-5 py-2.5 bg-blue-600 text-white rounded-xl text-sm font-semibold cursor-pointer"
        >
          Back to Directory
        </button>
      </div>
    );
  }

  const sessions = appointment.sessions || [];

  return (
    <div className="space-y-6 pb-12">
      {/* Header Banner */}
      <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <button
            onClick={() => navigate(`${basePath}/${id}`, { state: { from: directoryPath } })}
            className="inline-flex items-center space-x-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800 mb-2 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{isCounselling ? 'Back to Counselling Details' : 'Back to Appointment Details'}</span>
          </button>
          <div className="flex items-center space-x-2.5">
            <h1 className="text-2xl font-bold text-slate-900">
              {isCounselling ? 'Edit Counselling' : 'Edit Master Appointment'}: {appointment.appointment_number}
            </h1>
            <span className="px-2.5 py-0.5 text-xs font-bold rounded-full bg-blue-50 text-blue-700 border border-blue-200">
              {sessions.length} {isCounselling ? 'Session' : 'Sessions Attached'}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {isCounselling
              ? 'Update patient selection, counselling date, and consultation notes.'
              : 'Update master booking metadata, assigned sales team, customer attribution, and total consultation fees.'}
          </p>
        </div>

        <div className="flex items-center space-x-3 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => navigate(`${basePath}/${id}`, { state: { from: directoryPath } })}
            className="flex-1 sm:flex-initial px-4 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={saving}
            className="flex-1 sm:flex-initial inline-flex items-center justify-center space-x-2 px-6 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-md shadow-blue-500/20 transition-all disabled:opacity-50"
          >
            {saving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Saving Changes...</span>
              </>
            ) : (
              <>
                <Save className="w-4 h-4" />
                <span>Save Changes</span>
              </>
            )}
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl flex items-start space-x-3 text-rose-800 animate-in fade-in">
          <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <div className="text-sm">
            <span className="font-semibold">Update Error: </span>
            <span>{error}</span>
          </div>
        </div>
      )}

      {/* Edit Form */}
      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100">
          <div className="flex items-center space-x-2.5 pb-4 mb-6 border-b border-slate-100">
            <div className="p-2 bg-blue-50 text-blue-600 rounded-xl">
              <Calendar className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Master Booking Information</h2>
              <p className="text-xs text-slate-500">Edit core booking values</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {/* Customer Dropdown */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-2">
                Patient / Customer <span className="text-rose-500">*</span>
              </label>
              <select
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                required
                className="w-full px-4 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 transition-colors"
              >
                <option value="">-- Select Patient --</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.mobile})
                  </option>
                ))}
              </select>
            </div>

            {/* Master Appointment Date */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-2">
                Master Date <span className="text-rose-500">*</span>
              </label>
              <input
                type="date"
                value={appointmentDate}
                onChange={(e) => setAppointmentDate(e.target.value)}
                required
                className="w-full px-4 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 transition-colors"
              />
            </div>

            {/* Total Appointment Fees (Read-Only) */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-2">
                Appointment Fees (₹) <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-slate-500 font-bold text-sm pointer-events-none">
                  ₹
                </span>
                <input
                  type="text"
                  readOnly
                  disabled
                  value={Number(effectiveAppointmentFees || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  className="w-full pl-8 pr-4 py-2.5 bg-slate-100/90 border border-slate-300 rounded-xl text-sm font-bold text-slate-800 cursor-not-allowed select-none focus:outline-none shadow-xs"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Editable Package Services & Quantities (Non-Counselling) */}
        {!isCounselling && (
          <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-100">
              <div className="flex items-center space-x-2.5">
                <div className="p-2 bg-indigo-50 text-indigo-600 rounded-xl">
                  <Package className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">Package Services &amp; Quantities ({editableServices.length})</h2>
                  <p className="text-xs text-slate-500">
                    Add new services, increase/decrease remaining (rest) qty, or remove pending unused services.
                  </p>
                </div>
              </div>
              <div className="text-right">
                <span className="text-[11px] font-semibold text-slate-400 uppercase block">Updated Package Total</span>
                <span className="text-lg font-black text-indigo-700 tabular-numbers">
                  ₹{Number(livePricing.grandTotal || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>
            </div>

            {/* Existing & Newly Added Services List */}
            {editableServices.length > 0 ? (
              <div className="space-y-3">
                {editableServices.map((item, idx) => {
                  const totalQty = Math.max(1, Number(item.usedQty || 0) + Number(item.remainingQty || 0));
                  const gross = Number(item.unitPrice || 0) * totalQty;
                  const net = Math.max(0, gross - Math.min(gross, Number(item.discount || 0)));
                  const lineTotalWithGst = net + (net * Number(item.gstRate || 0)) / 100;

                  return (
                    <div
                      key={item.localKey}
                      className="p-4 rounded-2xl bg-slate-50/80 border border-slate-200/90 space-y-3"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-6 h-6 rounded-lg bg-indigo-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
                            {idx + 1}
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-sm font-bold text-slate-900 truncate">{item.serviceName}</span>
                              {!item.id && (
                                <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-bold uppercase">
                                  New
                                </span>
                              )}
                              {item.usedQty > 0 ? (
                                <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 text-[10px] font-bold">
                                  {item.usedQty} Used
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                                  Pending (0 Used)
                                </span>
                              )}
                            </div>
                            {item.categoryLabel && (
                              <span className="text-[11px] text-slate-400 block truncate">{item.categoryLabel}</span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-3 shrink-0">
                          <span className="text-xs font-bold text-slate-700 font-mono">
                            Line Total: ₹{lineTotalWithGst.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </span>
                          {item.canRemove ? (
                            <button
                              type="button"
                              onClick={() => handleRemoveServiceRow(item)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold border border-rose-200 transition-colors cursor-pointer"
                              title="Remove pending unused service"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Remove</span>
                            </button>
                          ) : (
                            <span
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 text-slate-400 text-xs font-semibold border border-slate-200 cursor-not-allowed"
                              title="Cannot remove because quantity is already used or in progress"
                            >
                              <Lock className="w-3 h-3" />
                              <span>Locked</span>
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-200/70">
                        <div className="col-span-2 sm:col-span-2">
                          <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Assigned Staff</label>
                          {item.canRemove ? (
                            <select
                              value={item.staff_id}
                              onChange={(e) => handleUpdateServiceRow(item.localKey, 'staff_id', e.target.value)}
                              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                            >
                              {staffList.map((st) => (
                                <option key={st.id} value={st.id}>
                                  {st.name}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <div className="px-3 py-2 bg-slate-100/80 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700">
                              {staffList.find((st) => String(st.id) === String(item.staff_id))?.name || 'Assigned Staff'}
                            </div>
                          )}
                        </div>

                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                            {item.usedQty > 0 ? `Rest Qty (Used: ${item.usedQty})` : 'Quantity'}
                          </label>
                          <input
                            type="number"
                            min={item.usedQty > 0 ? 0 : 1}
                            value={item.remainingQty}
                            onChange={(e) => handleUpdateServiceRow(item.localKey, 'remainingQty', e.target.value)}
                            className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                          />
                          <span className="text-[10px] text-slate-400 font-semibold mt-0.5 block">
                            Total Qty: {totalQty}
                          </span>
                        </div>

                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Unit Price (₹)</label>
                          {item.canRemove ? (
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={item.unitPrice}
                              onChange={(e) => handleUpdateServiceRow(item.localKey, 'unitPrice', e.target.value)}
                              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                            />
                          ) : (
                            <div className="px-3 py-2 bg-slate-100/80 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 font-mono">
                              ₹{Number(item.unitPrice || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-500 text-center">
                No package service items attached yet. Use the form below to add a new service.
              </div>
            )}

            {/* Add New Service Row */}
            <div className="p-4 rounded-2xl bg-indigo-50/50 border border-indigo-200/80 space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold text-indigo-900 uppercase tracking-wider">
                <Plus className="w-4 h-4 text-indigo-600" />
                <span>Add New Service to Package</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-6 gap-3 items-end">
                <div className="sm:col-span-2">
                  <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">Select Service</label>
                  <select
                    value={newServiceId}
                    onChange={(e) => handleSelectNewService(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  >
                    <option value="">-- Choose Service --</option>
                    {servicesList.map((svc) => (
                      <option key={svc.id} value={svc.id}>
                        {svc.name} (₹{Number(svc.price || 0).toLocaleString('en-IN')})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">Staff</label>
                  <select
                    value={newStaffId}
                    onChange={(e) => setNewStaffId(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  >
                    <option value="">-- Staff --</option>
                    {staffList.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">Qty</label>
                  <input
                    type="number"
                    min="1"
                    value={newRemainingQty}
                    onChange={(e) => setNewRemainingQty(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">Unit Price (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={newUnitPrice}
                    onChange={(e) => setNewUnitPrice(e.target.value)}
                    placeholder="0.00"
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>

                <div>
                  <button
                    type="button"
                    onClick={handleAddServiceRow}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Service</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Pricing Breakdown Footer */}
            <div className="flex flex-wrap items-center justify-end gap-4 pt-3 border-t border-slate-100 text-xs">
              <span className="text-slate-600">
                Services Subtotal: <strong className="text-slate-900 font-mono">₹{livePricing.serviceSubtotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong>
              </span>
              <span className="text-slate-600">
                GST: <strong className="text-slate-900 font-mono">₹{livePricing.gstTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong>
              </span>
              {livePricing.productTotal > 0 && (
                <span className="text-slate-600">
                  Retail Products: <strong className="text-slate-900 font-mono">₹{livePricing.productTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong>
                </span>
              )}
              <span className="px-3 py-1 rounded-xl bg-indigo-50 text-indigo-800 font-bold font-mono border border-indigo-200">
                Total: ₹{livePricing.grandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </span>
            </div>
          </div>
        )}

        {/* Existing Sessions Overview */}
        <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100">
          <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-100">
            <div className="flex items-center space-x-2">
              <Layers className="w-5 h-5 text-indigo-600" />
              <h2 className="text-base font-bold text-slate-900">Current Sessions Attached ({sessions.length})</h2>
            </div>
            <button
              type="button"
              onClick={() => navigate(`${basePath}/${id}`, { state: { from: directoryPath } })}
              className="text-xs font-semibold text-indigo-600 hover:underline inline-flex items-center space-x-1 cursor-pointer"
            >
              <span>{isCounselling ? 'Manage Session on Details Page' : 'Manage Sessions on Details Page'}</span>
              <Eye className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-2">
            {sessions.map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between p-3 bg-slate-50 rounded-xl border border-slate-200/80 text-xs"
              >
                <div className="flex items-center space-x-3">
                  <span className="w-6 h-6 rounded-md bg-indigo-600 text-white font-bold flex items-center justify-center text-[11px]">
                    {s.session_number}
                  </span>
                  <div>
                    <span className="font-bold text-slate-900">{s.treatment_details}</span>
                    <span className="text-slate-500 ml-2 font-mono">
                      {s.session_date ? String(s.session_date).slice(0, 10) : ''} at {s.session_time}
                    </span>
                  </div>
                </div>

                <div className="flex items-center space-x-4">
                  <span className="text-slate-600">
                    Staff: <strong className="text-slate-800">{s.staff?.name || 'Unassigned'}</strong>
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded font-bold uppercase text-[10px] ${s.status === 'pending'
                      ? 'bg-amber-100 text-amber-800'
                      : s.status === 'completed'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-slate-200 text-slate-800'
                      }`}
                  >
                    {s.status}
                  </span>
                  {!isCounselling && !s.master_appointment_service_id && s.status === 'pending' && Number(s.quantity_used || 0) === 0 && Number(s.slots_used || 0) === 0 && (
                    removedStandaloneIds.includes(s.id) ? (
                      <button
                        type="button"
                        onClick={() => setRemovedStandaloneIds((prev) => prev.filter((x) => x !== s.id))}
                        className="px-2 py-1 rounded-lg bg-slate-200 text-slate-700 text-[10px] font-bold cursor-pointer"
                      >
                        Undo
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setRemovedStandaloneIds((prev) => [...prev, s.id])}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-[10px] font-bold border border-rose-200 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Remove</span>
                      </button>
                    )
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end space-x-4 pt-2">
          <button
            type="button"
            onClick={() => navigate(`${basePath}/${id}`, { state: { from: directoryPath } })}
            className="px-5 py-2.5 text-sm font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-xl transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center space-x-2 px-8 py-3 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-lg shadow-blue-500/20 transition-all disabled:opacity-50"
          >
            {saving ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                <span>Updating Master Booking...</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-5 h-5" />
                <span>Save Master Appointment Changes</span>
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}

