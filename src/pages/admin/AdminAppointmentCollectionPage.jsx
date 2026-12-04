import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useParams, useNavigate, useLocation, Link } from 'react-router-dom';
import {
  ArrowLeft,
  ReceiptIndianRupee,
  Wallet,
  CheckCircle2,
  Clock,
  Printer,
  ChevronDown,
  Layers,
  Plus,
  Trash2,
  Search,
  Users,
  Percent,
  History,
  Building2,
  Eye,
  User,
  Phone,
  Mail,
  MapPin,
  Package,
  Calendar,
  ShoppingBag,
} from 'lucide-react';
import adminMasterAppointmentService from '../../services/adminMasterAppointmentService';
import adminClinicManagementService from '../../services/adminClinicManagementService';
import AppointmentReceiptModal from '../../components/admin/AppointmentReceiptModal';
import LoadingState from '../../components/LoadingState';
import { useToast } from '../../context/ToastContext';

export default function AdminAppointmentCollectionPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();

  const backTarget = location.state?.from || `/admin/appointments/${id}`;

  const [appointment, setAppointment] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  const [serviceAmount, setServiceAmount] = useState('');
  const [serviceDiscount, setServiceDiscount] = useState('');
  const [productAmount, setProductAmount] = useState('');
  const [productDiscount, setProductDiscount] = useState('');
  const [paymentDate, setPaymentDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [paymentMode, setPaymentMode] = useState('cash');
  const [paymentNotes, setPaymentNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [paymentsHistory, setPaymentsHistory] = useState([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);

  // Card 2: Sales Partner + Service & Product Commission rows
  const [partnerOptions, setPartnerOptions] = useState([]);
  const [isLoadingPartners, setIsLoadingPartners] = useState(false);
  const [salesPartnerRows, setSalesPartnerRows] = useState([
    { partnerUid: '', servicePercentage: '', productPercentage: '' },
  ]);
  const [openDropdownIdx, setOpenDropdownIdx] = useState(null);
  const [partnerSearch, setPartnerSearch] = useState('');

  // Card 3: Service / Products Tabs & Retail Products Add Form
  const [activeTab, setActiveTab] = useState('service'); // 'service' | 'products'
  const [retailProducts, setRetailProducts] = useState([]);
  const [isLoadingRetailProducts, setIsLoadingRetailProducts] = useState(false);
  const [showAddProductForm, setShowAddProductForm] = useState(false);
  const [addProductData, setAddProductData] = useState({
    inventory_product_id: '',
    quantity: '1',
    unit_price: '',
  });
  const [isAddingProduct, setIsAddingProduct] = useState(false);
  const [removingProductId, setRemovingProductId] = useState(null);

  // Receipt modal
  const [receiptModal, setReceiptModal] = useState({
    isOpen: false,
    payment: null,
    type: 'payment',
  });

  const sessions = useMemo(() => {
    return Array.isArray(appointment?.sessions) ? appointment.sessions : [];
  }, [appointment]);

  const appointmentProducts = useMemo(() => {
    return Array.isArray(appointment?.products) ? appointment.products : [];
  }, [appointment]);

  const totalServiceFees = useMemo(() => {
    if (!appointment) return 0;
    if (sessions.length > 0) {
      return sessions.reduce((acc, s) => {
        const p = s.consultation_fee ?? s.service?.price ?? s.payment_amount ?? 0;
        return acc + Number(p || 0);
      }, 0);
    }
    return Number(appointment.appointment_fees || 0);
  }, [appointment, sessions]);

  const totalProductFees = useMemo(() => {
    return appointmentProducts.reduce((acc, p) => acc + Number(p.total_price || 0), 0);
  }, [appointmentProducts]);

  const totalFees = useMemo(() => {
    if (!appointment) return 0;
    const computed = totalServiceFees + totalProductFees;
    return computed > 0 ? computed : Number(appointment.appointment_fees || 0);
  }, [appointment, totalServiceFees, totalProductFees]);

  const totalPaid = useMemo(() => {
    if (!appointment) return 0;
    if (appointment.total_paid !== undefined) {
      return Number(appointment.total_paid || 0);
    }
    if (Array.isArray(appointment.payments) && appointment.payments.length > 0) {
      return appointment.payments.reduce((acc, p) => acc + Number(p.amount || 0), 0);
    }
    return sessions.reduce((acc, s) => acc + Number(s.payment_amount || 0), 0);
  }, [appointment, sessions]);

  const totalDiscount = useMemo(() => {
    if (!appointment) return 0;
    if (appointment.total_discount !== undefined) {
      return Number(appointment.total_discount || 0);
    }
    if (Array.isArray(appointment.payments) && appointment.payments.length > 0) {
      return appointment.payments.reduce(
        (acc, p) => acc + Number(p.service_discount || 0) + Number(p.product_discount || 0),
        0
      );
    }
    return 0;
  }, [appointment]);

  const serviceSettledSoFar = useMemo(() => {
    return sessions.reduce((acc, s) => acc + Number(s.payment_amount || 0), 0);
  }, [sessions]);

  const productSettledSoFar = useMemo(() => {
    return appointmentProducts.reduce((acc, p) => acc + Number(p.paid_amount || 0), 0);
  }, [appointmentProducts]);

  const serviceBalanceRemaining = useMemo(() => {
    return Math.max(0, Number((totalServiceFees - serviceSettledSoFar).toFixed(2)));
  }, [totalServiceFees, serviceSettledSoFar]);

  const productBalanceRemaining = useMemo(() => {
    return Math.max(0, Number((totalProductFees - productSettledSoFar).toFixed(2)));
  }, [totalProductFees, productSettledSoFar]);

  const balanceRemaining = useMemo(() => {
    return Math.max(0, Number((totalFees - (totalPaid + totalDiscount)).toFixed(2)));
  }, [totalFees, totalPaid, totalDiscount]);

  const computeSplitBalances = (appt) => {
    if (!appt) return { serviceRem: 0, productRem: 0 };
    const sess = Array.isArray(appt.sessions) ? appt.sessions : [];
    const prods = Array.isArray(appt.products) ? appt.products : [];
    let serviceFee = Number(appt.appointment_fees || 0);
    if (sess.length > 0) {
      serviceFee = sess.reduce(
        (acc, s) => acc + Number(s.consultation_fee ?? s.service?.price ?? s.payment_amount ?? 0),
        0
      );
    }
    const servicePaid = sess.reduce((acc, s) => acc + Number(s.payment_amount || 0), 0);
    const productFee = prods.reduce((acc, p) => acc + Number(p.total_price || 0), 0);
    const productPaid = prods.reduce((acc, p) => acc + Number(p.paid_amount || 0), 0);
    return {
      serviceRem: Math.max(0, Number((serviceFee - servicePaid).toFixed(2))),
      productRem: Math.max(0, Number((productFee - productPaid).toFixed(2))),
    };
  };

  const prefillBalances = (appt) => {
    const { serviceRem, productRem } = computeSplitBalances(appt);
    setServiceAmount(serviceRem > 0 ? String(serviceRem) : '');
    setServiceDiscount('');
    setProductAmount(productRem > 0 ? String(productRem) : '');
    setProductDiscount('');
  };

  const fetchRetailProducts = useCallback(async (clinicId) => {
    setIsLoadingRetailProducts(true);
    try {
      const res = await adminMasterAppointmentService.getRetailProducts(
        clinicId ? { clinic_id: clinicId } : {}
      );
      if (res?.success && Array.isArray(res.data)) {
        setRetailProducts(res.data);
      }
    } catch (err) {
      console.error('Failed to load retail products:', err);
    } finally {
      setIsLoadingRetailProducts(false);
    }
  }, []);

  const fetchCollectionData = useCallback(
    async (showPageLoader = true) => {
      if (showPageLoader) setIsLoading(true);
      setIsLoadingHistory(true);
      try {
        const [apptRes, paymentsRes] = await Promise.all([
          adminMasterAppointmentService.get(id),
          adminMasterAppointmentService.getPayments(id).catch(() => null),
        ]);

        if (apptRes?.success && apptRes.data) {
          setAppointment(apptRes.data);
          prefillBalances(apptRes.data);
          fetchRetailProducts(apptRes.data.clinic_id);
        } else {
          toast.error('Appointment not found.');
          navigate('/admin/appointments');
          return;
        }

        if (paymentsRes?.success && Array.isArray(paymentsRes.data)) {
          setPaymentsHistory(paymentsRes.data);
        }
      } catch (err) {
        console.error('Failed to load collection data:', err);
        toast.error(err.response?.data?.message || 'Failed to load appointment collection details.');
      } finally {
        if (showPageLoader) setIsLoading(false);
        setIsLoadingHistory(false);
      }
    },
    [id, navigate, toast, fetchRetailProducts]
  );

  useEffect(() => {
    fetchCollectionData(true);
  }, [fetchCollectionData]);

  useEffect(() => {
    setIsLoadingPartners(true);
    Promise.all([
      adminClinicManagementService.getSalesMembers({ per_page: 200 }).catch(() => null),
      adminClinicManagementService.getStaff({ per_page: 200 }).catch(() => null),
    ])
      .then(([salesRes, staffRes]) => {
        const extractList = (res) => {
          if (!res) return [];
          if (Array.isArray(res.data)) return res.data;
          if (Array.isArray(res.data?.data)) return res.data.data;
          if (Array.isArray(res)) return res;
          return [];
        };
        const salesList = extractList(salesRes).map((m) => ({
          uid: `sales_team:${m.id}`,
          partner_type: 'sales_team',
          partner_id: m.id,
          name: m.name || 'Unnamed',
          code: m.sales_code || m.code || '',
          phone: m.mobile || m.phone || '',
          badge: 'Sales Team',
        }));
        const staffList = extractList(staffRes).map((s) => ({
          uid: `staff:${s.id}`,
          partner_type: 'staff',
          partner_id: s.id,
          name: s.name || 'Unnamed',
          code: s.staff_code || s.code || '',
          phone: s.mobile || s.phone || '',
          badge: 'Staff',
        }));
        setPartnerOptions([...salesList, ...staffList]);
      })
      .finally(() => {
        setIsLoadingPartners(false);
      });
  }, []);

  const parsedServiceAmount = parseFloat(serviceAmount) || 0;
  const parsedServiceDiscount = parseFloat(serviceDiscount) || 0;
  const parsedProductAmount = parseFloat(productAmount) || 0;
  const parsedProductDiscount = parseFloat(productDiscount) || 0;

  const netCashReceiving = Number((parsedServiceAmount + parsedProductAmount).toFixed(2));
  const totalDiscountGiving = Number((parsedServiceDiscount + parsedProductDiscount).toFixed(2));
  const totalSettlementNow = Number((netCashReceiving + totalDiscountGiving).toFixed(2));
  const hasServiceSettlement = parsedServiceAmount + parsedServiceDiscount > 0;
  const hasProductSettlement = parsedProductAmount + parsedProductDiscount > 0;
  const hasLiveSettlement = totalSettlementNow > 0;

  const handleServiceDiscountChange = (val) => {
    setServiceDiscount(val);
    const disc = parseFloat(val);
    if (!Number.isNaN(disc) && disc >= 0) {
      const currentRecv = parseFloat(serviceAmount) || 0;
      if (currentRecv + disc > serviceBalanceRemaining) {
        const cappedRecv = Math.max(0, Number((serviceBalanceRemaining - disc).toFixed(2)));
        setServiceAmount(cappedRecv > 0 ? String(cappedRecv) : '');
      }
    }
  };

  const handleProductDiscountChange = (val) => {
    setProductDiscount(val);
    const disc = parseFloat(val);
    if (!Number.isNaN(disc) && disc >= 0) {
      const currentRecv = parseFloat(productAmount) || 0;
      if (currentRecv + disc > productBalanceRemaining) {
        const cappedRecv = Math.max(0, Number((productBalanceRemaining - disc).toFixed(2)));
        setProductAmount(cappedRecv > 0 ? String(cappedRecv) : '');
      }
    }
  };

  // Live Real-Time Cascade FIFO Simulation separately for Services and Retail Products
  const { liveServiceAllocation, liveProductAllocation, liveServicePayment, liveProductPayment } = useMemo(() => {
    const svcTargetCumulative = serviceSettledSoFar + parsedServiceAmount + parsedServiceDiscount;
    const prodTargetCumulative = productSettledSoFar + parsedProductAmount + parsedProductDiscount;

    const serviceResult = sessions.reduce(
      (acc, s) => {
        const fee = Number(s.consultation_fee ?? s.service?.price ?? s.payment_amount ?? 0);
        const prevPaid = Number(s.payment_amount || 0);
        const allocated = Math.min(acc.remaining, fee);
        const balance = Math.max(0, fee - allocated);
        const thisContribution = Math.max(0, allocated - prevPaid);

        acc.items.push({
          id: s.id,
          session_number: s.session_number,
          name: s.service?.name || s.treatment_details || `Session #${s.session_number}`,
          fee,
          prevPaid,
          thisContribution,
          totalAllocated: allocated,
          balance,
          status: allocated >= fee && fee > 0 ? 'paid' : allocated > 0 ? 'partial' : 'unpaid',
        });
        acc.remaining = Math.max(0, acc.remaining - allocated);
        return acc;
      },
      { items: [], remaining: svcTargetCumulative }
    );

    const productResult = appointmentProducts.reduce(
      (acc, p) => {
        const total = Number(p.total_price || 0);
        const prevPaid = Number(p.paid_amount || 0);
        const allocated = Math.min(acc.remaining, total);
        const balance = Math.max(0, total - allocated);
        const thisContribution = Math.max(0, allocated - prevPaid);

        acc.items.push({
          id: p.id,
          inventory_product_id: p.inventory_product_id,
          product_name: p.product_name || p.product?.product_name || 'Product',
          category_name: p.product?.category?.name || 'Retail Products',
          brand_name: p.product?.brand?.name || null,
          business_unit: p.business_unit || 'Piece',
          quantity: Number(p.quantity || 1),
          unit_price: Number(p.unit_price || 0),
          total_price: total,
          prevPaid,
          thisContribution,
          balance,
          status: allocated >= total && total > 0 ? 'paid' : allocated > 0 ? 'partial' : 'unpaid',
        });
        acc.remaining = Math.max(0, acc.remaining - allocated);
        return acc;
      },
      { items: [], remaining: prodTargetCumulative }
    );

    return {
      liveServiceAllocation: serviceResult.items,
      liveProductAllocation: productResult.items,
      // Sales Partner commissions apply only to actual cash received (excluding discounts)
      liveServicePayment: parsedServiceAmount,
      liveProductPayment: parsedProductAmount,
    };
  }, [
    parsedServiceAmount,
    parsedServiceDiscount,
    parsedProductAmount,
    parsedProductDiscount,
    serviceSettledSoFar,
    productSettledSoFar,
    sessions,
    appointmentProducts,
  ]);

  const handleSelectRetailProduct = (productId) => {
    const found = retailProducts.find((p) => String(p.id) === String(productId));
    const defaultPrice = found ? found.mrp ?? found.selling_price ?? found.buy_price ?? '' : '';
    setAddProductData({
      inventory_product_id: productId,
      quantity: '1',
      unit_price: defaultPrice !== '' && defaultPrice !== null ? String(defaultPrice) : '',
    });
  };

  const handleAddRetailProduct = async (e) => {
    e.preventDefault();
    if (!addProductData.inventory_product_id) {
      toast.warning('Please select a retail product.');
      return;
    }
    const qty = parseInt(addProductData.quantity, 10);
    if (!qty || qty < 1) {
      toast.warning('Quantity must be at least 1.');
      return;
    }

    setIsAddingProduct(true);
    try {
      const payload = {
        inventory_product_id: Number(addProductData.inventory_product_id),
        quantity: qty,
        unit_price: addProductData.unit_price !== '' ? Number(addProductData.unit_price) : undefined,
      };
      const res = await adminMasterAppointmentService.addProduct(id, payload);
      if (res?.success && res.appointment) {
        setAppointment(res.appointment);
        prefillBalances(res.appointment);
        setAddProductData({ inventory_product_id: '', quantity: '1', unit_price: '' });
        setShowAddProductForm(false);
        fetchRetailProducts(res.appointment.clinic_id);
        toast.success(res.message || 'Retail product added to appointment!');
      }
    } catch (err) {
      const msg =
        err.response?.data?.errors?.quantity?.[0] ||
        err.response?.data?.message ||
        'Failed to add retail product.';
      toast.error(msg);
    } finally {
      setIsAddingProduct(false);
    }
  };

  const handleDeleteRetailProduct = async (productRowId) => {
    setRemovingProductId(productRowId);
    try {
      const res = await adminMasterAppointmentService.deleteProduct(productRowId);
      if (res?.success && res.appointment) {
        setAppointment(res.appointment);
        prefillBalances(res.appointment);
        fetchRetailProducts(res.appointment.clinic_id);
        toast.success(res.message || 'Retail product removed.');
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to remove retail product.');
    } finally {
      setRemovingProductId(null);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (
      parsedServiceAmount < 0 ||
      parsedServiceDiscount < 0 ||
      parsedProductAmount < 0 ||
      parsedProductDiscount < 0
    ) {
      toast.warning('Amounts and discounts cannot be negative.');
      return;
    }

    if (!hasLiveSettlement) {
      toast.warning('Please enter a service or product received amount or discount greater than 0.');
      return;
    }

    const svcSettledNow = parsedServiceAmount + parsedServiceDiscount;
    if (svcSettledNow > serviceBalanceRemaining + 0.01) {
      toast.warning(
        `Service received + discount (₹${svcSettledNow.toLocaleString('en-IN')}) exceeds the remaining service balance of ₹${serviceBalanceRemaining.toLocaleString('en-IN')}.`
      );
      return;
    }

    const prodSettledNow = parsedProductAmount + parsedProductDiscount;
    if (prodSettledNow > productBalanceRemaining + 0.01) {
      toast.warning(
        `Product received + discount (₹${prodSettledNow.toLocaleString('en-IN')}) exceeds the remaining product balance of ₹${productBalanceRemaining.toLocaleString('en-IN')}.`
      );
      return;
    }

    // Build sales_partners payload from filled rows
    const filledPartners = [];
    for (const row of salesPartnerRows) {
      const hasAnyPct =
        (row.servicePercentage !== '' && row.servicePercentage !== null) ||
        (row.productPercentage !== '' && row.productPercentage !== null);

      if (!row.partnerUid && !hasAnyPct) {
        continue;
      }
      if (!row.partnerUid) {
        toast.warning('Please select a Sales Partner for all commission rows.');
        return;
      }
      const svcPct = parseFloat(row.servicePercentage || 0);
      const prodPct = parseFloat(row.productPercentage || 0);
      if (Number.isNaN(svcPct) || svcPct < 0 || svcPct > 100) {
        toast.warning('Service commission percentage must be between 0 and 100.');
        return;
      }
      if (Number.isNaN(prodPct) || prodPct < 0 || prodPct > 100) {
        toast.warning('Product commission percentage must be between 0 and 100.');
        return;
      }
      const partner = partnerOptions.find((p) => p.uid === row.partnerUid);
      if (partner) {
        filledPartners.push({
          partner_type: partner.partner_type,
          partner_id: partner.partner_id,
          name: partner.name,
          code: partner.code,
          percentage: svcPct,
          service_percentage: svcPct,
          product_percentage: prodPct,
        });
      }
    }

    setIsSubmitting(true);
    try {
      const payload = {
        amount: netCashReceiving,
        service_amount: parsedServiceAmount,
        product_amount: parsedProductAmount,
        service_discount: parsedServiceDiscount,
        product_discount: parsedProductDiscount,
        payment_date: paymentDate || new Date().toISOString().split('T')[0],
        payment_mode: paymentMode,
        payment_notes: paymentNotes.trim() || undefined,
        sales_partners: filledPartners.length > 0 ? filledPartners : undefined,
      };

      const res = await adminMasterAppointmentService.collectPayment(id, payload);
      if (res?.success) {
        toast.success(res.message || 'Payment recorded successfully!');
        setPaymentNotes('');
        setSalesPartnerRows([{ partnerUid: '', servicePercentage: '', productPercentage: '' }]);
        setOpenDropdownIdx(null);
        setPartnerSearch('');
        await fetchCollectionData(false);
      }
    } catch (err) {
      console.error('Failed to collect payment:', err);
      toast.error(err.response?.data?.message || 'Failed to record payment collection.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading) {
    return <LoadingState message="Loading patient collection details..." />;
  }

  if (!appointment) {
    return null;
  }

  const customer = appointment.customer || {};

  return (
    <div className="w-full space-y-6 animate-in fade-in duration-300">
      {/* Top Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate(backTarget)}
          className="inline-flex items-center gap-1.5 text-xs font-semibold font-display text-slate-600 hover:text-emerald-700 transition-colors cursor-pointer w-fit"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back</span>
        </button>

        <div className="flex items-center gap-2.5 flex-wrap">
          <Link
            to={`/admin/appointments/${id}`}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-all shadow-2xs"
          >
            <Eye className="w-3.5 h-3.5 text-indigo-600" />
            <span>Appointment Details</span>
          </Link>
          <button
            type="button"
            onClick={() => setReceiptModal({ isOpen: true, payment: null, type: 'master' })}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold transition-all shadow-2xs cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Master Receipt</span>
          </button>
        </div>
      </div>

      {/* ============================================================ */}
      {/* CARD 1: CUSTOMER / USER DETAILS & FINANCIAL SUMMARY          */}
      {/* ============================================================ */}
      <div className="bg-white rounded-3xl border border-slate-200/90 p-5 sm:p-6 shadow-xs space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-600 text-white flex items-center justify-center font-bold text-base shrink-0 shadow-sm">
              {customer.name ? customer.name.charAt(0).toUpperCase() : <User className="w-5 h-5" />}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-lg font-bold font-display text-slate-900">
                  {customer.name || 'N/A'}
                </h2>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold bg-blue-50 text-blue-700 border border-blue-200">
                  {appointment.appointment_number}
                </span>
                {customer.gender && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase bg-slate-100 text-slate-600 border border-slate-200">
                    {customer.gender}
                    {customer.age ? ` • ${customer.age} yrs` : ''}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 mt-1.5">
                {customer.mobile && (
                  <span className="inline-flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-emerald-600" />
                    <span className="font-mono font-medium text-slate-700">{customer.mobile}</span>
                  </span>
                )}
                {customer.email && (
                  <span className="inline-flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-blue-600" />
                    <span>{customer.email}</span>
                  </span>
                )}
                {customer.address && (
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-rose-500" />
                    <span className="truncate max-w-xs">{customer.address}</span>
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {appointment.appointment_date && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-700">
                <Calendar className="w-3.5 h-3.5 text-slate-500" />
                <span>{appointment.appointment_date}</span>
              </span>
            )}
            {appointment.clinic && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-teal-50 border border-teal-200 text-xs font-semibold text-teal-800">
                <Building2 className="w-3.5 h-3.5 text-teal-600" />
                <span>
                  {appointment.clinic.name} ({appointment.clinic.clinic_code})
                </span>
              </span>
            )}
          </div>
        </div>

        {/* Financial Summary Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200/90 shadow-2xs">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
              Total Consultation &amp; Product Fees
            </span>
            <div className="text-xl font-black text-slate-900 font-mono mt-1">
              ₹{totalFees.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
            <span className="text-[11px] text-slate-500 block mt-0.5">
              Services: ₹{totalServiceFees.toLocaleString('en-IN')} • Products: ₹{totalProductFees.toLocaleString('en-IN')}
            </span>
          </div>

          <div className="bg-gradient-to-br from-emerald-50 to-teal-50/50 p-4 rounded-2xl border border-emerald-200 shadow-2xs">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-800">
                Total Collected (Paid)
              </span>
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-xl font-black text-emerald-700 font-mono mt-1">
              ₹{totalPaid.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
            <span className="text-[11px] text-emerald-600/80 block mt-0.5 font-medium">
              {totalFees > 0 ? `${Math.round(((totalPaid + totalDiscount) / totalFees) * 100)}% Settled` : '0%'}
              {totalDiscount > 0
                ? ` • Discount: ₹${totalDiscount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`
                : ''}
            </span>
          </div>

          <div
            className={`p-4 rounded-2xl border shadow-2xs ${
              balanceRemaining <= 0
                ? 'bg-slate-50 border-slate-200 text-slate-700'
                : 'bg-gradient-to-br from-rose-50 to-amber-50/50 border-rose-200'
            }`}
          >
            <div className="flex items-center justify-between">
              <span
                className={`text-[10px] font-bold uppercase tracking-wider ${
                  balanceRemaining <= 0 ? 'text-slate-600' : 'text-rose-800'
                }`}
              >
                Outstanding Due Balance
              </span>
              <Clock className={`w-4 h-4 ${balanceRemaining <= 0 ? 'text-slate-400' : 'text-rose-600'}`} />
            </div>
            <div
              className={`text-xl font-black font-mono mt-1 ${
                balanceRemaining <= 0 ? 'text-emerald-700' : 'text-rose-700'
              }`}
            >
              ₹{balanceRemaining.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
            <span
              className={`text-[11px] block mt-0.5 font-medium ${
                balanceRemaining <= 0 ? 'text-emerald-600' : 'text-rose-600'
              }`}
            >
              {balanceRemaining <= 0
                ? '✓ Fully Cleared'
                : `Services Due: ₹${serviceBalanceRemaining.toLocaleString('en-IN')} • Products Due: ₹${productBalanceRemaining.toLocaleString('en-IN')}`}
            </span>
          </div>
        </div>
      </div>

      {/* ============================================================ */}
      {/* CARD 2: SALES PARTNER & COMMISSIONS (SERVICE + PRODUCT)      */}
      {/* ============================================================ */}
      <div className="bg-white rounded-3xl border border-slate-200/90 p-5 sm:p-6 shadow-xs space-y-4 text-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shadow-sm">
              <Users className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                Sales Partner &amp; Commission
              </h2>
              <p className="text-[11px] text-slate-400">
                Select Sales Partner and assign both Service Commission (%) and Retail Product Commission (%).
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setSalesPartnerRows((prev) => [
                ...prev,
                { partnerUid: '', servicePercentage: '', productPercentage: '' },
              ]);
              setOpenDropdownIdx(null);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[11px] font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-xl transition-colors cursor-pointer w-fit"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Sales Partner</span>
          </button>
        </div>

        <div className="space-y-3">
          {salesPartnerRows.map((row, idx) => {
            const selectedPartner = partnerOptions.find((p) => p.uid === row.partnerUid) || null;
            const svcPctVal = parseFloat(row.servicePercentage) || 0;
            const prodPctVal = parseFloat(row.productPercentage) || 0;
            const svcCommissionRupees = (liveServicePayment * svcPctVal) / 100;
            const prodCommissionRupees = (liveProductPayment * prodPctVal) / 100;

            const filteredPartners = partnerOptions.filter((p) => {
              if (!partnerSearch.trim()) return true;
              const q = partnerSearch.toLowerCase();
              return (
                (p.name && p.name.toLowerCase().includes(q)) ||
                (p.code && p.code.toLowerCase().includes(q)) ||
                (p.phone && p.phone.toLowerCase().includes(q)) ||
                (p.badge && p.badge.toLowerCase().includes(q))
              );
            });

            return (
              <div
                key={idx}
                className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start bg-slate-50/70 p-3.5 rounded-2xl border border-slate-200"
              >
                {/* Searchable Sales Partner Selector */}
                <div className="md:col-span-5 relative">
                  <label className="text-[10px] font-semibold text-slate-600 block mb-1">
                    Sales Partner <span className="text-slate-400">(Sales Team / Staff)</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenDropdownIdx(openDropdownIdx === idx ? null : idx);
                      setPartnerSearch('');
                    }}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl flex items-center justify-between gap-2 text-left hover:border-emerald-400 focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 cursor-pointer"
                  >
                    <span className="truncate font-medium text-slate-800">
                      {selectedPartner
                        ? `${selectedPartner.name}${selectedPartner.code ? ` (${selectedPartner.code})` : ''}`
                        : isLoadingPartners
                          ? 'Loading partners...'
                          : 'Select Sales Partner...'}
                    </span>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  </button>

                  {selectedPartner && (
                    <div className="mt-1.5 flex items-center gap-1.5 text-[10px] text-emerald-700 bg-emerald-50 px-2 py-1 rounded-md border border-emerald-200/70">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                      <span className="font-semibold truncate">{selectedPartner.name}</span>
                      {selectedPartner.code && <span className="text-slate-500">({selectedPartner.code})</span>}
                      <span className="ml-auto px-1.5 py-0.2 bg-white border border-emerald-200 rounded text-[9px] font-bold uppercase text-emerald-700">
                        {selectedPartner.badge}
                      </span>
                    </div>
                  )}

                  {openDropdownIdx === idx && (
                    <div className="absolute z-30 mt-1 w-full bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
                      <div className="p-2 border-b border-slate-100 flex items-center gap-1.5 bg-slate-50">
                        <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <input
                          type="text"
                          autoFocus
                          value={partnerSearch}
                          onChange={(e) => setPartnerSearch(e.target.value)}
                          placeholder="Search name, code, phone, team..."
                          className="w-full text-xs bg-transparent focus:outline-hidden text-slate-800"
                        />
                      </div>
                      <div className="max-h-48 overflow-y-auto divide-y divide-slate-100">
                        {filteredPartners.length === 0 ? (
                          <div className="p-3 text-center text-[11px] text-slate-400">
                            No matching sales partner or staff found.
                          </div>
                        ) : (
                          filteredPartners.map((p) => (
                            <button
                              key={p.uid}
                              type="button"
                              onClick={() => {
                                setSalesPartnerRows((prev) =>
                                  prev.map((r, rIdx) => (rIdx === idx ? { ...r, partnerUid: p.uid } : r))
                                );
                                setOpenDropdownIdx(null);
                                setPartnerSearch('');
                              }}
                              className={`w-full px-3 py-2 text-left text-xs hover:bg-emerald-50 flex items-center justify-between gap-2 cursor-pointer ${
                                row.partnerUid === p.uid ? 'bg-emerald-50/80 font-bold text-emerald-800' : 'text-slate-700'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="truncate font-medium">
                                  {p.name} {p.code ? <span className="text-slate-400">({p.code})</span> : null}
                                </div>
                                {p.phone && <div className="text-[10px] text-slate-400">{p.phone}</div>}
                              </div>
                              <span
                                className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase shrink-0 ${
                                  p.partner_type === 'sales_team'
                                    ? 'bg-emerald-100 text-emerald-700'
                                    : 'bg-sky-100 text-sky-700'
                                }`}
                              >
                                {p.badge}
                              </span>
                            </button>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Service Commission (%) */}
                <div className="md:col-span-3">
                  <label className="text-[10px] font-semibold text-slate-600 block mb-1">
                    Service Commission (%)
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      max="100"
                      value={row.servicePercentage}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSalesPartnerRows((prev) =>
                          prev.map((r, rIdx) => (rIdx === idx ? { ...r, servicePercentage: val } : r))
                        );
                      }}
                      placeholder="0"
                      className="w-full pl-3 pr-7 py-2 text-xs bg-white border border-slate-300 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 font-mono font-bold text-slate-800"
                    />
                    <Percent className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2" />
                  </div>
                  <div className="mt-1 text-[10px] text-slate-500 font-mono">
                    Service Comm:{' '}
                    <strong className="text-emerald-700">
                      ₹{svcCommissionRupees.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </strong>
                  </div>
                </div>

                {/* Product Commission (%) */}
                <div className="md:col-span-3">
                  <label className="text-[10px] font-semibold text-slate-600 block mb-1">
                    Product Commission (%) <span className="text-slate-400">(Retail)</span>
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      max="100"
                      value={row.productPercentage}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSalesPartnerRows((prev) =>
                          prev.map((r, rIdx) => (rIdx === idx ? { ...r, productPercentage: val } : r))
                        );
                      }}
                      placeholder="0"
                      className="w-full pl-3 pr-7 py-2 text-xs bg-white border border-slate-300 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20 font-mono font-bold text-slate-800"
                    />
                    <Percent className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2" />
                  </div>
                  <div className="mt-1 text-[10px] text-slate-500 font-mono">
                    Product Comm:{' '}
                    <strong className="text-indigo-700">
                      ₹{prodCommissionRupees.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </strong>
                  </div>
                </div>

                {/* Remove Row */}
                <div className="md:col-span-1 flex md:justify-end md:pt-5">
                  <button
                    type="button"
                    onClick={() => {
                      setSalesPartnerRows((prev) =>
                        prev.length > 1
                          ? prev.filter((_, rIdx) => rIdx !== idx)
                          : [{ partnerUid: '', servicePercentage: '', productPercentage: '' }]
                      );
                      if (openDropdownIdx === idx) setOpenDropdownIdx(null);
                    }}
                    title="Remove"
                    className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ============================================================ */}
      {/* CARD 3: SERVICE & PRODUCTS TABS                              */}
      {/* ============================================================ */}
      <div className="bg-white rounded-3xl border border-slate-200/90 p-5 sm:p-6 shadow-xs space-y-4 text-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          {/* Tabs */}
          <div className="inline-flex items-center p-1 bg-slate-100 rounded-2xl w-fit">
            <button
              type="button"
              onClick={() => setActiveTab('service')}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'service'
                  ? 'bg-white text-indigo-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Service ({sessions.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('products')}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'products'
                  ? 'bg-white text-emerald-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>Products ({appointmentProducts.length})</span>
            </button>
          </div>

          {activeTab === 'products' && (
            <button
              type="button"
              onClick={() => setShowAddProductForm((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 rounded-xl shadow-xs transition-all cursor-pointer w-fit"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{showAddProductForm ? 'Close Add Product' : 'Add Product'}</span>
            </button>
          )}
        </div>

        {/* TAB 1: SERVICE TABLE */}
        {activeTab === 'service' && (
          <div className="space-y-2">
            {sessions.length === 0 ? (
              <p className="text-[11px] text-slate-400 italic bg-slate-50 p-4 rounded-2xl border border-slate-200">
                No services / sessions found for this appointment.
              </p>
            ) : (
              <div className="border border-slate-200 rounded-2xl overflow-x-auto shadow-2xs">
                <table className="w-full text-left border-collapse min-w-[640px]">
                  <thead>
                    <tr className="bg-slate-100/80 text-[10px] font-bold uppercase tracking-wider text-slate-600 border-b border-slate-200">
                      <th className="py-2.5 px-3">Session #</th>
                      <th className="py-2.5 px-3">Treatment / Procedure</th>
                      <th className="py-2.5 px-3 text-right">Fee (₹)</th>
                      <th className="py-2.5 px-3 text-right">Already Paid</th>
                      {hasServiceSettlement && (
                        <th className="py-2.5 px-3 text-right text-emerald-700 font-bold bg-emerald-50/50">
                          This Payment (+)
                        </th>
                      )}
                      <th className="py-2.5 px-3 text-right">New Balance</th>
                      <th className="py-2.5 px-3 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {liveServiceAllocation.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-50/60 transition-colors">
                        <td className="py-2.5 px-3 font-bold text-slate-700">#{item.session_number}</td>
                        <td className="py-2.5 px-3 font-semibold text-slate-900">{item.name}</td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-800">
                          ₹{item.fee.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-slate-600">
                          ₹{item.prevPaid.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </td>
                        {hasServiceSettlement && (
                          <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-700 bg-emerald-50/30">
                            {item.thisContribution > 0
                              ? `+₹${item.thisContribution.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`
                              : '—'}
                          </td>
                        )}
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-rose-700">
                          {item.balance > 0 ? (
                            `₹${item.balance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`
                          ) : (
                            <span className="text-emerald-600 font-semibold text-[11px]">₹0.00 (Cleared)</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                              item.status === 'paid'
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : item.status === 'partial'
                                ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                : 'bg-slate-100 text-slate-600 border border-slate-200'
                            }`}
                          >
                            {item.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: RETAIL PRODUCTS TABLE & ADD PRODUCT */}
        {activeTab === 'products' && (
          <div className="space-y-4">
            {/* Inline Add Retail Product Form */}
            {showAddProductForm && (
              <form
                onSubmit={handleAddRetailProduct}
                className="p-4 rounded-2xl bg-emerald-50/50 border border-emerald-200 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-800 flex items-center gap-1.5">
                    <Package className="w-3.5 h-3.5" />
                    <span>Add Retail Product to Appointment</span>
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                  <div className="sm:col-span-5">
                    <label className="text-[10px] font-semibold text-slate-600 block mb-1">
                      Select Retail Product *
                    </label>
                    <select
                      value={addProductData.inventory_product_id}
                      onChange={(e) => handleSelectRetailProduct(e.target.value)}
                      disabled={isLoadingRetailProducts || isAddingProduct}
                      required
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 text-slate-800"
                    >
                      <option value="">
                        {isLoadingRetailProducts ? 'Loading retail products...' : 'Choose retail product...'}
                      </option>
                      {retailProducts.map((rp) => {
                        const stock = Number(rp.quantity ?? 0);
                        const price = rp.mrp ?? rp.selling_price ?? rp.buy_price ?? 0;
                        return (
                          <option key={rp.id} value={rp.id} disabled={stock <= 0}>
                            {rp.product_name}
                            {rp.brand?.name ? ` (${rp.brand.name})` : ''} — ₹{Number(price).toFixed(2)} | Stock: {stock} {rp.business_unit || 'Piece'}
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="text-[10px] font-semibold text-slate-600 block mb-1">
                      Quantity *
                    </label>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={addProductData.quantity}
                      onChange={(e) => setAddProductData((prev) => ({ ...prev, quantity: e.target.value }))}
                      disabled={isAddingProduct}
                      required
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 font-mono font-bold"
                    />
                  </div>

                  <div className="sm:col-span-3">
                    <label className="text-[10px] font-semibold text-slate-600 block mb-1">
                      Unit Price / MRP (₹) *
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={addProductData.unit_price}
                      onChange={(e) => setAddProductData((prev) => ({ ...prev, unit_price: e.target.value }))}
                      disabled={isAddingProduct}
                      required
                      placeholder="0.00"
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 font-mono font-bold"
                    />
                  </div>

                  <div className="sm:col-span-2 flex justify-end">
                    <button
                      type="submit"
                      disabled={isAddingProduct}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{isAddingProduct ? 'Adding...' : 'Add'}</span>
                    </button>
                  </div>
                </div>
              </form>
            )}

            {/* Retail Products Table or Empty State */}
            {appointmentProducts.length === 0 ? (
              <div className="p-6 rounded-2xl bg-slate-50 border border-dashed border-slate-300 text-center space-y-2.5">
                <ShoppingBag className="w-8 h-8 text-slate-400 mx-auto" />
                <div>
                  <p className="text-xs font-bold text-slate-700">No Retail Products Added Yet</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Click &ldquo;Add Product&rdquo; to attach retail products to this patient&apos;s collection.
                  </p>
                </div>
                {!showAddProductForm && (
                  <button
                    type="button"
                    onClick={() => setShowAddProductForm(true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Product</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="border border-slate-200 rounded-2xl overflow-x-auto shadow-2xs">
                <table className="w-full text-left border-collapse min-w-[680px]">
                  <thead>
                    <tr className="bg-slate-100/80 text-[10px] font-bold uppercase tracking-wider text-slate-600 border-b border-slate-200">
                      <th className="py-2.5 px-3">Product</th>
                      <th className="py-2.5 px-3 text-center">Qty</th>
                      <th className="py-2.5 px-3 text-right">Unit Price (₹)</th>
                      <th className="py-2.5 px-3 text-right">Total (₹)</th>
                      <th className="py-2.5 px-3 text-right">Already Paid</th>
                      {hasProductSettlement && (
                        <th className="py-2.5 px-3 text-right text-emerald-700 font-bold bg-emerald-50/50">
                          This Payment (+)
                        </th>
                      )}
                      <th className="py-2.5 px-3 text-right">New Balance</th>
                      <th className="py-2.5 px-3 text-center">Status</th>
                      <th className="py-2.5 px-3 text-center">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {liveProductAllocation.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-50/60 transition-colors">
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-900">{item.product_name}</div>
                          <div className="text-[10px] text-slate-400">
                            {item.category_name}
                            {item.brand_name ? ` • ${item.brand_name}` : ''}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono font-bold text-slate-800">
                          {item.quantity} {item.business_unit}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-slate-700">
                          ₹{item.unit_price.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900">
                          ₹{item.total_price.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-slate-600">
                          ₹{item.prevPaid.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </td>
                        {hasProductSettlement && (
                          <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-700 bg-emerald-50/30">
                            {item.thisContribution > 0
                              ? `+₹${item.thisContribution.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`
                              : '—'}
                          </td>
                        )}
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-rose-700">
                          {item.balance > 0 ? (
                            `₹${item.balance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`
                          ) : (
                            <span className="text-emerald-600 font-semibold text-[11px]">₹0.00 (Cleared)</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                              item.status === 'paid'
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : item.status === 'partial'
                                ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                : 'bg-slate-100 text-slate-600 border border-slate-200'
                            }`}
                          >
                            {item.status}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          {item.prevPaid > 0 ? (
                            <span className="text-[10px] text-slate-400">Paid</span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleDeleteRetailProduct(item.id)}
                              disabled={removingProductId === item.id}
                              title="Remove Product"
                              className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ============================================================ */}
      {/* CARD 4: NEW PAYMENT TRANSACTION                              */}
      {/* ============================================================ */}
      <div className="bg-white rounded-3xl border border-slate-200/90 p-5 sm:p-6 shadow-xs space-y-4 text-xs">
        <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex items-center justify-center shadow-sm">
            <Wallet className="w-4 h-4" />
          </div>
          <div>
            <h2 className="font-bold text-xs uppercase tracking-wider text-slate-800">
              New Payment Transaction
            </h2>
            <p className="text-[11px] text-slate-400">
              Enter amount to collect, payment date, channel mode, and optional receipt remark.
            </p>
          </div>
        </div>

        {balanceRemaining > 0 ? (
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* 4 Fields: Service Received + Service Discount | Product Received + Product Discount */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Service Collection & Discount */}
              <div className="p-4 rounded-2xl bg-indigo-50/40 border border-indigo-200/80 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-800 flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-indigo-600" />
                    <span>Service Payment &amp; Discount</span>
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-white text-indigo-700 border border-indigo-200">
                    Due: ₹{serviceBalanceRemaining.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="text-[10px] font-bold uppercase tracking-wider text-slate-600">
                        Service Received (₹)
                      </label>
                      {serviceBalanceRemaining > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            const maxSvcRecv = Math.max(
                              0,
                              Number((serviceBalanceRemaining - parsedServiceDiscount).toFixed(2))
                            );
                            setServiceAmount(maxSvcRecv > 0 ? String(maxSvcRecv) : '');
                          }}
                          className="text-[10px] font-bold text-indigo-700 hover:underline cursor-pointer"
                        >
                          Fill Max
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-xs">
                        ₹
                      </span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        max={Math.max(0, Number((serviceBalanceRemaining - parsedServiceDiscount).toFixed(2)))}
                        disabled={serviceBalanceRemaining <= 0}
                        value={serviceAmount}
                        onChange={(e) => setServiceAmount(e.target.value)}
                        placeholder="0.00"
                        className="w-full pl-7 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 font-mono font-bold text-slate-900 disabled:bg-slate-100 disabled:text-slate-400"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-slate-600 block">
                      Service Discount (₹)
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-amber-500 font-bold text-xs">
                        ₹
                      </span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        max={serviceBalanceRemaining}
                        disabled={serviceBalanceRemaining <= 0}
                        value={serviceDiscount}
                        onChange={(e) => handleServiceDiscountChange(e.target.value)}
                        placeholder="0.00"
                        className="w-full pl-7 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 font-mono font-bold text-amber-700 disabled:bg-slate-100 disabled:text-slate-400"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Retail Product Collection & Discount */}
              <div className="p-4 rounded-2xl bg-emerald-50/40 border border-emerald-200/80 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-800 flex items-center gap-1.5">
                    <ShoppingBag className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Product Payment &amp; Discount</span>
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-white text-emerald-700 border border-emerald-200">
                    Due: ₹{productBalanceRemaining.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="text-[10px] font-bold uppercase tracking-wider text-slate-600">
                        Product Received (₹)
                      </label>
                      {productBalanceRemaining > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            const maxProdRecv = Math.max(
                              0,
                              Number((productBalanceRemaining - parsedProductDiscount).toFixed(2))
                            );
                            setProductAmount(maxProdRecv > 0 ? String(maxProdRecv) : '');
                          }}
                          className="text-[10px] font-bold text-emerald-700 hover:underline cursor-pointer"
                        >
                          Fill Max
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-xs">
                        ₹
                      </span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        max={Math.max(0, Number((productBalanceRemaining - parsedProductDiscount).toFixed(2)))}
                        disabled={productBalanceRemaining <= 0}
                        value={productAmount}
                        onChange={(e) => setProductAmount(e.target.value)}
                        placeholder="0.00"
                        className="w-full pl-7 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 font-mono font-bold text-slate-900 disabled:bg-slate-100 disabled:text-slate-400"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-slate-600 block">
                      Product Discount (₹)
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-amber-500 font-bold text-xs">
                        ₹
                      </span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        max={productBalanceRemaining}
                        disabled={productBalanceRemaining <= 0}
                        value={productDiscount}
                        onChange={(e) => handleProductDiscountChange(e.target.value)}
                        placeholder="0.00"
                        className="w-full pl-7 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 font-mono font-bold text-amber-700 disabled:bg-slate-100 disabled:text-slate-400"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Live Collection Summary Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-3 rounded-2xl bg-slate-50 border border-slate-200">
              <div>
                <span className="text-[10px] text-slate-500 font-semibold block">Service Received</span>
                <span className="text-xs font-mono font-bold text-indigo-700">
                  ₹{parsedServiceAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 font-semibold block">Product Received</span>
                <span className="text-xs font-mono font-bold text-emerald-700">
                  ₹{parsedProductAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 font-semibold block">Total Discount</span>
                <span className="text-xs font-mono font-bold text-amber-600">
                  ₹{totalDiscountGiving.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 font-semibold block">Net Total Receiving</span>
                <span className="text-xs font-mono font-black text-slate-900">
                  ₹{netCashReceiving.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </span>
              </div>
            </div>

            {/* Grid: Payment Date & Payment Mode */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="text-[10px] font-bold uppercase tracking-wider text-slate-600 block">
                  Payment Date *
                </label>
                <input
                  type="date"
                  value={paymentDate}
                  onChange={(e) => setPaymentDate(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-xs bg-slate-50/70 border border-slate-300 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 text-slate-800 font-medium"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-bold uppercase tracking-wider text-slate-600 block">
                  Payment Channel / Mode *
                </label>
                <div className="grid grid-cols-4 gap-1.5">
                  {[
                    { id: 'cash', label: 'Cash' },
                    { id: 'upi', label: 'UPI / QR' },
                    { id: 'card', label: 'Card' },
                    { id: 'bank', label: 'Bank' },
                  ].map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setPaymentMode(m.id)}
                      className={`py-2 px-1 text-center rounded-xl border text-[11px] font-bold transition-all cursor-pointer ${
                        paymentMode === m.id
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Payment Note / Receipt Remark */}
            <div className="space-y-1">
              <label className="text-[10px] font-bold uppercase tracking-wider text-slate-600 block">
                Payment Note / Receipt Remark (Optional)
              </label>
              <input
                type="text"
                value={paymentNotes}
                onChange={(e) => setPaymentNotes(e.target.value)}
                placeholder="e.g. Received via GPay, 1st installment for sessions & products"
                className="w-full px-3.5 py-2 text-xs bg-slate-50/70 border border-slate-300 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 text-slate-700"
              />
            </div>

            {/* Submit Button */}
            <div className="pt-2 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => navigate(backTarget)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-200 hover:bg-slate-300 rounded-xl transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting || !hasLiveSettlement}
                className="inline-flex items-center gap-2 px-6 py-2.5 text-xs font-bold text-white bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 rounded-xl transition-all shadow-sm hover:shadow disabled:opacity-50 cursor-pointer"
              >
                <ReceiptIndianRupee className="w-4 h-4" />
                <span>
                  {isSubmitting
                    ? 'Recording...'
                    : netCashReceiving > 0
                      ? `Record Payment of ₹${netCashReceiving.toLocaleString('en-IN')}`
                      : `Record Discount Settlement (₹${totalDiscountGiving.toLocaleString('en-IN')})`}
                </span>
              </button>
            </div>
          </form>
        ) : (
          <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-center gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <div>
              <p className="font-bold text-xs">All Payments Cleared!</p>
              <p className="text-[11px] text-emerald-700">
                Total fee of ₹{totalFees.toLocaleString('en-IN')} has been fully collected. No balance is pending.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* ============================================================ */}
      {/* CARD 5: PAYMENT HISTORY & RECEIPTS                           */}
      {/* ============================================================ */}
      <div className="bg-white rounded-3xl border border-slate-200/90 p-5 sm:p-6 shadow-xs space-y-3 text-xs">
        <div className="flex items-center justify-between pb-2 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-blue-600" />
            <h2 className="font-bold text-xs uppercase tracking-wider text-slate-800">
              Payment History &amp; Individual Receipts ({paymentsHistory.length})
            </h2>
          </div>
        </div>

        {isLoadingHistory ? (
          <p className="text-[11px] text-slate-400 italic">Loading transaction history...</p>
        ) : paymentsHistory.length === 0 ? (
          <p className="text-[11px] text-slate-400 italic bg-slate-50 p-3.5 rounded-xl border border-slate-200">
            No payment transactions recorded yet. Use the New Payment Transaction card above to record collection.
          </p>
        ) : (
          <div className="border border-slate-200 rounded-2xl overflow-x-auto shadow-2xs">
            <table className="w-full text-left border-collapse min-w-[680px]">
              <thead>
                <tr className="bg-slate-100/80 text-[10px] font-bold uppercase tracking-wider text-slate-600 border-b border-slate-200">
                  <th className="py-2.5 px-3">Receipt #</th>
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3">Mode</th>
                  <th className="py-2.5 px-3 text-right">Received (₹)</th>
                  <th className="py-2.5 px-3 text-right">Discount (₹)</th>
                  <th className="py-2.5 px-3">Commissions</th>
                  <th className="py-2.5 px-3 text-right">Balance After</th>
                  <th className="py-2.5 px-3">Notes</th>
                  <th className="py-2.5 px-3 text-center">Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {paymentsHistory.map((p) => {
                  const comms = Array.isArray(p.sales_partner_commissions) ? p.sales_partner_commissions : [];
                  return (
                    <tr key={p.id} className="hover:bg-slate-50 transition-colors">
                      <td className="py-2.5 px-3 font-mono font-bold text-blue-700">{p.receipt_number}</td>
                      <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">{p.payment_date}</td>
                      <td className="py-2.5 px-3">
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-slate-100 text-slate-700 border border-slate-200">
                          {p.payment_mode || 'Cash'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-700">
                        <div>₹{Number(p.amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</div>
                        {(Number(p.service_amount || 0) > 0 || Number(p.product_amount || 0) > 0) && (
                          <div className="text-[10px] font-normal text-slate-500">
                            Svc ₹{Number(p.service_amount || 0).toLocaleString('en-IN')} / Prod ₹
                            {Number(p.product_amount || 0).toLocaleString('en-IN')}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-amber-700">
                        {Number(p.service_discount || 0) + Number(p.product_discount || 0) > 0 ? (
                          <div>
                            <div className="font-bold">
                              ₹
                              {(
                                Number(p.service_discount || 0) + Number(p.product_discount || 0)
                              ).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              Svc ₹{Number(p.service_discount || 0).toLocaleString('en-IN')} / Prod ₹
                              {Number(p.product_discount || 0).toLocaleString('en-IN')}
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        {comms.length === 0 ? (
                          <span className="text-slate-400">—</span>
                        ) : (
                          <div className="space-y-0.5">
                            {comms.map((c, idx) => (
                              <div key={idx} className="text-[10px] text-slate-600">
                                <span className="font-semibold text-slate-800">{c.name || 'Partner'}:</span>{' '}
                                <span className="font-mono text-emerald-700 font-bold">
                                  ₹{Number(c.commission_amount || 0).toFixed(2)}
                                </span>{' '}
                                <span className="text-slate-400">
                                  (Svc {c.service_percentage ?? c.percentage ?? 0}% / Prod {c.product_percentage ?? 0}%)
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-slate-600">
                        ₹{Number(p.balance_remaining || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-2.5 px-3 text-slate-500 italic max-w-xs truncate">
                        {p.payment_notes || '—'}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <button
                          type="button"
                          onClick={() =>
                            setReceiptModal({
                              isOpen: true,
                              payment: p,
                              type: 'payment',
                            })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors cursor-pointer"
                          title="View / Print Payment Receipt"
                        >
                          <Printer className="w-3 h-3 text-emerald-600" />
                          <span>Receipt</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Appointment & Payment Receipt Modal */}
      <AppointmentReceiptModal
        isOpen={receiptModal.isOpen}
        onClose={() => setReceiptModal({ isOpen: false, payment: null, type: 'payment' })}
        appointment={appointment}
        payment={receiptModal.payment}
        type={receiptModal.type}
      />
    </div>
  );
}
