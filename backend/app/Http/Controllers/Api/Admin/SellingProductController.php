<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Models\AdminActivityLog;
use App\Models\Clinic;
use App\Models\InventoryBrand;
use App\Models\InventoryCategory;
use App\Models\InventoryProduct;
use App\Models\InventoryStockLog;
use App\Models\Vendor;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class SellingProductController extends Controller
{
    /**
     * Dropdown options for Selling Product forms & filters.
     */
    public function dropdownOptions(Request $request): JsonResponse
    {
        $user = $request->user();

        $clinicsQuery = Clinic::where('status', Clinic::STATUS_ACTIVE);
        if ($user && ! empty($user->clinic_id)) {
            $clinicsQuery->where('id', $user->clinic_id);
        }
        $clinics = $clinicsQuery
            ->orderBy('name')
            ->get(['id', 'clinic_code', 'name', 'branch_name', 'location', 'address', 'city', 'state', 'postal_code', 'phone', 'email']);

        $categories = InventoryCategory::active()
            ->mainCategories()
            ->whereIn('product_type', InventoryProduct::RETAIL_TYPES)
            ->with([
                'children' => function ($q) {
                    $q->where('status', 'active')
                        ->whereIn('product_type', InventoryProduct::RETAIL_TYPES)
                        ->orderBy('name', 'asc')
                        ->select(['id', 'parent_id', 'name', 'slug']);
                },
            ])
            ->orderBy('name', 'asc')
            ->get(['id', 'name', 'slug']);

        $brands = InventoryBrand::active()
            ->whereIn('product_type', InventoryProduct::RETAIL_TYPES)
            ->orderBy('name', 'asc')
            ->get(['id', 'name', 'slug']);

        $vendors = Vendor::where('status', 'active')
            ->orderBy('vendor_name', 'asc')
            ->get(['id', 'vendor_code', 'vendor_name', 'company_name', 'mobile']);

        return response()->json([
            'success' => true,
            'clinics' => $clinics,
            'categories' => $categories,
            'brands' => $brands,
            'vendors' => $vendors,
        ]);
    }

    /**
     * Quick-create a Selling main category.
     */
    public function storeCategory(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'name' => [
                'required',
                'string',
                'max:255',
                Rule::unique('inventory_categories', 'name')->where(function ($q) {
                    $q->whereIn('product_type', InventoryProduct::RETAIL_TYPES)
                        ->whereNull('parent_id')
                        ->whereNull('deleted_at');
                }),
            ],
            'description' => ['nullable', 'string', 'max:2000'],
        ]);

        $baseSlug = Str::slug($validated['name'].'-selling');
        $slug = $baseSlug ?: 'selling-cat';
        $counter = 1;
        while (InventoryCategory::withTrashed()->where('slug', $slug)->exists()) {
            $slug = "{$baseSlug}-{$counter}";
            $counter++;
        }

        $admin = $request->user();

        $category = InventoryCategory::create([
            'parent_id' => null,
            'product_type' => 'Retail Products',
            'name' => trim($validated['name']),
            'slug' => $slug,
            'description' => $validated['description'] ?? null,
            'status' => 'active',
            'created_by' => $admin?->id,
        ]);

        if ($admin) {
            AdminActivityLog::record(
                'admin',
                $admin->id,
                'selling_category_created',
                "Admin '{$admin->name}' created selling product category '{$category->name}'.",
                $request
            );
        }

        return response()->json([
            'success' => true,
            'message' => "Selling category '{$category->name}' created successfully.",
            'category' => $category->load('children'),
        ], 201);
    }

    /**
     * Quick-create a Selling sub-category under a parent Selling category.
     */
    public function storeSubCategory(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'parent_id' => [
                'required',
                Rule::exists('inventory_categories', 'id')->where(function ($q) {
                    $q->whereIn('product_type', InventoryProduct::RETAIL_TYPES)
                        ->whereNull('parent_id')
                        ->whereNull('deleted_at');
                }),
            ],
            'name' => [
                'required',
                'string',
                'max:255',
                Rule::unique('inventory_categories', 'name')->where(function ($q) use ($request) {
                    $q->whereIn('product_type', InventoryProduct::RETAIL_TYPES)
                        ->where('parent_id', $request->input('parent_id'))
                        ->whereNull('deleted_at');
                }),
            ],
            'description' => ['nullable', 'string', 'max:2000'],
        ], [
            'parent_id.required' => 'Please select a parent category first.',
            'parent_id.exists' => 'Selected parent category is invalid for Selling Products.',
        ]);

        $baseSlug = Str::slug($validated['name'].'-sub-selling');
        $slug = $baseSlug ?: 'selling-sub';
        $counter = 1;
        while (InventoryCategory::withTrashed()->where('slug', $slug)->exists()) {
            $slug = "{$baseSlug}-{$counter}";
            $counter++;
        }

        $admin = $request->user();

        $subCategory = InventoryCategory::create([
            'parent_id' => (int) $validated['parent_id'],
            'product_type' => 'Retail Products',
            'name' => trim($validated['name']),
            'slug' => $slug,
            'description' => $validated['description'] ?? null,
            'status' => 'active',
            'created_by' => $admin?->id,
        ]);

        if ($admin) {
            AdminActivityLog::record(
                'admin',
                $admin->id,
                'selling_sub_category_created',
                "Admin '{$admin->name}' created selling product sub-category '{$subCategory->name}'.",
                $request
            );
        }

        return response()->json([
            'success' => true,
            'message' => "Sub-category '{$subCategory->name}' created successfully.",
            'sub_category' => $subCategory,
        ], 201);
    }

    /**
     * Quick-create a Selling product brand.
     */
    public function storeBrand(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'name' => [
                'required',
                'string',
                'max:255',
                Rule::unique('inventory_brands', 'name')->where(function ($q) {
                    $q->whereIn('product_type', InventoryProduct::RETAIL_TYPES)
                        ->whereNull('deleted_at');
                }),
            ],
            'description' => ['nullable', 'string', 'max:2000'],
        ]);

        $baseSlug = Str::slug($validated['name'].'-selling');
        $slug = $baseSlug ?: 'selling-brand';
        $counter = 1;
        while (InventoryBrand::withTrashed()->where('slug', $slug)->exists()) {
            $slug = "{$baseSlug}-{$counter}";
            $counter++;
        }

        $admin = $request->user();

        $brand = InventoryBrand::create([
            'product_type' => 'Retail Products',
            'name' => trim($validated['name']),
            'slug' => $slug,
            'description' => $validated['description'] ?? null,
            'status' => 'active',
            'created_by' => $admin?->id,
        ]);

        if ($admin) {
            AdminActivityLog::record(
                'admin',
                $admin->id,
                'selling_brand_created',
                "Admin '{$admin->name}' created selling product brand '{$brand->name}'.",
                $request
            );
        }

        return response()->json([
            'success' => true,
            'message' => "Brand '{$brand->name}' created successfully.",
            'brand' => $brand,
        ], 201);
    }

    /**
     * List Selling products (Product Details directory).
     */
    public function index(Request $request): JsonResponse
    {
        $query = InventoryProduct::selling()->with([
            'clinic:id,clinic_code,name,branch_name,location,city',
            'category:id,name,slug',
            'subCategory:id,parent_id,name,slug',
            'brand:id,name,slug',
            'vendor:id,vendor_code,vendor_name,company_name',
            'creator:id,name,email',
        ])->withSum('saleItems as total_sold_qty', 'quantity');

        $user = $request->user();
        if ($user && ! empty($user->clinic_id)) {
            $query->where('clinic_id', $user->clinic_id);
        } elseif ($clinicId = $request->input('clinic_id')) {
            if ($clinicId !== '' && $clinicId !== 'all') {
                $query->where('clinic_id', $clinicId);
            }
        }

        if ($search = trim((string) $request->input('search'))) {
            $query->where(function ($q) use ($search) {
                $q->where('product_name', 'like', "%{$search}%")
                    ->orWhere('sku', 'like', "%{$search}%")
                    ->orWhere('description', 'like', "%{$search}%")
                    ->orWhereHas('category', fn ($cq) => $cq->where('name', 'like', "%{$search}%"))
                    ->orWhereHas('subCategory', fn ($scq) => $scq->where('name', 'like', "%{$search}%"))
                    ->orWhereHas('brand', fn ($bq) => $bq->where('name', 'like', "%{$search}%"));
            });
        }

        if ($categoryId = $request->input('category_id')) {
            $query->where('category_id', $categoryId);
        }

        if ($subCategoryId = $request->input('sub_category_id')) {
            $query->where('sub_category_id', $subCategoryId);
        }

        if ($brandId = $request->input('brand_id')) {
            $query->where('brand_id', $brandId);
        }

        if ($request->has('status') && $request->input('status') !== '' && $request->input('status') !== 'all') {
            $query->where('status', $request->input('status'));
        }

        $perPage = min((int) $request->input('per_page', 10), 100);
        $products = $query->orderBy('created_at', 'desc')->orderBy('id', 'desc')->paginate($perPage);

        return response()->json($products);
    }

    /**
     * Store a newly created Selling Product (product_type = 'Selling').
     */
    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'clinic_id' => ['nullable', 'integer', 'exists:clinics,id'],
            'category_id' => [
                'required',
                Rule::exists('inventory_categories', 'id')->where(function ($q) {
                    $q->whereIn('product_type', InventoryProduct::RETAIL_TYPES)->whereNull('parent_id')->whereNull('deleted_at');
                }),
            ],
            'sub_category_id' => [
                'nullable',
                Rule::exists('inventory_categories', 'id')->where(function ($q) use ($request) {
                    $q->whereIn('product_type', InventoryProduct::RETAIL_TYPES)
                        ->where('parent_id', $request->input('category_id'))
                        ->whereNull('deleted_at');
                }),
            ],
            'brand_id' => [
                'nullable',
                Rule::exists('inventory_brands', 'id')->where(function ($q) {
                    $q->whereIn('product_type', InventoryProduct::RETAIL_TYPES)->whereNull('deleted_at');
                }),
            ],
            'product_name' => ['required', 'string', 'max:255'],
            'sku' => ['nullable', 'string', 'max:100'],
            'description' => ['nullable', 'string', 'max:2000'],
            'business_unit' => ['required', 'string', 'max:50'],
            'product_unit' => ['nullable', 'integer', 'min:1'],
            'quantity' => ['nullable', 'integer', 'min:0'],
            'buy_price' => ['nullable', 'numeric', 'min:0'],
            'selling_price' => ['nullable', 'numeric', 'min:0'],
            'mrp' => ['nullable', 'numeric', 'min:0'],
            'gst_percentage' => ['nullable', 'numeric', 'min:0', 'max:100'],
            'low_stock_threshold' => ['nullable', 'integer', 'min:1'],
            'status' => ['nullable', 'in:active,inactive'],
            'product_image' => ['nullable', 'file', 'mimes:jpeg,png,jpg,webp', 'max:5120'],
        ], [
            'category_id.required' => 'Please select a category.',
            'category_id.exists' => 'Selected category is invalid for Selling Products.',
            'sub_category_id.exists' => 'Selected sub-category does not belong to the chosen category.',
            'brand_id.exists' => 'Selected brand is invalid for Selling Products.',
            'product_image.max' => 'Product image size cannot exceed 5MB.',
            'product_image.mimes' => 'Image must be JPG, JPEG, PNG, or WEBP.',
        ]);

        $admin = $request->user();

        $product = DB::transaction(function () use ($request, $validated, $admin) {
            $imagePath = null;
            if ($request->hasFile('product_image')) {
                $imagePath = $request->file('product_image')->store('inventory/selling-products', 'public');
            }

            $clinicId = $admin->clinic_id ?? $validated['clinic_id'] ?? Clinic::orderBy('id')->value('id');
            $sellingPrice = isset($validated['selling_price']) && $validated['selling_price'] !== ''
                ? (float) $validated['selling_price']
                : (isset($validated['mrp']) && $validated['mrp'] !== '' ? (float) $validated['mrp'] : null);
            $mrp = isset($validated['mrp']) && $validated['mrp'] !== ''
                ? (float) $validated['mrp']
                : $sellingPrice;
            $buyPrice = isset($validated['buy_price']) && $validated['buy_price'] !== ''
                ? (float) $validated['buy_price']
                : null;
            $openingQty = isset($validated['quantity']) && $validated['quantity'] !== ''
                ? (int) $validated['quantity']
                : 0;
            $now = Carbon::now();

            $created = InventoryProduct::create([
                'clinic_id' => $clinicId,
                'category_id' => $validated['category_id'],
                'sub_category_id' => $validated['sub_category_id'] ?? null,
                'brand_id' => $validated['brand_id'] ?? null,
                'product_image' => $imagePath,
                'product_name' => trim($validated['product_name']),
                'sku' => ! empty($validated['sku']) ? trim($validated['sku']) : null,
                'description' => ! empty($validated['description']) ? trim($validated['description']) : null,
                'business_unit' => $validated['business_unit'],
                'product_unit' => isset($validated['product_unit']) ? (int) $validated['product_unit'] : 1,
                'quantity' => $openingQty,
                'last_added_quantity' => $openingQty > 0 ? $openingQty : null,
                'buy_price' => $buyPrice,
                'mrp' => $mrp,
                'selling_price' => $sellingPrice,
                'gst_percentage' => isset($validated['gst_percentage']) && $validated['gst_percentage'] !== '' ? round((float) $validated['gst_percentage'], 2) : null,
                'average_price' => $buyPrice,
                'low_stock_threshold' => isset($validated['low_stock_threshold']) ? (int) $validated['low_stock_threshold'] : 10,
                'inventory_updated_by' => $openingQty > 0 ? $admin->id : null,
                'inventory_updated_at' => $openingQty > 0 ? $now : null,
                'product_type' => 'Retail Products',
                'custom_product_type' => null,
                'status' => $validated['status'] ?? 'active',
                'is_used' => $openingQty > 0,
                'created_by_admin_id' => $admin->id,
            ]);

            if ($openingQty > 0) {
                InventoryStockLog::create([
                    'product_id' => $created->id,
                    'vendor_id' => null,
                    'admin_id' => $admin->id,
                    'quantity' => $openingQty,
                    'business_unit' => $created->business_unit,
                    'buy_price' => $buyPrice,
                    'mrp' => $mrp,
                    'average_price' => $buyPrice,
                    'type' => 'purchase',
                    'notes' => 'Opening stock added during product creation',
                    'created_at' => $now,
                    'updated_at' => $now,
                ]);
            }

            return $created;
        });

        AdminActivityLog::record(
            'admin',
            $admin->id,
            'selling_product_created',
            "Admin '{$admin->name}' created selling product '{$product->product_name}' (ID: {$product->id}).",
            $request
        );

        return response()->json([
            'success' => true,
            'message' => "Selling product '{$product->product_name}' created successfully.",
            'product' => $product->load(['category', 'subCategory', 'brand', 'creator', 'clinic']),
        ], 201);
    }

    /**
     * Show a single Selling Product.
     */
    public function show(Request $request, int $id): JsonResponse
    {
        $product = InventoryProduct::selling()
            ->with(['category', 'subCategory', 'brand', 'vendor', 'creator', 'clinic'])
            ->withSum('saleItems as total_sold_qty', 'quantity')
            ->findOrFail($id);

        $admin = $request->user();
        if ($admin && ! empty($admin->clinic_id) && ! empty($product->clinic_id) && (int) $product->clinic_id !== (int) $admin->clinic_id) {
            return response()->json([
                'message' => 'Unauthorized. This product does not belong to your assigned clinic.',
            ], 403);
        }

        return response()->json($product);
    }

    /**
     * Update a Selling Product.
     */
    public function update(Request $request, int $id): JsonResponse
    {
        $product = InventoryProduct::selling()->findOrFail($id);

        $admin = $request->user();
        if ($admin && ! empty($admin->clinic_id) && ! empty($product->clinic_id) && (int) $product->clinic_id !== (int) $admin->clinic_id) {
            return response()->json([
                'message' => 'Unauthorized. This product does not belong to your assigned clinic.',
            ], 403);
        }

        $validated = $request->validate([
            'clinic_id' => ['sometimes', 'nullable', 'integer', 'exists:clinics,id'],
            'category_id' => [
                'required',
                Rule::exists('inventory_categories', 'id')->where(function ($q) {
                    $q->whereIn('product_type', InventoryProduct::RETAIL_TYPES)->whereNull('parent_id')->whereNull('deleted_at');
                }),
            ],
            'sub_category_id' => [
                'nullable',
                Rule::exists('inventory_categories', 'id')->where(function ($q) use ($request) {
                    $q->whereIn('product_type', InventoryProduct::RETAIL_TYPES)
                        ->where('parent_id', $request->input('category_id'))
                        ->whereNull('deleted_at');
                }),
            ],
            'brand_id' => [
                'nullable',
                Rule::exists('inventory_brands', 'id')->where(function ($q) {
                    $q->whereIn('product_type', InventoryProduct::RETAIL_TYPES)->whereNull('deleted_at');
                }),
            ],
            'product_name' => ['required', 'string', 'max:255'],
            'sku' => ['nullable', 'string', 'max:100'],
            'description' => ['nullable', 'string', 'max:2000'],
            'business_unit' => ['required', 'string', 'max:50'],
            'product_unit' => ['nullable', 'integer', 'min:1'],
            'quantity' => ['nullable', 'integer', 'min:0'],
            'buy_price' => ['nullable', 'numeric', 'min:0'],
            'selling_price' => ['nullable', 'numeric', 'min:0'],
            'mrp' => ['nullable', 'numeric', 'min:0'],
            'gst_percentage' => ['nullable', 'numeric', 'min:0', 'max:100'],
            'low_stock_threshold' => ['nullable', 'integer', 'min:1'],
            'status' => ['nullable', 'in:active,inactive'],
            'product_image' => ['nullable', 'file', 'mimes:jpeg,png,jpg,webp', 'max:5120'],
            'remove_image' => ['sometimes', 'boolean'],
        ]);

        DB::transaction(function () use ($request, $product, $validated) {
            $imagePath = $product->product_image;

            if ($request->hasFile('product_image')) {
                if ($product->product_image && Storage::disk('public')->exists($product->product_image)) {
                    Storage::disk('public')->delete($product->product_image);
                }
                $imagePath = $request->file('product_image')->store('inventory/selling-products', 'public');
            } elseif ($request->boolean('remove_image')) {
                if ($product->product_image && Storage::disk('public')->exists($product->product_image)) {
                    Storage::disk('public')->delete($product->product_image);
                }
                $imagePath = null;
            }

            $sellingPrice = array_key_exists('selling_price', $validated) && $validated['selling_price'] !== null && $validated['selling_price'] !== ''
                ? (float) $validated['selling_price']
                : $product->selling_price;
            $mrp = array_key_exists('mrp', $validated) && $validated['mrp'] !== null && $validated['mrp'] !== ''
                ? (float) $validated['mrp']
                : ($sellingPrice ?? $product->mrp);

            $dataToUpdate = [
                'category_id' => $validated['category_id'],
                'sub_category_id' => $validated['sub_category_id'] ?? null,
                'brand_id' => $validated['brand_id'] ?? null,
                'product_image' => $imagePath,
                'product_name' => trim($validated['product_name']),
                'sku' => array_key_exists('sku', $validated) ? ($validated['sku'] ? trim($validated['sku']) : null) : $product->sku,
                'description' => array_key_exists('description', $validated) ? ($validated['description'] ? trim($validated['description']) : null) : $product->description,
                'business_unit' => $validated['business_unit'],
                'product_unit' => isset($validated['product_unit']) ? (int) $validated['product_unit'] : ($product->product_unit ?? 1),
                'selling_price' => $sellingPrice,
                'mrp' => $mrp,
                'gst_percentage' => array_key_exists('gst_percentage', $validated) && $validated['gst_percentage'] !== null && $validated['gst_percentage'] !== '' ? round((float) $validated['gst_percentage'], 2) : $product->gst_percentage,
                'low_stock_threshold' => isset($validated['low_stock_threshold']) ? (int) $validated['low_stock_threshold'] : ($product->low_stock_threshold ?? 10),
                'product_type' => 'Retail Products',
                'status' => $validated['status'] ?? $product->status,
            ];

            if (array_key_exists('clinic_id', $validated) && $validated['clinic_id'] && empty($request->user()?->clinic_id)) {
                $dataToUpdate['clinic_id'] = $validated['clinic_id'];
            }

            $product->update($dataToUpdate);

            // Allow setting opening stock on Edit if current stock is 0 and no stock logs exist yet
            $openingQty = isset($validated['quantity']) && $validated['quantity'] !== ''
                ? (int) $validated['quantity']
                : 0;
            if ($openingQty > 0 && (int) $product->quantity === 0 && ! $product->stockLogs()->exists()) {
                $now = Carbon::now();
                $buyPrice = isset($validated['buy_price']) && $validated['buy_price'] !== ''
                    ? (float) $validated['buy_price']
                    : $product->buy_price;
                $product->update([
                    'quantity' => $openingQty,
                    'last_added_quantity' => $openingQty,
                    'buy_price' => $buyPrice,
                    'average_price' => $buyPrice ?? $product->average_price,
                    'inventory_updated_by' => $request->user()?->id,
                    'inventory_updated_at' => $now,
                    'is_used' => true,
                ]);

                InventoryStockLog::create([
                    'product_id' => $product->id,
                    'vendor_id' => null,
                    'admin_id' => $request->user()?->id,
                    'quantity' => $openingQty,
                    'business_unit' => $product->business_unit,
                    'buy_price' => $buyPrice,
                    'mrp' => $product->mrp,
                    'average_price' => $buyPrice ?? $product->average_price,
                    'type' => 'purchase',
                    'notes' => 'Opening stock added from product edit',
                    'created_at' => $now,
                    'updated_at' => $now,
                ]);
            }
        });

        AdminActivityLog::record(
            'admin',
            $admin->id,
            'selling_product_updated',
            "Admin '{$admin->name}' updated selling product '{$product->product_name}' (ID: {$product->id}).",
            $request
        );

        return response()->json([
            'success' => true,
            'message' => "Selling product '{$product->product_name}' updated successfully.",
            'product' => $product->fresh()->load(['category', 'subCategory', 'brand', 'creator', 'clinic']),
        ]);
    }

    /**
     * Delete a Selling Product if not used in stock/sales.
     */
    public function destroy(Request $request, int $id): JsonResponse
    {
        $product = InventoryProduct::selling()->findOrFail($id);

        $admin = $request->user();
        if ($admin && ! empty($admin->clinic_id) && ! empty($product->clinic_id) && (int) $product->clinic_id !== (int) $admin->clinic_id) {
            return response()->json([
                'message' => 'Unauthorized. This product does not belong to your assigned clinic.',
            ], 403);
        }

        if ($product->is_used || $product->saleItems()->exists()) {
            return response()->json([
                'message' => "Cannot delete '{$product->product_name}' because it already has stock or sales history.",
            ], 422);
        }

        $productName = $product->product_name;
        $product->delete();

        AdminActivityLog::record(
            'admin',
            $admin->id,
            'selling_product_deleted',
            "Admin '{$admin->name}' deleted selling product '{$productName}' (ID: {$id}).",
            $request
        );

        return response()->json([
            'success' => true,
            'message' => "Selling product '{$productName}' deleted successfully.",
        ]);
    }

    /**
     * Stock Ledger list for Selling Products.
     */
    public function stocks(Request $request): JsonResponse
    {
        $query = InventoryProduct::selling()->with([
            'clinic:id,clinic_code,name,branch_name,location,city',
            'category:id,name',
            'subCategory:id,parent_id,name',
            'brand:id,name',
            'vendor:id,vendor_code,vendor_name,company_name',
            'creator:id,name,email',
            'inventoryUpdater:id,name,email',
            'issueIssuer:id,name,email',
        ])->withSum('saleItems as total_sold_qty', 'quantity');

        if ($search = trim((string) $request->input('search'))) {
            $query->where(function ($q) use ($search) {
                $q->where('product_name', 'like', "%{$search}%")
                    ->orWhere('sku', 'like', "%{$search}%")
                    ->orWhere('business_unit', 'like', "%{$search}%")
                    ->orWhereHas('category', fn ($cq) => $cq->where('name', 'like', "%{$search}%"))
                    ->orWhereHas('subCategory', fn ($scq) => $scq->where('name', 'like', "%{$search}%"))
                    ->orWhereHas('brand', fn ($bq) => $bq->where('name', 'like', "%{$search}%"))
                    ->orWhereHas('vendor', fn ($vq) => $vq->where('vendor_name', 'like', "%{$search}%")->orWhere('company_name', 'like', "%{$search}%"));
            });
        }

        if ($categoryId = $request->input('category_id')) {
            $query->where('category_id', $categoryId);
        }

        if ($subCategoryId = $request->input('sub_category_id')) {
            $query->where('sub_category_id', $subCategoryId);
        }

        if ($brandId = $request->input('brand_id')) {
            $query->where('brand_id', $brandId);
        }

        $user = $request->user();
        if ($user && ! empty($user->clinic_id)) {
            $query->where('clinic_id', $user->clinic_id);
        } elseif ($clinicId = $request->input('clinic_id')) {
            if ($clinicId !== '' && $clinicId !== 'all') {
                $query->where('clinic_id', $clinicId);
            }
        }

        $statusFilter = $request->input('stock_status', 'all');
        if ($statusFilter === 'low_stock') {
            $query->whereColumn('quantity', '<=', 'low_stock_threshold')->where('quantity', '>', 0);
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
        $products = $query->orderBy('quantity', 'asc')->orderBy('id', 'desc')->paginate($perPage);

        // Metrics scoped to clinic & Selling products
        $metricsQuery = InventoryProduct::selling();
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
        $totalStockValue = (float) (clone $metricsQuery)
            ->selectRaw('COALESCE(SUM(quantity * COALESCE(NULLIF(average_price, 0), buy_price, 0)), 0) as val')
            ->value('val');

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
                'total_alerts' => $outOfStockCount + $lowStockCount,
                'total_stock_value' => $totalStockValue,
            ],
        ]);
    }

    /**
     * Add Inventory Stock manually for a Selling Product.
     * (Note: Less Inventory runs automatically when a Patient Product Sell receipt is generated.)
     */
    public function addStock(Request $request, int $id): JsonResponse
    {
        $product = InventoryProduct::selling()->findOrFail($id);

        $validated = $request->validate([
            'quantity' => ['required', 'integer', 'min:1'],
            'buy_price' => ['required', 'numeric', 'min:0'],
            'mrp' => ['required', 'numeric', 'min:0'],
            'selling_price' => ['nullable', 'numeric', 'min:0'],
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
        $sellingPrice = isset($validated['selling_price']) && $validated['selling_price'] !== ''
            ? (float) $validated['selling_price']
            : ($product->selling_price ?? $mrp);

        $oldQty = (int) ($product->quantity ?? 0);
        $oldAvg = (float) ($product->average_price ?? $product->buy_price ?? 0);
        $totalQty = $oldQty + $quantityAdded;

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

        DB::transaction(function () use (
            $product,
            $validated,
            $admin,
            $quantityAdded,
            $buyPrice,
            $mrp,
            $sellingPrice,
            $averagePrice,
            $totalQty,
            $inventoryDate
        ) {
            $product->update([
                'quantity' => $totalQty,
                'last_added_quantity' => $quantityAdded,
                'buy_price' => $buyPrice,
                'mrp' => $mrp,
                'selling_price' => $sellingPrice,
                'gst_percentage' => isset($validated['gst_percentage']) && $validated['gst_percentage'] !== '' ? round((float) $validated['gst_percentage'], 2) : null,
                'average_price' => $averagePrice,
                'vendor_id' => $validated['vendor_id'] ?? $product->vendor_id,
                'business_unit' => $validated['business_unit'] ?? $product->business_unit,
                'low_stock_threshold' => $validated['low_stock_threshold'] ?? $product->low_stock_threshold ?? 10,
                'inventory_updated_by' => $admin->id,
                'inventory_updated_at' => $inventoryDate,
                'is_used' => true,
            ]);

            InventoryStockLog::create([
                'product_id' => $product->id,
                'vendor_id' => $validated['vendor_id'] ?? $product->vendor_id,
                'admin_id' => $admin->id,
                'quantity' => $quantityAdded,
                'business_unit' => $product->business_unit,
                'buy_price' => $buyPrice,
                'mrp' => $mrp,
                'average_price' => $averagePrice,
                'type' => 'purchase',
                'notes' => $validated['notes'] ?? 'Added stock to Selling Product Ledger',
                'created_at' => $inventoryDate,
                'updated_at' => $inventoryDate,
            ]);
        });

        AdminActivityLog::record(
            'admin',
            $admin->id,
            'selling_stock_added',
            "Admin '{$admin->name}' added {$quantityAdded} units to selling product '{$product->product_name}' (Total: {$totalQty}).",
            $request
        );

        return response()->json([
            'success' => true,
            'message' => "Successfully added {$quantityAdded} units to '{$product->product_name}'.",
            'product' => $product->fresh()->load([
                'category:id,name',
                'subCategory:id,parent_id,name',
                'brand:id,name',
                'vendor:id,vendor_code,vendor_name,company_name',
                'inventoryUpdater:id,name,email',
                'issueIssuer:id,name,email',
            ]),
        ]);
    }

    /**
     * Stock Passbook Statement logs for a Selling Product (Credit from Add Inventory, Auto-Debit from Patient Sales).
     */
    public function stockLogs(Request $request, int $id): JsonResponse
    {
        $product = InventoryProduct::selling()->with([
            'clinic:id,clinic_code,name,branch_name,location,city',
            'category:id,name',
            'subCategory:id,parent_id,name',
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
            'productSale:id,sale_number,receipt_number,sale_date,total_amount,payment_mode',
            'customer:id,name,mobile',
        ])
            ->where('product_id', $id)
            ->orderBy('created_at', 'desc')
            ->orderBy('id', 'desc')
            ->get();

        return response()->json([
            'data' => $logs,
            'product' => $product,
        ]);
    }
}
