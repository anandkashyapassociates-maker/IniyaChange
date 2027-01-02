<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Models\AdminActivityLog;
use App\Models\InventoryCategory;
use App\Models\InventoryProduct;
use App\Models\Staff;
use App\Support\StaffPermissionCatalog;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;

class ProductController extends Controller
{
    /**
     * Display a listing of products created by admins.
     */
    public function index(Request $request): JsonResponse
    {
        $query = InventoryProduct::consumableInventory()->with([
            'clinic:id,clinic_code,name,branch_name,location,city',
            'category:id,name,slug',
            'brand:id,name,slug',
            'creator:id,name,email',
        ]);

        // Search by product name
        if ($search = $request->input('search')) {
            $query->where('product_name', 'like', "%{$search}%");
        }

        // Scope by clinic: If the logged-in admin belongs to a clinic, enforce their clinic strictly
        $user = $request->user();
        if ($user && ! empty($user->clinic_id)) {
            $query->where('clinic_id', $user->clinic_id);
        } elseif ($clinicId = $request->input('clinic_id')) {
            if ($clinicId !== '' && $clinicId !== 'all') {
                $query->where('clinic_id', $clinicId);
            }
        }

        // Filter by category
        if ($categoryId = $request->input('category_id')) {
            $query->where('category_id', $categoryId);
        }

        // Filter by brand
        if ($brandId = $request->input('brand_id')) {
            $query->where('brand_id', $brandId);
        }

        // Filter by product type
        if ($productType = $request->input('product_type')) {
            $query->where(function ($q) use ($productType) {
                $q->where('product_type', $productType)
                    ->orWhere('custom_product_type', $productType);
            });
        }

        // Filter by status
        if ($request->has('status') && $request->input('status') !== '' && $request->input('status') !== 'all') {
            $query->where('status', $request->input('status'));
        }

        $perPage = min((int) $request->input('per_page', 10), 100);
        $products = $query->orderBy('created_at', 'desc')->orderBy('id', 'desc')->paginate($perPage);

        return response()->json($products);
    }

    private function isRetailCategoryId($categoryId): bool
    {
        if (! $categoryId) {
            return false;
        }
        $category = InventoryCategory::find($categoryId);
        if (! $category) {
            return false;
        }

        return str_contains(strtolower((string) $category->slug), 'retail')
            || str_contains(strtolower((string) $category->name), 'retail');
    }

