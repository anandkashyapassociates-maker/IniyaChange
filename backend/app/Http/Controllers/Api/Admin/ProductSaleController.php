<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Models\AdminActivityLog;
use App\Models\Clinic;
use App\Models\Customer;
use App\Models\InventoryProduct;
use App\Models\InventoryStockLog;
use App\Models\Payout;
use App\Models\ProductSale;
use App\Models\ProductSaleItem;
use App\Models\ProductSalePayment;
use App\Models\SalesMember;
use App\Models\Staff;
use App\Support\StaffPermissionCatalog;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class ProductSaleController extends Controller
{
    /**
     * Dropdown options for Patient Product Sell POS & filters.
     */
    public function options(Request $request): JsonResponse
    {
        $user = $request->user();
        $clinicId = $user?->clinic_id;

        $customers = Customer::where('is_active', true)
            ->select('id', 'name', 'mobile', 'email', 'gender', 'age', 'address')
            ->orderBy('name', 'asc')
            ->get();

        $productsQuery = InventoryProduct::where('status', 'active')
            ->whereHas('category', function ($q) {
                $q->where('slug', 'like', '%retail%')
                    ->orWhere('name', 'like', '%retail%');
            })
            ->with([
                'category:id,name,slug',
                'subCategory:id,parent_id,name',
                'brand:id,name',
                'clinic:id,clinic_code,name,branch_name',
            ]);

        if ($clinicId) {
            $productsQuery->where(function ($q) use ($clinicId) {
                $q->where('clinic_id', $clinicId)->orWhereNull('clinic_id');
            });
        }

        $products = $productsQuery
            ->orderBy('product_name', 'asc')
            ->get([
                'id',
                'clinic_id',
                'category_id',
                'sub_category_id',
                'brand_id',
                'product_name',
                'sku',
                'product_image',
                'business_unit',
                'product_unit',
                'quantity',
                'buy_price',
                'mrp',
                'selling_price',
                'gst_percentage',
                'average_price',
                'low_stock_threshold',
                'product_type',
                'status',
            ]);

        $clinicsQuery = Clinic::where('status', Clinic::STATUS_ACTIVE);
        if ($clinicId) {
            $clinicsQuery->where('id', $clinicId);
        }
        $clinics = $clinicsQuery
            ->orderBy('name', 'asc')
            ->get(['id', 'clinic_code', 'name', 'branch_name', 'location', 'address', 'city', 'state', 'postal_code', 'phone', 'email']);

        $salesMembersQuery = SalesMember::where('status', SalesMember::STATUS_ACTIVE);
        if ($clinicId) {
            $salesMembersQuery->where('clinic_id', $clinicId);
        }
        $salesMembers = $salesMembersQuery
            ->orderBy('name', 'asc')
            ->get(['id', 'clinic_id', 'sales_code', 'name', 'mobile', 'department', 'designation']);

        $staffQuery = Staff::where('is_active', true)
            ->where('status', Staff::STATUS_ACTIVE);
        if ($clinicId) {
            $staffQuery->where('clinic_id', $clinicId);
        }
        $staff = $staffQuery
            ->orderBy('name', 'asc')
            ->get(['id', 'clinic_id', 'staff_code', 'name', 'mobile', 'department', 'designation']);

        return response()->json([
            'success' => true,
            'customers' => $customers,
            'products' => $products,
            'clinics' => $clinics,
            'sales_members' => $salesMembers,
            'staff' => $staff,
        ]);
    }

    /**
     * Eager load relationships for ProductSale payloads.
     */
    private function saleWithRelations(): array
    {
        return [
            'clinic:id,clinic_code,name,branch_name,location,address,city,state,postal_code,phone,email',
            'customer:id,name,mobile,email,gender,age,address',
            'admin:id,name,email',
            'salesMember:id,sales_code,name',
            'items.product:id,product_name,sku,business_unit,gst_percentage,category_id,sub_category_id,brand_id',
            'items.product.category:id,name',
            'items.product.subCategory:id,name',
            'items.product.brand:id,name',
            'payments.admin:id,name,email',
            'refunds.admin:id,name,email',
        ];
    }

    /**
     * List patient-wise selling product sales & receipts.
     */
    public function index(Request $request): JsonResponse
    {
        $query = ProductSale::with($this->saleWithRelations());

        $user = $request->user();
        if ($user && ! empty($user->clinic_id)) {
            $query->where('clinic_id', $user->clinic_id);
        } elseif ($clinicId = $request->input('clinic_id')) {
            if ($clinicId !== '' && $clinicId !== 'all') {
                $query->where('clinic_id', $clinicId);
            }
        }

        if ($customerId = $request->input('customer_id')) {
            $query->where('customer_id', $customerId);
        }

        if ($productId = $request->input('product_id')) {
            $query->whereHas('items', fn ($iq) => $iq->where('product_id', $productId));
        }

        if ($paymentMode = $request->input('payment_mode')) {
            if ($paymentMode !== 'all') {
                $query->where('payment_mode', $paymentMode);
            }
        }

        if ($paymentStatus = $request->input('payment_status')) {
            if ($paymentStatus === 'full' || $paymentStatus === 'paid') {
                $query->where('payment_status', 'paid')
                    ->whereRaw('COALESCE(total_amount, 0) - COALESCE(paid_amount, 0) <= 0.01');
            } elseif (in_array($paymentStatus, ['half', 'partial', 'pending', 'due'], true)) {
                $query->where(function ($q) {
                    $q->whereIn('payment_status', ['partial', 'pending'])
                        ->orWhereRaw('COALESCE(total_amount, 0) - COALESCE(paid_amount, 0) > 0.01');
                });
            } elseif ($paymentStatus !== 'all') {
                $query->where('payment_status', $paymentStatus);
            }
        }

        if ($startDate = $request->input('start_date')) {
            $query->whereDate('sale_date', '>=', Carbon::parse($startDate)->toDateString());
        }

        if ($endDate = $request->input('end_date')) {
            $query->whereDate('sale_date', '<=', Carbon::parse($endDate)->toDateString());
        }

        if ($search = trim((string) $request->input('search'))) {
            $query->where(function ($q) use ($search) {
                $q->where('receipt_number', 'like', "%{$search}%")
                    ->orWhere('sale_number', 'like', "%{$search}%")
                    ->orWhereHas('customer', function ($cq) use ($search) {
                        $cq->where('name', 'like', "%{$search}%")
                            ->orWhere('mobile', 'like', "%{$search}%")
                            ->orWhere('email', 'like', "%{$search}%");
                    })
                    ->orWhereHas('items', function ($iq) use ($search) {
                        $iq->where('product_name', 'like', "%{$search}%");
                    });
            });
        }

        $metricsQuery = clone $query;
        $todayStr = Carbon::today()->toDateString();

        $totalSales = (clone $metricsQuery)->count();
        $todaySales = (clone $metricsQuery)->whereDate('sale_date', $todayStr)->count();
        $totalRevenue = (float) (clone $metricsQuery)->sum('total_amount');
        $todayRevenue = (float) (clone $metricsQuery)->whereDate('sale_date', $todayStr)->sum('total_amount');
        $totalPaid = round((float) (clone $metricsQuery)->sum('paid_amount'), 2);
        $totalBalance = max(0.0, round($totalRevenue - $totalPaid, 2));
        $saleIds = (clone $metricsQuery)->pluck('id');
        $totalUnitsSold = $saleIds->isNotEmpty()
            ? (int) ProductSaleItem::whereIn('product_sale_id', $saleIds)->sum('quantity')
            : 0;

        $perPage = min((int) $request->input('per_page', 10), 100);
        $sales = $query->orderByDesc('sale_date')->orderByDesc('id')->paginate($perPage);

        return response()->json([
            'success' => true,
            'data' => $sales->items(),
            'pagination' => [
                'current_page' => $sales->currentPage(),
                'last_page' => $sales->lastPage(),
                'per_page' => $sales->perPage(),
                'total' => $sales->total(),
                'from' => $sales->firstItem(),
                'to' => $sales->lastItem(),
            ],
            'metrics' => [
                'total_sales' => $totalSales,
                'today_sales' => $todaySales,
                'total_units_sold' => $totalUnitsSold,
                'total_revenue' => $totalRevenue,
                'today_revenue' => $todayRevenue,
                'total_paid' => $totalPaid,
                'total_balance' => $totalBalance,
            ],
        ]);
    }

    /**
     * Create a patient-wise product sale, finalize its receipt, and AUTOMATICALLY deduct Stock Ledger inventory.
     */
    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'clinic_id' => ['nullable', 'integer', 'exists:clinics,id'],
            'customer_id' => ['required', 'integer', 'exists:customers,id'],
            'sales_member_id' => ['nullable', 'integer', 'exists:sales_members,id'],
            'sale_date' => ['nullable', 'date'],
            'payment_mode' => ['required', 'string', 'max:50'],
            'discount_percent' => ['nullable', 'numeric', 'min:0', 'max:100'],
            'tax_percent' => ['nullable', 'numeric', 'min:0', 'max:100'],
            'discount_amount' => ['nullable', 'numeric', 'min:0'],
            'tax_amount' => ['nullable', 'numeric', 'min:0'],
            'paid_amount' => ['nullable', 'numeric', 'min:0'],
            'is_custom_pricing' => ['nullable', 'boolean'],
            'custom_subtotal' => ['nullable', 'numeric', 'min:0'],
            'custom_tax_amount' => ['nullable', 'numeric', 'min:0'],
            'custom_total_amount' => ['nullable', 'numeric', 'min:0'],
            'notes' => ['nullable', 'string', 'max:1000'],
            'sales_partners' => ['nullable', 'array'],
            'sales_partners.*.partner_type' => ['required_with:sales_partners', 'string', 'in:sales_team,staff'],
            'sales_partners.*.partner_id' => ['required_with:sales_partners', 'integer', 'min:1'],
            'sales_partners.*.name' => ['nullable', 'string', 'max:255'],
            'sales_partners.*.code' => ['nullable', 'string', 'max:100'],
            'sales_partners.*.product_percentage' => ['nullable', 'numeric', 'min:0', 'max:100'],
            'items' => ['required', 'array', 'min:1'],
            'items.*.product_id' => ['required', 'integer', 'exists:inventory_products,id'],
            'items.*.quantity' => ['required', 'integer', 'min:1'],
            'items.*.unit_price' => ['required', 'numeric', 'min:0'],
            'items.*.gst_percentage' => ['nullable', 'numeric', 'min:0', 'max:100'],
            'items.*.discount' => ['nullable', 'numeric', 'min:0'],
        ], [
            'customer_id.required' => 'Please select a patient.',
            'items.required' => 'Please add at least one selling product.',
            'items.min' => 'Please add at least one selling product.',
        ]);

        $admin = $request->user();
        $customer = Customer::findOrFail($validated['customer_id']);
        $saleDate = ! empty($validated['sale_date'])
            ? Carbon::parse($validated['sale_date'])->toDateString()
            : Carbon::today()->toDateString();

        $clinicId = $admin->clinic_id ?? $validated['clinic_id'] ?? Clinic::orderBy('id')->value('id');

        $sale = DB::transaction(function () use ($validated, $admin, $customer, $saleDate, $clinicId) {
            // Aggregate requested quantities per product_id to enforce exact stock check
            $requestedQtyByProduct = [];
            foreach ($validated['items'] as $item) {
                $pid = (int) $item['product_id'];
                $requestedQtyByProduct[$pid] = ($requestedQtyByProduct[$pid] ?? 0) + (int) $item['quantity'];
            }

            // Lock all involved Retail products
            $lockedProducts = [];
            foreach ($requestedQtyByProduct as $pid => $totalReqQty) {
                $product = InventoryProduct::with('category:id,name,slug')
                    ->where('id', $pid)
                    ->lockForUpdate()
                    ->first();

                $isRetailCategory = $product && $product->category && (
                    str_contains(strtolower((string) $product->category->slug), 'retail')
                    || str_contains(strtolower((string) $product->category->name), 'retail')
                );

                if (! $product || ! $isRetailCategory) {
                    throw ValidationException::withMessages([
                        'items' => ['One or more selected products do not belong to the Retail Products category.'],
                    ]);
                }

                if ($admin && ! empty($admin->clinic_id) && ! empty($product->clinic_id) && (int) $product->clinic_id !== (int) $admin->clinic_id) {
                    throw ValidationException::withMessages([
                        'items' => ["Product '{$product->product_name}' does not belong to your assigned clinic."],
                    ]);
                }

                $available = (int) ($product->quantity ?? 0);
                if ($totalReqQty > $available) {
                    throw ValidationException::withMessages([
                        'items' => ["Insufficient stock for '{$product->product_name}'. Available: {$available}, Requested: {$totalReqQty}."],
                    ]);
                }

                $lockedProducts[$pid] = $product;
            }

            // Calculate totals
            $subtotal = 0.0;
            $itemsGstTotal = 0.0;
            $preparedItems = [];

            foreach ($validated['items'] as $item) {
                $pid = (int) $item['product_id'];
                $product = $lockedProducts[$pid];
                $qty = (int) $item['quantity'];
                $unitPrice = round((float) $item['unit_price'], 2);
                $lineDiscount = round((float) ($item['discount'] ?? 0), 2);
                $lineSubtotal = max(0.0, round(($qty * $unitPrice) - $lineDiscount, 2));
                $gstPct = isset($item['gst_percentage']) && $item['gst_percentage'] !== ''
                    ? round((float) $item['gst_percentage'], 2)
                    : ($product->gst_percentage !== null ? round((float) $product->gst_percentage, 2) : 0.0);
                $lineGst = $gstPct > 0 ? round(($lineSubtotal * $gstPct) / 100, 2) : 0.0;
                $lineTotal = round($lineSubtotal + $lineGst, 2);

                $subtotal += $lineSubtotal;
                $itemsGstTotal += $lineGst;
                $preparedItems[] = [
                    'product' => $product,
                    'product_id' => $product->id,
                    'product_name' => $product->product_name,
                    'business_unit' => $product->business_unit,
                    'quantity' => $qty,
                    'unit_price' => $unitPrice,
                    'gst_percentage' => $gstPct,
                    'discount' => $lineDiscount,
                    'total_price' => $lineTotal,
                ];
            }

            $overallDiscount = isset($validated['discount_percent']) && $validated['discount_percent'] !== ''
                ? round($subtotal * ((float) $validated['discount_percent'] / 100), 2)
                : round((float) ($validated['discount_amount'] ?? 0), 2);
            $overallDiscount = min($subtotal, max(0.0, $overallDiscount));
            $taxableBase = max(0.0, $subtotal - $overallDiscount);
            $taxAmount = isset($validated['tax_percent']) && $validated['tax_percent'] !== ''
                ? round($taxableBase * ((float) $validated['tax_percent'] / 100), 2)
                : round((float) ($validated['tax_amount'] ?? $itemsGstTotal), 2);
            $totalAmount = max(0.0, round($taxableBase + $taxAmount, 2));

            if (! empty($validated['is_custom_pricing'])) {
                $subtotal = isset($validated['custom_subtotal']) ? round((float) $validated['custom_subtotal'], 2) : $subtotal;
                $taxAmount = isset($validated['custom_tax_amount']) ? round((float) $validated['custom_tax_amount'], 2) : $taxAmount;
                $totalAmount = isset($validated['custom_total_amount']) ? round((float) $validated['custom_total_amount'], 2) : max(0.0, round($subtotal + $taxAmount, 2));
            }
            $paidAmount = isset($validated['paid_amount']) && $validated['paid_amount'] !== ''
                ? min($totalAmount, round((float) $validated['paid_amount'], 2))
                : $totalAmount;

            $paymentStatus = $paidAmount >= $totalAmount
                ? 'paid'
                : ($paidAmount > 0 ? 'partial' : 'pending');

            $partnerKeys = collect($validated['sales_partners'] ?? [])
                ->map(fn (array $sp) => ($sp['partner_type'] ?? 'staff') . ':' . (int) ($sp['partner_id'] ?? 0));
            if ($partnerKeys->count() !== $partnerKeys->unique()->count()) {
                throw ValidationException::withMessages([
                    'sales_partners' => ['The same partner cannot be added more than once.'],
                ]);
            }

            $salesPartnerCommissions = collect($validated['sales_partners'] ?? [])
                ->map(function (array $sp) use ($paidAmount) {
                    $productPct = round((float) ($sp['product_percentage'] ?? 0), 2);
                    $productCommAmt = round(($paidAmount * $productPct) / 100, 2);

                    return [
                        'partner_type' => $sp['partner_type'],
                        'partner_id' => (int) $sp['partner_id'],
                        'name' => $sp['name'] ?? null,
                        'code' => $sp['code'] ?? null,
                        'product_percentage' => $productPct,
                        'biz_volume' => $productCommAmt,
                        'product_commission_amount' => 0,
                        'commission_amount' => 0,
                    ];
                })
                ->values()
                ->all();

            $firstSalesTeamId = collect($salesPartnerCommissions)
                ->firstWhere('partner_type', 'sales_team')['partner_id'] ?? null;

            $numbers = ProductSale::generateNumbers($saleDate);

            $sale = ProductSale::create([
                'sale_number' => $numbers['sale_number'],
                'receipt_number' => $numbers['receipt_number'],
                'clinic_id' => $clinicId,
                'customer_id' => $customer->id,
                'admin_id' => StaffPermissionCatalog::resolveAdminForeignId($admin),
                'sales_member_id' => $validated['sales_member_id'] ?? $firstSalesTeamId,
                'sales_partner_commissions' => ! empty($salesPartnerCommissions) ? $salesPartnerCommissions : null,
                'sale_date' => $saleDate,
                'subtotal' => round($subtotal, 2),
                'discount_amount' => $overallDiscount,
                'tax_amount' => $taxAmount,
                'total_amount' => $totalAmount,
                'paid_amount' => $paidAmount,
                'payment_mode' => $validated['payment_mode'],
                'payment_status' => $paymentStatus,
                'receipt_status' => 'ready',
                'notes' => $validated['notes'] ?? null,
            ]);

            if ($paidAmount > 0) {
                ProductSalePayment::create([
                    'receipt_number' => ProductSalePayment::generateReceiptNumber($saleDate),
                    'product_sale_id' => $sale->id,
                    'admin_id' => StaffPermissionCatalog::resolveAdminForeignId($admin),
                    'amount' => $paidAmount,
                    'discount_amount' => 0,
                    'payment_date' => $saleDate,
                    'payment_mode' => $validated['payment_mode'],
                    'payment_notes' => 'Initial payment at sale' . (! empty($validated['notes']) ? ' — ' . $validated['notes'] : ''),
                    'total_bill_amount' => $totalAmount,
                    'previous_paid_amount' => 0,
                    'current_paid_amount' => $paidAmount,
                    'balance_remaining' => max(0.0, round($totalAmount - $paidAmount, 2)),
                    'sales_partner_commissions' => ! empty($salesPartnerCommissions) ? $salesPartnerCommissions : null,
                ]);
            }

            // Credit Biz Volume directly to staff (same as appointment slot completion) instead of creating pending commission payouts
            foreach ($salesPartnerCommissions as $sp) {
                if (($sp['partner_type'] ?? 'staff') !== 'staff' || empty($sp['partner_id'])) {
                    continue;
                }
                $bizAmt = (float) ($sp['biz_volume'] ?? 0);
                if ($bizAmt > 0) {
                    Staff::where('id', (int) $sp['partner_id'])->increment('biz_volume', $bizAmt);
                }
            }
            // $this->createPendingStaffPayouts(
            //     $salesPartnerCommissions,
            //     $saleDate,
            //     "Product Commission for {$sale->receipt_number} ({$customer->name})"
            // );

            $now = Carbon::now();
            $logTimestamp = Carbon::parse($saleDate)->setTimeFrom($now);

            // Create items and AUTO LESS inventory + log in Stock Ledger
            foreach ($preparedItems as $pItem) {
                $product = $pItem['product'];
                $qty = $pItem['quantity'];

                ProductSaleItem::create([
                    'product_sale_id' => $sale->id,
                    'product_id' => $product->id,
                    'product_name' => $pItem['product_name'],
                    'business_unit' => $pItem['business_unit'],
                    'quantity' => $qty,
                    'unit_price' => $pItem['unit_price'],
                    'gst_percentage' => $pItem['gst_percentage'],
                    'discount' => $pItem['discount'],
                    'total_price' => $pItem['total_price'],
                ]);

                // Auto deduct stock from Selling Product Stock Ledger
                $newQty = max(0, ((int) $product->quantity) - $qty);
                $product->update([
                    'quantity' => $newQty,
                    'last_issued_quantity' => $qty,
                    'last_issued_at' => $logTimestamp,
                    'last_issued_by' => StaffPermissionCatalog::resolveAdminForeignId($admin),
                    'is_used' => true,
                ]);

                InventoryStockLog::create([
                    'product_id' => $product->id,
                    'vendor_id' => null,
                    'admin_id' => StaffPermissionCatalog::resolveRequiredAdminForeignId($admin, $product->created_by_admin_id),
                    'product_sale_id' => $sale->id,
                    'customer_id' => $customer->id,
                    'quantity' => -$qty,
                    'business_unit' => $product->business_unit,
                    'buy_price' => $product->buy_price,
                    'mrp' => $pItem['unit_price'],
                    'average_price' => $product->average_price,
                    'type' => 'issue',
                    'notes' => "Auto-less on Product Sell Receipt {$sale->receipt_number} • Patient: {$customer->name}",
                    'created_at' => $logTimestamp,
                    'updated_at' => $logTimestamp,
                ]);
            }

            return $sale;
        });

        AdminActivityLog::record(
            StaffPermissionCatalog::actorType($admin),
            $admin->id,
            'selling_product_sold',
            "'{$admin->name}' sold products to patient '{$customer->name}' (Receipt: {$sale->receipt_number}, Total: ₹" . number_format((float) $sale->total_amount, 2) . "). Stock auto-deducted.",
            $request
        );

        return response()->json([
            'success' => true,
            'message' => "Product sale completed & Receipt {$sale->receipt_number} generated. Stock automatically deducted.",
            'sale' => $sale->load($this->saleWithRelations()),
        ], 201);
    }

    /**
     * Get single sale / receipt details.
     */
    public function show(Request $request, int $id): JsonResponse
    {
        $sale = ProductSale::with($this->saleWithRelations())->findOrFail($id);

        $user = $request->user();
        if ($user && ! empty($user->clinic_id) && ! empty($sale->clinic_id) && (int) $sale->clinic_id !== (int) $user->clinic_id) {
            return response()->json([
                'message' => 'Unauthorized. This sale belongs to a different clinic.',
            ], 403);
        }

        return response()->json([
            'success' => true,
            'sale' => $sale,
        ]);
    }

    /**
     * Collect remaining/partial installment payment for an existing Product Sale.
     */
    public function collectPayment(Request $request, int $id): JsonResponse
    {
        $validated = $request->validate([
            'amount' => ['nullable', 'numeric', 'min:0'],
            'discount_amount' => ['nullable', 'numeric', 'min:0'],
            'payment_date' => ['nullable', 'date'],
            'payment_mode' => ['required', 'string', 'max:50'],
            'payment_notes' => ['nullable', 'string', 'max:1000'],
        ]);

        $admin = $request->user();
        $amount = round((float) ($validated['amount'] ?? 0), 2);
        $discount = round((float) ($validated['discount_amount'] ?? 0), 2);
        $totalSettledNow = round($amount + $discount, 2);

        if ($totalSettledNow <= 0) {
            throw ValidationException::withMessages([
                'amount' => ['Please enter a received amount or discount greater than ₹0.00.'],
            ]);
        }

        $paymentDate = ! empty($validated['payment_date'])
            ? Carbon::parse($validated['payment_date'])->toDateString()
            : Carbon::today()->toDateString();
        $paymentMode = $validated['payment_mode'];
        $paymentNotes = $validated['payment_notes'] ?? null;

        [$payment, $sale] = DB::transaction(function () use (
            $id,
            $admin,
            $amount,
            $discount,
            $totalSettledNow,
            $paymentDate,
            $paymentMode,
            $paymentNotes
        ) {
            $sale = ProductSale::where('id', $id)->lockForUpdate()->firstOrFail();

            if ($admin && ! empty($admin->clinic_id) && ! empty($sale->clinic_id) && (int) $sale->clinic_id !== (int) $admin->clinic_id) {
                abort(403, 'Unauthorized. This sale belongs to a different clinic.');
            }

            $totalBefore = round((float) ($sale->total_amount ?? 0), 2);
            $previousPaid = round((float) ($sale->paid_amount ?? 0), 2);
            $balanceBefore = max(0.0, round($totalBefore - $previousPaid, 2));

            if ($balanceBefore <= 0.009) {
                throw ValidationException::withMessages([
                    'amount' => ['This product sale bill is already fully paid.'],
                ]);
            }

            if ($totalSettledNow > ($balanceBefore + 0.01)) {
                throw ValidationException::withMessages([
                    'amount' => ['Payment + discount (₹' . number_format($totalSettledNow, 2) . ') exceeds the remaining balance of ₹' . number_format($balanceBefore, 2) . '.'],
                ]);
            }

            $newTotalAmount = max(0.0, round($totalBefore - $discount, 2));
            $newSaleDiscount = round((float) ($sale->discount_amount ?? 0) + $discount, 2);
            $newPaidAmount = round($previousPaid + $amount, 2);
            $balanceAfter = max(0.0, round($newTotalAmount - $newPaidAmount, 2));
            $paymentStatus = $balanceAfter <= 0.01 ? 'paid' : ($newPaidAmount > 0 ? 'partial' : 'pending');

            // Automatically apply the Sales Partner & Commission (%) saved when the bill was created
            $existingPartners = collect($sale->sales_partner_commissions ?? []);
            $installmentCommissions = $existingPartners
                ->map(function (array $sp) use ($amount) {
                    $productPct = round((float) ($sp['product_percentage'] ?? 0), 2);
                    $productCommAmt = round(($amount * $productPct) / 100, 2);

                    return [
                        'partner_type' => $sp['partner_type'] ?? 'sales_team',
                        'partner_id' => (int) ($sp['partner_id'] ?? 0),
                        'name' => $sp['name'] ?? null,
                        'code' => $sp['code'] ?? null,
                        'product_percentage' => $productPct,
                        'biz_volume' => $productCommAmt,
                        'product_commission_amount' => $productCommAmt,
                        'commission_amount' => $productCommAmt,
                    ];
                })
                ->values()
                ->all();

            $finalCommissions = $existingPartners
                ->map(function (array $sp, int $idx) use ($installmentCommissions) {
                    $icAmt = (float) ($installmentCommissions[$idx]['biz_volume'] ?? $installmentCommissions[$idx]['commission_amount'] ?? 0);
                    $prevBiz = (float) ($sp['biz_volume'] ?? $sp['commission_amount'] ?? $sp['product_commission_amount'] ?? 0);
                    $newBiz = round($prevBiz + $icAmt, 2);

                    return array_merge($sp, [
                        'biz_volume' => $newBiz,
                        'product_commission_amount' => $newBiz,
                        'commission_amount' => $newBiz,
                    ]);
                })
                ->values()
                ->all();

            $firstSalesTeamId = $sale->sales_member_id;

            $receiptNumber = ProductSalePayment::generateReceiptNumber($paymentDate);

            $payment = ProductSalePayment::create([
                'receipt_number' => $receiptNumber,
                'product_sale_id' => $sale->id,
                'admin_id' => StaffPermissionCatalog::resolveAdminForeignId($admin),
                'amount' => $amount,
                'discount_amount' => $discount,
                'payment_date' => $paymentDate,
                'payment_mode' => $paymentMode,
                'payment_notes' => $paymentNotes,
                'total_bill_amount' => $newTotalAmount,
                'previous_paid_amount' => $previousPaid,
                'current_paid_amount' => $newPaidAmount,
                'balance_remaining' => $balanceAfter,
                'sales_partner_commissions' => ! empty($installmentCommissions) ? $installmentCommissions : null,
            ]);

            $sale->update([
                'discount_amount' => $newSaleDiscount,
                'total_amount' => $newTotalAmount,
                'paid_amount' => $newPaidAmount,
                'payment_status' => $paymentStatus,
                'sales_member_id' => $firstSalesTeamId,
                'sales_partner_commissions' => ! empty($finalCommissions) ? $finalCommissions : null,
            ]);

            // Credit installment Biz Volume directly to staff instead of pending commission payouts
            foreach ($installmentCommissions as $sp) {
                if (($sp['partner_type'] ?? 'staff') !== 'staff' || empty($sp['partner_id'])) {
                    continue;
                }
                $bizAmt = (float) ($sp['commission_amount'] ?? $sp['product_commission_amount'] ?? 0);
                if ($bizAmt > 0) {
                    Staff::where('id', (int) $sp['partner_id'])->increment('biz_volume', $bizAmt);
                }
            }
            // $this->createPendingStaffPayouts(
            //     $installmentCommissions,
            //     $paymentDate,
            //     "Product Commission for {$sale->receipt_number} (Installment {$receiptNumber})"
            // );

            return [$payment, $sale];
        });

        $discountSuffix = $discount > 0 ? ' + Discount ₹' . number_format($discount, 2) : '';
        if ($admin) {
            AdminActivityLog::record(
                'admin',
                $admin->id,
                'product_sale_payment_collected',
                "Admin '{$admin->name}' collected due payment of ₹" . number_format($amount, 2) . $discountSuffix . " ({$paymentMode}) for Product Sale {$sale->receipt_number}. Installment Receipt: {$payment->receipt_number}",
                $request
            );
        }

        return response()->json([
            'success' => true,
            'message' => 'Payment of ₹' . number_format($amount, 2) . $discountSuffix . " recorded. Installment Receipt {$payment->receipt_number} generated.",
            'payment' => $payment->load('admin:id,name,email'),
            'sale' => $sale->fresh($this->saleWithRelations()),
        ], 201);
    }

    /**
     * Create pending staff Payout entries matching Appointment Collection flow so Super Admin can disburse them.
     */
    private function createPendingStaffPayouts(array $partnerCommissions, string $payoutDate, string $note): void
    {
        foreach ($partnerCommissions as $sp) {
            if (($sp['partner_type'] ?? null) === 'staff' && (float) ($sp['commission_amount'] ?? 0) > 0) {
                $commAmt = round((float) $sp['commission_amount'], 2);
                Payout::create([
                    'payout_number' => Payout::generateUniqueNumber(Payout::TYPE_STAFF),
                    'payout_type' => Payout::TYPE_STAFF,
                    'staff_id' => (int) $sp['partner_id'],
                    'total_amount' => $commAmt,
                    'paid_amount' => 0,
                    'balance_amount' => $commAmt,
                    'amount' => 0,
                    'payout_date' => $payoutDate,
                    'status' => Payout::STATUS_PENDING,
                    'note' => $note,
                ]);
            }
        }
    }
}
