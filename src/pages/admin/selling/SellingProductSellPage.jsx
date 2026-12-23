import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ShoppingBag,
  Plus,
  Trash2,
  Search,
  IndianRupee,
  CheckCircle2,
  Calendar,
  Receipt,
  Sparkles,
  CreditCard,
  Users,
  Percent,
  ChevronDown,
  History,
  X,
} from 'lucide-react';
import PatientSelectDropdown from '../../../components/admin/PatientSelectDropdown';
import ProductSaleReceiptModal from '../../../components/admin/ProductSaleReceiptModal';
import sellingProductService, { mapSalePartnerOptions } from '../../../services/sellingProductService';
import { useToast } from '../../../context/ToastContext';
import { useAdminAuth } from '../../../features/auth/AdminAuthContext';

export default function SellingProductSellPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const { user } = useAdminAuth();

  // Options
  const [customers, setCustomers] = useState([]);
  const [products, setProducts] = useState([]);
  const [clinics, setClinics] = useState([]);
  const [partnerOptions, setPartnerOptions] = useState([]);
  const [isLoadingOptions, setIsLoadingOptions] = useState(true);

  // New Sale Form State
  const [clinicId, setClinicId] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [salesPartnerRows, setSalesPartnerRows] = useState([
    { partnerUid: '', productPercentage: '' },
  ]);
  const [commissionMode, setCommissionMode] = useState(null); // null | 'give' | 'none'
  const [isCommissionModalOpen, setIsCommissionModalOpen] = useState(false);
  const [openDropdownIdx, setOpenDropdownIdx] = useState(null);
  const [partnerSearch, setPartnerSearch] = useState('');
  const [saleDate, setSaleDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [paymentMode, setPaymentMode] = useState('cash');
  const [paidAmount, setPaidAmount] = useState('');
  const [paidManuallyEdited, setPaidManuallyEdited] = useState(false);
  const [notes, setNotes] = useState('');

  // Product picker & cart
  const [selectedProductId, setSelectedProductId] = useState('');
  const [cartItems, setCartItems] = useState([]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Receipt Modal
  const [receiptModal, setReceiptModal] = useState({
    isOpen: false,
    sale: null,
  });

  const fetchSaleOptions = useCallback(async () => {
    setIsLoadingOptions(true);
    try {
      const res = await sellingProductService.getSaleOptions();
      const clins = res?.clinics || [];
      setCustomers(res?.customers || []);
      setProducts(res?.products || []);
      setClinics(clins);
      setPartnerOptions(mapSalePartnerOptions(res, { staffOnly: true }));

      if (user?.clinic_id) {
        setClinicId(String(user.clinic_id));
      } else if (clins.length === 1) {
        setClinicId((prev) => prev || String(clins[0].id));
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load patients and retail products.');
    } finally {
      setIsLoadingOptions(false);
    }
  }, [user?.clinic_id, toast]);

  useEffect(() => {
    fetchSaleOptions();
  }, [fetchSaleOptions]);

  const selectedCustomer = useMemo(
    () => customers.find((c) => String(c.id) === String(customerId)) || null,
    [customers, customerId]
  );

  // Add product to cart
  const handleAddProductToCart = () => {
    if (!selectedProductId) {
      toast.warning('Please select a product to add.');
      return;
    }

    const product = products.find((p) => String(p.id) === String(selectedProductId));
    if (!product) return;

    const available = Number(product.quantity ?? 0);
    if (available <= 0) {
      toast.warning(`"${product.product_name}" is out of stock. Add inventory in Stock Ledger first.`);
      return;
    }

    const existingIndex = cartItems.findIndex((item) => String(item.product_id) === String(product.id));
    if (existingIndex >= 0) {
      const currentQty = Number(cartItems[existingIndex].quantity || 0);
      if (currentQty + 1 > available) {
        toast.warning(`Cannot exceed available stock (${available} ${product.business_unit}) for "${product.product_name}".`);
        return;
      }
      setCartItems((prev) =>
        prev.map((item, idx) => (idx === existingIndex ? { ...item, quantity: currentQty + 1 } : item))
      );
    } else {
      const defaultPrice = Number((Number(product.selling_price || 0) > 0 ? product.selling_price : product.mrp) || 0);
      setCartItems((prev) => [
        ...prev,
        {
          product_id: product.id,
          product_name: product.product_name,
          business_unit: product.business_unit || 'Piece',
          available_stock: available,
          category_name: product.category?.name || '',
          sub_category_name: product.sub_category?.name || product.subCategory?.name || '',
          brand_name: product.brand?.name || '',
          quantity: 1,
          unit_price: defaultPrice,
          gst_percentage:
            product.gst_percentage !== null && product.gst_percentage !== undefined
              ? Number(product.gst_percentage)
              : 0,
          discount_percent: 0,
        },
      ]);
    }

    setSelectedProductId('');
  };

  const updateCartItem = (index, field, value) => {
    setCartItems((prev) =>
      prev.map((item, idx) => {
        if (idx !== index) return item;
        if (field === 'quantity') {
          let num = parseInt(value, 10);
          if (isNaN(num) || num < 1) num = 1;
          if (num > item.available_stock) {
            toast.warning(`Only ${item.available_stock} ${item.business_unit} available for "${item.product_name}".`);
            num = item.available_stock;
          }
          return { ...item, quantity: num };
        }
        if (field === 'discount_percent') {
          if (value === '') return { ...item, discount_percent: '' };
          const pct = parseFloat(value);
          if (!Number.isNaN(pct)) {
            if (pct < 0) return { ...item, discount_percent: 0 };
            if (pct > 100) return { ...item, discount_percent: 100 };
          }
          return { ...item, discount_percent: value };
        }
        return { ...item, [field]: value };
      })
    );
  };

  const removeCartItem = (index) => {
    setCartItems((prev) => prev.filter((_, idx) => idx !== index));
  };

  const getItemDiscountAmount = useCallback((item) => {
    const gross = Number(item.quantity || 0) * Number(item.unit_price || 0);
    const pct = Math.min(100, Math.max(0, Number(item.discount_percent || 0)));
    return Number(((gross * pct) / 100).toFixed(2));
  }, []);

  const getItemGstAmount = useCallback(
    (item) => {
      const gross = Number(item.quantity || 0) * Number(item.unit_price || 0);
      const discAmt = getItemDiscountAmount(item);
      const afterDisc = Math.max(0, gross - discAmt);
      const gstPct = Math.max(0, Number(item.gst_percentage || 0));
      return Number(((afterDisc * gstPct) / 100).toFixed(2));
    },
    [getItemDiscountAmount]
  );

  // Totals
  const totalDiscountAmount = useMemo(
    () =>
      Number(
        cartItems.reduce((sum, item) => sum + getItemDiscountAmount(item), 0).toFixed(2)
      ),
    [cartItems, getItemDiscountAmount]
  );

  const subtotal = useMemo(
    () =>
      Number(
        cartItems
          .reduce((sum, item) => {
            const gross = Number(item.quantity || 0) * Number(item.unit_price || 0);
            const discAmt = getItemDiscountAmount(item);
            return sum + Math.max(0, Number((gross - discAmt).toFixed(2)));
          }, 0)
          .toFixed(2)
      ),
    [cartItems, getItemDiscountAmount]
  );

  const totalGstAmount = useMemo(
    () =>
      Number(
        cartItems.reduce((sum, item) => sum + getItemGstAmount(item), 0).toFixed(2)
      ),
    [cartItems, getItemGstAmount]
  );

  const itemsGrandTotal = useMemo(
    () => Number((subtotal + totalGstAmount).toFixed(2)),
    [subtotal, totalGstAmount]
  );

  const effectiveGstRate = useMemo(() => {
    if (subtotal > 0) {
      return Number(((totalGstAmount / subtotal) * 100).toFixed(4));
    }
    return 0;
  }, [subtotal, totalGstAmount]);

  // Editable Final Payable Amount (decoupled from items once manually edited)
  const [payableBeforeGst, setPayableBeforeGst] = useState('0.00');
  const [payableAfterGst, setPayableAfterGst] = useState('0.00');
  const [isPayableManuallyEdited, setIsPayableManuallyEdited] = useState(false);

  useEffect(() => {
    if (!isPayableManuallyEdited) {
      setPayableBeforeGst(subtotal.toFixed(2));
      setPayableAfterGst(itemsGrandTotal.toFixed(2));
    }
  }, [subtotal, itemsGrandTotal, isPayableManuallyEdited]);

  const handlePayableBeforeGstChange = (rawVal) => {
    setIsPayableManuallyEdited(true);
    setPayableBeforeGst(rawVal);
    if (rawVal === '' || rawVal === null) {
      setPayableAfterGst('');
      return;
    }
    const beforeNum = Number(rawVal);
    if (!Number.isNaN(beforeNum) && beforeNum >= 0) {
      const afterNum = Number((beforeNum * (1 + effectiveGstRate / 100)).toFixed(2));
      setPayableAfterGst(afterNum.toFixed(2));
    }
  };

  const handlePayableAfterGstChange = (rawVal) => {
    setIsPayableManuallyEdited(true);
    setPayableAfterGst(rawVal);
    if (rawVal === '' || rawVal === null) {
      setPayableBeforeGst('');
      return;
    }
    const afterNum = Number(rawVal);
    if (!Number.isNaN(afterNum) && afterNum >= 0) {
      const beforeNum = effectiveGstRate > 0
        ? Number((afterNum / (1 + effectiveGstRate / 100)).toFixed(2))
        : Number(afterNum.toFixed(2));
      setPayableBeforeGst(beforeNum.toFixed(2));
    }
  };

  const handleResetPayableToItems = () => {
    setIsPayableManuallyEdited(false);
    setPayableBeforeGst(subtotal.toFixed(2));
    setPayableAfterGst(itemsGrandTotal.toFixed(2));
  };

  const editablePayableGstAmount = useMemo(() => {
    const b = Number(payableBeforeGst || 0);
    const a = Number(payableAfterGst || 0);
    if (Number.isNaN(b) || Number.isNaN(a)) return 0;
    return Number(Math.max(0, a - b).toFixed(2));
  }, [payableBeforeGst, payableAfterGst]);

  const grandTotal = useMemo(() => {
    const val = Number(payableAfterGst || 0);
    return Number.isNaN(val) ? 0 : Math.max(0, Number(val.toFixed(2)));
  }, [payableAfterGst]);

  const commissionBaseAmount = useMemo(() => {
    if (paidAmount !== '' && paidAmount !== null && !Number.isNaN(Number(paidAmount))) {
      return Math.max(0, Number(paidAmount));
    }
    return grandTotal;
  }, [paidAmount, grandTotal]);

  useEffect(() => {
    if (!paidManuallyEdited) {
      setPaidAmount(grandTotal > 0 ? grandTotal.toFixed(2) : '');
    }
  }, [grandTotal, paidManuallyEdited]);

  const handleCompleteSale = async (e) => {
    e.preventDefault();
    if (!customerId) {
      toast.warning('Please select a patient.');
      return;
    }
    if (cartItems.length === 0) {
      toast.warning('Please add at least one retail product.');
      return;
    }

    for (const item of cartItems) {
      if (Number(item.quantity) > Number(item.available_stock)) {
        toast.error(`Insufficient stock for "${item.product_name}".`);
        return;
      }
    }

    // Mandatory commission choice: either give commission to at least one staff OR choose No Staff's Commission
    const committedRows = salesPartnerRows.slice(0, -1).filter((r) => r.partnerUid);
    if (committedRows.length === 0 && commissionMode !== 'none') {
      toast.warning('Please click "Add Commission" to select Give Staff\'s Commission or No Staff\'s Commission.');
      return;
    }

    // Build sales_partners commission payload from filled rows (no duplicate partners)
    const filledPartners = [];
    const seenPartnerUids = new Set();
    const rowsToSubmit = commissionMode === 'none' ? [] : committedRows;
    for (const row of rowsToSubmit) {
      const hasPct = row.productPercentage !== '' && row.productPercentage !== null;
      if (!row.partnerUid && !hasPct) {
        continue;
      }
      if (!row.partnerUid) {
        toast.warning('Please select a Partner for all commission rows.');
        return;
      }
      if (seenPartnerUids.has(row.partnerUid)) {
        toast.warning('Same staff partner cannot be selected more than once.');
        return;
      }
      seenPartnerUids.add(row.partnerUid);
      const prodPct = parseFloat(row.productPercentage || 0);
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
          product_percentage: prodPct,
        });
      }
    }

    setIsSubmitting(true);
    try {
      const firstSalesTeam = filledPartners.find((p) => p.partner_type === 'sales_team');
      const payload = {
        clinic_id: clinicId ? Number(clinicId) : undefined,
        customer_id: Number(customerId),
        sales_member_id: firstSalesTeam ? Number(firstSalesTeam.partner_id) : null,
        sales_partners: filledPartners.length > 0 ? filledPartners : undefined,
        sale_date: saleDate,
        payment_mode: paymentMode,
        discount_percent: 0,
        tax_percent: 0,
        discount_amount: 0,
        tax_amount: editablePayableGstAmount,
        is_custom_pricing: true,
        custom_subtotal: Number(Number(payableBeforeGst || 0).toFixed(2)),
        custom_tax_amount: editablePayableGstAmount,
        custom_total_amount: grandTotal,
        paid_amount: paidAmount !== '' ? Number(paidAmount) : grandTotal,
        notes: notes.trim() || null,
        items: cartItems.map((item) => ({
          product_id: Number(item.product_id),
          quantity: Number(item.quantity),
          unit_price: Number(item.unit_price || 0),
          gst_percentage: item.gst_percentage ?? null,
          discount: getItemDiscountAmount(item),
        })),
      };

      const res = await sellingProductService.createSale(payload);
      toast.success(res.message || 'Product sold & receipt generated! Stock automatically deducted.');

      // Reset cart & refresh options + sales history
      setCartItems([]);
      setCustomerId('');
      setSalesPartnerRows([{ partnerUid: '', productPercentage: '' }]);
      setCommissionMode(null);
      setIsCommissionModalOpen(false);
      setOpenDropdownIdx(null);
      setPartnerSearch('');
      setPaidAmount('');
      setPaidManuallyEdited(false);
      setIsPayableManuallyEdited(false);
      setPayableBeforeGst('0.00');
      setPayableAfterGst('0.00');
      setNotes('');

      navigate('/admin/selling-products/billing-history');
      return;
    } catch (err) {
      const firstErr = err.response?.data?.errors
        ? Object.values(err.response.data.errors).flat()[0]
        : null;
      toast.error(firstErr || err.response?.data?.message || 'Failed to complete product billing.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="w-full space-y-7">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-2 border-b border-slate-200/80">
        <div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200/70 text-emerald-700 text-xs font-semibold">
            <Receipt className="w-3.5 h-3.5 text-emerald-600" />
            <span>Patient-Wise Product Billing &amp; Auto Stock Deduction</span>
          </span>
          <h1 className="text-xl sm:text-2xl font-bold font-display text-slate-900 tracking-tight mt-1.5">
            Product Billing
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Create bills for retail products, assign commissions, generate printable receipts, and sync inventory automatically.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <Link
            to="/admin/selling-products/billing-history"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-xs font-semibold text-indigo-700 shadow-2xs"
          >
            <History className="w-4 h-4 text-indigo-600" />
            <span>Billing History</span>
          </Link>
        </div>
      </div>

      {/* SECTION 1: NEW PATIENT PRODUCT SALE FORM */}
      <form
        onSubmit={handleCompleteSale}
        className="bg-white rounded-3xl border border-slate-200/90 p-5 sm:p-7 shadow-xs space-y-6"
      >
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shadow-md">
              <ShoppingBag className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">New Product Billing</h2>
              <p className="text-[11px] text-slate-500 flex items-center gap-1">
                <Sparkles className="w-3 h-3 text-amber-500" />
                As soon as the receipt is generated, product quantities automatically less from Stock Ledger.
              </p>
            </div>
          </div>
        </div>

        {/* Patient, Clinic, Date, Payment Mode */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className={!user?.clinic_id && clinics.length > 0 ? 'lg:col-span-4' : 'lg:col-span-6'}>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Select Patient <span className="text-rose-500">*</span>
            </label>
            <PatientSelectDropdown
              patients={customers}
              value={customerId}
              onChange={setCustomerId}
              placeholder={isLoadingOptions ? 'Loading patients...' : '-- Search & Select Patient --'}
            />
            {selectedCustomer && (
              <div className="mt-2 p-2.5 rounded-xl bg-blue-50/70 border border-blue-200/70 text-[11px] text-slate-700 flex flex-wrap gap-x-3 gap-y-1">
                <span>
                  <strong>Patient:</strong> {selectedCustomer.name}
                </span>
                <span>
                  <strong>Mobile:</strong> {selectedCustomer.mobile}
                </span>
                {selectedCustomer.gender && <span className="capitalize">{selectedCustomer.gender}</span>}
                {selectedCustomer.age && <span>{selectedCustomer.age} yrs</span>}
              </div>
            )}
          </div>

          <div className={!user?.clinic_id && clinics.length > 0 ? 'lg:col-span-2' : 'lg:col-span-3'}>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Sale Date <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="date"
                value={saleDate}
                onChange={(e) => setSaleDate(e.target.value)}
                required
                className="w-full pl-9 pr-3 py-2.5 text-xs rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          <div className={!user?.clinic_id && clinics.length > 0 ? 'lg:col-span-3' : 'lg:col-span-3'}>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Payment Mode <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <CreditCard className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={paymentMode}
                onChange={(e) => setPaymentMode(e.target.value)}
                className="w-full pl-9 pr-3 py-2.5 text-xs rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-emerald-500 focus:outline-none"
              >
                <option value="cash">Cash</option>
                <option value="upi">UPI</option>
                <option value="card">Card</option>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="other">Other</option>
              </select>
            </div>
          </div>

          {!user?.clinic_id && clinics.length > 0 && (
            <div className="lg:col-span-3">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Clinic Branch
              </label>
              <select
                value={clinicId}
                onChange={(e) => setClinicId(e.target.value)}
                className="w-full px-3 py-2.5 text-xs rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-emerald-500 focus:outline-none"
              >
                <option value="">-- Select Clinic Branch --</option>
                {clinics.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.branch_name ? `(${c.branch_name})` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Add Product Picker */}
        <div className="p-4 rounded-2xl bg-slate-50/90 border border-slate-200/80 space-y-3">
          <label className="block text-xs font-bold text-slate-800">
            Add Retail Product(s) to Patient Bill
          </label>
          <div className="flex flex-col sm:flex-row gap-3">
            <select
              value={selectedProductId}
              onChange={(e) => setSelectedProductId(e.target.value)}
              className="flex-1 px-4 py-2.5 text-xs rounded-xl border border-slate-200 bg-white focus:border-emerald-500 focus:outline-none"
            >
              <option value="">
                {isLoadingOptions ? 'Loading retail products...' : '-- Select Retail Product --'}
              </option>
              {products.map((p) => {
                const avail = Number(p.quantity ?? 0);
                const price = Number((Number(p.mrp || 0) > 0 ? p.mrp : p.selling_price) || 0);
                const catPath = [p.category?.name, p.sub_category?.name || p.subCategory?.name, p.brand?.name]
                  .filter(Boolean)
                  .join(' › ');
                const gstTag =
                  p.gst_percentage !== null && p.gst_percentage !== undefined && Number(p.gst_percentage) > 0
                    ? ` | GST: ${Number(p.gst_percentage)}%`
                    : '';
                return (
                  <option key={p.id} value={p.id} disabled={avail <= 0}>
                    {p.product_name} {catPath ? `(${catPath})` : ''} — ₹{price.toFixed(2)}{gstTag} | Stock: {avail} {p.business_unit}{' '}
                    {avail <= 0 ? '[OUT OF STOCK]' : ''}
                  </option>
                );
              })}
            </select>
            <button
              type="button"
              onClick={handleAddProductToCart}
              className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Add Product</span>
            </button>
          </div>

          {!isLoadingOptions && products.some((p) => Number(p.quantity ?? 0) <= 0) && (
            <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 flex items-center justify-between gap-2">
              <span>
                Note: Products with <strong>0 stock</strong> are marked <strong>[OUT OF STOCK]</strong> and cannot be sold until stock is added.
              </span>
              <Link to="/admin/inventory/stocks" className="font-bold underline shrink-0">
                Add Stock in Ledger →
              </Link>
            </p>
          )}

          {/* Cart Items Table */}
          {cartItems.length > 0 && (
            <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white mt-3">
              <table className="w-full text-left border-collapse text-xs min-w-[960px]">
                <thead>
                  <tr className="bg-slate-100 border-b border-slate-200 text-[10px] font-bold uppercase text-slate-600">
                    <th className="py-2.5 px-3">Product</th>
                    <th className="py-2.5 px-3 text-center">Available</th>
                    <th className="py-2.5 px-3 text-center w-24">Sell Qty</th>
                    <th className="py-2.5 px-3 text-right w-28">Unit Price (₹)</th>
                    <th className="py-2.5 px-3 text-right">Total Price (₹)</th>
                    <th className="py-2.5 px-3 text-center w-28">Discount (%)</th>
                    <th className="py-2.5 px-3 text-right">After Disc (₹)</th>
                    <th className="py-2.5 px-3 text-center w-24">GST (%)</th>
                    <th className="py-2.5 px-3 text-right">Final Price (₹)</th>
                    <th className="py-2.5 px-3 text-center w-14">Remove</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {cartItems.map((item, idx) => {
                    const grossAmount = Number((Number(item.quantity || 0) * Number(item.unit_price || 0)).toFixed(2));
                    const itemDiscountAmt = getItemDiscountAmount(item);
                    const afterDiscount = Math.max(0, Number((grossAmount - itemDiscountAmt).toFixed(2)));
                    const itemGstAmt = getItemGstAmount(item);
                    const finalLinePrice = Number((afterDiscount + itemGstAmt).toFixed(2));
                    return (
                      <tr key={item.product_id}>
                        <td className="py-2.5 px-3">
                          <span className="font-bold text-slate-900 block">{item.product_name}</span>
                          <span className="text-[10px] text-slate-500">
                            {[item.category_name, item.sub_category_name, item.brand_name].filter(Boolean).join(' • ')}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono text-emerald-700 font-semibold whitespace-nowrap">
                          {item.available_stock} {item.business_unit}
                        </td>
                        <td className="py-2.5 px-3">
                          <input
                            type="number"
                            min="1"
                            max={item.available_stock}
                            value={item.quantity}
                            onChange={(e) => updateCartItem(idx, 'quantity', e.target.value)}
                            className="w-full px-2 py-1.5 rounded-lg border border-slate-200 text-center font-mono font-bold"
                          />
                        </td>
                        <td className="py-2.5 px-3">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={item.unit_price}
                            onChange={(e) => updateCartItem(idx, 'unit_price', e.target.value)}
                            className="w-full px-2 py-1.5 rounded-lg border border-slate-200 text-right font-mono font-bold"
                          />
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-semibold text-slate-800 whitespace-nowrap">
                          ₹{grossAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="relative">
                            <input
                              type="number"
                              min="0"
                              max="100"
                              step="0.01"
                              value={item.discount_percent}
                              onChange={(e) => updateCartItem(idx, 'discount_percent', e.target.value)}
                              placeholder="0"
                              className="w-full pl-2 pr-5 py-1.5 rounded-lg border border-slate-200 text-right font-mono font-semibold text-slate-800"
                            />
                            <Percent className="w-3 h-3 text-slate-400 absolute right-1.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          </div>
                          {itemDiscountAmt > 0 && (
                            <span className="block text-right text-[10px] font-mono font-semibold text-rose-600 mt-0.5">
                              - ₹{itemDiscountAmt.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-semibold text-slate-800 whitespace-nowrap">
                          ₹{afterDiscount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <select
                            value={['0', '5', '18'].includes(String(Number(item.gst_percentage ?? 0))) ? String(Number(item.gst_percentage ?? 0)) : String(item.gst_percentage ?? 0)}
                            onChange={(e) => updateCartItem(idx, 'gst_percentage', e.target.value)}
                            className="w-full px-2 py-1.5 rounded-lg border border-blue-200 bg-blue-50/40 text-center font-mono font-bold text-blue-800 cursor-pointer"
                          >
                            <option value="0">0%</option>
                            <option value="5">5%</option>
                            <option value="18">18%</option>
                            {!['0', '5', '18'].includes(String(Number(item.gst_percentage ?? 0))) && (
                              <option value={String(item.gst_percentage ?? 0)}>{Number(item.gst_percentage ?? 0)}%</option>
                            )}
                          </select>
                          {itemGstAmt > 0 && (
                            <span className="block text-center text-[10px] font-mono text-indigo-600 mt-0.5">
                              +₹{itemGstAmt.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-black text-emerald-800 whitespace-nowrap">
                          ₹{finalLinePrice.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <button
                            type="button"
                            onClick={() => removeCartItem(idx)}
                            className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer"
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
          )}
        </div>

        {/* Staff & Product Commission (Compact bar opening modal — same as Appointment Details) */}
        <div className="p-4 rounded-2xl bg-slate-50/90 border border-slate-200/80 space-y-2.5 text-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shadow-xs shrink-0">
                <Users className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  Staff &amp; Product Commission
                </h3>
                <p className="text-[11px] text-slate-500">
                  Select Give Staff&apos;s Commission or No Staff&apos;s Commission for this bill.
                </p>
              </div>
            </div>

            {(() => {
              const addedCount = salesPartnerRows.slice(0, -1).filter((r) => r.partnerUid).length;
              const isNoComm = addedCount === 0 && commissionMode === 'none';
              return (
                <button
                  type="button"
                  onClick={() => {
                    if (addedCount > 0 || commissionMode === null) {
                      setCommissionMode('give');
                    }
                    setIsCommissionModalOpen(true);
                  }}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer shrink-0 ${
                    addedCount > 0
                      ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600 shadow-xs'
                      : isNoComm
                        ? 'bg-slate-800 hover:bg-slate-900 text-white border-slate-800 shadow-xs'
                        : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>
                    {addedCount > 0
                      ? `Commission (${addedCount})`
                      : isNoComm
                        ? 'No Commission'
                        : 'Add Commission'}
                  </span>
                </button>
              );
            })()}
          </div>

          {salesPartnerRows.slice(0, -1).filter((r) => r.partnerUid).length === 0 && commissionMode !== 'none' && (
            <div className="px-3 py-2 rounded-xl bg-rose-50 border border-rose-200/80 text-rose-700 text-[11px] font-semibold">
              Please click &ldquo;Add Commission&rdquo; to select Give Staff&apos;s Commission or No Staff&apos;s Commission.
            </div>
          )}
        </div>

        {/* Previous inline Partner & Product Commission card hidden (now inside modal) */}
        {false && (
        <div className="p-4 rounded-2xl bg-slate-50/90 border border-slate-200/80 space-y-3 text-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-slate-200/80">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shadow-xs">
                <Users className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  Staff &amp; Product Commission <span className="text-slate-400 font-normal normal-case">(Optional)</span>
                </h3>
                <p className="text-[11px] text-slate-500">
                  Select Staff member and assign Product Commission (%) on paid product amount.
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={!salesPartnerRows[salesPartnerRows.length - 1]?.partnerUid}
              onClick={() => {
                const activeRow = salesPartnerRows[salesPartnerRows.length - 1];
                if (!activeRow?.partnerUid) return;
                const newPct = parseFloat(activeRow.productPercentage) || 0;
                if (newPct < 1) {
                  toast.error('Please enter at least 1% commission.');
                  return;
                }
                const existingPctSum = salesPartnerRows
                  .slice(0, -1)
                  .reduce((sum, r) => sum + (parseFloat(r.productPercentage) || 0), 0);
                if (existingPctSum + newPct > 100) {
                  toast.error(`Total commission cannot exceed 100% (Remaining: ${(100 - existingPctSum).toFixed(2)}%).`);
                  return;
                }
                setSalesPartnerRows((prev) => [...prev, { partnerUid: '', productPercentage: '' }]);
                setOpenDropdownIdx(null);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-xl transition-colors cursor-pointer w-fit disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Staff</span>
            </button>
          </div>

          <div className="space-y-2.5">
            {(() => {
              const idx = salesPartnerRows.length - 1;
              const row = salesPartnerRows[idx] || { partnerUid: '', productPercentage: '' };
              const selectedPartner = partnerOptions.find((p) => p.uid === row.partnerUid) || null;
              const prodPctVal = parseFloat(row.productPercentage) || 0;
              const prodCommissionRupees = (commissionBaseAmount * prodPctVal) / 100;

              const addedUids = new Set(salesPartnerRows.slice(0, -1).map((r) => r.partnerUid));
              const filteredPartners = partnerOptions.filter((p) => {
                if (addedUids.has(p.uid)) return false;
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
                  className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start bg-white p-3.5 rounded-2xl border border-slate-200"
                >
                  {/* Searchable Staff Partner Selector */}
                  <div className="md:col-span-6 relative">
                    <label className="text-[10px] font-semibold text-slate-600 block mb-1">
                      Staff Member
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
                          : isLoadingOptions
                            ? 'Loading staff...'
                            : 'Select Staff Member...'}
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
                            placeholder="Search staff name, code, phone..."
                            className="w-full text-xs bg-transparent focus:outline-hidden text-slate-800"
                          />
                        </div>
                        <div className="max-h-48 overflow-y-auto divide-y divide-slate-100">
                          {filteredPartners.length === 0 ? (
                            <div className="p-3 text-center text-[11px] text-slate-400">
                              No matching staff member found.
                            </div>
                          ) : (
                            filteredPartners.map((p) => {
                              const isSelectedElsewhere = salesPartnerRows.some(
                                (r, rIdx) => rIdx !== idx && r.partnerUid === p.uid
                              );
                              return (
                                <button
                                  key={p.uid}
                                  type="button"
                                  disabled={isSelectedElsewhere}
                                  onClick={() => {
                                    if (isSelectedElsewhere) return;
                                    setSalesPartnerRows((prev) =>
                                      prev.map((r, rIdx) => (rIdx === idx ? { ...r, partnerUid: p.uid } : r))
                                    );
                                    setOpenDropdownIdx(null);
                                    setPartnerSearch('');
                                  }}
                                  className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 ${
                                    isSelectedElsewhere
                                      ? 'bg-slate-50 text-slate-400 cursor-not-allowed opacity-65'
                                      : row.partnerUid === p.uid
                                        ? 'bg-emerald-50/80 font-bold text-emerald-800 hover:bg-emerald-50 cursor-pointer'
                                        : 'text-slate-700 hover:bg-emerald-50 cursor-pointer'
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
                                      isSelectedElsewhere
                                        ? 'bg-slate-200 text-slate-500'
                                        : p.partner_type === 'sales_team'
                                          ? 'bg-emerald-100 text-emerald-700'
                                          : 'bg-sky-100 text-sky-700'
                                    }`}
                                  >
                                    {isSelectedElsewhere ? 'Already Added' : p.badge}
                                  </span>
                                </button>
                              );
                            })
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Product Commission (%) */}
                  <div className="md:col-span-5">
                    <label className="text-[10px] font-semibold text-slate-600 block mb-1">
                      Product Commission (%)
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
                        className="w-full pl-3 pr-7 py-2 text-xs bg-white border border-slate-300 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 font-mono font-bold text-slate-800"
                      />
                      <Percent className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2" />
                    </div>
                    <div className="mt-1 text-[10px] text-slate-500 font-mono">
                      Product Comm:{' '}
                      <strong className="text-emerald-700">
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
                            : [{ partnerUid: '', productPercentage: '' }]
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
            })()}

            {/* Previously Added Staff (Compact Details List) */}
            {salesPartnerRows.length > 1 && (
              <div className="pt-2 border-t border-slate-100 space-y-2">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Added Partners ({salesPartnerRows.length - 1})
                </div>
                <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/80 bg-slate-50/40 overflow-hidden">
                  {salesPartnerRows.slice(0, -1).map((addedRow, aIdx) => {
                    const partner = partnerOptions.find((p) => p.uid === addedRow.partnerUid) || null;
                    const pct = parseFloat(addedRow.productPercentage) || 0;
                    const commAmt = (commissionBaseAmount * pct) / 100;
                    return (
                      <div
                        key={aIdx}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs hover:bg-slate-50 transition-colors"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                          <span className="font-semibold text-slate-800 truncate">
                            {partner ? partner.name : 'No Staff Selected'}
                          </span>
                          {partner?.code && (
                            <span className="text-[11px] text-slate-400 shrink-0">({partner.code})</span>
                          )}
                          {partner?.badge && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[9px] font-bold uppercase text-emerald-700 shrink-0">
                              {partner.badge}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <span className="text-[11px] font-semibold text-slate-600">
                            {pct}% <span className="text-emerald-600 font-bold">(₹{commAmt.toFixed(2)})</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setSalesPartnerRows((prev) => prev.filter((_, rIdx) => rIdx !== aIdx));
                              setOpenDropdownIdx(null);
                            }}
                            title="Remove"
                            className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
        )}

        {/* Billing Summary & Submit */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-end">
          <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-12 gap-3 text-xs items-end">
            <div className="sm:col-span-12">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Notes / Prescription Remarks <span className="text-slate-400 font-normal">(Optional)</span>
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Apply twice daily, post-facial skincare kit..."
                className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-6">
              <label className="block font-semibold text-slate-600 mb-1">
                Discounted Amount (₹)
              </label>
              <div
                className={`w-full px-3 py-2.5 rounded-xl border font-mono font-bold flex items-center justify-between ${
                  totalDiscountAmount > 0
                    ? 'border-rose-200 bg-rose-50/60 text-rose-700'
                    : 'border-slate-200 bg-slate-50/80 text-slate-500'
                }`}
              >
                <span className="text-[11px] font-sans font-medium opacity-80">Calculated</span>
                <span>
                  {totalDiscountAmount > 0 ? '- ' : ''}₹
                  {totalDiscountAmount.toLocaleString('en-IN', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </span>
              </div>
            </div>

            <div className="sm:col-span-6">
              <label className="block font-semibold text-slate-600 mb-1">Paid Amount (₹)</label>
              <input
                type="number"
                min="0"
                max={grandTotal}
                step="0.01"
                value={paidAmount}
                onChange={(e) => {
                  setPaidManuallyEdited(true);
                  const val = e.target.value;
                  if (val === '') {
                    setPaidAmount('');
                    return;
                  }
                  const num = parseFloat(val);
                  if (!Number.isNaN(num)) {
                    if (num < 0) {
                      setPaidAmount('');
                      return;
                    }
                    if (num > grandTotal) {
                      setPaidAmount(grandTotal > 0 ? grandTotal.toFixed(2) : '0');
                      return;
                    }
                  }
                  setPaidAmount(val);
                }}
                className="w-full px-3 py-2.5 rounded-xl border border-emerald-200 bg-emerald-50/50 font-mono font-bold text-emerald-800"
              />
            </div>
          </div>

          <div className="lg:col-span-6 p-4 rounded-2xl bg-slate-900 text-white space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">
                  Total Payable Amount ({cartItems.length} {cartItems.length === 1 ? 'Item' : 'Items'})
                </span>
                <span className="px-2 py-0.5 rounded-full text-[9px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                  Editable
                </span>
              </div>
              {isPayableManuallyEdited && (
                <button
                  type="button"
                  onClick={handleResetPayableToItems}
                  className="text-[11px] font-semibold text-emerald-300 hover:text-emerald-200 underline cursor-pointer"
                >
                  Reset (₹{itemsGrandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })})
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[9px] uppercase tracking-wider text-slate-400 font-bold mb-1">
                  Before GST (₹)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={payableBeforeGst}
                  onChange={(e) => handlePayableBeforeGstChange(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-slate-800 border border-slate-700 font-mono text-sm font-bold text-white focus:outline-none focus:border-emerald-400"
                />
              </div>
              <div>
                <label className="block text-[9px] uppercase tracking-wider text-slate-400 font-bold mb-1">
                  GST (₹)
                </label>
                <div className="w-full h-10 px-3 rounded-xl bg-slate-800/60 border border-slate-700/70 font-mono text-sm font-semibold text-indigo-300 flex items-center">
                  ₹{editablePayableGstAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </div>
              </div>
              <div>
                <label className="block text-[9px] uppercase tracking-wider text-emerald-300 font-bold mb-1">
                  Final Payable (₹)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={payableAfterGst}
                  onChange={(e) => handlePayableAfterGstChange(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-emerald-950/60 border-2 border-emerald-500 font-mono text-sm font-black text-emerald-300 focus:outline-none focus:border-emerald-400"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting || cartItems.length === 0 || !customerId}
              className="w-full inline-flex items-center justify-center gap-2 px-6 py-3 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 text-white text-xs font-bold shadow-lg cursor-pointer disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{isSubmitting ? 'Processing Sale...' : 'Complete Sale & Generate Receipt'}</span>
            </button>
          </div>
        </div>
      </form>

      {/* Staff Commission Modal (Exact same Give / No Staff's Commission flow as Appointment Details) */}
      {isCommissionModalOpen && (() => {
        const idx = salesPartnerRows.length - 1;
        const row = salesPartnerRows[idx] || { partnerUid: '', productPercentage: '' };
        const selectedPartner = partnerOptions.find((p) => p.uid === row.partnerUid) || null;
        const prodPctVal = parseFloat(row.productPercentage) || 0;
        const prodCommissionRupees = (commissionBaseAmount * prodPctVal) / 100;
        const addedRows = salesPartnerRows.slice(0, -1).filter((r) => r.partnerUid);
        const addedUids = new Set(addedRows.map((r) => r.partnerUid));
        const filteredPartners = partnerOptions.filter((p) => {
          if (addedUids.has(p.uid)) return false;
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
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg border border-slate-200 overflow-visible">
              <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wide">
                  Staff&apos;s Product Commission
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setIsCommissionModalOpen(false);
                    setOpenDropdownIdx(null);
                  }}
                  className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-4">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCommissionMode('give')}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                      commissionMode === 'give'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    Give Staff&apos;s Commission
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCommissionMode('none');
                      setSalesPartnerRows([{ partnerUid: '', productPercentage: '' }]);
                      setOpenDropdownIdx(null);
                    }}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                      commissionMode === 'none'
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    No Staff&apos;s Commission
                  </button>
                </div>

                {commissionMode === 'none' ? (
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 font-medium">
                    No staff commission will be assigned for this product sale.
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end p-3.5 bg-slate-50 rounded-xl border border-slate-200">
                      <div className="sm:col-span-6 relative">
                        <label className="text-[10px] font-semibold text-slate-600 block mb-1">
                          Staff Member
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            setOpenDropdownIdx((prev) => (prev === idx ? null : idx));
                            setPartnerSearch('');
                          }}
                          className="w-full px-3 py-2 text-left text-xs rounded-xl border border-slate-200 bg-white hover:border-emerald-400 flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <span className="truncate font-medium text-slate-800">
                            {selectedPartner ? `${selectedPartner.name} (${selectedPartner.code})` : 'Select Staff Member...'}
                          </span>
                          <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                        </button>

                        {openDropdownIdx === idx && (
                          <div className="absolute left-0 right-0 mt-1.5 bg-white border border-slate-200 rounded-xl shadow-xl z-50 overflow-hidden">
                            <div className="p-2 border-b border-slate-100 bg-slate-50 flex items-center gap-2">
                              <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <input
                                type="text"
                                autoFocus
                                value={partnerSearch}
                                onChange={(e) => setPartnerSearch(e.target.value)}
                                placeholder="Search staff name, code..."
                                className="w-full text-xs bg-transparent focus:outline-none text-slate-800"
                              />
                            </div>
                            <div className="max-h-48 overflow-y-auto divide-y divide-slate-100">
                              {filteredPartners.length === 0 ? (
                                <div className="px-3 py-3 text-center text-[11px] text-slate-400">
                                  No more staff members available.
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
                                    className="w-full px-3 py-2 text-left text-xs hover:bg-emerald-50 flex items-center justify-between gap-2 cursor-pointer"
                                  >
                                    <span className="font-semibold text-slate-800 truncate">
                                      {p.name} <span className="text-[10px] font-mono text-slate-400">({p.code})</span>
                                    </span>
                                    <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[9px] font-bold uppercase shrink-0">
                                      {p.badge}
                                    </span>
                                  </button>
                                ))
                              )}
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="sm:col-span-3">
                        <label className="text-[10px] font-semibold text-slate-600 block mb-1">
                          Biz Vol. (%)
                        </label>
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="0.01"
                          value={row.productPercentage}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val === '' || (!Number.isNaN(parseFloat(val)) && parseFloat(val) >= 0 && parseFloat(val) <= 100)) {
                              setSalesPartnerRows((prev) =>
                                prev.map((r, rIdx) => (rIdx === idx ? { ...r, productPercentage: val } : r))
                              );
                            }
                          }}
                          placeholder="0"
                          className="w-full px-2.5 py-2 text-xs font-mono rounded-xl border border-slate-200 bg-white focus:border-emerald-500 focus:outline-none"
                        />
                      </div>

                      <div className="sm:col-span-3">
                        <button
                          type="button"
                          disabled={!row.partnerUid}
                          onClick={() => {
                            const newPct = parseFloat(row.productPercentage) || 0;
                            if (newPct < 1) {
                              toast.error('Please enter at least 1% commission.');
                              return;
                            }
                            const existingPctSum = addedRows.reduce((sum, r) => sum + (parseFloat(r.productPercentage) || 0), 0);
                            if (existingPctSum + newPct > 100) {
                              toast.error(`Total commission cannot exceed 100% (Remaining: ${(100 - existingPctSum).toFixed(2)}%).`);
                              return;
                            }
                            setSalesPartnerRows((prev) => [...prev, { partnerUid: '', productPercentage: '' }]);
                            setOpenDropdownIdx(null);
                          }}
                          className="w-full px-3 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl disabled:opacity-50 cursor-pointer"
                        >
                          + Add
                        </button>
                      </div>
                    </div>

                    {addedRows.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Added Staff ({addedRows.length})
                        </div>
                        <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-slate-50/50 overflow-hidden">
                          {addedRows.map((addedRow, aIdx) => {
                            const partner = partnerOptions.find((p) => p.uid === addedRow.partnerUid) || null;
                            const pct = parseFloat(addedRow.productPercentage) || 0;
                            const commAmt = (commissionBaseAmount * pct) / 100;
                            return (
                              <div key={aIdx} className="px-3 py-2 flex items-center justify-between text-xs">
                                <span className="font-semibold text-slate-800 truncate">
                                  {partner ? partner.name : 'Staff'}{' '}
                                  {partner?.code && <span className="text-[10px] text-slate-400 font-mono">({partner.code})</span>}
                                </span>
                                <div className="flex items-center gap-2.5 shrink-0">
                                  <span className="text-[11px] font-mono font-semibold text-emerald-700">
                                    {pct}% Biz Volume
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSalesPartnerRows((prev) => prev.filter((_, rIdx) => rIdx !== aIdx));
                                      setOpenDropdownIdx(null);
                                    }}
                                    className="p-1 text-slate-400 hover:text-rose-600 rounded-lg cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div className="pt-2 border-t border-slate-100 flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setIsCommissionModalOpen(false);
                      setOpenDropdownIdx(null);
                    }}
                    className="px-4 py-2 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-xl cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Receipt Modal */}
      <ProductSaleReceiptModal
        isOpen={receiptModal.isOpen}
        onClose={() => setReceiptModal({ isOpen: false, sale: null })}
        sale={receiptModal.sale}
      />
    </div>
  );
}
