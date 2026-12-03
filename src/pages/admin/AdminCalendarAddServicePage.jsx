import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate, useSearchParams, Navigate } from 'react-router-dom';
import {
  ArrowLeft,
  Calendar,
  Plus,
  Loader2,
  User,
  Layers,
  Save,
  ExternalLink,
} from 'lucide-react';
import adminMasterAppointmentService from '../../services/adminMasterAppointmentService';
import ProductMultiSelectDropdown from '../../components/admin/ProductMultiSelectDropdown';
import { useToast } from '../../context/ToastContext';
import { useAdminAuth } from '../../features/auth/AdminAuthContext';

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
  const [h, m] = normalizeTime24(timeStr).split(':').map(Number);
  const total = h * 60 + m + Number(durationMins || 60);
  const endH24 = Math.floor(total / 60) % 24;
  const endM = total % 60;
  const period = endH24 >= 12 ? 'PM' : 'AM';
  const h12 = endH24 % 12 || 12;
  return `${String(h12).padStart(2, '0')}:${String(endM).padStart(2, '0')} ${period}`;
};

const formatTime12h = (timeStr) => {
  if (!timeStr) return '—';
  const [h, m] = normalizeTime24(timeStr).split(':').map(Number);
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${period}`;
};

export default function AdminCalendarAddServicePage() {
  const navigate = useNavigate();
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
  const initialMasterId = searchParams.get('master_id') || '';
  const initialDate = searchParams.get('date') && searchParams.get('date') >= todayStr
    ? searchParams.get('date')
    : todayStr;
  const initialTime = normalizeTime24(searchParams.get('time') || '10:00');
  const initialStaffId = searchParams.get('staff_id') || '';

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [masterId, setMasterId] = useState(initialMasterId);
  const [masterAppointment, setMasterAppointment] = useState(null);
  const [masterList, setMasterList] = useState([]);

  const [staffList, setStaffList] = useState([]);
  const [servicesTree, setServicesTree] = useState([]);
  const [inventoryProducts, setInventoryProducts] = useState([]);

  // Add Service Form state
  const [categoryId, setCategoryId] = useState('');
  const [subCategoryId, setSubCategoryId] = useState('');
  const [serviceId, setServiceId] = useState('');
  const [price, setPrice] = useState('0');
  const [treatmentDetails, setTreatmentDetails] = useState('');
  const [requestPref, setRequestPref] = useState('Any');
  const [staffId, setStaffId] = useState(initialStaffId);
  const [sessionDate, setSessionDate] = useState(initialDate);
  const [startTime, setStartTime] = useState(initialTime);
  const [durationMins, setDurationMins] = useState(60);
  const [room, setRoom] = useState('N/A');
  const [selectedProductIds, setSelectedProductIds] = useState([]);
  const [sessionNotes, setSessionNotes] = useState('');

  // Load options and master appointment(s)
  useEffect(() => {
    let mounted = true;
    const promises = [
      adminMasterAppointmentService.getOptions(),
      adminMasterAppointmentService.getMasterAppointments({ per_page: 50 }),
    ];
    if (initialMasterId) {
      promises.push(adminMasterAppointmentService.get(initialMasterId).catch(() => null));
    }

    Promise.all(promises)
      .then(([optRes, listRes, masterRes]) => {
        if (!mounted) return;
        if (optRes?.success && optRes.data) {
          const stfs = optRes.data.staff || [];
          setStaffList(stfs);
          setServicesTree(optRes.data.services_tree || []);
          setInventoryProducts(optRes.data.inventory_products || []);
          if (!initialStaffId && stfs.length > 0) {
            setStaffId(String(stfs[0].id));
          }
        }
        const mItems = listRes?.data?.data || listRes?.data || [];
        setMasterList(Array.isArray(mItems) ? mItems : []);
        if (masterRes?.success && masterRes.data) {
          setMasterAppointment(masterRes.data);
          setMasterId(String(masterRes.data.id));
        }
      })
      .catch((err) => {
        console.error(err);
        toast.error('Failed to load appointment options.');
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [initialMasterId, initialStaffId, toast]);

  // Reload master details whenever user picks another appointment from selector
  const handleSelectMasterId = async (newMasterId) => {
    setMasterId(newMasterId);
    if (!newMasterId) {
      setMasterAppointment(null);
      return;
    }
    try {
      const res = await adminMasterAppointmentService.get(newMasterId);
      if (res?.success && res.data) {
        setMasterAppointment(res.data);
      }
    } catch {
      toast.error('Could not load selected appointment details.');
    }
  };

  const selectedCategory = useMemo(
    () => servicesTree.find((c) => String(c.id) === String(categoryId)) || null,
    [servicesTree, categoryId]
  );

  const subCategories = useMemo(
    () => selectedCategory?.children || [],
    [selectedCategory]
  );

  const selectedSubCategory = useMemo(
    () => subCategories.find((sc) => String(sc.id) === String(subCategoryId)) || null,
    [subCategories, subCategoryId]
  );

  const servicesList = useMemo(
    () => selectedSubCategory?.services || [],
    [selectedSubCategory]
  );

  const handleCategoryChange = (val) => {
    setCategoryId(val);
    setSubCategoryId('');
    setServiceId('');
    setPrice('0');
  };

  const handleSubCategoryChange = (val) => {
    setSubCategoryId(val);
    setServiceId('');
    setPrice('0');
  };

  const handleServiceChange = (val) => {
    setServiceId(val);
    const svc = servicesList.find((s) => String(s.id) === String(val));
    if (svc) {
      setPrice(String(svc.price ?? 0));
      setTreatmentDetails(svc.name || '');
    }
  };

  const timeDropdownOptions = useMemo(() => {
    if (TIME_OPTIONS.some((t) => t.value === startTime)) return TIME_OPTIONS;
    return [{ value: startTime, label: formatTime12h(startTime) }, ...TIME_OPTIONS];
  }, [startTime]);

  const handleSubmit = async (addAnother = false) => {
    if (!masterId) {
      toast.error('Please select a Master Appointment (or create a new appointment first).');
      return;
    }
    if (!serviceId) {
      toast.error('Please select Category, Sub-Category, and Service.');
      return;
    }
    if (!staffId) {
      toast.error('Please select a Consultant / Staff member.');
      return;
    }
    if (!sessionDate || !startTime) {
      toast.error('Please select a valid date and start time.');
      return;
    }

    setSaving(true);
    try {
      const pIds = (selectedProductIds || []).map(Number);
      const res = await adminMasterAppointmentService.addSession(masterId, {
        service_id: Number(serviceId),
        consultation_fee: Number(price || 0),
        treatment_details: (treatmentDetails || '').trim(),
        session_date: sessionDate,
        session_time: startTime,
        duration_minutes: Number(durationMins || 60),
        room: room === 'N/A' ? null : room,
        request_preference: requestPref || 'Any',
        session_notes: sessionNotes.trim() || null,
        staff_id: Number(staffId),
        staff_commission: 0,
        inventory_product_ids: pIds,
        inventory_product_id: pIds.length > 0 ? pIds[0] : null,
      });

      toast.success(res.message || 'Service added to appointment successfully!');
      const createdId = res?.data?.id || '';

      if (addAnother) {
        // Reload appointment & advance start time cleanly
        const refreshed = await adminMasterAppointmentService.get(masterId).catch(() => null);
        if (refreshed?.success) setMasterAppointment(refreshed.data);
        setServiceId('');
        setPrice('0');
        setTreatmentDetails('');
        setSessionNotes('');
        setSelectedProductIds([]);
      } else {
        navigate(`/admin/appointments/calendar?date=${sessionDate}${createdId ? `&session_id=${createdId}` : ''}`);
      }
    } catch (err) {
      console.error(err);
      const msg = err.response?.data?.message || 'Failed to add service.';
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  if (isStaff) {
    return <Navigate to="/admin/appointments/calendar" replace />;
  }

  if (loading) {
    return (
      <div className="py-24 flex flex-col items-center justify-center text-slate-500">
        <Loader2 className="w-8 h-8 animate-spin text-blue-600 mb-3" />
        <p className="text-sm font-semibold">Loading Add Service workspace...</p>
      </div>
    );
  }

  const customer = masterAppointment?.customer || {};
  const existingSessions = Array.isArray(masterAppointment?.sessions) ? masterAppointment.sessions : [];
  const totalExisting = existingSessions.reduce(
    (sum, s) => sum + Number(s.consultation_fee ?? s.service?.price ?? s.payment_amount ?? 0),
    0
  );
  const projectedTotal = totalExisting + Number(price || 0);

  return (
    <div className="space-y-5 pb-16">
      {/* TOP BAR */}
      <div className="bg-white rounded-2xl px-5 py-4 border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate(`/admin/appointments/calendar?date=${sessionDate}`)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Service Calendar</span>
          </button>
          <div>
            <h1 className="text-lg sm:text-xl font-bold text-slate-900">
              Add Service to Appointment
            </h1>
            <p className="text-xs text-slate-500">
              Schedule an additional service session under an existing patient appointment
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => navigate(`/admin/appointments/create?date=${sessionDate}&time=${startTime}&staff_id=${staffId}`)}
            className="px-3.5 py-2 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-xl transition-colors cursor-pointer"
          >
            + New Patient Appointment
          </button>
        </div>
      </div>

      {/* APPOINTMENT SELECTOR BANNER (If opened without fixed master_id or to switch) */}
      <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex-1 min-w-[260px]">
          <label className="block text-xs font-bold text-slate-700 mb-1.5">
            Target Master Appointment <span className="text-rose-500">*</span>
          </label>
          <select
            value={masterId}
            onChange={(e) => handleSelectMasterId(e.target.value)}
            className="w-full px-3.5 py-2 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 bg-slate-50 focus:bg-white focus:outline-none focus:border-blue-500"
          >
            <option value="">-- Select Master Appointment --</option>
            {masterList.map((m) => (
              <option key={m.id} value={m.id}>
                #{m.appointment_number} — {m.customer?.name || 'Patient'} ({m.customer?.mobile || 'No Mobile'}) • {m.appointment_date}
              </option>
            ))}
          </select>
        </div>

        {masterAppointment && (
          <div className="flex items-center gap-4 text-xs">
            <div>
              <span className="text-slate-400 block text-[10px] uppercase font-bold">Total Paid</span>
              <span className="font-bold text-emerald-700">₹{Number(masterAppointment.total_paid || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
            </div>
            <div>
              <span className="text-slate-400 block text-[10px] uppercase font-bold">Balance Due</span>
              <span className="font-bold text-rose-600">₹{Number(masterAppointment.balance_remaining || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
            </div>
            <button
              type="button"
              onClick={() => navigate(`/admin/appointments/${masterAppointment.id}`)}
              className="inline-flex items-center gap-1 text-blue-600 font-semibold hover:underline cursor-pointer"
            >
              <span>Open Master</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* MAIN 3-COLUMN WORKSPACE (Matches Image 1 Split Design on a Full Page) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN: GUEST CARD */}
        <div className="lg:col-span-3 bg-white rounded-2xl border border-slate-200 shadow-xs p-4 space-y-3">
          <div className="flex items-center gap-2 pb-2.5 border-b border-slate-100">
            <User className="w-4 h-4 text-blue-600" />
            <h2 className="text-sm font-bold text-slate-900">Guest Details</h2>
          </div>

          {masterAppointment ? (
            <div className="space-y-2 text-xs">
              <div className="grid grid-cols-[75px_1fr] gap-y-1.5 items-center">
                <span className="text-slate-500">Name</span>
                <span className="font-bold text-slate-900">{customer.name || '—'}</span>
                <span className="text-slate-500">Mobile</span>
                <span className="font-mono text-slate-800">{customer.mobile || '—'}</span>
                <span className="text-slate-500">Email</span>
                <span className="text-slate-700 truncate">{customer.email || '—'}</span>
                <span className="text-slate-500">Gender</span>
                <span className="text-slate-700 capitalize">{customer.gender || '—'}</span>
                <span className="text-slate-500">Appt #</span>
                <span className="font-mono text-blue-700 font-semibold">{masterAppointment.appointment_number}</span>
                <span className="text-slate-500">Referral</span>
                <span className="text-slate-700">{masterAppointment.sales_team?.name || 'Walk-in / Direct'}</span>
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-400 italic">Select a Master Appointment above to view guest info.</p>
          )}
        </div>

        {/* MIDDLE COLUMN: ADD SERVICE FORM */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-4">
          <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-blue-600" />
              <h2 className="text-sm font-bold text-slate-900">New Service Configuration</h2>
            </div>
            <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700">
              End: {addMinutesToTime12h(startTime, durationMins)}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Category <span className="text-rose-500">*</span></label>
              <select
                value={categoryId}
                onChange={(e) => handleCategoryChange(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white focus:outline-none focus:border-blue-500"
              >
                <option value="">-- Select Category --</option>
                {servicesTree.map((cat) => (
                  <option key={cat.id} value={cat.id}>{cat.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Sub-Category <span className="text-rose-500">*</span></label>
              <select
                value={subCategoryId}
                onChange={(e) => handleSubCategoryChange(e.target.value)}
                disabled={!categoryId}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white disabled:bg-slate-50 focus:outline-none focus:border-blue-500"
              >
                <option value="">-- Select Sub-Category --</option>
                {subCategories.map((sc) => (
                  <option key={sc.id} value={sc.id}>{sc.name}</option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">Service <span className="text-rose-500">*</span></label>
              <select
                value={serviceId}
                onChange={(e) => handleServiceChange(e.target.value)}
                disabled={!subCategoryId}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white disabled:bg-slate-50 focus:outline-none focus:border-blue-500"
              >
                <option value="">-- Select Service --</option>
                {servicesList.map((sv) => (
                  <option key={sv.id} value={sv.id}>
                    {sv.name} (₹{Number(sv.price || 0).toLocaleString('en-IN')})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Price (₹)</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl font-semibold text-slate-800 focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Request</label>
              <select
                value={requestPref}
                onChange={(e) => setRequestPref(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white focus:outline-none focus:border-blue-500"
              >
                {REQUEST_OPTIONS.map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Consultant / Staff <span className="text-rose-500">*</span></label>
              <select
                value={staffId}
                onChange={(e) => setStaffId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white focus:outline-none focus:border-blue-500"
              >
                <option value="">-- Select Consultant --</option>
                {staffList.map((st) => (
                  <option key={st.id} value={st.id}>{st.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Session Date <span className="text-rose-500">*</span></label>
              <input
                type="date"
                min={todayStr}
                value={sessionDate}
                onChange={(e) => setSessionDate(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Start Time <span className="text-rose-500">*</span></label>
              <select
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white focus:outline-none focus:border-blue-500"
              >
                {timeDropdownOptions.map((t) => (
                  <option key={t.value} value={t.value}>{t.label}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Duration</label>
              <select
                value={durationMins}
                onChange={(e) => setDurationMins(Number(e.target.value))}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white focus:outline-none focus:border-blue-500"
              >
                {DURATION_OPTIONS.map((d) => (
                  <option key={d.value} value={d.value}>{d.label}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">End Time (Auto)</label>
              <input
                type="text"
                readOnly
                value={addMinutesToTime12h(startTime, durationMins)}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 text-slate-500 font-medium"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Room</label>
              <select
                value={room}
                onChange={(e) => setRoom(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white focus:outline-none focus:border-blue-500"
              >
                {ROOM_OPTIONS.map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">Treatment Description</label>
              <input
                type="text"
                value={treatmentDetails}
                onChange={(e) => setTreatmentDetails(e.target.value)}
                placeholder="Clinical details / treatment label"
                className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500"
              />
            </div>

            {inventoryProducts.length > 0 && (
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">Consumable Products (Optional)</label>
                <ProductMultiSelectDropdown
                  products={inventoryProducts}
                  selectedIds={selectedProductIds}
                  onChange={setSelectedProductIds}
                />
              </div>
            )}

            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">Session Notes (Optional)</label>
              <textarea
                rows={2}
                value={sessionNotes}
                onChange={(e) => setSessionNotes(e.target.value)}
                placeholder="Optional room instructions or patient note..."
                className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <div className="pt-2 flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-100">
            <button
              type="button"
              onClick={() => handleSubmit(true)}
              disabled={saving}
              className="px-4 py-2.5 text-xs font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-xl inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Save &amp; Add Another</span>
            </button>
            <button
              type="button"
              onClick={() => handleSubmit(false)}
              disabled={saving}
              className="px-5 py-2.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-sm inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>Save &amp; Return to Calendar</span>
            </button>
          </div>
        </div>

        {/* RIGHT COLUMN: EXISTING SERVICES TABLE ON APPOINTMENT */}
        <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 shadow-xs p-4 space-y-3 overflow-x-auto">
          <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-blue-600" />
              <h2 className="text-sm font-bold text-slate-900">Appointment Services</h2>
            </div>
            <span className="text-[11px] font-bold text-slate-500">{existingSessions.length} existing</span>
          </div>

          {existingSessions.length === 0 ? (
            <p className="text-xs text-slate-400 italic py-6 text-center">No existing sessions loaded.</p>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-bold text-slate-600">
                  <th className="py-1.5 pr-2">Service</th>
                  <th className="py-1.5 pr-2">Consultant</th>
                  <th className="py-1.5 pr-2">Start</th>
                  <th className="py-1.5 text-right">Price</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {existingSessions.map((row) => {
                  const rowFee = Number(row.consultation_fee ?? row.service?.price ?? row.payment_amount ?? 0);
                  return (
                    <tr key={row.id}>
                      <td className="py-2 pr-2">
                        <div className="font-semibold text-slate-800">{row.service?.name || row.treatment_details}</div>
                        <div className="text-[10px] text-slate-400">{row.session_date?.slice(0, 10)} • {row.room || 'N/A'}</div>
                      </td>
                      <td className="py-2 pr-2 text-slate-600">{row.executed_by?.name || row.staff?.name || '—'}</td>
                      <td className="py-2 pr-2 text-slate-600 whitespace-nowrap">{formatTime12h(row.session_time)}</td>
                      <td className="py-2 text-right font-semibold text-slate-800">₹{rowFee.toLocaleString('en-IN')}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t border-slate-200 font-bold text-xs">
                  <td colSpan={3} className="pt-2.5 text-slate-700">New Total After Adding</td>
                  <td className="pt-2.5 text-right text-blue-700">
                    ₹{projectedTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </td>
                </tr>
              </tfoot>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
