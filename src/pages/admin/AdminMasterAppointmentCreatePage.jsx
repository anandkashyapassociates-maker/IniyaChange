import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate, useLocation, useSearchParams, Link, Navigate } from 'react-router-dom';
import {
  Calendar,
  User,
  Plus,
  Trash2,
  ArrowLeft,
  Layers,
  AlertCircle,
  Loader2,
  Coins,
  HeartPulse,
  UserPlus,
  Save,
  Upload,
  X,
  Building2,
} from 'lucide-react';
import adminMasterAppointmentService from '../../services/adminMasterAppointmentService';
import PatientSelectDropdown from '../../components/admin/PatientSelectDropdown';
import { useToast } from '../../context/ToastContext';
import { useAdminAuth } from '../../features/auth/AdminAuthContext';

export default function AdminMasterAppointmentCreatePage() {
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

  const preCategoryId = location.state?.category_id || searchParams.get('category_id') || '';
  const preSubCategoryId = location.state?.sub_category_id || searchParams.get('sub_category_id') || '';
  const preServiceId = location.state?.service_id || searchParams.get('service_id') || '';
  const preDate = location.state?.date || searchParams.get('date') || '';
  const preStaffId = location.state?.staff_id || searchParams.get('staff_id') || '';

  const todayStr = new Date().toISOString().split('T')[0];

  // Options loaded from backend
  const [optionsLoading, setOptionsLoading] = useState(true);
  const [customers, setCustomers] = useState([]);
  const [staffList, setStaffList] = useState([]);
  const [servicesTree, setServicesTree] = useState([]);
  const [gstPercentage, setGstPercentage] = useState(0);

  // Master form state
  const [customerId, setCustomerId] = useState('');
  const appointmentDate = preDate && preDate >= todayStr ? preDate : todayStr;
  const [notes, setNotes] = useState('');
  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState(null);

  // Handle consultation/appointment image selection
  const handleImageChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      toast.error('Please select a valid image file (PNG, JPG, JPEG, WEBP).');
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      toast.error('Image size cannot exceed 10MB.');
      return;
    }

    setImageFile(file);
    const previewUrl = URL.createObjectURL(file);
    setImagePreview(previewUrl);
    setError('');
  };

  const handleRemoveImage = () => {
    setImageFile(null);
    if (imagePreview) {
      URL.revokeObjectURL(imagePreview);
      setImagePreview(null);
    }
  };

  // Clinical Services state (each item represents one Service card)
  const [sessions, setSessions] = useState([
    {
      category_id: '',
      sub_category_id: '',
      service_id: '',
      slots: '',
      service_price: '0',
      treatment_details: '',
      staff_id: preStaffId || '',
    },
  ]);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Load dropdown options
  useEffect(() => {
    if (isStaff) return;
    let isMounted = true;
    adminMasterAppointmentService.getOptions()
      .then((res) => {
        if (!isMounted) return;
        if (res.success && res.data) {
          const custs = res.data.customers || [];
          const stfs = res.data.staff || [];
          const tree = res.data.services_tree || [];

          setCustomers(custs);
          setStaffList(stfs);
          setServicesTree(tree);
          if (res.data.service_gst_percentage !== undefined && res.data.service_gst_percentage !== null) {
            const g = Number(res.data.service_gst_percentage);
            if (!Number.isNaN(g)) setGstPercentage(g);
          }

          // Auto pre-fill staff_id for initial session if not already chosen
          if (stfs.length > 0) {
            setSessions((prev) =>
              prev.map((s) => ({
                ...s,
                staff_id: s.staff_id || String(stfs[0].id),
              }))
            );
          }

          // If pre-selected service was passed from Services Management Page, prefill
          if (preServiceId && tree.length > 0) {
            let foundSvc = null;
            for (const cat of tree) {
              for (const sub of cat.children || []) {
                const svc = (sub.services || []).find((s) => String(s.id) === String(preServiceId));
                if (svc) {
                  foundSvc = {
                    ...svc,
                    category_id: cat.id,
                    sub_category_id: sub.id,
                  };
                  break;
                }
              }
              if (foundSvc) break;
            }

            if (foundSvc) {
              setSessions((prev) => [
                {
                  ...prev[0],
                  category_id: String(foundSvc.category_id),
                  sub_category_id: String(foundSvc.sub_category_id),
                  service_id: String(foundSvc.id),
                  slots: String(foundSvc.slots !== undefined && foundSvc.slots !== null ? foundSvc.slots : 1),
                  service_price: String(foundSvc.price !== undefined ? foundSvc.price : '0'),
                },
                ...prev.slice(1),
              ]);
            }
          }
        }
      })
      .catch((err) => {
        if (!isMounted) return;
        console.error('Failed to load options', err);
        toast.error('Failed to load customers, staff, and sales teams list.');
      })
      .finally(() => {
        if (isMounted) {
          setOptionsLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [isStaff, preServiceId, preCategoryId, preSubCategoryId]);

  // Service card handler methods
  const handleAddService = () => {
    setSessions((prev) => [
      ...prev,
      {
        category_id: '',
        sub_category_id: '',
        service_id: '',
        slots: '',
        service_price: '0',
        treatment_details: '',
        staff_id: staffList[0]?.id ? String(staffList[0].id) : '',
      },
    ]);
  };

  const handleRemoveService = (index) => {
    if (sessions.length <= 1) {
      toast.warning('At least one service is required.');
      return;
    }
    setSessions((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleServiceCategoryChange = (index, catId) => {
    setSessions((prev) => {
      const copy = [...prev];
      copy[index] = {
        ...copy[index],
        category_id: catId,
        sub_category_id: '',
        service_id: '',
        slots: '',
        service_price: '0',
      };
      return copy;
    });
  };

  const handleServiceSubCategoryChange = (index, subId) => {
    setSessions((prev) => {
      const copy = [...prev];
      copy[index] = {
        ...copy[index],
        sub_category_id: subId,
        service_id: '',
        slots: '',
        service_price: '0',
      };
      return copy;
    });
  };

  const handleServiceSelectChange = (index, serviceId) => {
    setSessions((prev) => {
      const copy = [...prev];
      const s = copy[index];
      let servicePrice = '0';
      let serviceSlots = '';
      if (serviceId) {
        const cat = servicesTree.find((c) => String(c.id) === String(s.category_id));
        const sub = cat?.children?.find((sc) => String(sc.id) === String(s.sub_category_id));
        const svc = sub?.services?.find((sv) => String(sv.id) === String(serviceId));
        if (svc) {
          servicePrice = String(svc.price !== undefined && svc.price !== null ? svc.price : '0');
          serviceSlots = String(svc.slots !== undefined && svc.slots !== null ? svc.slots : 1);
        }
      }
      copy[index] = {
        ...s,
        service_id: serviceId,
        slots: serviceSlots,
        service_price: servicePrice,
      };
      return copy;
    });
  };

  const handleSessionChange = (index, field, value) => {
    setSessions((prev) => {
      const copy = [...prev];
      copy[index] = { ...copy[index], [field]: value };
      return copy;
    });
  };

  // Aggregated live financial calculations (Standard Price is Before GST; GST added at billing)
  const subtotalAppointmentFees = useMemo(() => {
    return Number(sessions.reduce((sum, s) => sum + Number(s.service_price || 0), 0).toFixed(2));
  }, [sessions]);

  const gstAmount = useMemo(() => {
    return Number(((subtotalAppointmentFees * Number(gstPercentage || 0)) / 100).toFixed(2));
  }, [subtotalAppointmentFees, gstPercentage]);

  const totalAppointmentFees = useMemo(() => {
    return Number((subtotalAppointmentFees + gstAmount).toFixed(2));
  }, [subtotalAppointmentFees, gstAmount]);

  // Form submission
  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    // Validations
    if (!customerId) {
      setError('Please select a patient.');
      return;
    }

    if (sessions.length === 0) {
      setError('Please add at least one service.');
      return;
    }

    // Validate service cards
    for (let i = 0; i < sessions.length; i++) {
      const s = sessions[i];
      if (!s.category_id || !s.sub_category_id || !s.service_id) {
        setError(`Service #${i + 1}: Please select Category, Sub-Category, and Service.`);
        return;
      }
      if (s.service_price === '' || s.service_price === null || s.service_price === undefined || isNaN(s.service_price) || Number(s.service_price) < 0) {
        setError(`Service #${i + 1}: Please enter Service Fee.`);
        return;
      }
      if (!s.staff_id) {
        setError(`Service #${i + 1}: Please assign a doctor or staff member.`);
        return;
      }
    }

    setSaving(true);

    try {
      const processedPackageServices = sessions.map((s) => ({
        service_id: Number(s.service_id),
        slots: Math.max(1, Number(s.slots || 1)),
        service_fee: s.service_price !== undefined && s.service_price !== '' ? Number(s.service_price) : 0,
        staff_id: Number(s.staff_id),
        treatment_details: (s.treatment_details || '').trim(),
      }));

      const formData = new FormData();
      formData.append('customer_id', String(Number(customerId)));
      formData.append('appointment_date', appointmentDate);
      formData.append('appointment_fees', String(totalAppointmentFees));
      formData.append('apply_gst', '1');
      formData.append('gst_percentage', String(gstPercentage));
      if (imageFile) {
        formData.append('image', imageFile);
      }
      if (notes && notes.trim()) {
        formData.append('notes', notes.trim());
      }
      formData.append('package_services', JSON.stringify(processedPackageServices));

      const res = await adminMasterAppointmentService.create(formData);

      toast.success(res.message || 'Package booked successfully!');
      const createdId = res?.data?.id;
      if (createdId) {
        navigate(`/admin/appointments/${createdId}`, {
          state: { from: '/admin/appointments' },
        });
      } else {
        navigate('/admin/appointments');
      }
    } catch (err) {
      console.error('Package booking error:', err);
      let msg = 'Failed to save package booking. Please check all fields.';

      if (err.response?.data?.errors) {
        const errorList = Object.values(err.response.data.errors).flat();
        if (errorList.length > 0) {
          msg = errorList.join(' • ');
        }
      } else if (err.response?.data?.message) {
        msg = err.response.data.message;
      } else if (err.message) {
        msg = err.message;
      }

      setError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  if (isStaff) {
    return <Navigate to="/admin/my-appointments" replace />;
  }

  if (optionsLoading) {
    return (
      <div className="min-h-[400px] sm:min-h-[500px] flex flex-col items-center justify-center text-slate-500 px-4">
        <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-gradient-to-br from-blue-500 via-indigo-600 to-violet-600 shadow-lg sm:shadow-xl shadow-indigo-500/25 flex items-center justify-center text-white animate-pulse">
          <HeartPulse className="w-6 h-6 sm:w-7 sm:h-7 drop-shadow" />
        </div>
        <p className="text-sm sm:text-base font-bold text-slate-800 mt-4 font-display">Loading Package Booking Form...</p>
        <p className="text-xs text-slate-400 mt-1 text-center">Fetching patients, doctors, and clinic services</p>
      </div>
    );
  }

  return (
    <div className="w-full space-y-4 pb-24">
      {/* Page Header with 3D Icon (Responsive Stack on Mobile) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-0.5">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-2xl bg-gradient-to-br from-blue-500 via-indigo-600 to-violet-600 shadow-md sm:shadow-lg shadow-indigo-500/25 ring-2 ring-indigo-50 flex items-center justify-center text-white shrink-0">
            <Calendar className="w-5 h-5 sm:w-6 sm:h-6 drop-shadow-md" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight font-display">
                Book Packages
              </h1>
              {user?.clinic && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 text-xs font-semibold rounded-full bg-teal-50 text-teal-700 border border-teal-200">
                  <Building2 className="w-3 h-3 text-teal-600" />
                  <span>{user.clinic.name} ({user.clinic.clinic_code})</span>
                </span>
              )}
            </div>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5 truncate sm:whitespace-normal">
              Schedule clinical packages and treatment services
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => navigate('/admin/appointments')}
          className="inline-flex items-center justify-center gap-2 px-3.5 py-2 sm:px-4 sm:py-2.5 rounded-xl sm:rounded-2xl border border-slate-200/90 bg-white hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-semibold shadow-xs hover:shadow transition-all cursor-pointer w-full sm:w-auto"
        >
          <ArrowLeft className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-500" />
          <span>Back to Packages</span>
        </button>
      </div>

      {/* Error Alert */}
      {error && (
        <div className="p-3.5 sm:p-4 bg-rose-50 border border-rose-200/90 rounded-2xl flex items-start gap-2.5 sm:gap-3 text-rose-800 shadow-xs">
          <AlertCircle className="w-4 h-4 sm:w-5 sm:h-5 text-rose-600 shrink-0 mt-0.5" />
          <div className="text-xs sm:text-sm font-medium leading-relaxed">{error}</div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* SECTION 1: COMPACT SINGLE-ROW PATIENT & PACKAGE DETAILS */}
        <div className="bg-white rounded-2xl sm:rounded-3xl p-3.5 sm:p-4 border border-slate-200/80 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.03)] space-y-3">
          {/* Compact Card Header */}
          <div className="flex flex-wrap items-center justify-between pb-2.5 border-b border-slate-100 gap-2.5">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-gradient-to-br from-blue-500 via-blue-600 to-indigo-600 shadow-sm shadow-blue-500/25 ring-2 ring-blue-50 flex items-center justify-center text-white shrink-0">
                <User className="w-4 h-4 drop-shadow-sm" />
              </div>
              <div className="min-w-0 flex items-center gap-2 flex-wrap">
                <h2 className="text-sm sm:text-base font-bold text-slate-900 font-display">
                  1. Patient &amp; Consultation Details
                </h2>
                <span className="text-[11px] text-slate-400 hidden sm:inline">
                  &bull; Select patient, optional image &amp; notes
                </span>
              </div>
            </div>

            <Link
              to="/admin/customers/create"
              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50/80 hover:bg-blue-100 border border-blue-200/80 rounded-xl transition-all cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5 text-blue-600" />
              <span>+ New Patient</span>
            </Link>
          </div>

          {/* Patient + Optional Image Row, followed by Full-Width Notes Row */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
            {/* Patient Dropdown */}
            <div className="lg:col-span-6">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Patient <span className="text-rose-500">*</span>
              </label>
              <PatientSelectDropdown
                patients={customers}
                value={customerId}
                onChange={(val) => setCustomerId(val)}
                placeholder="-- Select Patient --"
              />
            </div>

            {/* Compact Image Upload (Optional) */}
            <div className="lg:col-span-6">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Image <span className="text-slate-400 font-normal">(Optional)</span>
              </label>

              <input
                type="file"
                name="image"
                id="appointment_image"
                accept="image/*"
                onChange={handleImageChange}
                className="hidden"
              />

              {!imagePreview ? (
                <label
                  htmlFor="appointment_image"
                  className="group h-[44px] px-3 border border-dashed border-slate-300 hover:border-blue-500 hover:bg-blue-50/40 rounded-xl sm:rounded-2xl transition-all cursor-pointer bg-slate-50/70 flex items-center justify-between gap-2 shadow-xs"
                >
                  <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 group-hover:text-blue-600 truncate">
                    <Upload className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                    <span className="truncate">Upload Image (Optional)</span>
                  </span>
                  <span className="text-[10px] text-slate-400 font-mono shrink-0">Max 10MB</span>
                </label>
              ) : (
                <div className="h-[44px] px-2.5 bg-slate-50/90 border border-slate-200/90 rounded-xl sm:rounded-2xl flex items-center justify-between gap-2 shadow-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <img
                      src={imagePreview}
                      alt="Package Preview"
                      className="w-7 h-7 rounded-lg object-cover border border-slate-200 shrink-0"
                    />
                    <span className="text-xs font-semibold text-slate-800 truncate">
                      {imageFile?.name}
                    </span>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <label
                      htmlFor="appointment_image"
                      className="px-2 py-1 text-[11px] font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-all cursor-pointer"
                    >
                      Change
                    </label>
                    <button
                      type="button"
                      onClick={handleRemoveImage}
                      className="p-1 text-rose-600 hover:bg-rose-50 rounded-lg transition-all cursor-pointer"
                      title="Remove Image"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Full-Width Notes Row (Optional) */}
            <div className="lg:col-span-12">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Notes <span className="text-slate-400 font-normal">(Optional)</span>
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Clinical remarks, patient instructions, or special notes..."
                className="w-full px-3.5 py-2 bg-slate-50/70 hover:bg-slate-50 border border-slate-200/90 rounded-xl sm:rounded-2xl text-xs sm:text-sm text-slate-800 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all shadow-xs resize-y"
              />
            </div>
          </div>
        </div>

        {/* SECTION 2: CREATE SERVICES */}
        <div className="bg-white rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 border border-slate-200/80 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.03)] space-y-3 sm:space-y-4">
          {/* Section Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-2.5 sm:pb-3 border-b border-slate-100 gap-2.5">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-gradient-to-br from-violet-500 via-purple-600 to-indigo-600 shadow-sm shadow-purple-500/25 ring-2 ring-purple-50 flex items-center justify-center text-white shrink-0">
                <Layers className="w-4 h-4 drop-shadow-sm" />
              </div>
              <div className="min-w-0 flex-1 flex flex-wrap items-center gap-2">
                <h2 className="text-sm sm:text-base font-bold text-slate-900 font-display">
                  2. Add Services
                </h2>
                <span className="text-[11px] text-slate-400 hidden sm:inline">
                  &bull; Procedures, doctor assignment &amp; slots
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleAddService}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 hover:from-blue-700 hover:to-purple-700 text-white text-xs sm:text-sm font-semibold shadow-sm shadow-indigo-500/20 transition-all cursor-pointer w-full sm:w-auto"
            >
              <Plus className="w-4 h-4" />
              <span>Add Service</span>
            </button>
          </div>

          {/* List of Service Cards */}
          <div className="space-y-3 sm:space-y-4">
            {sessions.map((session, index) => (
              <div
                key={index}
                className="p-3.5 sm:p-4 lg:p-5 rounded-2xl border border-slate-200/90 bg-white hover:border-indigo-300 shadow-xs transition-all duration-200 space-y-3"
              >
                {/* Service Card Header Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                  <div className="flex items-center gap-2.5">
                    {/* 3D Service Number Badge */}
                    <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-indigo-500 via-blue-600 to-cyan-500 shadow-sm shadow-indigo-500/25 ring-2 ring-indigo-50 flex items-center justify-center text-white font-bold text-xs shrink-0">
                      #{index + 1}
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-bold text-sm sm:text-base text-slate-900 font-display">
                        Service {index + 1}
                      </h3>
                      <span className="text-[11px] text-amber-600 font-medium">&bull; Pending Confirmation</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {/* Standard Fee Pill */}
                    <div className="px-2.5 py-1 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs sm:text-sm font-bold font-mono">
                      ₹{Number(session.service_price || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </div>

                    {/* Remove button */}
                    {sessions.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveService(index)}
                        className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-all cursor-pointer"
                        title="Remove service"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Service Selection Grid: 4 Clean Columns */}
                <div>
                  <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                    Service Procedure
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    {/* 1. Category */}
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Category <span className="text-rose-500">*</span>
                      </label>
                      <select
                        value={session.category_id || ''}
                        onChange={(e) => handleServiceCategoryChange(index, e.target.value)}
                        className="w-full px-3 py-2 bg-slate-50/80 hover:bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-800 font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all cursor-pointer"
                      >
                        <option value="">-- Select Category --</option>
                        {servicesTree.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* 2. Sub-Category */}
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Sub-Category <span className="text-rose-500">*</span>
                      </label>
                      <select
                        value={session.sub_category_id || ''}
                        onChange={(e) => handleServiceSubCategoryChange(index, e.target.value)}
                        disabled={!session.category_id}
                        className="w-full px-3 py-2 bg-slate-50/80 hover:bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-800 font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 disabled:opacity-50 disabled:bg-slate-100 transition-all cursor-pointer"
                      >
                        <option value="">-- Select Sub-Category --</option>
                        {servicesTree
                          .find((c) => String(c.id) === String(session.category_id))
                          ?.children?.map((sub) => (
                            <option key={sub.id} value={sub.id}>
                              {sub.name}
                            </option>
                          ))}
                      </select>
                    </div>

                    {/* 3. Service */}
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Service <span className="text-rose-500">*</span>
                      </label>
                      <select
                        value={session.service_id || ''}
                        onChange={(e) => handleServiceSelectChange(index, e.target.value)}
                        disabled={!session.sub_category_id}
                        className="w-full px-3 py-2 bg-slate-50/80 hover:bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm font-semibold text-emerald-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 disabled:opacity-50 disabled:bg-slate-100 transition-all cursor-pointer"
                      >
                        <option value="">-- Select Service --</option>
                        {servicesTree
                          .find((c) => String(c.id) === String(session.category_id))
                          ?.children?.find((sub) => String(sub.id) === String(session.sub_category_id))
                          ?.services?.map((svc) => (
                            <option key={svc.id} value={svc.id}>
                              {svc.name}
                            </option>
                          ))}
                      </select>
                    </div>

                    {/* 4. Service Fee (Before GST) */}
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
                          value={session.service_price !== undefined ? session.service_price : ''}
                          onChange={(e) => handleSessionChange(index, 'service_price', e.target.value)}
                          placeholder="0.00"
                          className="w-full pl-7 pr-3 py-2 bg-slate-50/80 hover:bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm font-bold text-slate-900 font-mono focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Slots, Treatment Details & Doctor Assignment Grid */}
                <div>
                  <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                    Slots, Procedure &amp; Doctor
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                    {/* Service Slots (from SuperAdmin Services) */}
                    <div className="md:col-span-2">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Slots
                      </label>
                      <input
                        type="number"
                        readOnly
                        value={session.slots ?? ''}
                        placeholder="0"
                        className="w-full px-3 py-2 bg-slate-100/80 border border-slate-200 rounded-xl text-xs sm:text-sm font-bold text-slate-800 font-mono text-center cursor-not-allowed select-none focus:outline-none"
                      />
                    </div>

                    {/* Treatment Details (Optional) */}
                    <div className="md:col-span-5">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Procedure / Details <span className="text-slate-400 font-normal">(Optional)</span>
                      </label>
                      <input
                        type="text"
                        value={session.treatment_details}
                        onChange={(e) => handleSessionChange(index, 'treatment_details', e.target.value)}
                        placeholder="Optional procedure details or remarks..."
                        className="w-full px-3 py-2 bg-slate-50/80 hover:bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all font-medium"
                      />
                    </div>

                    {/* Assign to Doctor / Staff */}
                    <div className="md:col-span-5">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Assign to Doctor / Staff <span className="text-rose-500">*</span>
                      </label>
                      <select
                        value={session.staff_id}
                        onChange={(e) => handleSessionChange(index, 'staff_id', e.target.value)}
                        required
                        className="w-full px-3 py-2 bg-slate-50/80 hover:bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-900 font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all cursor-pointer"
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
              </div>
            ))}
          </div>

          {/* Add Another Service Link */}
          <div className="pt-1 flex justify-center">
            <button
              type="button"
              onClick={handleAddService}
              className="inline-flex items-center justify-center gap-2 px-5 py-2 rounded-xl border border-indigo-200 bg-indigo-50/60 hover:bg-indigo-100 text-indigo-700 text-xs sm:text-sm font-semibold transition-all cursor-pointer w-full sm:w-auto"
            >
              <Plus className="w-4 h-4" />
              <span>Add Another Service</span>
            </button>
          </div>
        </div>

        {/* Sticky Bottom Action Bar (Fully Responsive on Mobile) */}
        <div className="sticky bottom-3 z-20 bg-white/98 rounded-2xl p-3 sm:p-4 border border-slate-200/90 shadow-xl shadow-slate-900/10 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 transform-gpu">
          <div className="flex items-center justify-between sm:justify-start gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl bg-gradient-to-br from-emerald-400 via-teal-500 to-emerald-600 shadow-md shadow-emerald-500/25 ring-2 ring-emerald-50 flex items-center justify-center text-white shrink-0">
                <Coins className="w-4 h-4 sm:w-5 sm:h-5 drop-shadow" />
              </div>
              <div>
                <div className="text-[11px] sm:text-xs text-slate-500 font-medium">
                  Total Billing (Incl. {gstPercentage}% GST)
                </div>
                <div className="text-base sm:text-xl font-bold text-slate-900 font-mono">
                  ₹{totalAppointmentFees.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  <span className="text-[11px] sm:text-xs font-normal text-slate-500 ml-1.5">
                    ({sessions.length} {sessions.length === 1 ? 'service' : 'services'})
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 font-mono">
                  Base: ₹{subtotalAppointmentFees.toLocaleString('en-IN', { minimumFractionDigits: 2 })} + GST ({gstPercentage}%): ₹{gstAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 sm:flex items-center gap-2 sm:gap-3 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => navigate('/admin/appointments')}
              className="col-span-1 px-3 sm:px-5 py-2.5 text-xs sm:text-sm font-semibold text-slate-600 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 rounded-xl sm:rounded-2xl border border-slate-200/80 transition-all cursor-pointer text-center"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="col-span-2 inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-7 py-2.5 sm:py-3 text-xs sm:text-sm font-bold text-white bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 hover:from-blue-700 hover:to-purple-700 rounded-xl sm:rounded-2xl shadow-md sm:shadow-lg shadow-indigo-500/25 transition-all disabled:opacity-50 cursor-pointer text-center"
            >
              {saving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  <span className="truncate">Booking...</span>
                </>
              ) : (
                <>
                  <Save className="w-4 h-4 shrink-0" />
                  <span className="truncate">Book Package</span>
                </>
              )}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
