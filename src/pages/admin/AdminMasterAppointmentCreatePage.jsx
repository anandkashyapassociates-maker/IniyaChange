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
  ChevronDown,
  Package,
} from 'lucide-react';
import adminMasterAppointmentService from '../../services/adminMasterAppointmentService';
import openBookingService from '../../services/openBookingService';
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
  const openBookingIdParam = location.state?.openBooking?.id || searchParams.get('open_booking_id') || '';
  const [convertingOpenBooking, setConvertingOpenBooking] = useState(location.state?.openBooking || null);

  const todayStr = new Date().toISOString().split('T')[0];

  // Options loaded from backend
  const [optionsLoading, setOptionsLoading] = useState(true);
  const [customers, setCustomers] = useState([]);
  const [staffList, setStaffList] = useState([]);
  const [servicesTree, setServicesTree] = useState([]);
  const [fillerProducts, setFillerProducts] = useState([]);
  const [gstPercentage, setGstPercentage] = useState(0);

  // Editable Total Package Billing state (decoupled from items once edited)
  const [billingBeforeGst, setBillingBeforeGst] = useState('0.00');
  const [billingAfterGst, setBillingAfterGst] = useState('0.00');
  const [isBillingManuallyEdited, setIsBillingManuallyEdited] = useState(false);

  // Accordion section states
  const [servicesAccordionOpen, setServicesAccordionOpen] = useState(true);
  const [fillersAccordionOpen, setFillersAccordionOpen] = useState(false);

  // Master form state
  const [customerId, setCustomerId] = useState('');
  const appointmentDate = preDate && preDate >= todayStr ? preDate : todayStr;
  const [packageName, setPackageName] = useState('');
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

  const createEmptyServiceDraft = (defaultStaffId = '') => ({
    category_id: '',
    sub_category_id: '',
    service_id: '',
    slots: '',
    quantity: '1',
    service_price: '0',
    discount: '0',
    gst_rate: null,
    duration_minutes: null,
    treatment_details: '',
    staff_id: defaultStaffId,
  });

  // Single active form card state + added services list (rendered in unified card below)
  const [draftService, setDraftService] = useState(() =>
    createEmptyServiceDraft(preStaffId || '')
  );
  const [addedServices, setAddedServices] = useState([]);

  // Consumables Fillers state (single active card + added rows in unified card below)
  const createEmptyFillerDraft = () => ({
    product_id: '',
    quantity: '1',
    unit_price: '0',
    discount: '0',
    gst_percentage: null,
  });
  const [draftFiller, setDraftFiller] = useState(createEmptyFillerDraft);
  const [addedFillers, setAddedFillers] = useState([]);

  const calcServiceLine = (svc) => {
    const qty = Math.max(1, parseInt(svc?.quantity, 10) || 1);
    const unitPrice = Math.max(0, Number(svc?.service_price || 0));
    const gross = Number((unitPrice * qty).toFixed(2));
    const rawDiscount = Number(svc?.discount || 0);
    const discount = Number.isNaN(rawDiscount) ? 0 : Math.max(0, rawDiscount);
    const net = Number(Math.max(0, gross - discount).toFixed(2));
    const gstRate = svc?.gst_rate !== null && svc?.gst_rate !== undefined && svc?.gst_rate !== ''
      ? Math.max(0, Number(svc.gst_rate))
      : Number(gstPercentage || 0);
    const itemGst = Number(((net * gstRate) / 100).toFixed(2));
    const finalWithGst = Number((net + itemGst).toFixed(2));
    const baseSlots = svc?.slots !== '' && svc?.slots !== null && svc?.slots !== undefined
      ? Math.max(1, Number(svc.slots))
      : 0;
    const totalSlots = baseSlots > 0 ? baseSlots * qty : 0;
    return { qty, unitPrice, gross, discount, net, gstRate, itemGst, finalWithGst, baseSlots, totalSlots };
  };

  const calcFillerLine = (filler) => {
    const qty = Math.max(1, parseInt(filler?.quantity, 10) || 1);
    const unitPrice = Math.max(0, Number(filler?.unit_price || 0));
    const gross = Number((unitPrice * qty).toFixed(2));
    const rawDiscount = Number(filler?.discount || 0);
    const discount = Number.isNaN(rawDiscount) ? 0 : Math.max(0, rawDiscount);
    const net = Number(Math.max(0, gross - discount).toFixed(2));
    const gstRate = filler?.gst_percentage !== null && filler?.gst_percentage !== undefined && filler?.gst_percentage !== ''
      ? Math.max(0, Number(filler.gst_percentage))
      : Number(gstPercentage || 0);
    const itemGst = Number(((net * gstRate) / 100).toFixed(2));
    const finalWithGst = Number((net + itemGst).toFixed(2));
    return { qty, unitPrice, gross, discount, net, gstRate, itemGst, finalWithGst };
  };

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
          const fillers = res.data.consumable_fillers || [];

          setCustomers(custs);
          setStaffList(stfs);
          setServicesTree(tree);
          setFillerProducts(fillers);
          if (res.data.service_gst_percentage !== undefined && res.data.service_gst_percentage !== null) {
            const g = Number(res.data.service_gst_percentage);
            if (!Number.isNaN(g)) setGstPercentage(g);
          }

          // Auto pre-fill staff_id for draft service if not already chosen
          if (stfs.length > 0) {
            setDraftService((prev) => ({
              ...prev,
              staff_id: prev.staff_id || String(stfs[0].id),
            }));
          }

          // If pre-selected service was passed from Services Management Page, prefill draft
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
              setDraftService((prev) => ({
                ...prev,
                category_id: String(foundSvc.category_id),
                sub_category_id: String(foundSvc.sub_category_id),
                service_id: String(foundSvc.id),
                slots: String(foundSvc.slots !== undefined && foundSvc.slots !== null ? foundSvc.slots : 1),
                service_price: String(foundSvc.price !== undefined ? foundSvc.price : '0'),
                gst_rate: foundSvc.gst_rate !== undefined && foundSvc.gst_rate !== null ? Number(foundSvc.gst_rate) : null,
                duration_minutes: foundSvc.duration_minutes ?? null,
              }));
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

  // If converting an Open Booking, load and prefill Patient & Package Name
  useEffect(() => {
    if (isStaff || !openBookingIdParam) return;
    let active = true;
    openBookingService
      .get(openBookingIdParam)
      .then((res) => {
        if (!active) return;
        const ob = res?.data;
        if (ob) {
          setConvertingOpenBooking(ob);
          if (ob.customer_id) setCustomerId(String(ob.customer_id));
          if (ob.package_name) setPackageName(ob.package_name);
        }
      })
      .catch((err) => {
        if (!active) return;
        toast.error(err.response?.data?.message || 'Failed to load Open Booking for conversion.');
      });
    return () => {
      active = false;
    };
  }, [isStaff, openBookingIdParam, toast]);

  const resolveServiceLabels = (svcDraft) => {
    const cat = servicesTree.find((c) => String(c.id) === String(svcDraft.category_id));
    const sub = cat?.children?.find((sc) => String(sc.id) === String(svcDraft.sub_category_id));
    const svc = sub?.services?.find((sv) => String(sv.id) === String(svcDraft.service_id));
    const stf = staffList.find((st) => String(st.id) === String(svcDraft.staff_id));
    return {
      category_name: cat?.name || '',
      sub_category_name: sub?.name || '',
      service_name: svc?.name || 'Clinical Service',
      staff_name: stf?.name || 'Assigned Staff',
      staff_department: stf?.department || '',
    };
  };

  const validateServiceItem = (svcDraft, labelPrefix = 'Service') => {
    if (!svcDraft.category_id || !svcDraft.sub_category_id || !svcDraft.service_id) {
      return `${labelPrefix}: Please select Category, Sub-Category, and Service.`;
    }
    const qty = parseInt(svcDraft.quantity, 10);
    if (!qty || qty < 1) {
      return `${labelPrefix}: Quantity must be at least 1.`;
    }
    if (
      svcDraft.service_price === '' ||
      svcDraft.service_price === null ||
      svcDraft.service_price === undefined ||
      isNaN(svcDraft.service_price) ||
      Number(svcDraft.service_price) < 0
    ) {
      return `${labelPrefix}: Please enter a valid Unit Price.`;
    }
    const discountVal = svcDraft.discount === '' || svcDraft.discount === undefined ? 0 : Number(svcDraft.discount);
    if (isNaN(discountVal) || discountVal < 0) {
      return `${labelPrefix}: Discount cannot be negative.`;
    }
    const gross = Number((Number(svcDraft.service_price) * qty).toFixed(2));
    if (discountVal > gross) {
      return `${labelPrefix}: Discount (₹${discountVal.toFixed(2)}) cannot exceed Price (₹${gross.toFixed(2)}).`;
    }
    if (!svcDraft.staff_id) {
      return `${labelPrefix}: Please assign a doctor or staff member.`;
    }
    return null;
  };

  // Add active draft service into table and reset draft card
  const handleAddService = () => {
    setError('');
    const validationErr = validateServiceItem(draftService, 'Current Service');
    if (validationErr) {
      setError(validationErr);
      toast.warning(validationErr);
      return;
    }

    const labels = resolveServiceLabels(draftService);
    const calc = calcServiceLine(draftService);
    setAddedServices((prev) => [
      ...prev,
      {
        ...draftService,
        quantity: calc.qty,
        unit_price: calc.unitPrice,
        discount: calc.discount,
        gross_price: calc.gross,
        total_slots: calc.totalSlots || 1,
        final_price: calc.net,
        ...labels,
      },
    ]);

    setDraftService(
      createEmptyServiceDraft(staffList[0]?.id ? String(staffList[0].id) : '')
    );
  };

  const handleDiscardDraft = () => {
    setDraftService(
      createEmptyServiceDraft(staffList[0]?.id ? String(staffList[0].id) : '')
    );
    setError('');
  };

  const handleRemoveService = (index) => {
    setAddedServices((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleServiceCategoryChange = (catId) => {
    setDraftService((prev) => ({
      ...prev,
      category_id: catId,
      sub_category_id: '',
      service_id: '',
      slots: '',
      quantity: '1',
      service_price: '0',
      discount: '0',
    }));
  };

  const handleServiceSubCategoryChange = (subId) => {
    setDraftService((prev) => ({
      ...prev,
      sub_category_id: subId,
      service_id: '',
      slots: '',
      quantity: '1',
      service_price: '0',
      discount: '0',
    }));
  };

  const handleServiceSelectChange = (serviceId) => {
    setDraftService((prev) => {
      let servicePrice = '0';
      let serviceSlots = '';
      let serviceGstRate = null;
      let serviceDuration = null;
      if (serviceId) {
        const cat = servicesTree.find((c) => String(c.id) === String(prev.category_id));
        const sub = cat?.children?.find((sc) => String(sc.id) === String(prev.sub_category_id));
        const svc = sub?.services?.find((sv) => String(sv.id) === String(serviceId));
        if (svc) {
          servicePrice = String(svc.price !== undefined && svc.price !== null ? svc.price : '0');
          serviceSlots = String(svc.slots !== undefined && svc.slots !== null ? svc.slots : 1);
          serviceGstRate = svc.gst_rate !== undefined && svc.gst_rate !== null ? Number(svc.gst_rate) : null;
          serviceDuration = svc.duration_minutes ?? null;
        }
      }
      return {
        ...prev,
        service_id: serviceId,
        slots: serviceSlots,
        quantity: '1',
        service_price: servicePrice,
        discount: '0',
        gst_rate: serviceGstRate,
        duration_minutes: serviceDuration,
      };
    });
  };

  const handleDraftFieldChange = (field, value) => {
    setDraftService((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  // Consumable Fillers handlers
  const selectedDraftFillerProduct = useMemo(
    () => fillerProducts.find((p) => String(p.id) === String(draftFiller.product_id)) || null,
    [fillerProducts, draftFiller.product_id]
  );

  const getRemainingStockForFiller = (productId) => {
    const prod = fillerProducts.find((p) => String(p.id) === String(productId));
    if (!prod) return 0;
    const totalAvail = Number(prod.quantity ?? 0);
    const alreadyAddedQty = addedFillers
      .filter((f) => String(f.product_id) === String(productId))
      .reduce((sum, f) => sum + Number(f.quantity || 0), 0);
    return Math.max(0, totalAvail - alreadyAddedQty);
  };

  const handleFillerSelectChange = (productId) => {
    const prod = fillerProducts.find((p) => String(p.id) === String(productId));
    if (!prod) {
      setDraftFiller(createEmptyFillerDraft());
      return;
    }
    const defaultPrice = Number(prod.selling_price || prod.mrp || prod.buy_price || 0);
    const prodGst = prod.gst_percentage !== null && prod.gst_percentage !== undefined
      ? Number(prod.gst_percentage)
      : null;
    setDraftFiller((prev) => ({
      ...prev,
      product_id: String(prod.id),
      quantity: '1',
      unit_price: String(defaultPrice),
      discount: '0',
      gst_percentage: prodGst,
    }));
  };

  const handleAddFiller = () => {
    setError('');
    if (!draftFiller.product_id) {
      const msg = 'Please select a Consumable Filler product.';
      setError(msg);
      toast.warning(msg);
      return;
    }
    const prod = fillerProducts.find((p) => String(p.id) === String(draftFiller.product_id));
    if (!prod) return;

    const qty = parseInt(draftFiller.quantity, 10);
    if (!qty || qty < 1) {
      toast.warning('Quantity must be at least 1.');
      return;
    }

    const remainingStock = getRemainingStockForFiller(prod.id);
    if (qty > remainingStock) {
      const msg = `Only ${remainingStock} ${prod.business_unit || 'Unit'} available in stock for "${prod.product_name}".`;
      setError(msg);
      toast.warning(msg);
      return;
    }

    const unitPrice = draftFiller.unit_price === '' ? 0 : Number(draftFiller.unit_price);
    if (isNaN(unitPrice) || unitPrice < 0) {
      toast.warning('Please enter a valid Unit Price (₹).');
      return;
    }

    const discountVal = draftFiller.discount === '' || draftFiller.discount === undefined ? 0 : Number(draftFiller.discount);
    if (isNaN(discountVal) || discountVal < 0) {
      toast.warning('Discount cannot be negative.');
      return;
    }
    const gross = Number((unitPrice * qty).toFixed(2));
    if (discountVal > gross) {
      toast.warning(`Discount (₹${discountVal.toFixed(2)}) cannot exceed Price (₹${gross.toFixed(2)}).`);
      return;
    }

    setAddedFillers((prev) => [
      ...prev,
      {
        product_id: String(prod.id),
        product_name: prod.product_name,
        business_unit: prod.business_unit || 'Piece',
        category_name: prod.category?.name || '',
        brand_name: prod.brand?.name || '',
        quantity: qty,
        unit_price: unitPrice,
        discount: discountVal,
        gst_percentage: draftFiller.gst_percentage,
        final_price: Number((gross - discountVal).toFixed(2)),
      },
    ]);
    setDraftFiller(createEmptyFillerDraft());
  };

  const handleDiscardFillerDraft = () => {
    setDraftFiller(createEmptyFillerDraft());
    setError('');
  };

  const handleRemoveFiller = (index) => {
    setAddedFillers((prev) => prev.filter((_, idx) => idx !== index));
  };

  // Aggregated live financial calculations (Service Price is Before GST; Fillers have no extra service GST)
  const draftServiceCalc = useMemo(
    () => calcServiceLine(draftService),
    [draftService]
  );

  const draftFillerCalc = useMemo(
    () => calcFillerLine(draftFiller),
    [draftFiller]
  );

  const addedServicesTotal = useMemo(() => {
    return Number(
      addedServices.reduce((sum, s) => sum + calcServiceLine(s).net, 0).toFixed(2)
    );
  }, [addedServices]);

  const totalSlotsCount = useMemo(() => {
    return addedServices.reduce((sum, s) => sum + Math.max(1, calcServiceLine(s).totalSlots || 1), 0);
  }, [addedServices]);

  const addedFillersTotal = useMemo(() => {
    return Number(
      addedFillers.reduce((sum, f) => sum + calcFillerLine(f).net, 0).toFixed(2)
    );
  }, [addedFillers]);

  const addedFillersQtyTotal = useMemo(() => {
    return addedFillers.reduce((sum, f) => sum + Number(f.quantity || 0), 0);
  }, [addedFillers]);

  const hasDraftSelection = Boolean(draftService.category_id || draftService.service_id);
  const hasFillerDraftSelection = Boolean(draftFiller.product_id);

  const draftFillerLineTotal = useMemo(() => {
    if (!draftFiller.product_id) return 0;
    return draftFillerCalc.net;
  }, [draftFiller.product_id, draftFillerCalc.net]);

  const serviceSubtotalFees = useMemo(() => {
    const draftSvcFee = draftService.service_id ? draftServiceCalc.net : 0;
    return Number((addedServicesTotal + draftSvcFee).toFixed(2));
  }, [addedServicesTotal, draftService.service_id, draftServiceCalc.net]);

  const fillersSubtotalFees = useMemo(() => {
    return Number((addedFillersTotal + draftFillerLineTotal).toFixed(2));
  }, [addedFillersTotal, draftFillerLineTotal]);

  const servicesGstAmount = useMemo(() => {
    const addedGst = addedServices.reduce((sum, s) => sum + calcServiceLine(s).itemGst, 0);
    const draftGst = draftService.service_id ? calcServiceLine(draftService).itemGst : 0;
    return Number((addedGst + draftGst).toFixed(2));
  }, [addedServices, draftService, gstPercentage]);

  const fillersGstAmount = useMemo(() => {
    const addedGst = addedFillers.reduce((sum, f) => sum + calcFillerLine(f).itemGst, 0);
    const draftGst = draftFiller.product_id ? calcFillerLine(draftFiller).itemGst : 0;
    return Number((addedGst + draftGst).toFixed(2));
  }, [addedFillers, draftFiller, gstPercentage]);

  const gstAmount = useMemo(() => {
    return Number((servicesGstAmount + fillersGstAmount).toFixed(2));
  }, [servicesGstAmount, fillersGstAmount]);

  const totalAppointmentFees = useMemo(() => {
    return Number((serviceSubtotalFees + gstAmount + fillersSubtotalFees).toFixed(2));
  }, [serviceSubtotalFees, gstAmount, fillersSubtotalFees]);

  const itemsBeforeGstTotal = useMemo(() => {
    return Number((serviceSubtotalFees + fillersSubtotalFees).toFixed(2));
  }, [serviceSubtotalFees, fillersSubtotalFees]);

  const effectivePackageGstRate = useMemo(() => {
    if (itemsBeforeGstTotal > 0) {
      return Number(((gstAmount / itemsBeforeGstTotal) * 100).toFixed(2));
    }
    return Number(gstPercentage || 0);
  }, [gstAmount, itemsBeforeGstTotal, gstPercentage]);

  // Keep editable billing synced with items until manually overridden
  useEffect(() => {
    if (!isBillingManuallyEdited) {
      setBillingBeforeGst(itemsBeforeGstTotal.toFixed(2));
      setBillingAfterGst(totalAppointmentFees.toFixed(2));
    }
  }, [itemsBeforeGstTotal, totalAppointmentFees, isBillingManuallyEdited]);

  const handleBillingBeforeGstChange = (rawVal) => {
    setIsBillingManuallyEdited(true);
    setBillingBeforeGst(rawVal);
    if (rawVal === '' || rawVal === null) {
      setBillingAfterGst('');
      return;
    }
    const beforeNum = Number(rawVal);
    if (!Number.isNaN(beforeNum) && beforeNum >= 0) {
      const gstRate = Number(effectivePackageGstRate || 0);
      const afterNum = Number((beforeNum * (1 + gstRate / 100)).toFixed(2));
      setBillingAfterGst(afterNum.toFixed(2));
    }
  };

  const handleBillingAfterGstChange = (rawVal) => {
    setIsBillingManuallyEdited(true);
    setBillingAfterGst(rawVal);
    if (rawVal === '' || rawVal === null) {
      setBillingBeforeGst('');
      return;
    }
    const afterNum = Number(rawVal);
    if (!Number.isNaN(afterNum) && afterNum >= 0) {
      const gstRate = Number(effectivePackageGstRate || 0);
      const beforeNum = gstRate > 0
        ? Number((afterNum / (1 + gstRate / 100)).toFixed(2))
        : Number(afterNum.toFixed(2));
      setBillingBeforeGst(beforeNum.toFixed(2));
    }
  };

  const handleResetBillingToItems = () => {
    setIsBillingManuallyEdited(false);
    setBillingBeforeGst(itemsBeforeGstTotal.toFixed(2));
    setBillingAfterGst(totalAppointmentFees.toFixed(2));
  };

  const editableGstAmount = useMemo(() => {
    const before = Number(billingBeforeGst || 0);
    const after = Number(billingAfterGst || 0);
    if (Number.isNaN(before) || Number.isNaN(after)) return 0;
    return Number(Math.max(0, after - before).toFixed(2));
  }, [billingBeforeGst, billingAfterGst]);

  const effectiveServicesCount = addedServices.length + (draftService.service_id ? 1 : 0);
  const effectiveFillersCount = addedFillers.length + (draftFiller.product_id ? 1 : 0);

  // Form submission
  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!packageName || !packageName.trim()) {
      const msg = 'Please enter a Package Name.';
      setError(msg);
      toast.warning(msg);
      return;
    }

    if (!customerId) {
      setError('Please select a patient.');
      return;
    }

    const servicesToSubmit = [...addedServices];

    // If user filled the draft card without clicking "+ Add Service" first, include it if valid
    if (servicesToSubmit.length === 0 || hasDraftSelection) {
      const draftErr = validateServiceItem(
        draftService,
        servicesToSubmit.length === 0 ? 'Service #1' : 'Pending Service Card'
      );
      if (draftErr) {
        setError(draftErr);
        setServicesAccordionOpen(true);
        return;
      }
      servicesToSubmit.push(draftService);
    }

    if (servicesToSubmit.length === 0) {
      setError('Please add at least one service.');
      setServicesAccordionOpen(true);
      return;
    }

    for (let i = 0; i < servicesToSubmit.length; i++) {
      const errMsg = validateServiceItem(servicesToSubmit[i], `Service #${i + 1}`);
      if (errMsg) {
        setError(errMsg);
        setServicesAccordionOpen(true);
        return;
      }
    }

    const fillersToSubmit = [...addedFillers];
    if (hasFillerDraftSelection) {
      const prod = fillerProducts.find((p) => String(p.id) === String(draftFiller.product_id));
      const qty = parseInt(draftFiller.quantity, 10);
      const unitPrice = draftFiller.unit_price === '' ? 0 : Number(draftFiller.unit_price);
      const discountVal = draftFiller.discount === '' || draftFiller.discount === undefined ? 0 : Number(draftFiller.discount);
      const gross = Number((unitPrice * (qty || 0)).toFixed(2));
      if (!prod || !qty || qty < 1 || isNaN(unitPrice) || unitPrice < 0 || isNaN(discountVal) || discountVal < 0 || discountVal > gross) {
        setError('Please check the pending Consumable Filler product fields and discount.');
        setFillersAccordionOpen(true);
        return;
      }
      const rem = getRemainingStockForFiller(prod.id);
      if (qty > rem) {
        setError(`Only ${rem} ${prod.business_unit || 'Unit'} available for "${prod.product_name}".`);
        setFillersAccordionOpen(true);
        return;
      }
      fillersToSubmit.push({
        product_id: String(prod.id),
        quantity: qty,
        unit_price: unitPrice,
        discount: discountVal,
      });
    }

    setSaving(true);

    try {
      const processedPackageServices = servicesToSubmit.map((s) => {
        const calc = calcServiceLine(s);
        return {
          service_id: Number(s.service_id),
          quantity: Math.max(1, calc.qty || 1),
          slots: Math.max(1, calc.qty || 1),
          unit_price: calc.unitPrice,
          discount: calc.discount,
          gst_rate: calc.gstRate,
          gst_amount: calc.itemGst,
          service_fee: calc.net,
          staff_id: Number(s.staff_id),
          treatment_details: (s.treatment_details || '').trim(),
        };
      });

      const processedFillers = fillersToSubmit.map((f) => ({
        product_id: Number(f.product_id),
        quantity: Math.max(1, Number(f.quantity || 1)),
        unit_price: Number(f.unit_price || 0),
        discount: Math.max(0, Number(f.discount || 0)),
      }));

      const finalSubtotalAmount = Number((Number(billingBeforeGst || 0)).toFixed(2));
      const finalTotalFee = Number((Number(billingAfterGst || 0)).toFixed(2));
      const finalGstAmount = Number(Math.max(0, finalTotalFee - finalSubtotalAmount).toFixed(2));

      if (Number.isNaN(finalSubtotalAmount) || finalSubtotalAmount < 0 || Number.isNaN(finalTotalFee) || finalTotalFee < 0) {
        setError('Please enter valid Before GST and After GST billing amounts.');
        setSaving(false);
        return;
      }

      if (convertingOpenBooking && finalTotalFee + 0.01 < Number(convertingOpenBooking.paid_amount || 0)) {
        const advErr = `Package total (₹${finalTotalFee.toLocaleString('en-IN', { minimumFractionDigits: 2 })}) cannot be less than Open Booking advance paid (₹${Number(convertingOpenBooking.paid_amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}).`;
        setError(advErr);
        toast.warning(advErr);
        setSaving(false);
        return;
      }

      const formData = new FormData();
      if (convertingOpenBooking?.id) {
        formData.append('open_booking_id', String(convertingOpenBooking.id));
      }
      formData.append('customer_id', String(Number(customerId)));
      formData.append('appointment_date', appointmentDate);
      formData.append('appointment_fees', String(finalTotalFee));
      formData.append('subtotal_amount', String(finalSubtotalAmount));
      formData.append('gst_amount', String(finalGstAmount));
      formData.append('is_custom_pricing', '1');
      formData.append('apply_gst', '1');
      formData.append('gst_percentage', String(effectivePackageGstRate));
      if (imageFile) {
        formData.append('image', imageFile);
      }
      if (packageName && packageName.trim()) {
        formData.append('notes', packageName.trim());
      }
      formData.append('package_services', JSON.stringify(processedPackageServices));
      if (processedFillers.length > 0) {
        formData.append('consumable_fillers', JSON.stringify(processedFillers));
      }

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
    <div className="w-full space-y-4 pb-8">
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

      {/* Converting Open Booking Banner */}
      {convertingOpenBooking && (
        <div className="p-4 bg-gradient-to-r from-indigo-50 via-blue-50 to-emerald-50 border border-indigo-200 rounded-2xl shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-indigo-600 text-white">
                Converting Open Booking
              </span>
              <span className="font-mono text-xs font-bold text-slate-900">
                {convertingOpenBooking.open_booking_number}
              </span>
              <span className="font-mono text-xs font-semibold text-indigo-700">
                ({convertingOpenBooking.receipt_number})
              </span>
            </div>
            <p className="text-xs text-slate-700">
              Advance Paid: <strong className="font-mono text-emerald-700">₹{Number(convertingOpenBooking.paid_amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong>
              {' '}will convert into a Package Tax Invoice, staff commission will transfer, and this Open Booking will be saved as Converted in Openbooking Details.
            </p>
          </div>
          <Link
            to="/admin/open-bookings"
            className="px-3 py-1.5 rounded-xl bg-white border border-indigo-200 text-xs font-bold text-indigo-700 hover:bg-indigo-50 shrink-0 text-center"
          >
            Back to Openbookings
          </Link>
        </div>
      )}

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
                  1. Package &amp; Patient Details
                </h2>
                <span className="text-[11px] text-slate-400 hidden sm:inline">
                  &bull; Enter package name, select patient &amp; optional image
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

          {/* Highlighted Mandatory Package Name + Patient + Optional Image */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start">
            {/* Mandatory Package Name Row */}
            <div className="lg:col-span-12 p-3 sm:p-3.5 rounded-2xl bg-gradient-to-r from-indigo-50/70 via-blue-50/40 to-slate-50/60 border border-indigo-200/80">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label
                  htmlFor="package_name_input"
                  className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-slate-800"
                >
                  <Package className="w-4 h-4 text-indigo-600" />
                  <span>Package Name</span>
                  <span className="text-rose-500 font-bold">*</span>
                </label>
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-indigo-100/80 text-indigo-700 border border-indigo-200/80">
                  Required
                </span>
              </div>
              <div className="relative">
                <Package className="w-4 h-4 text-indigo-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="package_name_input"
                  type="text"
                  required
                  value={packageName}
                  onChange={(e) => setPackageName(e.target.value)}
                  placeholder="Enter package name (e.g. Bridal Glow Package, Hair PRP 6-Slot Plan)..."
                  className="w-full pl-10 pr-4 py-2.5 bg-white border border-indigo-200/90 hover:border-indigo-300 rounded-xl text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500 transition-all shadow-2xs font-semibold"
                />
              </div>
            </div>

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
          </div>
        </div>

        {/* SECTION 2 ACCORDION: ADD SERVICES & CONSUMABLES FILLERS */}
        <div className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200/80 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.03)] overflow-hidden divide-y divide-slate-200/80">
          {/* ACCORDION PART 1: ADD SERVICES */}
          <div>
            <div
              role="button"
              tabIndex={0}
              onClick={() => setServicesAccordionOpen((prev) => !prev)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setServicesAccordionOpen((prev) => !prev);
                }
              }}
              className="w-full px-3.5 sm:px-5 py-3.5 flex items-center justify-between gap-2.5 bg-white hover:bg-slate-50/70 transition-colors cursor-pointer select-none"
            >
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
                  {addedServices.length > 0 && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                      {addedServices.length} Added &bull; ₹{addedServicesTotal.toLocaleString('en-IN')}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 shrink-0">
                <div className="w-7 h-7 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                  <ChevronDown
                    className={`w-4 h-4 transition-transform duration-200 ${
                      servicesAccordionOpen ? 'rotate-180' : ''
                    }`}
                  />
                </div>
              </div>
            </div>

            {servicesAccordionOpen && (
              <div className="p-3.5 sm:p-5 pt-2 sm:pt-3 space-y-3 sm:space-y-4 bg-slate-50/30 border-t border-slate-100">

          {/* Single Active Service Form Card */}
          <div className="p-3.5 sm:p-4 lg:p-5 rounded-2xl border border-slate-200/90 bg-white hover:border-indigo-300 shadow-xs transition-all duration-200 space-y-3">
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
                    value={draftService.category_id || ''}
                    onChange={(e) => handleServiceCategoryChange(e.target.value)}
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
                    value={draftService.sub_category_id || ''}
                    onChange={(e) => handleServiceSubCategoryChange(e.target.value)}
                    disabled={!draftService.category_id}
                    className="w-full px-3 py-2 bg-slate-50/80 hover:bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-800 font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 disabled:opacity-50 disabled:bg-slate-100 transition-all cursor-pointer"
                  >
                    <option value="">-- Select Sub-Category --</option>
                    {servicesTree
                      .find((c) => String(c.id) === String(draftService.category_id))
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
                    value={draftService.service_id || ''}
                    onChange={(e) => handleServiceSelectChange(e.target.value)}
                    disabled={!draftService.sub_category_id}
                    className="w-full px-3 py-2 bg-slate-50/80 hover:bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm font-semibold text-emerald-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 disabled:opacity-50 disabled:bg-slate-100 transition-all cursor-pointer"
                  >
                    <option value="">-- Select Service --</option>
                    {servicesTree
                      .find((c) => String(c.id) === String(draftService.category_id))
                      ?.children?.find((sub) => String(sub.id) === String(draftService.sub_category_id))
                      ?.services?.map((svc) => (
                        <option key={svc.id} value={svc.id}>
                          {svc.name}
                        </option>
                      ))}
                  </select>
                </div>

                {/* 4. Unit Price (Before GST) */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Unit Price (Before GST) (₹) <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-500 font-bold text-xs sm:text-sm pointer-events-none select-none">
                      ₹
                    </span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={draftService.service_price !== undefined ? draftService.service_price : ''}
                      onChange={(e) => handleDraftFieldChange('service_price', e.target.value)}
                      placeholder="0.00"
                      className="w-full pl-7 pr-3 py-2 bg-slate-50/80 hover:bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm font-bold text-slate-900 font-mono focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Quantity, Total Price, Discount, Final Price & Doctor Assignment Grid */}
            <div>
              <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                Quantity, Total Price, Discount, Final Price &amp; Doctor
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-12 gap-3">
                {/* Quantity */}
                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Quantity <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={draftService.quantity ?? '1'}
                    onChange={(e) => handleDraftFieldChange('quantity', e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50/80 hover:bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm font-bold text-slate-900 font-mono text-center focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all"
                  />
                </div>

                {/* Total Price (Before Discount) */}
                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Total Price (₹)
                  </label>
                  <div className="w-full px-3 py-2 bg-slate-100/80 border border-slate-200 rounded-xl text-xs sm:text-sm font-bold text-slate-800 font-mono select-none">
                    ₹{draftServiceCalc.gross.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </div>
                </div>

                {/* Discount (₹) */}
                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Discount (₹)
                  </label>
                  <div className="relative">
                    <span className="absolute inset-y-0 left-0 pl-2.5 flex items-center text-slate-500 font-bold text-xs pointer-events-none select-none">
                      ₹
                    </span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={draftService.discount ?? '0'}
                      onChange={(e) => handleDraftFieldChange('discount', e.target.value)}
                      placeholder="0.00"
                      className="w-full pl-6 pr-2.5 py-2 bg-slate-50/80 hover:bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm font-bold text-slate-900 font-mono focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all"
                    />
                  </div>
                </div>

                {/* Final Price (After Discount, Before GST) */}
                <div className="md:col-span-3">
                  <label className="block text-xs font-semibold text-emerald-700 mb-1">
                    Final Price (₹)
                  </label>
                  <div className="w-full px-3 py-2 bg-emerald-50/70 border border-emerald-200 rounded-xl text-xs sm:text-sm font-extrabold text-emerald-800 font-mono select-none">
                    ₹{draftServiceCalc.net.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </div>
                </div>

                {/* Assign to Doctor / Staff */}
                <div className="md:col-span-3">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Assign to Doctor / Staff <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={draftService.staff_id}
                    onChange={(e) => handleDraftFieldChange('staff_id', e.target.value)}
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

            <div className="pt-2.5 border-t border-slate-100 flex items-center justify-end gap-2">
              <div className="flex items-center gap-2 ml-auto">
                {hasDraftSelection && (
                  <button
                    type="button"
                    onClick={handleDiscardDraft}
                    className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:text-rose-600 hover:bg-rose-50 border border-slate-200 rounded-xl transition-all cursor-pointer"
                  >
                    Discard
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleAddService}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 hover:from-blue-700 hover:to-purple-700 text-white text-xs font-semibold shadow-xs transition-all cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add to List</span>
                </button>
              </div>
            </div>
          </div>
              </div>
            )}
          </div>

          {/* ACCORDION PART 2: ADD CONSUMABLES FILLERS */}
          <div>
            <div
              role="button"
              tabIndex={0}
              onClick={() => setFillersAccordionOpen((prev) => !prev)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setFillersAccordionOpen((prev) => !prev);
                }
              }}
              className="w-full px-3.5 sm:px-5 py-3.5 flex items-center justify-between gap-2.5 bg-white hover:bg-slate-50/70 transition-colors cursor-pointer select-none"
            >
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-gradient-to-br from-emerald-500 via-teal-600 to-cyan-600 shadow-sm shadow-teal-500/25 ring-2 ring-teal-50 flex items-center justify-center text-white shrink-0">
                  <Package className="w-4 h-4 drop-shadow-sm" />
                </div>
                <div className="min-w-0 flex-1 flex flex-wrap items-center gap-2">
                  <h2 className="text-sm sm:text-base font-bold text-slate-900 font-display">
                    3. Add Consumables Fillers
                  </h2>
                  <span className="text-[11px] text-slate-400">
                    &bull; Optional fillers / consumables deducted from clinic stock
                  </span>
                  {addedFillers.length > 0 && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-teal-50 text-teal-700 border border-teal-200">
                      {addedFillers.length} Added &bull; ₹{addedFillersTotal.toLocaleString('en-IN')}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 shrink-0">
                <div className="w-7 h-7 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                  <ChevronDown
                    className={`w-4 h-4 transition-transform duration-200 ${
                      fillersAccordionOpen ? 'rotate-180' : ''
                    }`}
                  />
                </div>
              </div>
            </div>

            {fillersAccordionOpen && (
              <div className="p-3.5 sm:p-5 pt-2 sm:pt-3 space-y-3 sm:space-y-4 bg-slate-50/30 border-t border-slate-100">
                {/* Single Active Consumable Filler Card */}
                <div className="p-3.5 sm:p-4 lg:p-5 rounded-2xl border border-slate-200/90 bg-white hover:border-teal-300 shadow-xs transition-all duration-200 space-y-3">
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                    {/* Filler Product Dropdown */}
                    <div className="md:col-span-5">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Consumables Fillers Product
                      </label>
                      <select
                        value={draftFiller.product_id || ''}
                        onChange={(e) => handleFillerSelectChange(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-50/80 hover:bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-800 font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 transition-all cursor-pointer"
                      >
                        <option value="">-- Select Consumables Fillers --</option>
                        {fillerProducts.map((prod) => {
                          const remStock = getRemainingStockForFiller(prod.id);
                          const price = Number(prod.mrp || prod.selling_price || prod.buy_price || 0);
                          return (
                            <option key={prod.id} value={prod.id} disabled={remStock <= 0}>
                              {prod.product_name} {prod.brand?.name ? `(${prod.brand.name})` : ''} — ₹{price.toFixed(2)} | Stock: {remStock} {prod.business_unit || 'Unit'} {remStock <= 0 ? '[OUT OF STOCK]' : ''}
                            </option>
                          );
                        })}
                      </select>
                    </div>

                    {/* Quantity */}
                    <div className="md:col-span-2">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Quantity
                        {selectedDraftFillerProduct && (
                          <span className="ml-1 text-[10px] font-semibold text-teal-700">
                            (Avail: {getRemainingStockForFiller(selectedDraftFillerProduct.id)})
                          </span>
                        )}
                      </label>
                      <input
                        type="number"
                        min="1"
                        value={draftFiller.quantity}
                        onChange={(e) => {
                          const raw = e.target.value;
                          if (raw === '') {
                            setDraftFiller((prev) => ({ ...prev, quantity: '' }));
                            return;
                          }
                          const num = parseInt(raw, 10);
                          if (selectedDraftFillerProduct) {
                            const rem = getRemainingStockForFiller(selectedDraftFillerProduct.id);
                            if (!Number.isNaN(num) && num > rem) {
                              toast.warning(`Only ${rem} ${selectedDraftFillerProduct.business_unit || 'Unit'} available in stock for "${selectedDraftFillerProduct.product_name}".`);
                              setDraftFiller((prev) => ({ ...prev, quantity: String(Math.max(1, rem)) }));
                              return;
                            }
                          }
                          setDraftFiller((prev) => ({ ...prev, quantity: raw }));
                        }}
                        className="w-full px-3 py-2 bg-slate-50/80 hover:bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm font-bold text-slate-900 font-mono text-center focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 transition-all"
                      />
                    </div>

                    {/* Unit Price */}
                    <div className="md:col-span-2">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Unit Price (₹)
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={draftFiller.unit_price}
                        onChange={(e) => setDraftFiller((prev) => ({ ...prev, unit_price: e.target.value }))}
                        placeholder="0.00"
                        className="w-full px-3 py-2 bg-slate-50/80 hover:bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm font-bold text-slate-900 font-mono focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 transition-all"
                      />
                    </div>

                    {/* Discount (₹) */}
                    <div className="md:col-span-3">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Discount (₹)
                      </label>
                      <div className="relative">
                        <span className="absolute inset-y-0 left-0 pl-2.5 flex items-center text-slate-500 font-bold text-xs pointer-events-none select-none">
                          ₹
                        </span>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={draftFiller.discount ?? '0'}
                          onChange={(e) => setDraftFiller((prev) => ({ ...prev, discount: e.target.value }))}
                          placeholder="0.00"
                          className="w-full pl-6 pr-3 py-2 bg-slate-50/80 hover:bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm font-bold text-slate-900 font-mono focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 transition-all"
                        />
                      </div>
                    </div>
                  </div>

                  {fillerProducts.length === 0 && (
                    <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                      No active Consumables Fillers products found in clinic inventory.
                    </p>
                  )}

                  <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                      <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold">
                        Price: ₹{(draftFiller.product_id ? draftFillerCalc.gross : 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </span>
                      {draftFiller.product_id && draftFillerCalc.discount > 0 && (
                        <span className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 border border-amber-200 font-semibold">
                          Disc: -₹{draftFillerCalc.discount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </span>
                      )}
                      <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold">
                        Final: ₹{draftFillerLineTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 ml-auto">
                      {hasFillerDraftSelection && (
                        <button
                          type="button"
                          onClick={handleDiscardFillerDraft}
                          className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:text-rose-600 hover:bg-rose-50 border border-slate-200 rounded-xl transition-all cursor-pointer"
                        >
                          Discard
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleAddFiller}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-600 via-teal-600 to-cyan-600 hover:from-emerald-700 hover:to-teal-700 text-white text-xs font-semibold shadow-xs transition-all cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add to List</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Unified Added Items Summary + Package Billing Card */}
        <div className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200/90 shadow-lg shadow-slate-900/5 overflow-hidden">
          {(addedServices.length > 0 || addedFillers.length > 0) && (
            <div className="border-b border-slate-200/80">
              <div className="px-4 py-3 bg-slate-50/80 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs sm:text-sm font-bold text-slate-800 font-display">
                    Added Package Items
                  </span>
                  {addedServices.length > 0 && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                      {addedServices.length} {addedServices.length === 1 ? 'Service' : 'Services'} ({totalSlotsCount} Slots)
                    </span>
                  )}
                  {addedFillers.length > 0 && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-teal-50 text-teal-700 border border-teal-200">
                      {addedFillers.length} {addedFillers.length === 1 ? 'Filler' : 'Fillers'} ({addedFillersQtyTotal} Qty)
                    </span>
                  )}
                </div>
                <span className="text-[11px] text-slate-500 font-mono">
                  Items Subtotal: ₹{(addedServicesTotal + addedFillersTotal).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs min-w-[920px]">
                  <thead>
                    <tr className="bg-slate-50/60 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      <th className="py-2.5 px-3 w-10 text-center">#</th>
                      <th className="py-2.5 px-3 w-24">Type</th>
                      <th className="py-2.5 px-3">Item &amp; Details</th>
                      <th className="py-2.5 px-3 text-center">Qty</th>
                      <th className="py-2.5 px-3 text-right">Unit Price</th>
                      <th className="py-2.5 px-3 text-right">Discount</th>
                      <th className="py-2.5 px-3 text-right">After Discount</th>
                      <th className="py-2.5 px-3 text-right">GST</th>
                      <th className="py-2.5 px-3 text-right">Final Price</th>
                      <th className="py-2.5 px-3 w-14 text-center">Remove</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {addedServices.map((item, idx) => {
                      const calc = calcServiceLine(item);
                      const gstRate = calc.gstRate;
                      const itemGst = calc.itemGst;
                      const itemFinal = calc.finalWithGst;
                      return (
                        <tr key={`svc-${idx}`} className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-2.5 px-3 text-center font-mono font-bold text-slate-500">
                            {idx + 1}
                          </td>
                          <td className="py-2.5 px-3">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                              Service
                            </span>
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-bold text-slate-900">{item.service_name}</div>
                            <div className="text-[11px] text-slate-500">
                              {[item.category_name, item.sub_category_name].filter(Boolean).join(', ')}
                              {item.treatment_details ? ` • ${item.treatment_details}` : ''}
                            </div>
                            {item.staff_name && (
                              <div className="text-[10px] text-indigo-600 font-medium mt-0.5">
                                Doctor: {item.staff_name}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-center font-mono font-bold text-slate-800 whitespace-nowrap">
                            {calc.qty}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-slate-700 whitespace-nowrap">
                            ₹{calc.unitPrice.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-amber-700 whitespace-nowrap">
                            {calc.discount > 0
                              ? `-₹${calc.discount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`
                              : <span className="text-slate-400">—</span>}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-semibold text-slate-800 whitespace-nowrap">
                            ₹{calc.net.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-indigo-700 whitespace-nowrap">
                            {itemGst > 0 ? (
                              <div>
                                <div>₹{itemGst.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</div>
                                <div className="text-[9px] text-slate-400">({gstRate}%)</div>
                              </div>
                            ) : (
                              <span className="text-slate-400">₹0.00</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                            ₹{itemFinal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <button
                              type="button"
                              onClick={() => handleRemoveService(idx)}
                              className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-all cursor-pointer"
                              title="Remove service"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}

                    {addedFillers.map((item, idx) => {
                      const calc = calcFillerLine(item);
                      const gstRate = calc.gstRate;
                      const itemGst = calc.itemGst;
                      const itemFinal = calc.finalWithGst;
                      return (
                        <tr key={`filler-${idx}`} className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-2.5 px-3 text-center font-mono font-bold text-slate-500">
                            {addedServices.length + idx + 1}
                          </td>
                          <td className="py-2.5 px-3">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-teal-50 text-teal-700 border border-teal-200">
                              Consumable
                            </span>
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-bold text-slate-900">{item.product_name}</div>
                            <div className="text-[11px] text-slate-500">
                              {[item.category_name, item.brand_name].filter(Boolean).join(' • ')}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-center font-mono font-bold text-slate-800 whitespace-nowrap">
                            {calc.qty} {item.business_unit}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-slate-700 whitespace-nowrap">
                            ₹{calc.unitPrice.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-amber-700 whitespace-nowrap">
                            {calc.discount > 0
                              ? `-₹${calc.discount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`
                              : <span className="text-slate-400">—</span>}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-semibold text-slate-800 whitespace-nowrap">
                            ₹{calc.net.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-indigo-700 whitespace-nowrap">
                            {itemGst > 0 ? (
                              <div>
                                <div>₹{itemGst.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</div>
                                <div className="text-[9px] text-slate-400">({gstRate}%)</div>
                              </div>
                            ) : (
                              <span className="text-slate-400">₹0.00</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                            ₹{itemFinal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <button
                              type="button"
                              onClick={() => handleRemoveFiller(idx)}
                              className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-all cursor-pointer"
                              title="Remove filler"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Bottom Action Bar (Industry-Standard Aligned Editable Billing Card) */}
          <div className="p-4 sm:p-5 space-y-4">
            {/* Header Row */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-400 via-teal-500 to-emerald-600 shadow-sm shadow-emerald-500/25 flex items-center justify-center text-white shrink-0">
                  <Coins className="w-4 h-4" />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold text-slate-800 font-display">
                    Total Package Billing {Number(effectivePackageGstRate || 0) > 0 ? `(Incl. ${effectivePackageGstRate}% GST)` : ''}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                    Editable Final Price
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <span className="text-xs text-slate-500 font-medium">
                  {effectiveServicesCount} {effectiveServicesCount === 1 ? 'service' : 'services'}
                  {effectiveFillersCount > 0 ? ` • ${effectiveFillersCount} ${effectiveFillersCount === 1 ? 'filler' : 'fillers'}` : ''}
                </span>
                {isBillingManuallyEdited && (
                  <button
                    type="button"
                    onClick={handleResetBillingToItems}
                    className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 underline cursor-pointer"
                  >
                    Reset to Items Total (₹{totalAppointmentFees.toLocaleString('en-IN', { minimumFractionDigits: 2 })})
                  </button>
                )}
              </div>
            </div>

            {/* Aligned Inputs & Action Buttons Row */}
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 flex-1">
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                    Before GST (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={billingBeforeGst}
                    onChange={(e) => handleBillingBeforeGstChange(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white font-mono text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/25 focus:border-blue-500 transition-all"
                    placeholder="0.00"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                    GST ({effectivePackageGstRate}%)
                  </label>
                  <div className="w-full h-11 px-3.5 rounded-xl border border-slate-200 bg-slate-50 font-mono text-sm font-semibold text-indigo-700 flex items-center">
                    ₹{editableGstAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-emerald-700 mb-1.5">
                    After GST / Final Price (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={billingAfterGst}
                    onChange={(e) => handleBillingAfterGstChange(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl border-2 border-emerald-400 bg-emerald-50/40 font-mono text-sm font-extrabold text-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-600 transition-all"
                    placeholder="0.00"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 sm:flex items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => navigate('/admin/appointments')}
                  className="col-span-1 h-11 px-5 text-xs sm:text-sm font-semibold text-slate-600 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 rounded-xl border border-slate-200/80 transition-all cursor-pointer flex items-center justify-center"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="col-span-2 h-11 inline-flex items-center justify-center gap-2 px-6 text-xs sm:text-sm font-bold text-white bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 hover:from-blue-700 hover:to-purple-700 rounded-xl shadow-md shadow-indigo-500/25 transition-all disabled:opacity-50 cursor-pointer"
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
          </div>
        </div>
      </form>
    </div>
  );
}
