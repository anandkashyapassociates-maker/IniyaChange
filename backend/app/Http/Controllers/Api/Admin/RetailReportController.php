<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Models\Clinic;
use App\Models\Customer;
use App\Models\InventoryProduct;
use App\Models\ProductSale;
use App\Models\ProductSaleItem;
use App\Models\Staff;
use App\Support\StaffScope;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class RetailReportController extends Controller
{
    /**
     * Retail Product Sales & Commission Report with KPIs, filters, and drill-down items.
     * Supports both clinic-scoped Admin and global/filtered Super Admin oversight.
     */
    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        if ($user instanceof Staff && ! $user->hasPermission('reports.retail.view')) {
            return response()->json([
                'success' => false,
                'message' => 'Staff members are not authorized to view clinic-wide retail reports.',
            ], 403);
        }

        $query = ProductSale::with([
            'clinic:id,clinic_code,name,branch_name,location,city,address,state,phone,email',
            'customer:id,name,mobile,email,gender,age,address',
            'admin:id,name,email',
            'salesMember:id,sales_code,name,mobile,department',
            'items' => function ($q) {
                $q->with([
                    'product:id,product_name,sku,business_unit,category_id,sub_category_id,brand_id,gst_percentage',
                    'product.category:id,name,slug',
                    'product.subCategory:id,parent_id,name',
                    'product.brand:id,name',
                ])->orderBy('id');
            },
            'payments' => function ($q) {
                $q->with('admin:id,name,email')
                    ->orderByDesc('payment_date')
                    ->orderByDesc('id');
            },
        ]);

        // Enforce clinic scoping for clinic Admin, or optional clinic filter for Super Admin
        if ($user && ! empty($user->clinic_id)) {
            $query->where('clinic_id', $user->clinic_id);
        } elseif ($clinicId = $request->input('clinic_id')) {
            if ($clinicId !== 'all' && ! empty($clinicId)) {
                $query->where('clinic_id', (int) $clinicId);
            }
        }

        // 1. Text Search Filter
        if ($search = trim((string) $request->input('search'))) {
            $query->where(function ($q) use ($search) {
                $q->where('receipt_number', 'like', "%{$search}%")
                    ->orWhere('sale_number', 'like', "%{$search}%")
                    ->orWhere('notes', 'like', "%{$search}%")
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

        // 2. Customer Filter
        if ($customerId = $request->input('customer_id')) {
            $query->where('customer_id', (int) $customerId);
        }

        // 3. Retail Product Filter
        if ($productId = $request->input('product_id')) {
            $query->whereHas('items', function ($iq) use ($productId) {
                $iq->where('product_id', (int) $productId);
            });
        }

        // 4. Payment Status Filter ('paid', 'partial', 'pending')
        if ($paymentStatus = $request->input('payment_status')) {
            if ($paymentStatus !== 'all' && in_array($paymentStatus, ['paid', 'partial', 'pending'], true)) {
                $query->where('payment_status', $paymentStatus);
            }
        }

        // 5. Payment Mode Filter ('cash', 'upi', 'card', 'bank', 'bank_transfer', 'finance', 'Finance - Option-1', ...)
        if ($paymentMode = $request->input('payment_mode')) {
            if ($paymentMode !== 'all') {
                $matchMode = function ($col) use ($paymentMode) {
                    return function ($q) use ($col, $paymentMode) {
                        $lower = strtolower(trim((string) $paymentMode));
                        if ($lower === 'finance') {
                            $q->whereRaw("LOWER({$col}) LIKE ?", ['%finance%']);
                        } elseif (in_array($lower, ['bank', 'bank_transfer'], true)) {
                            $q->whereIn(DB::raw("LOWER({$col})"), ['bank', 'bank_transfer']);
                        } else {
                            $q->where($col, $paymentMode);
                        }
                    };
                };
                $query->where(function ($q) use ($matchMode) {
                    $q->where($matchMode('payment_mode'))
                        ->orWhereHas('payments', function ($pq) use ($matchMode) {
                            $pq->where($matchMode('payment_mode'));
                        });
                });
            }
        }

        // 6. Date Presets & Custom Range
        $preset = $request->input('preset', 'all_time');
        $fromDate = $request->input('from_date');
        $toDate = $request->input('to_date');
        $this->applyDateFilter($query, 'sale_date', $preset, $fromDate, $toDate);

        // 7. Staff Commission Filter (JSON array match across SQL dialects — locked to own ID for Staff users)
        $staffScopeId = StaffScope::staffIdFor($user);
        $staffId = $staffScopeId ?: $request->input('staff_id');
        if ($staffId) {
            $targetStaffId = (int) $staffId;
            $matchingIds = (clone $query)
                ->setEagerLoads([])
                ->whereNotNull('sales_partner_commissions')
                ->toBase()
                ->get(['id', 'sales_partner_commissions'])
                ->filter(function ($sale) use ($targetStaffId) {
                    $spList = is_string($sale->sales_partner_commissions)
                        ? json_decode($sale->sales_partner_commissions, true)
                        : $sale->sales_partner_commissions;
                    if (! is_array($spList)) {
                        return false;
                    }
                    foreach ($spList as $sp) {
                        if (($sp['partner_type'] ?? null) === 'staff' && (int) ($sp['partner_id'] ?? 0) === $targetStaffId) {
                            return true;
                        }
                    }

                    return false;
                })
                ->pluck('id')
                ->all();

            $query->whereIn('id', ! empty($matchingIds) ? $matchingIds : [0]);
        }

        // Summary KPIs across full filtered dataset (strip eager loads so all 750+ rows aren't hydrated)
        $summarySales = (clone $query)->setEagerLoads([])->toBase()->get([
            'id',
            'subtotal',
            'discount_amount',
            'tax_amount',
            'total_amount',
            'paid_amount',
            'sales_partner_commissions',
        ]);

        $saleIds = $summarySales->pluck('id');
        $totalBills = $saleIds->count();
        $totalUnitsSold = $saleIds->isNotEmpty()
            ? (int) ProductSaleItem::whereIn('product_sale_id', $saleIds)->sum('quantity')
            : 0;
        $totalItemDiscount = $saleIds->isNotEmpty()
            ? (float) ProductSaleItem::whereIn('product_sale_id', $saleIds)->sum('discount')
            : 0.0;

        $totalBillAmount = round((float) $summarySales->sum('total_amount'), 2);
        $totalCollected = round((float) $summarySales->sum('paid_amount'), 2);
        $totalDueBalance = round(
            (float) $summarySales->sum(fn ($s) => max(0.0, (float) $s->total_amount - (float) $s->paid_amount)),
            2
        );
        $totalDiscount = round($totalItemDiscount + (float) $summarySales->sum('discount_amount'), 2);

        $totalStaffCommission = 0.0;
        foreach ($summarySales as $saleRow) {
            $spList = is_string($saleRow->sales_partner_commissions)
                ? json_decode($saleRow->sales_partner_commissions, true)
                : $saleRow->sales_partner_commissions;
            if (! is_array($spList)) {
                continue;
            }
            foreach ($spList as $sp) {
                if (($sp['partner_type'] ?? null) !== 'staff') {
                    continue;
                }
                if ($staffId && (int) ($sp['partner_id'] ?? 0) !== (int) $staffId) {
                    continue;
                }
                $totalStaffCommission += (float) ($sp['commission_amount'] ?? $sp['product_commission_amount'] ?? 0);
            }
        }
        $totalStaffCommission = round($totalStaffCommission, 2);

        $perPage = min((int) $request->input('per_page', 20), 100);
        $paginated = $query->orderByDesc('sale_date')
            ->orderByDesc('id')
            ->paginate($perPage);

        return response()->json([
            'success' => true,
            'report' => $paginated,
            'summary' => [
                'total_bills' => $totalBills,
                'total_units_sold' => $totalUnitsSold,
                'total_bill_amount' => $totalBillAmount,
                'total_collected' => $totalCollected,
                'total_due_balance' => $totalDueBalance,
                'total_discount' => $totalDiscount,
                'total_staff_commission' => $totalStaffCommission,
            ],
        ]);
    }

    /**
     * Filter dropdown options for Retail Product Reports.
     */
    public function filterOptions(Request $request): JsonResponse
    {
        $user = $request->user();
        if ($user instanceof Staff && ! $user->hasPermission('reports.retail.view')) {
            return response()->json([
                'success' => false,
                'message' => 'Staff members are not authorized to view clinic-wide retail report options.',
            ], 403);
        }

        $clinicId = $user?->clinic_id;

        $clinicsQuery = Clinic::where('status', 'active');
        if ($clinicId) {
            $clinicsQuery->where('id', $clinicId);
        }
        $clinics = $clinicsQuery
            ->select('id', 'clinic_code', 'name', 'branch_name', 'location', 'city')
            ->orderBy('name')
            ->get();

        $staffQuery = Staff::where('status', 'active');
        if ($clinicId) {
            $staffQuery->where('clinic_id', $clinicId);
        }
        if ($staffScopeId = StaffScope::staffIdFor($user)) {
            $staffQuery->where('id', $staffScopeId);
        }
        $staff = $staffQuery
            ->select('id', 'clinic_id', 'name', 'staff_code', 'department', 'designation')
            ->orderBy('name')
            ->get();

        $productsQuery = InventoryProduct::where('status', 'active')
            ->whereHas('category', function ($q) {
                $q->where(function ($cq) {
                    $cq->where('slug', 'like', '%retail%')
                        ->orWhere('name', 'like', '%retail%');
                });
            });
        if ($clinicId) {
            $productsQuery->where(function ($q) use ($clinicId) {
                $q->where('clinic_id', $clinicId)->orWhereNull('clinic_id');
            });
        }
        $products = $productsQuery
            ->select('id', 'clinic_id', 'product_name', 'business_unit')
            ->orderBy('product_name')
            ->get();

        $customers = Customer::select('id', 'name', 'mobile')
            ->orderBy('name')
            ->limit(150)
            ->get();

        return response()->json([
            'success' => true,
            'clinics' => $clinics,
            'staff' => $staff,
            'products' => $products,
            'customers' => $customers,
        ]);
    }

    /**
     * Apply preset and custom date filters on sale_date.
     */
    protected function applyDateFilter($query, string $dateColumn, ?string $preset, ?string $fromDate, ?string $toDate): void
    {
        $now = Carbon::now();

        if ($preset && $preset !== 'all_time' && $preset !== 'custom') {
            match ($preset) {
                'today' => $query->whereDate($dateColumn, $now->toDateString()),
                'yesterday' => $query->whereDate($dateColumn, $now->copy()->subDay()->toDateString()),
                'this_week' => $query->whereDate($dateColumn, '>=', $now->copy()->startOfWeek()->toDateString())
                    ->whereDate($dateColumn, '<=', $now->copy()->endOfWeek()->toDateString()),
                'last_7_days' => $query->whereDate($dateColumn, '>=', $now->copy()->subDays(6)->toDateString()),
                'this_month' => $query->whereDate($dateColumn, '>=', $now->copy()->startOfMonth()->toDateString())
                    ->whereDate($dateColumn, '<=', $now->copy()->endOfMonth()->toDateString()),
                'last_month' => $query->whereDate($dateColumn, '>=', $now->copy()->subMonth()->startOfMonth()->toDateString())
                    ->whereDate($dateColumn, '<=', $now->copy()->subMonth()->endOfMonth()->toDateString()),
                'last_30_days' => $query->whereDate($dateColumn, '>=', $now->copy()->subDays(29)->toDateString()),
                default => null,
            };
        } else {
            if ($fromDate && preg_match('/^\d{4}-\d{2}-\d{2}$/', $fromDate)) {
                $query->whereDate($dateColumn, '>=', $fromDate);
            }
            if ($toDate && preg_match('/^\d{4}-\d{2}-\d{2}$/', $toDate)) {
                $query->whereDate($dateColumn, '<=', $toDate);
            }
        }
    }
}
