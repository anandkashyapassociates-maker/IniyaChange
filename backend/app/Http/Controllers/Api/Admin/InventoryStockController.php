<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Models\Admin;
use App\Models\AdminActivityLog;
use App\Models\InventoryCategory;
use App\Models\InventoryProduct;
use App\Models\InventoryStockLog;
use App\Models\Staff;
use App\Support\StaffPermissionCatalog;
use App\Models\Vendor;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class InventoryStockController extends Controller
{
    /**
     * Get paginated inventory products with their current stock levels and pricing.
     */
    public function index(Request $request): JsonResponse
    {
        $query = InventoryProduct::consumableInventory()->with([
            'clinic:id,clinic_code,name,branch_name,location,city',
            'category:id,name,slug',
            'brand:id,name',
            'vendor:id,vendor_code,vendor_name,company_name',
            'creator:id,name,email',
            'inventoryUpdater:id,name,email',
            'issueIssuer:id,name,email',
        ]);

        // Search by product name, category, or brand
        if ($search = $request->input('search')) {
            $query->where(function ($q) use ($search) {
                $q->where('product_name', 'like', "%{$search}%")
                    ->orWhere('business_unit', 'like', "%{$search}%")
                    ->orWhereHas('category', fn ($cq) => $cq->where('name', 'like', "%{$search}%"))
                    ->orWhereHas('brand', fn ($bq) => $bq->where('name', 'like', "%{$search}%"))
                    ->orWhereHas('vendor', fn ($vq) => $vq->where('vendor_name', 'like', "%{$search}%")->orWhere('company_name', 'like', "%{$search}%"));
            });
        }

        if ($categoryId = $request->input('category_id')) {
            $query->where('category_id', $categoryId);
        }

        if ($brandId = $request->input('brand_id')) {
            $query->where('brand_id', $brandId);
        }

        if ($vendorId = $request->input('vendor_id')) {
            $query->where('vendor_id', $vendorId);
        }

        $user = $request->user();
        if ($user && ! empty($user->clinic_id)) {
            $query->where('clinic_id', $user->clinic_id);
        } elseif ($clinicId = $request->input('clinic_id')) {
            if ($clinicId !== '' && $clinicId !== 'all') {
                $query->where('clinic_id', $clinicId);
            }
        }

        // Filter by stock status
        $statusFilter = $request->input('stock_status', 'all');
        if ($statusFilter === 'low_stock') {
            $query->where(function ($q) {
                $q->whereColumn('quantity', '<=', 'low_stock_threshold')
                    ->where('quantity', '>', 0);
            });
        } elseif ($statusFilter === 'out_of_stock') {
            $query->where('quantity', '<=', 0);
        } elseif ($statusFilter === 'in_stock') {
            $query->whereColumn('quantity', '>', 'low_stock_threshold');
        } elseif ($statusFilter === 'all_alerts') {
            $query->where(function ($q) {
                $q->whereColumn('quantity', '<=', 'low_stock_threshold')
                    ->orWhere('quantity', '<=', 0);
            });
        }

        $perPage = min((int) $request->input('per_page', 10), 100);
        $products = $query->orderBy('updated_at', 'desc')->orderBy('id', 'desc')->paginate($perPage);

        // Overall stock metrics for fast dashboard oversight (scoped by clinic & consumable inventory)
        $metricsQuery = InventoryProduct::consumableInventory();
        if ($user && ! empty($user->clinic_id)) {
            $metricsQuery->where('clinic_id', $user->clinic_id);
        } elseif ($clinicId = $request->input('clinic_id')) {
            if ($clinicId !== '' && $clinicId !== 'all') {
                $metricsQuery->where('clinic_id', $clinicId);
            }
        }

        $totalProducts = (clone $metricsQuery)->count();
        $outOfStockCount = (clone $metricsQuery)->where('quantity', '<=', 0)->count();
        $lowStockCount = (clone $metricsQuery)->whereColumn('quantity', '<=', 'low_stock_threshold')
            ->where('quantity', '>', 0)
            ->count();
        $inStockCount = (clone $metricsQuery)->whereColumn('quantity', '>', 'low_stock_threshold')->count();
        $totalAlerts = $outOfStockCount + $lowStockCount;

        return response()->json([
            'data' => $products->items(),
            'pagination' => [
                'current_page' => $products->currentPage(),
                'last_page' => $products->lastPage(),
                'per_page' => $products->perPage(),
                'total' => $products->total(),
                'from' => $products->firstItem(),
                'to' => $products->lastItem(),
            ],
            'metrics' => [
                'total_products' => $totalProducts,
                'in_stock_count' => $inStockCount,
                'low_stock_count' => $lowStockCount,
                'out_of_stock_count' => $outOfStockCount,
                'total_alerts' => $totalAlerts,
            ],
        ]);
    }

    /**
     * Get only low stock and out-of-stock products for the Low Inventory page.
     */
    public function lowStock(Request $request): JsonResponse
    {
        $query = InventoryProduct::consumableInventory()->with([
            'category:id,name',
            'brand:id,name',
            'vendor:id,vendor_code,vendor_name,company_name,mobile',
            'creator:id,name,email',
            'inventoryUpdater:id,name,email',
            'issueIssuer:id,name,email',
        ])->where(function ($q) {
            $q->whereColumn('quantity', '<=', 'low_stock_threshold')
                ->orWhere('quantity', '<=', 0);
        });

        if ($search = $request->input('search')) {
            $query->where(function ($q) use ($search) {
                $q->where('product_name', 'like', "%{$search}%")
                    ->orWhereHas('category', fn ($cq) => $cq->where('name', 'like', "%{$search}%"))
                    ->orWhereHas('brand', fn ($bq) => $bq->where('name', 'like', "%{$search}%"))
                    ->orWhereHas('vendor', fn ($vq) => $vq->where('vendor_name', 'like', "%{$search}%"));
            });
        }

        $perPage = min((int) $request->input('per_page', 10), 100);
        $products = $query->orderBy('quantity', 'asc')->paginate($perPage);

        $outOfStockCount = InventoryProduct::consumableInventory()->where('quantity', '<=', 0)->count();
        $lowStockCount = InventoryProduct::consumableInventory()->whereColumn('quantity', '<=', 'low_stock_threshold')
            ->where('quantity', '>', 0)
            ->count();

        return response()->json([
            'data' => $products->items(),
            'pagination' => [
                'current_page' => $products->currentPage(),
                'last_page' => $products->lastPage(),
                'per_page' => $products->perPage(),
                'total' => $products->total(),
                'from' => $products->firstItem(),
                'to' => $products->lastItem(),
            ],
            'metrics' => [
                'total_low_stock_alerts' => $products->total(),
                'out_of_stock_count' => $outOfStockCount,
                'low_stock_count' => $lowStockCount,
            ],
        ]);
    }

    /**
     * Add inventory stock to a product.
     */
    public function addStock(Request $request, int $id): JsonResponse
    {
        $product = InventoryProduct::findOrFail($id);

        $validated = $request->validate([
            'quantity' => ['required', 'integer', 'min:1'],
            'buy_price' => ['required', 'numeric', 'min:0'],
            'mrp' => ['required', 'numeric', 'min:0'],
            'average_price' => ['nullable', 'numeric', 'min:0'],
            'vendor_id' => ['nullable', 'exists:vendors,id'],
            'business_unit' => ['nullable', 'string', 'max:50'],
            'low_stock_threshold' => ['nullable', 'integer', 'min:1'],
            'inventory_date' => ['nullable', 'date'],
            'notes' => ['nullable', 'string', 'max:500'],
        ]);

        $admin = $request->user();
        if ($admin && ! empty($admin->clinic_id) && ! empty($product->clinic_id) && (int) $product->clinic_id !== (int) $admin->clinic_id) {
            return response()->json([
                'message' => 'Unauthorized. This product does not belong to your assigned clinic.',
            ], 403);
        }

        $quantityAdded = (int) $validated['quantity'];
        $buyPrice = (float) $validated['buy_price'];
        $mrp = (float) $validated['mrp'];

        $oldQty = (int) ($product->quantity ?? 0);
        $oldAvg = (float) ($product->average_price ?? $product->buy_price ?? 0);
        $totalQty = $oldQty + $quantityAdded;

        // Calculate weighted average price
        if (isset($validated['average_price']) && is_numeric($validated['average_price']) && (float) $validated['average_price'] > 0) {
            $averagePrice = (float) $validated['average_price'];
        } else {
            $averagePrice = $totalQty > 0
                ? ($oldQty > 0 && $oldAvg > 0
                    ? round((($oldQty * $oldAvg) + ($quantityAdded * $buyPrice)) / $totalQty, 2)
                    : round($buyPrice, 2))
                : round($buyPrice, 2);
        }

        $inventoryDate = ! empty($validated['inventory_date'])
            ? Carbon::parse($validated['inventory_date'])
            : Carbon::now();

        $product->update([
            'quantity' => $totalQty,
            'last_added_quantity' => $quantityAdded,
            'buy_price' => $buyPrice,
            'mrp' => $mrp,
            'average_price' => $averagePrice,
            'vendor_id' => $validated['vendor_id'] ?? $product->vendor_id,
            'business_unit' => $validated['business_unit'] ?? $product->business_unit,
            'low_stock_threshold' => $validated['low_stock_threshold'] ?? $product->low_stock_threshold ?? 10,
            'inventory_updated_by' => StaffPermissionCatalog::resolveAdminForeignId($admin),
            'inventory_updated_at' => $inventoryDate,
            'is_used' => true, // Product now has active inventory
        ]);

        // Record stock entry log
        InventoryStockLog::create([
            'product_id' => $product->id,
            'vendor_id' => $validated['vendor_id'] ?? $product->vendor_id,
            'admin_id' => StaffPermissionCatalog::resolveRequiredAdminForeignId($admin, $product->created_by_admin_id),
            'quantity' => $quantityAdded,
            'business_unit' => $product->business_unit,
            'buy_price' => $buyPrice,
            'mrp' => $mrp,
            'average_price' => $averagePrice,
            'type' => 'purchase',
            'notes' => $validated['notes'] ?? null,
            'created_at' => $inventoryDate,
            'updated_at' => $inventoryDate,
        ]);

        AdminActivityLog::record(
            StaffPermissionCatalog::actorType($admin),
            $admin->id,
            'inventory_stock_added',
            "'{$admin->name}' added {$quantityAdded} units of stock for product '{$product->product_name}' (Total: {$totalQty}).",
            $request
        );

        return response()->json([
            'message' => "Successfully added {$quantityAdded} units to '{$product->product_name}'.",
            'product' => $product->fresh()->load([
                'category:id,name',
                'brand:id,name',
                'vendor:id,vendor_code,vendor_name,company_name',
                'inventoryUpdater:id,name,email',
                'issueIssuer:id,name,email',
            ]),
        ]);
    }

    /**
     * Issue / Dispense inventory stock (less quantity).
     */
    public function issueStock(Request $request, int $id): JsonResponse
    {
        $product = InventoryProduct::with('category:id,name,slug')->findOrFail($id);

        $catSlug = strtolower(trim((string) ($product->category->slug ?? '')));
        $catName = strtolower(trim((string) ($product->category->name ?? '')));
        if (! in_array($catSlug, ['consumable', 'consumables'], true) && ! in_array($catName, ['consumable', 'consumables'], true)) {
            return response()->json([
                'message' => 'Less Inventory is only allowed for Consumables category products.',
            ], 422);
        }

        $validated = $request->validate([
            'quantity' => ['required', 'integer', 'min:1'],
            'inventory_date' => ['nullable', 'date'],
            'notes' => ['nullable', 'string', 'max:500'],
        ], [
            'quantity.required' => 'Please enter the quantity to issue.',
            'quantity.min' => 'Quantity to issue must be at least 1.',
        ]);

        $quantityToIssue = (int) $validated['quantity'];
        $currentQty = (int) $product->quantity;

        if ($quantityToIssue > $currentQty) {
            return response()->json([
                'message' => "Cannot issue {$quantityToIssue} units. Only {$currentQty} units are currently available in stock.",
                'errors' => [
                    'quantity' => ["Cannot issue {$quantityToIssue} units. Only {$currentQty} units available in stock."],
                ],
            ], 422);
        }

        $admin = $request->user();
        if ($admin && ! empty($admin->clinic_id) && ! empty($product->clinic_id) && (int) $product->clinic_id !== (int) $admin->clinic_id) {
            return response()->json([
                'message' => 'Unauthorized. This product does not belong to your assigned clinic.',
            ], 403);
        }

        $newQty = $currentQty - $quantityToIssue;

        $issueDate = ! empty($validated['inventory_date'])
            ? Carbon::parse($validated['inventory_date'])
            : Carbon::now();

        $product->update([
            'quantity' => $newQty,
            'last_issued_quantity' => $quantityToIssue,
            'last_issued_at' => $issueDate,
            'last_issued_by' => StaffPermissionCatalog::resolveAdminForeignId($admin),
        ]);

        // Record stock issue log
        InventoryStockLog::create([
            'product_id' => $product->id,
            'vendor_id' => null,
            'admin_id' => StaffPermissionCatalog::resolveRequiredAdminForeignId($admin, $product->created_by_admin_id),
            'quantity' => -$quantityToIssue,
            'business_unit' => $product->business_unit,
            'buy_price' => $product->buy_price,
            'mrp' => $product->mrp,
            'average_price' => $product->average_price,
            'type' => 'issue',
            'notes' => $validated['notes'] ?? 'Issued from inventory stock',
            'created_at' => $issueDate,
            'updated_at' => $issueDate,
        ]);

        AdminActivityLog::record(
            StaffPermissionCatalog::actorType($admin),
            $admin->id,
            'inventory_stock_issued',
            "'{$admin->name}' issued {$quantityToIssue} units of '{$product->product_name}'. Remaining stock: {$newQty}.",
            $request
        );

        return response()->json([
            'message' => "Successfully issued {$quantityToIssue} units of '{$product->product_name}'. Remaining available stock: {$newQty}.",
            'product' => $product->fresh()->load([
                'category:id,name,slug',
                'brand:id,name',
                'vendor:id,vendor_code,vendor_name,company_name',
                'inventoryUpdater:id,name,email',
                'issueIssuer:id,name,email',
            ]),
        ]);
    }

    /**
     * Edit / update an existing inventory stock record.
     * Strictly enforces ownership: Only the admin who added the inventory can edit it.
     */
    public function updateStock(Request $request, int $id): JsonResponse
    {
        $product = InventoryProduct::findOrFail($id);

        $admin = $request->user();
        if ($admin && ! empty($admin->clinic_id) && ! empty($product->clinic_id) && (int) $product->clinic_id !== (int) $admin->clinic_id) {
            return response()->json([
                'message' => 'Unauthorized. This product does not belong to your assigned clinic.',
            ], 403);
        }

        // Ownership enforcement within the same clinic (supports multiple admins per clinic)
        if (! ($admin instanceof Staff) && empty($product->clinic_id) && $product->inventory_updated_by && (int) $product->inventory_updated_by !== (int) $admin->id) {
            return response()->json([
                'message' => 'Unauthorized. Only admins from this clinic can edit its inventory.',
            ], 403);
        }

        $validated = $request->validate([
            'quantity' => ['required', 'integer', 'min:0'],
            'buy_price' => ['required', 'numeric', 'min:0'],
            'mrp' => ['required', 'numeric', 'min:0'],
            'average_price' => ['nullable', 'numeric', 'min:0'],
            'vendor_id' => ['nullable', 'exists:vendors,id'],
            'business_unit' => ['nullable', 'string', 'max:50'],
            'low_stock_threshold' => ['nullable', 'integer', 'min:1'],
            'inventory_date' => ['nullable', 'date'],
            'notes' => ['nullable', 'string', 'max:500'],
        ]);

        $admin = $request->user();
        $oldQty = (int) $product->quantity;
        $newQty = (int) $validated['quantity'];
        $diff = $newQty - $oldQty;

        $averagePrice = isset($validated['average_price']) && (float) $validated['average_price'] > 0
            ? (float) $validated['average_price']
            : ($product->average_price ?? (float) $validated['buy_price']);

        $inventoryDate = ! empty($validated['inventory_date'])
            ? Carbon::parse($validated['inventory_date'])
            : Carbon::now();

        $product->update([
            'quantity' => $newQty,
            'last_added_quantity' => $newQty,
            'buy_price' => (float) $validated['buy_price'],
            'mrp' => (float) $validated['mrp'],
            'average_price' => $averagePrice,
            'vendor_id' => $validated['vendor_id'] ?? null,
            'business_unit' => $validated['business_unit'] ?? $product->business_unit,
            'low_stock_threshold' => $validated['low_stock_threshold'] ?? $product->low_stock_threshold ?? 10,
            'inventory_updated_by' => StaffPermissionCatalog::resolveAdminForeignId($admin),
            'inventory_updated_at' => $inventoryDate,
        ]);

        // Record adjustment log
        InventoryStockLog::create([
            'product_id' => $product->id,
            'vendor_id' => $validated['vendor_id'] ?? null,
            'admin_id' => StaffPermissionCatalog::resolveRequiredAdminForeignId($admin, $product->created_by_admin_id),
            'quantity' => $diff,
            'business_unit' => $product->business_unit,
            'buy_price' => (float) $validated['buy_price'],
            'mrp' => (float) $validated['mrp'],
            'average_price' => (float) $validated['average_price'],
            'type' => 'adjustment',
            'notes' => $validated['notes'] ?? 'Manual stock edit / adjustment',
            'created_at' => $inventoryDate,
            'updated_at' => $inventoryDate,
        ]);

        AdminActivityLog::record(
            StaffPermissionCatalog::actorType($admin),
            $admin->id,
            'inventory_stock_updated',
            "'{$admin->name}' edited inventory for product '{$product->product_name}'. Set quantity to {$newQty}.",
            $request
        );

        return response()->json([
            'message' => "Inventory updated successfully for '{$product->product_name}'.",
            'product' => $product->fresh()->load([
                'category:id,name',
                'brand:id,name',
                'vendor:id,vendor_code,vendor_name,company_name',
                'inventoryUpdater:id,name,email',
                'issueIssuer:id,name,email',
            ]),
        ]);
    }

    /**
     * Get active vendors list for dropdown selection.
     */
    public function vendors(Request $request): JsonResponse
    {
        $vendors = Vendor::where('status', 'active')
            ->orderBy('vendor_name', 'asc')
            ->get(['id', 'vendor_code', 'vendor_name', 'company_name', 'mobile', 'email']);

        return response()->json([
            'data' => $vendors,
        ]);
    }

    /**
     * Get stock audit logs for a product.
     */
    public function logs(Request $request, int $id): JsonResponse
    {
        $product = InventoryProduct::with([
            'clinic:id,clinic_code,name,branch_name,location,city',
            'category:id,name',
            'brand:id,name',
            'vendor:id,vendor_code,vendor_name,company_name',
            'creator:id,name,email',
            'inventoryUpdater:id,name,email',
            'issueIssuer:id,name,email',
        ])->findOrFail($id);

        $admin = $request->user();
        if ($admin && ! empty($admin->clinic_id) && ! empty($product->clinic_id) && (int) $product->clinic_id !== (int) $admin->clinic_id) {
            return response()->json([
                'message' => 'Unauthorized. This product does not belong to your assigned clinic.',
            ], 403);
        }

        $logs = InventoryStockLog::with([
            'vendor:id,vendor_name,company_name',
            'admin:id,name,email',
        ])
            ->where('product_id', $id)
            ->orderBy('created_at', 'desc')
            ->get();

        return response()->json([
            'data' => $logs,
            'product' => $product,
        ]);
    }

    /**
     * Summary stock metrics for dashboard and badges.
     */
    public function stats(Request $request): JsonResponse
    {
        $query = InventoryProduct::consumableInventory();
        $user = $request->user();
        if ($user && ! empty($user->clinic_id)) {
            $query->where('clinic_id', $user->clinic_id);
        } elseif ($clinicId = $request->input('clinic_id')) {
            if ($clinicId !== '' && $clinicId !== 'all') {
                $query->where('clinic_id', $clinicId);
            }
        }

        $outOfStockCount = (clone $query)->where('quantity', '<=', 0)->count();
        $lowStockCount = (clone $query)->whereColumn('quantity', '<=', 'low_stock_threshold')
            ->where('quantity', '>', 0)
            ->count();

        return response()->json([
            'total_products' => (clone $query)->count(),
            'out_of_stock_count' => $outOfStockCount,
            'low_stock_count' => $lowStockCount,
            'total_low_stock_alerts' => $outOfStockCount + $lowStockCount,
        ]);
    }

    /**
     * Get inventory reports with product, date, vendor, admin, category, and type filters.
     * Supports both 'products' (inventory_products table) and 'transactions' (inventory_stock_logs table).
     */
    public function reports(Request $request): JsonResponse
    {
        $reportType = $request->input('report_type');

        // ================= 1. PRODUCTS VALUATION REPORT (inventory_products table) =================
        if ($reportType === 'products') {
            $query = InventoryProduct::consumableInventory()->with([
                'clinic:id,clinic_code,name,branch_name,location,city',
                'category:id,name',
                'brand:id,name',
                'vendor:id,vendor_code,vendor_name,company_name,mobile',
                'creator:id,name,email',
                'inventoryUpdater:id,name,email',
                'issueIssuer:id,name,email',
            ]);

            $user = $request->user();
            if ($user && ! empty($user->clinic_id)) {
                $query->where('clinic_id', $user->clinic_id);
            } elseif ($clinicId = $request->input('clinic_id')) {
                if ($clinicId !== '' && $clinicId !== 'all') {
                    $query->where('clinic_id', $clinicId);
                }
            }

            if ($search = $request->input('search')) {
                $query->where(function ($q) use ($search) {
                    $q->where('product_name', 'like', "%{$search}%")
                        ->orWhere('business_unit', 'like', "%{$search}%")
                        ->orWhere('product_type', 'like', "%{$search}%")
                        ->orWhereHas('category', fn ($cq) => $cq->where('name', 'like', "%{$search}%"))
                        ->orWhereHas('brand', fn ($bq) => $bq->where('name', 'like', "%{$search}%"))
                        ->orWhereHas('vendor', fn ($vq) => $vq->where('vendor_name', 'like', "%{$search}%")->orWhere('company_name', 'like', "%{$search}%"));
                });
            }

            if ($productId = $request->input('product_id')) {
                $query->where('id', $productId);
            }

            if ($vendorId = $request->input('vendor_id')) {
                $query->where('vendor_id', $vendorId);
            }

            if ($adminId = $request->input('admin_id')) {
                $query->where(function ($q) use ($adminId) {
                    $q->where('created_by_admin_id', $adminId)
                        ->orWhere('inventory_updated_by', $adminId)
                        ->orWhere('last_issued_by', $adminId);
                });
            }

            if ($categoryId = $request->input('category_id')) {
                $query->where('category_id', $categoryId);
            }

            if ($status = $request->input('stock_status')) {
                if ($status === 'in_stock') {
                    $query->whereColumn('quantity', '>', 'low_stock_threshold');
                } elseif ($status === 'low_stock') {
                    $query->whereColumn('quantity', '<=', 'low_stock_threshold')->where('quantity', '>', 0);
                } elseif ($status === 'out_of_stock') {
                    $query->where('quantity', '<=', 0);
                }
            }

            if ($startDate = $request->input('start_date')) {
                $query->whereDate('created_at', '>=', Carbon::parse($startDate)->toDateString());
            }

            if ($endDate = $request->input('end_date')) {
                $query->whereDate('created_at', '<=', Carbon::parse($endDate)->toDateString());
            }

            $baseMetrics = clone $query;
            $totalProducts = (clone $baseMetrics)->count();
            $totalStockUnits = (int) (clone $baseMetrics)->sum('quantity');
            $totalValuation = (float) (clone $baseMetrics)->selectRaw('COALESCE(SUM(quantity * COALESCE(buy_price, 0)), 0) as val')->value('val');
            $totalRetailValue = (float) (clone $baseMetrics)->selectRaw('COALESCE(SUM(quantity * COALESCE(mrp, 0)), 0) as val')->value('val');
            $lowStockCount = (clone $baseMetrics)->whereColumn('quantity', '<=', 'low_stock_threshold')->where('quantity', '>', 0)->count();
            $outOfStockCount = (clone $baseMetrics)->where('quantity', '<=', 0)->count();

            $perPage = min((int) $request->input('per_page', 15), 100);
            $products = $query->orderBy('product_name', 'asc')->paginate($perPage);

            return response()->json([
                'report_type' => 'products',
                'data' => $products->items(),
                'pagination' => [
                    'current_page' => $products->currentPage(),
                    'last_page' => $products->lastPage(),
                    'per_page' => $products->perPage(),
                    'total' => $products->total(),
                    'from' => $products->firstItem(),
                    'to' => $products->lastItem(),
                ],
                'metrics' => [
                    'total_products' => $totalProducts,
                    'total_stock_units' => $totalStockUnits,
                    'total_valuation' => $totalValuation,
                    'total_retail_value' => $totalRetailValue,
                    'low_stock_count' => $lowStockCount,
                    'out_of_stock_count' => $outOfStockCount,
                ],
            ]);
        }

        // ================= 2. TRANSACTIONS AUDIT REPORT (inventory_stock_logs table) =================
        $query = InventoryStockLog::with([
            'product:id,product_name,category_id,brand_id,business_unit,quantity,buy_price,average_price',
            'product.category:id,name',
            'product.brand:id,name',
            'vendor:id,vendor_code,vendor_name,company_name,mobile',
            'admin:id,name,email',
        ])->whereHas('product', fn ($pq) => $pq->consumableInventory());

        if ($productId = $request->input('product_id')) {
            $query->where('product_id', $productId);
        }

        if ($vendorId = $request->input('vendor_id')) {
            $query->where('vendor_id', $vendorId);
        }

        $user = $request->user();
        if ($user && ! empty($user->clinic_id)) {
            $query->whereHas('product', fn ($pq) => $pq->where('clinic_id', $user->clinic_id));
        } elseif ($clinicId = $request->input('clinic_id')) {
            if ($clinicId !== '' && $clinicId !== 'all') {
                $query->whereHas('product', fn ($pq) => $pq->where('clinic_id', $clinicId));
            }
        }

        if ($adminId = $request->input('admin_id')) {
            $query->where('admin_id', $adminId);
        }

        if ($type = $request->input('type')) {
            if ($type === 'added' || $type === 'purchase' || $type === 'credit') {
                $query->whereIn('type', ['purchase', 'added']);
            } elseif ($type === 'issued' || $type === 'issue' || $type === 'debit') {
                $query->whereIn('type', ['issue', 'issued']);
            } elseif ($type === 'adjustment') {
                $query->where('type', 'adjustment');
            }
        }

        if ($startDate = $request->input('start_date')) {
            $query->whereDate('created_at', '>=', Carbon::parse($startDate)->toDateString());
        }

        if ($endDate = $request->input('end_date')) {
            $query->whereDate('created_at', '<=', Carbon::parse($endDate)->toDateString());
        }

        if ($search = $request->input('search')) {
            $query->where(function ($q) use ($search) {
                $q->where('notes', 'like', "%{$search}%")
                    ->orWhereHas('product', fn ($pq) => $pq->where('product_name', 'like', "%{$search}%"))
                    ->orWhereHas('vendor', fn ($vq) => $vq->where('vendor_name', 'like', "%{$search}%")->orWhere('company_name', 'like', "%{$search}%"))
                    ->orWhereHas('admin', fn ($aq) => $aq->where('name', 'like', "%{$search}%")->orWhere('email', 'like', "%{$search}%"));
            });
        }

        $baseMetrics = clone $query;
        $totalRecords = (clone $baseMetrics)->count();

        $creditQuery = (clone $baseMetrics)->whereIn('type', ['purchase', 'added']);
        $totalCreditQty = (int) (clone $creditQuery)->sum('quantity');
        $totalCreditValue = (float) (clone $creditQuery)->selectRaw('COALESCE(SUM(ABS(quantity) * COALESCE(buy_price, 0)), 0) as total_val')->value('total_val');

        $debitQuery = (clone $baseMetrics)->whereIn('type', ['issue', 'issued']);
        $totalDebitQty = abs((int) (clone $debitQuery)->sum('quantity'));
        $totalDebitValue = (float) (clone $debitQuery)->selectRaw('COALESCE(SUM(ABS(quantity) * COALESCE(buy_price, 0)), 0) as total_val')->value('total_val');

        $perPage = min((int) $request->input('per_page', 15), 100);
        $logs = $query->orderBy('created_at', 'desc')->orderBy('id', 'desc')->paginate($perPage);

        return response()->json([
            'report_type' => 'transactions',
            'data' => $logs->items(),
            'pagination' => [
                'current_page' => $logs->currentPage(),
                'last_page' => $logs->lastPage(),
                'per_page' => $logs->perPage(),
                'total' => $logs->total(),
                'from' => $logs->firstItem(),
                'to' => $logs->lastItem(),
            ],
            'metrics' => [
                'total_records' => $totalRecords,
                'total_credit_qty' => $totalCreditQty,
                'total_credit_value' => $totalCreditValue,
                'total_debit_qty' => $totalDebitQty,
                'total_debit_value' => $totalDebitValue,
                'net_qty' => $totalCreditQty - $totalDebitQty,
                'net_value' => $totalCreditValue - $totalDebitValue,
            ],
        ]);
    }

    /**
     * Get filter dropdown options for inventory reports.
     */
    public function reportFilterOptions(): JsonResponse
    {
        $products = InventoryProduct::consumableInventory()->orderBy('product_name', 'asc')
            ->get(['id', 'product_name', 'business_unit', 'quantity']);

        $categories = InventoryCategory::mainCategories()
            ->where(function ($q) {
                $q->whereNull('product_type')->orWhereNotIn('product_type', InventoryProduct::RETAIL_TYPES);
            })
            ->where('status', 'active')
            ->orderBy('name', 'asc')
            ->get(['id', 'name']);

        $vendors = Vendor::where('status', 'active')
            ->orderBy('vendor_name', 'asc')
            ->get(['id', 'vendor_code', 'vendor_name', 'company_name']);

        $admins = Admin::orderBy('name', 'asc')
            ->get(['id', 'name', 'email']);

        return response()->json([
            'products' => $products,
            'categories' => $categories,
            'vendors' => $vendors,
            'admins' => $admins,
        ]);
    }
}
