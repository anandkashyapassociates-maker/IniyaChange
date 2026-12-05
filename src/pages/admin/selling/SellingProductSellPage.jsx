import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  ShoppingBag,
  Plus,
  Trash2,
  Printer,
  Search,
  RefreshCw,
  User,
  Package,
  IndianRupee,
  CheckCircle2,
  Calendar,
  Boxes,
  Receipt,
  Sparkles,
  CreditCard,
  Users,
  Percent,
  ChevronDown,
} from 'lucide-react';
import DataTable from '../../../components/DataTable';
import PatientSelectDropdown from '../../../components/admin/PatientSelectDropdown';
import ProductSaleReceiptModal from '../../../components/admin/ProductSaleReceiptModal';
import sellingProductService from '../../../services/sellingProductService';
import { useToast } from '../../../context/ToastContext';
import { useAdminAuth } from '../../../features/auth/AdminAuthContext';

export default function SellingProductSellPage() {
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
  const [openDropdownIdx, setOpenDropdownIdx] = useState(null);
  const [partnerSearch, setPartnerSearch] = useState('');
  const [saleDate, setSaleDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [paymentMode, setPaymentMode] = useState('cash');
  const [discountPercent, setDiscountPercent] = useState('0');
  const [taxPercent, setTaxPercent] = useState('0');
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

  // Sales History State
  const [sales, setSales] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [metrics, setMetrics] = useState({
    total_sales: 0,
    today_sales: 0,
    total_units_sold: 0,
    total_revenue: 0,
    today_revenue: 0,
  });
  const [isLoadingSales, setIsLoadingSales] = useState(true);
  const [filterSearch, setFilterSearch] = useState('');
  const [filterCustomerId, setFilterCustomerId] = useState('');
  const [filterProductId, setFilterProductId] = useState('');
  const [filterPaymentMode, setFilterPaymentMode] = useState('all');
  const [page, setPage] = useState(1);

  const fetchSaleOptions = useCallback(async () => {
    setIsLoadingOptions(true);
    try {
      const res = await sellingProductService.getSaleOptions();
      const clins = res?.clinics || [];
      setCustomers(res?.customers || []);
      setProducts(res?.products || []);
      setClinics(clins);

      const salesList = (res?.sales_members || []).map((m) => ({
        uid: `sales_team:${m.id}`,
        partner_type: 'sales_team',
        partner_id: m.id,
        name: m.name || 'Unnamed',
        code: m.sales_code || '',
        phone: m.mobile || '',
        badge: 'Sales Team',
      }));
      const staffList = (res?.staff || []).map((s) => ({
        uid: `staff:${s.id}`,
        partner_type: 'staff',
        partner_id: s.id,
        name: s.name || 'Unnamed',
        code: s.staff_code || '',
        phone: s.mobile || '',
        badge: 'Staff',
      }));
      setPartnerOptions([...salesList, ...staffList]);

      if (user?.clinic_id) {
        setClinicId(String(user.clinic_id));
      } else if (clins.length === 1) {
        setClinicId((prev) => prev || String(clins[0].id));
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load patients and selling products.');
    } finally {
      setIsLoadingOptions(false);
    }
  }, [user?.clinic_id, toast]);

  const fetchSalesHistory = useCallback(async () => {
    setIsLoadingSales(true);
    try {
      const params = { page, per_page: 10 };
      if (filterSearch.trim()) params.search = filterSearch.trim();
      if (filterCustomerId) params.customer_id = filterCustomerId;
      if (filterProductId) params.product_id = filterProductId;
      if (filterPaymentMode !== 'all') params.payment_mode = filterPaymentMode;

      const res = await sellingProductService.getSales(params);
      setSales(res?.data || []);
      setPagination(res?.pagination || null);
      if (res?.metrics) setMetrics(res.metrics);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load product sales history.');
    } finally {
      setIsLoadingSales(false);
    }
  }, [page, filterSearch, filterCustomerId, filterProductId, filterPaymentMode, toast]);

  useEffect(() => {
    fetchSaleOptions();
  }, [fetchSaleOptions]);

  useEffect(() => {
    fetchSalesHistory();
  }, [fetchSalesHistory]);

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
      const defaultPrice = Number((Number(product.mrp || 0) > 0 ? product.mrp : product.selling_price) || 0);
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
          discount: 0,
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
        return { ...item, [field]: value };
      })
    );
  };

  const removeCartItem = (index) => {
    setCartItems((prev) => prev.filter((_, idx) => idx !== index));
  };

  // Totals
  const subtotal = useMemo(
    () =>
      cartItems.reduce((sum, item) => {
        const qty = Number(item.quantity || 0);
        const price = Number(item.unit_price || 0);
        const disc = Number(item.discount || 0);
        return sum + Math.max(0, qty * price - disc);
      }, 0),
    [cartItems]
  );

  const discountRupees = useMemo(() => {
    const pct = Math.min(100, Math.max(0, Number(discountPercent || 0)));
    return Math.round(subtotal * (pct / 100) * 100) / 100;
  }, [subtotal, discountPercent]);

  const taxRupees = useMemo(() => {
    const pct = Math.max(0, Number(taxPercent || 0));
    const taxableBase = Math.max(0, subtotal - discountRupees);
    return Math.round(taxableBase * (pct / 100) * 100) / 100;
  }, [subtotal, discountRupees, taxPercent]);

  const grandTotal = useMemo(() => {
    return Math.max(0, subtotal - discountRupees + taxRupees);
  }, [subtotal, discountRupees, taxRupees]);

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

    // Build sales_partners commission payload from filled rows
    const filledPartners = [];
    for (const row of salesPartnerRows) {
      const hasPct = row.productPercentage !== '' && row.productPercentage !== null;
      if (!row.partnerUid && !hasPct) {
        continue;
      }
      if (!row.partnerUid) {
        toast.warning('Please select a Sales Partner for all commission rows.');
        return;
      }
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
        discount_percent: Number(discountPercent || 0),
        tax_percent: Number(taxPercent || 0),
        discount_amount: discountRupees,
        tax_amount: taxRupees,
        paid_amount: paidAmount !== '' ? Number(paidAmount) : grandTotal,
        notes: notes.trim() || null,
        items: cartItems.map((item) => ({
          product_id: Number(item.product_id),
          quantity: Number(item.quantity),
          unit_price: Number(item.unit_price || 0),
          discount: Number(item.discount || 0),
        })),
      };

      const res = await sellingProductService.createSale(payload);
      toast.success(res.message || 'Product sold & receipt generated! Stock automatically deducted.');

      // Reset cart & refresh options + sales history
      setCartItems([]);
      setCustomerId('');
      setSalesPartnerRows([{ partnerUid: '', productPercentage: '' }]);
      setOpenDropdownIdx(null);
      setPartnerSearch('');
      setDiscountPercent('0');
      setTaxPercent('0');
      setPaidAmount('');
      setPaidManuallyEdited(false);
      setNotes('');

      if (res.sale) {
        setReceiptModal({ isOpen: true, sale: res.sale });
      }

      fetchSaleOptions();
      fetchSalesHistory();
    } catch (err) {
      const firstErr = err.response?.data?.errors
        ? Object.values(err.response.data.errors).flat()[0]
        : null;
      toast.error(firstErr || err.response?.data?.message || 'Failed to complete product sale.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const salesColumns = [
    {
      header: 'SR. NO.',
      className: 'w-[65px] text-center',
      render: (_, index) => (
        <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-slate-100 text-slate-600 font-mono text-[11px] font-semibold">
          {(pagination?.from || 1) + index}
        </span>
      ),
    },
    {
      header: 'RECEIPT & DATE',
      className: 'w-[15%]',
      render: (s) => (
        <div>
          <span className="text-xs font-mono font-bold text-emerald-700 block">
            {s.receipt_number}
          </span>
          <span className="text-[10px] text-slate-400 font-mono">
            {s.sale_number} •{' '}
            {s.sale_date
              ? new Date(s.sale_date).toLocaleDateString('en-GB', {
                  day: '2-digit',
                  month: 'short',
                  year: 'numeric',
                })
              : '—'}
          </span>
        </div>
      ),
    },
    {
      header: 'PATIENT DETAILS',
      className: 'w-[16%]',
      render: (s) => (
        <div className="min-w-0">
          <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5 truncate">
            <User className="w-3.5 h-3.5 text-blue-600 shrink-0" />
            <span className="truncate">{s.customer?.name || 'Patient'}</span>
          </span>
          <span className="text-[11px] text-slate-500 font-mono block pl-5">
            {s.customer?.mobile || '—'}
          </span>
        </div>
      ),
    },
    {
      header: 'PRODUCTS SOLD (AUTO LESS)',
      className: 'w-[22%]',
      render: (s) => (
        <div className="flex flex-wrap gap-1.5">
          {(s.items || []).map((item) => (
            <span
              key={item.id}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200/80 text-[11px] font-medium"
            >
              <Package className="w-3 h-3 text-emerald-600 shrink-0" />
              <span>{item.product_name}</span>
              <strong className="font-mono text-emerald-900">
                × {item.quantity} {item.business_unit || ''}
              </strong>
            </span>
          ))}
        </div>
      ),
    },
    {
      header: 'TOTAL & PAID',
      className: 'w-[13%]',
      render: (s) => (
        <div className="font-mono text-xs">
          <span className="font-black text-slate-900 block">
            ₹{Number(s.total_amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </span>
          <span className="text-[10px] text-emerald-700">
            Paid: ₹{Number(s.paid_amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </span>
        </div>
      ),
    },
    {
      header: 'PAYMENT',
      className: 'w-[10%]',
      render: (s) => (
        <div className="space-y-1">
          <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-mono text-[10px] font-bold uppercase">
            {s.payment_mode}
          </span>
          <span
            className={`block w-fit px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
              s.payment_status === 'paid'
                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                : 'bg-amber-50 text-amber-700 border border-amber-200'
            }`}
          >
            {s.payment_status}
          </span>
        </div>
      ),
    },
    {
      header: 'PARTNER & COMM.',
      className: 'w-[13%]',
      render: (s) => {
        const comms = Array.isArray(s.sales_partner_commissions) ? s.sales_partner_commissions : [];
        if (comms.length > 0) {
          return (
            <div className="space-y-0.5">
              {comms.map((c, idx) => (
                <div key={idx} className="text-[10px] text-slate-600 leading-tight">
                  <span className="font-semibold text-slate-800">{c.name || 'Partner'}:</span>{' '}
                  <span className="font-mono font-bold text-emerald-700">
                    ₹{Number(c.commission_amount || c.product_commission_amount || 0).toFixed(2)}
                  </span>{' '}
                  <span className="text-slate-400">({c.product_percentage ?? 0}%)</span>
                </div>
              ))}
            </div>
          );
        }
        if (s.sales_member || s.salesMember) {
          const sm = s.sales_member || s.salesMember;
          return <span className="text-[11px] font-medium text-slate-700">{sm.name}</span>;
        }
        return <span className="text-slate-400 text-xs">—</span>;
      },
    },
    {
      header: 'RECEIPT',
      className: 'w-[11%] text-right',
      render: (s) => (
        <button
          onClick={() => setReceiptModal({ isOpen: true, sale: s })}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-600 text-indigo-700 hover:text-white border border-indigo-200 text-xs font-semibold transition-all cursor-pointer whitespace-nowrap"
        >
          <Printer className="w-3.5 h-3.5" />
          <span>View Receipt</span>
        </button>
      ),
    },
  ];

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
            Product Sell (Patient-Wise)
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Sell Retail Products (from Inventory Management) to patients, generate official receipts, and automatically deduct sold quantities from Stock Ledger.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Link
            to="/admin/inventory/stocks"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 shadow-2xs"
          >
            <Boxes className="w-4 h-4 text-emerald-600" />
            <span>Stock Ledger</span>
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
              <h2 className="text-sm font-bold text-slate-900">New Patient Product Sale</h2>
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
                return (
                  <option key={p.id} value={p.id} disabled={avail <= 0}>
                    {p.product_name} {catPath ? `(${catPath})` : ''} — ₹{price.toFixed(2)} | Stock: {avail} {p.business_unit}{' '}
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
              <table className="w-full text-left border-collapse text-xs min-w-[700px]">
                <thead>
                  <tr className="bg-slate-100 border-b border-slate-200 text-[10px] font-bold uppercase text-slate-600">
                    <th className="py-2.5 px-3">Product</th>
                    <th className="py-2.5 px-3 text-center">Available</th>
                    <th className="py-2.5 px-3 text-center w-28">Sell Qty</th>
                    <th className="py-2.5 px-3 text-right w-32">Unit Price (₹)</th>
                    <th className="py-2.5 px-3 text-right w-28">Discount (₹)</th>
                    <th className="py-2.5 px-3 text-right">Line Total</th>
                    <th className="py-2.5 px-3 text-center w-14">Remove</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {cartItems.map((item, idx) => {
                    const lineTotal = Math.max(
                      0,
                      Number(item.quantity || 0) * Number(item.unit_price || 0) - Number(item.discount || 0)
                    );
                    return (
                      <tr key={item.product_id}>
                        <td className="py-2.5 px-3">
                          <span className="font-bold text-slate-900 block">{item.product_name}</span>
                          <span className="text-[10px] text-slate-500">
                            {[item.category_name, item.sub_category_name, item.brand_name].filter(Boolean).join(' • ')}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono text-emerald-700 font-semibold">
                          {item.available_stock} {item.business_unit}
                        </td>
                        <td className="py-2.5 px-3">
                          <input
                            type="number"
                            min="1"
                            max={item.available_stock}
                            value={item.quantity}
                            onChange={(e) => updateCartItem(idx, 'quantity', e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-center font-mono font-bold"
                          />
                        </td>
                        <td className="py-2.5 px-3">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={item.unit_price}
                            onChange={(e) => updateCartItem(idx, 'unit_price', e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-right font-mono font-bold"
                          />
                        </td>
                        <td className="py-2.5 px-3">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={item.discount}
                            onChange={(e) => updateCartItem(idx, 'discount', e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-right font-mono"
                          />
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-black text-slate-900">
                          ₹{lineTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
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

        {/* Sales Partner & Product Commission */}
        <div className="p-4 rounded-2xl bg-slate-50/90 border border-slate-200/80 space-y-3 text-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-slate-200/80">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shadow-xs">
                <Users className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  Sales Partner &amp; Product Commission <span className="text-slate-400 font-normal normal-case">(Optional)</span>
                </h3>
                <p className="text-[11px] text-slate-500">
                  Select Sales Partner / Staff and assign Product Commission (%) on paid product amount.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setSalesPartnerRows((prev) => [...prev, { partnerUid: '', productPercentage: '' }]);
                setOpenDropdownIdx(null);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-xl transition-colors cursor-pointer w-fit"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Sales Partner</span>
            </button>
          </div>

          <div className="space-y-2.5">
            {salesPartnerRows.map((row, idx) => {
              const selectedPartner = partnerOptions.find((p) => p.uid === row.partnerUid) || null;
              const prodPctVal = parseFloat(row.productPercentage) || 0;
              const prodCommissionRupees = (commissionBaseAmount * prodPctVal) / 100;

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
                  className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start bg-white p-3.5 rounded-2xl border border-slate-200"
                >
                  {/* Searchable Sales Partner Selector */}
                  <div className="md:col-span-6 relative">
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
                          : isLoadingOptions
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
            })}
          </div>
        </div>

        {/* Billing Summary & Submit */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-end">
          <div className="lg:col-span-6 space-y-3">
            <div>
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

            <div className="grid grid-cols-3 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Extra Discount (%)</label>
                <div className="relative">
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    value={discountPercent}
                    onChange={(e) => setDiscountPercent(e.target.value)}
                    className="w-full pl-3 pr-7 py-2 rounded-xl border border-slate-200 bg-slate-50 font-mono"
                  />
                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-bold text-slate-400">%</span>
                </div>
                <span className="block text-[10px] font-mono text-rose-600 mt-1">
                  - ₹{discountRupees.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Tax / GST (%)</label>
                <div className="relative">
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    value={taxPercent}
                    onChange={(e) => setTaxPercent(e.target.value)}
                    className="w-full pl-3 pr-7 py-2 rounded-xl border border-slate-200 bg-slate-50 font-mono"
                  />
                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-bold text-slate-400">%</span>
                </div>
                <span className="block text-[10px] font-mono text-slate-500 mt-1">
                  + ₹{taxRupees.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Paid Amount (₹)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={paidAmount}
                  onChange={(e) => {
                    setPaidManuallyEdited(true);
                    setPaidAmount(e.target.value);
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50/50 font-mono font-bold text-emerald-800"
                />
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-2xl bg-slate-900 text-white">
            <div>
              <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold block">
                Total Payable Amount ({cartItems.length} {cartItems.length === 1 ? 'Item' : 'Items'})
              </span>
              <div className="text-2xl font-black font-mono text-emerald-400 flex items-center gap-1 mt-0.5">
                <IndianRupee className="w-5 h-5" />
                <span>{grandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting || cartItems.length === 0 || !customerId}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 text-white text-xs font-bold shadow-lg cursor-pointer disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{isSubmitting ? 'Processing Sale...' : 'Complete Sale & Generate Receipt'}</span>
            </button>
          </div>
        </div>
      </form>

      {/* SECTION 2: PATIENT-WISE PRODUCT SELL HISTORY */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold font-display text-slate-900">
              Patient-Wise Product Sales &amp; Receipts
            </h2>
            <p className="text-xs text-slate-500">
              View which products were sold to each patient and reprint receipts anytime.
            </p>
          </div>
          <button
            onClick={fetchSalesHistory}
            disabled={isLoadingSales}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer self-start"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoadingSales ? 'animate-spin' : ''}`} />
            <span>Refresh History</span>
          </button>
        </div>

        {/* Sales Metrics */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="p-4 rounded-2xl bg-white border border-slate-200/80 shadow-2xs">
            <span className="text-[10px] font-bold uppercase text-slate-400">Total Receipts</span>
            <p className="text-xl font-black font-mono text-slate-900 mt-1">{metrics.total_sales}</p>
          </div>
          <div className="p-4 rounded-2xl bg-white border border-blue-200/80 shadow-2xs">
            <span className="text-[10px] font-bold uppercase text-blue-600">Today&apos;s Sales</span>
            <p className="text-xl font-black font-mono text-blue-700 mt-1">{metrics.today_sales}</p>
          </div>
          <div className="p-4 rounded-2xl bg-white border border-amber-200/80 shadow-2xs">
            <span className="text-[10px] font-bold uppercase text-amber-600">Total Units Sold</span>
            <p className="text-xl font-black font-mono text-amber-700 mt-1">{metrics.total_units_sold}</p>
          </div>
          <div className="p-4 rounded-2xl bg-white border border-emerald-200/80 shadow-2xs">
            <span className="text-[10px] font-bold uppercase text-emerald-600">Total Sales Revenue</span>
            <p className="text-xl font-black font-mono text-emerald-700 mt-1">
              ₹{Number(metrics.total_revenue || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </p>
          </div>
        </div>

        {/* History Filters */}
        <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-2xs grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-center">
          <div className="lg:col-span-4 relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search receipt #, patient name, product..."
              value={filterSearch}
              onChange={(e) => {
                setFilterSearch(e.target.value);
                setPage(1);
              }}
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div className="lg:col-span-3">
            <select
              value={filterCustomerId}
              onChange={(e) => {
                setFilterCustomerId(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50/50"
            >
              <option value="">All Patients</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.mobile})
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-3">
            <select
              value={filterProductId}
              onChange={(e) => {
                setFilterProductId(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50/50"
            >
              <option value="">All Products</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.product_name}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <select
              value={filterPaymentMode}
              onChange={(e) => {
                setFilterPaymentMode(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50/50"
            >
              <option value="all">All Payment Modes</option>
              <option value="cash">Cash</option>
              <option value="upi">UPI</option>
              <option value="card">Card</option>
              <option value="bank_transfer">Bank Transfer</option>
            </select>
          </div>
        </div>

        <DataTable
          columns={salesColumns}
          data={sales}
          pagination={pagination}
          onPageChange={setPage}
          isLoading={isLoadingSales}
          emptyMessage="No patient product sales recorded yet."
        />
      </div>

      {/* Receipt Modal */}
      <ProductSaleReceiptModal
        isOpen={receiptModal.isOpen}
        onClose={() => setReceiptModal({ isOpen: false, sale: null })}
        sale={receiptModal.sale}
      />
    </div>
  );
}