    /**
     * Store a newly created product.
     */
    public function store(Request $request): JsonResponse
    {
        $isRetail = $this->isRetailCategoryId($request->input('category_id'));

        $validated = $request->validate([
            'clinic_id' => ['nullable', 'integer', 'exists:clinics,id'],
            'category_id' => ['required', 'exists:inventory_categories,id'],
            'brand_id' => ['nullable', 'exists:inventory_brands,id'],
            'product_name' => ['required', 'string', 'max:255'],
            'business_unit' => ['required', 'string', 'max:50'],
            'product_unit' => ['nullable', 'integer', 'min:1'],
            'quantity' => ['nullable', 'integer', 'min:0'],
            'buy_price' => ['nullable', 'numeric', 'min:0'],
            'selling_price' => [Rule::requiredIf($isRetail), 'nullable', 'numeric', 'min:0'],
            'mrp' => [Rule::requiredIf($isRetail), 'nullable', 'numeric', 'min:0'],
            'gst_percentage' => ['required', 'numeric', Rule::in([0, 5, 18])],
            'low_stock_threshold' => ['nullable', 'integer', 'min:1'],
            'product_type' => ['nullable', 'string', 'max:50'],
            'custom_product_type' => ['nullable', 'string', 'max:100'],
            'status' => ['nullable', 'in:active,inactive'],
            'product_image' => ['nullable', 'file', 'mimes:jpeg,png,jpg,webp', 'max:5120'],
        ], [
            'clinic_id.exists' => 'Selected clinic branch is invalid.',
            'category_id.required' => 'Please select a product category.',
            'category_id.exists' => 'Selected category is invalid.',
            'brand_id.exists' => 'Selected brand is invalid.',
            'buy_price.required' => 'Price is required for Retail Products.',
            'mrp.required' => 'Selling Price / MRP is required for Retail Products.',
            'product_image.max' => 'Product image size cannot exceed 5MB.',
            'product_image.mimes' => 'Image must be JPG, JPEG, PNG, or WEBP.',
            'custom_product_type.required_if' => 'Please specify the custom product type.',
        ]);

        $admin = $request->user();

        $product = DB::transaction(function () use ($request, $validated, $admin, $isRetail) {
            $imagePath = null;
            if ($request->hasFile('product_image')) {
                $imagePath = $request->file('product_image')->store('inventory/products', 'public');
            }

            $clinicId = $admin->clinic_id ?? $validated['clinic_id'] ?? \App\Models\Clinic::orderBy('id')->value('id');
            $buyPrice = isset($validated['buy_price']) && $validated['buy_price'] !== ''
                ? (float) $validated['buy_price']
                : null;
            $sellingPrice = isset($validated['selling_price']) && $validated['selling_price'] !== ''
                ? (float) $validated['selling_price']
                : $buyPrice;
            $mrp = isset($validated['mrp']) && $validated['mrp'] !== ''
                ? (float) $validated['mrp']
                : $sellingPrice;
            $gstPct = isset($validated['gst_percentage']) && $validated['gst_percentage'] !== ''
                ? round((float) $validated['gst_percentage'], 2)
                : null;

            $openingQty = isset($validated['product_unit']) ? (int) $validated['product_unit'] : 1;

            $category = InventoryCategory::find($validated['category_id']);
            $defaultProductType = ($category && ! in_array($category->product_type, InventoryProduct::RETAIL_TYPES, true))
                ? ($category->product_type ?: 'Consumable')
                : 'Consumable';

            $product = InventoryProduct::create([
                'clinic_id' => $clinicId,
                'category_id' => $validated['category_id'],
                'brand_id' => $validated['brand_id'] ?? null,
                'product_image' => $imagePath,
                'product_name' => $validated['product_name'],
                'business_unit' => $validated['business_unit'],
                'product_unit' => isset($validated['product_unit']) ? (int) $validated['product_unit'] : 1,
                'quantity' => $openingQty,
                'buy_price' => $buyPrice,
                'average_price' => $buyPrice,
                'mrp' => $mrp,
                'selling_price' => $sellingPrice ?? $mrp,
                'gst_percentage' => $gstPct,
                'low_stock_threshold' => isset($validated['low_stock_threshold']) ? (int) $validated['low_stock_threshold'] : 10,
                'product_type' => ! empty($validated['product_type']) && ! in_array($validated['product_type'], InventoryProduct::RETAIL_TYPES, true) ? $validated['product_type'] : $defaultProductType,
                'custom_product_type' => ($validated['product_type'] ?? null) === 'Other' ? ($validated['custom_product_type'] ?? null) : null,
                'status' => $validated['status'] ?? 'active',
                'created_by_admin_id' => StaffPermissionCatalog::resolveRequiredAdminForeignId($admin),
            ]);

            if ($openingQty > 0) {
                \App\Models\InventoryStockLog::create([
                    'product_id' => $product->id,
                    'admin_id' => StaffPermissionCatalog::resolveRequiredAdminForeignId($admin, $product->created_by_admin_id),
                    'clinic_id' => $clinicId,
                    'type' => 'in',
                    'quantity' => $openingQty,
                    'previous_quantity' => 0,
                    'new_quantity' => $openingQty,
                    'notes' => 'Opening stock on product creation',
                ]);
            }

            return $product;
        });

        AdminActivityLog::record(
            StaffPermissionCatalog::actorType($admin),
            $admin->id,
            'inventory_product_created',
            "'{$admin->name}' created product '{$product->product_name}' (ID: {$product->id}) assigned to Clinic ID {$product->clinic_id}.",
            $request
        );

        return response()->json([
            'message' => "Product '{$product->product_name}' created successfully.",
            'product' => $product->load(['category', 'brand', 'creator', 'clinic']),
        ], 201);
    }

    /**
     * Display the specified product.
     */
    public function show(Request $request, int $id): JsonResponse
    {
        $product = InventoryProduct::with(['category', 'brand', 'creator', 'clinic'])->findOrFail($id);

        $admin = $request->user();
        if ($admin && ! empty($admin->clinic_id) && ! empty($product->clinic_id) && (int) $product->clinic_id !== (int) $admin->clinic_id) {
            return response()->json([
                'message' => 'Unauthorized. This product does not belong to your assigned clinic.',
            ], 403);
        }

        return response()->json($product);
    }

    /**
     * Update the specified product.
     */
    public function update(Request $request, int $id): JsonResponse
    {
        $product = InventoryProduct::findOrFail($id);

        $admin = $request->user();

        if ($admin && ! empty($admin->clinic_id) && ! empty($product->clinic_id) && (int) $product->clinic_id !== (int) $admin->clinic_id) {
            return response()->json([
                'message' => 'Unauthorized. This product does not belong to your assigned clinic.',
            ], 403);
        }

        if (! ($admin instanceof Staff) && empty($product->clinic_id) && $product->created_by_admin_id && (int) $product->created_by_admin_id !== (int) $admin->id) {
            return response()->json([
                'message' => 'Unauthorized. You can only edit products belonging to your clinic.',
            ], 403);
        }

        $isRetail = $this->isRetailCategoryId($request->input('category_id'));

        $validated = $request->validate([
            'clinic_id' => ['sometimes', 'nullable', 'integer', 'exists:clinics,id'],
            'category_id' => ['required', 'exists:inventory_categories,id'],
            'brand_id' => ['nullable', 'exists:inventory_brands,id'],
            'product_name' => ['required', 'string', 'max:255'],
            'business_unit' => ['required', 'string', 'max:50'],
            'product_unit' => ['nullable', 'integer', 'min:1'],
            'quantity' => ['nullable', 'integer', 'min:0'],
            'buy_price' => ['nullable', 'numeric', 'min:0'],
            'selling_price' => [Rule::requiredIf($isRetail), 'nullable', 'numeric', 'min:0'],
            'mrp' => [Rule::requiredIf($isRetail), 'nullable', 'numeric', 'min:0'],
            'gst_percentage' => ['required', 'numeric', Rule::in([0, 5, 18])],
            'low_stock_threshold' => ['nullable', 'integer', 'min:1'],
            'product_type' => ['nullable', 'string', 'max:50'],
            'custom_product_type' => ['nullable', 'string', 'max:100'],
            'status' => ['nullable', 'in:active,inactive'],
            'product_image' => ['nullable', 'file', 'mimes:jpeg,png,jpg,webp', 'max:5120'],
            'remove_image' => ['sometimes', 'boolean'],
        ], [
            'buy_price.required' => 'Price is required for Retail Products.',
            'mrp.required' => 'Selling Price / MRP is required for Retail Products.',
        ]);

        $admin = $request->user();

        DB::transaction(function () use ($request, $product, $validated, $isRetail) {
            $imagePath = $product->product_image;

            if ($request->hasFile('product_image')) {
                if ($product->product_image && Storage::disk('public')->exists($product->product_image)) {
                    Storage::disk('public')->delete($product->product_image);
                }
                $imagePath = $request->file('product_image')->store('inventory/products', 'public');
            } elseif ($request->boolean('remove_image')) {
                if ($product->product_image && Storage::disk('public')->exists($product->product_image)) {
                    Storage::disk('public')->delete($product->product_image);
                }
                $imagePath = null;
            }

            $buyPrice = array_key_exists('buy_price', $validated)
                ? ($validated['buy_price'] !== null && $validated['buy_price'] !== '' ? (float) $validated['buy_price'] : null)
                : $product->buy_price;
            $sellingPrice = array_key_exists('selling_price', $validated)
                ? ($validated['selling_price'] !== null && $validated['selling_price'] !== '' ? (float) $validated['selling_price'] : $buyPrice)
                : ($buyPrice ?? $product->selling_price);
            $mrp = array_key_exists('mrp', $validated)
                ? ($validated['mrp'] !== null && $validated['mrp'] !== '' ? (float) $validated['mrp'] : $sellingPrice)
                : $product->mrp;
            $gstPct = array_key_exists('gst_percentage', $validated)
                ? ($validated['gst_percentage'] !== null && $validated['gst_percentage'] !== '' ? round((float) $validated['gst_percentage'], 2) : null)
                : $product->gst_percentage;

            $dataToUpdate = [
                'category_id' => $validated['category_id'],
                'brand_id' => $validated['brand_id'] ?? null,
                'product_image' => $imagePath,
                'product_name' => $validated['product_name'],
                'business_unit' => $validated['business_unit'],
                'product_unit' => isset($validated['product_unit']) ? (int) $validated['product_unit'] : ($product->product_unit ?? 1),
                'buy_price' => $buyPrice,
                'mrp' => $mrp,
                'selling_price' => $sellingPrice ?? $mrp,
                'gst_percentage' => $gstPct,
                'low_stock_threshold' => isset($validated['low_stock_threshold']) ? (int) $validated['low_stock_threshold'] : ($product->low_stock_threshold ?? 10),
                'product_type' => ! empty($validated['product_type']) ? $validated['product_type'] : ($product->product_type ?? 'Standard'),
                'custom_product_type' => ($validated['product_type'] ?? $product->product_type) === 'Other' ? ($validated['custom_product_type'] ?? $product->custom_product_type) : null,
                'status' => $validated['status'] ?? $product->status,
            ];

            if ($product->average_price === null && $buyPrice !== null) {
                $dataToUpdate['average_price'] = $buyPrice;
            }

            if (array_key_exists('clinic_id', $validated) && $validated['clinic_id']) {
                $dataToUpdate['clinic_id'] = $validated['clinic_id'];
            }

            // Note: created_by_admin_id remains preserved!
            $product->update($dataToUpdate);
        });

        AdminActivityLog::record(
            StaffPermissionCatalog::actorType($admin),
            $admin->id,
            'inventory_product_updated',
            "'{$admin->name}' updated product '{$product->product_name}' (ID: {$product->id}).",
            $request
        );

        return response()->json([
            'message' => "Product '{$product->product_name}' updated successfully.",
            'product' => $product->fresh()->load(['category', 'brand', 'creator', 'clinic']),
        ]);
    }

    /**
     * Remove the specified product.
     */
    public function destroy(Request $request, int $id): JsonResponse
    {
        $product = InventoryProduct::findOrFail($id);

        $admin = $request->user();

        if ($admin && ! empty($admin->clinic_id) && ! empty($product->clinic_id) && (int) $product->clinic_id !== (int) $admin->clinic_id) {
            return response()->json([
                'message' => 'Unauthorized. This product does not belong to your assigned clinic.',
            ], 403);
        }

        if (! ($admin instanceof Staff) && empty($product->clinic_id) && $product->created_by_admin_id && (int) $product->created_by_admin_id !== (int) $admin->id) {
            return response()->json([
                'message' => 'Unauthorized. You can only delete products belonging to your clinic.',
            ], 403);
        }

        if ($product->is_used) {
            return response()->json([
                'message' => "Cannot delete product '{$product->product_name}' because it is in use.",
            ], 422);
        }

        $productName = $product->product_name;

        $product->delete();

        $admin = $request->user();
        AdminActivityLog::record(
            'admin',
            $admin->id,
            'inventory_product_deleted',
            "Admin '{$admin->name}' deleted product '{$productName}' (ID: {$id}).",
            $request
        );

        return response()->json([
            'message' => "Product '{$productName}' deleted successfully.",
        ]);
    }
}
