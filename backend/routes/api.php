<?php

use App\Http\Controllers\Api\Admin\AdminAuthController;
use App\Http\Controllers\Api\Admin\AdminDashboardController;
use App\Http\Controllers\Api\Admin\AdminProfileController;
use App\Http\Controllers\Api\Admin\AppointmentController;
use App\Http\Controllers\Api\Admin\AppointmentReportController;
use App\Http\Controllers\Api\Admin\AppointmentSessionController;
use App\Http\Controllers\Api\Admin\CategoryController;
use App\Http\Controllers\Api\Admin\CustomerController;
use App\Http\Controllers\Api\Admin\InventoryBrandController;
use App\Http\Controllers\Api\Admin\InventoryCategoryController;
use App\Http\Controllers\Api\Admin\InventoryStockController;
use App\Http\Controllers\Api\Admin\MasterAppointmentController;
use App\Http\Controllers\Api\Admin\OpenBookingController;
use App\Http\Controllers\Api\Admin\ProductController;
use App\Http\Controllers\Api\Admin\ProductSaleController;
use App\Http\Controllers\Api\Admin\RefundController;
use App\Http\Controllers\Api\Admin\RetailReportController;
use App\Http\Controllers\Api\Admin\SalesAndTaxReportController;
use App\Http\Controllers\Api\Admin\SellingProductController;
use App\Http\Controllers\Api\Admin\ServiceManagementController;
use App\Http\Controllers\Api\Admin\SessionRescheduleController;
use App\Http\Controllers\Api\Admin\StaffAppointmentController;
use App\Http\Controllers\Api\Admin\StaffBizCommissionController;
use App\Http\Controllers\Api\Admin\StaffKycController;
use App\Http\Controllers\Api\Admin\StaffPaymentController;
use App\Http\Controllers\Api\SuperAdmin\AdminManagementController;
use App\Http\Controllers\Api\SuperAdmin\ClinicManagementController;
use App\Http\Controllers\Api\SuperAdmin\CustomerManagementController;
use App\Http\Controllers\Api\SuperAdmin\PayoutController;
use App\Http\Controllers\Api\SuperAdmin\SalesMemberManagementController;
use App\Http\Controllers\Api\SuperAdmin\StaffKycManagementController;
use App\Http\Controllers\Api\SuperAdmin\StaffManagementController;
use App\Http\Controllers\Api\SuperAdmin\SuperAdminAuthController;
use App\Http\Controllers\Api\SuperAdmin\SuperAdminCategoryController;
use App\Http\Controllers\Api\SuperAdmin\SuperAdminDashboardController;
use App\Http\Controllers\Api\SuperAdmin\SuperAdminInventoryController;
use App\Http\Controllers\Api\SuperAdmin\SystemSettingController;
use App\Http\Controllers\Api\SuperAdmin\UrlSwitchController;
use App\Http\Controllers\Api\SuperAdmin\VendorManagementController;
use App\Http\Controllers\StorageFileController;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| Public Storage / Media Serving Routes
|--------------------------------------------------------------------------
| Unauthenticated streaming of uploaded documents, clinic photos, and
| assets with full CORS headers and host symlink-bypass guarantees.
*/
Route::match(['GET', 'HEAD', 'OPTIONS'], '/media/{path?}', [StorageFileController::class, 'show'])
    ->where('path', '.*');

Route::match(['GET', 'HEAD', 'OPTIONS'], '/storage/{path?}', [StorageFileController::class, 'show'])
    ->where('path', '.*');

Route::get('/debug-storage', [StorageFileController::class, 'debug']);

/*
|--------------------------------------------------------------------------
| Existing General API Routes (Preserved)
|--------------------------------------------------------------------------
*/
Route::get('/user', function (Request $request) {
    return $request->user();
})->middleware('auth:sanctum');

/*
|--------------------------------------------------------------------------
| Super Admin Public Routes
|--------------------------------------------------------------------------
*/
Route::prefix('superadmin')->group(function () {
    Route::post('/login', [SuperAdminAuthController::class, 'login'])
        ->middleware('throttle:15,1');

    Route::post('/forgot-password', [SuperAdminAuthController::class, 'forgotPassword'])
        ->middleware('throttle:15,1');

    Route::post('/reset-password', [SuperAdminAuthController::class, 'resetPassword'])
        ->middleware('throttle:15,1');
});

// Public Health & Dual-Server Active Endpoint Bootstrap (Server 1 -> Server 2 / Main Lock)
Route::get('/health', [UrlSwitchController::class, 'health']);
Route::get('/active-endpoint', [UrlSwitchController::class, 'activeEndpoint']);

// Public URL Server Switch Status (backward-compatible)
Route::get('/url-switch/public-status', [UrlSwitchController::class, 'publicStatus']);

// One-Way Switch Activation (validates either Server-1 Sanctum SuperAdmin token OR Server-1 SuperAdmin credentials)
Route::post('/superadmin/url-switch/activate', [UrlSwitchController::class, 'activate'])
    ->middleware('throttle:10,1');

/*
|--------------------------------------------------------------------------
| Super Admin Protected Routes (Guarded & Authorized)
|--------------------------------------------------------------------------
*/
Route::prefix('superadmin')
    ->middleware(['auth:sanctum', 'auth.superadmin'])
    ->group(function () {
        Route::get('/me', [SuperAdminAuthController::class, 'me']);
        Route::post('/logout', [SuperAdminAuthController::class, 'logout']);
        Route::put('/profile', [SuperAdminAuthController::class, 'updateProfile']);
        Route::post('/change-password', [SuperAdminAuthController::class, 'changePassword']);

        Route::get('/dashboard', [SuperAdminDashboardController::class, 'index']);

        // URL Server Switch Control (Status & Blocked Deactivate inside Sanctum; Activate also supports cross-server SuperAdmin password)
        Route::get('/url-switch', [UrlSwitchController::class, 'status']);
        Route::post('/url-switch/deactivate', [UrlSwitchController::class, 'deactivate']);

        // System Tax / GST Settings
        Route::get('/settings/gst', [SystemSettingController::class, 'getGstSetting']);
        Route::put('/settings/gst', [SystemSettingController::class, 'updateGstSetting']);

        // Clinic Branch Management
        Route::get('/clinics/preview-code', [ClinicManagementController::class, 'previewCode']);
        Route::get('/clinics/locations', [ClinicManagementController::class, 'locations']);
        Route::get('/clinics/options', [ClinicManagementController::class, 'options']);
        Route::get('/clinics', [ClinicManagementController::class, 'index']);
        Route::post('/clinics', [ClinicManagementController::class, 'store']);
        Route::get('/clinics/{id}', [ClinicManagementController::class, 'show']);
        Route::put('/clinics/{id}', [ClinicManagementController::class, 'update']);
        Route::patch('/clinics/{id}/status', [ClinicManagementController::class, 'updateStatus']);
        Route::delete('/clinics/{id}', [ClinicManagementController::class, 'destroy']);

        // Admin Account Management
        Route::get('/admins', [AdminManagementController::class, 'index']);
        Route::post('/admins', [AdminManagementController::class, 'store']);
        Route::get('/admins/{id}', [AdminManagementController::class, 'show']);
        Route::put('/admins/{id}', [AdminManagementController::class, 'update']);
        Route::patch('/admins/{id}/status', [AdminManagementController::class, 'updateStatus']);
        Route::post('/admins/{id}/password-reset', [AdminManagementController::class, 'resetPassword']);
        Route::post('/admins/{id}/impersonate', [AdminManagementController::class, 'impersonate']);

        // Staff Management
        Route::get('/staff/preview-code', [StaffManagementController::class, 'previewCode']);
        Route::get('/staff/departments', [StaffManagementController::class, 'departments']);
        Route::get('/staff/biz-commission', [StaffBizCommissionController::class, 'index']);
        Route::get('/staff/biz-commission/{id}', [StaffBizCommissionController::class, 'show']);

        // Staff KYC Verification Management
        Route::get('/staff-kyc/stats', [StaffKycManagementController::class, 'stats']);
        Route::get('/staff-kyc', [StaffKycManagementController::class, 'index']);
        Route::get('/staff-kyc/{id}', [StaffKycManagementController::class, 'show']);
        Route::patch('/staff-kyc/{id}/verify', [StaffKycManagementController::class, 'verify']);
        Route::patch('/staff-kyc/{id}/reject', [StaffKycManagementController::class, 'reject']);
        Route::get('/staff', [StaffManagementController::class, 'index']);
        Route::post('/staff', [StaffManagementController::class, 'store']);
        Route::get('/staff/{id}', [StaffManagementController::class, 'show']);
        Route::match(['PUT', 'POST'], '/staff/{id}', [StaffManagementController::class, 'update']);
        Route::patch('/staff/{id}/status', [StaffManagementController::class, 'updateStatus']);
        Route::post('/staff/{id}/impersonate', [StaffManagementController::class, 'impersonate']);

        // Vendor Management
        Route::get('/vendors/preview-code', [VendorManagementController::class, 'previewCode']);
        Route::get('/vendors/types', [VendorManagementController::class, 'types']);
        Route::get('/vendors', [VendorManagementController::class, 'index']);
        Route::post('/vendors', [VendorManagementController::class, 'store']);
        Route::get('/vendors/{id}', [VendorManagementController::class, 'show']);
        Route::put('/vendors/{id}', [VendorManagementController::class, 'update']);
        Route::patch('/vendors/{id}/status', [VendorManagementController::class, 'updateStatus']);

        // Sales Team Management
        Route::get('/sales-members/preview-code', [SalesMemberManagementController::class, 'previewCode']);
        Route::get('/sales-members/departments', [SalesMemberManagementController::class, 'departments']);
        Route::get('/sales-members/territories', [SalesMemberManagementController::class, 'territories']);
        Route::get('/sales-members', [SalesMemberManagementController::class, 'index']);
        Route::post('/sales-members', [SalesMemberManagementController::class, 'store']);
        Route::get('/sales-members/{id}', [SalesMemberManagementController::class, 'show']);
        Route::match(['PUT', 'POST'], '/sales-members/{id}', [SalesMemberManagementController::class, 'update']);
        Route::patch('/sales-members/{id}/status', [SalesMemberManagementController::class, 'updateStatus']);

        // Category Oversight (SuperAdmin View and Delete Power)
        Route::get('/categories/stats', [SuperAdminCategoryController::class, 'stats']);
        Route::get('/categories', [SuperAdminCategoryController::class, 'index']);
        Route::get('/categories/{id}', [SuperAdminCategoryController::class, 'show']);
        Route::delete('/categories/{id}', [SuperAdminCategoryController::class, 'destroy']);

        // Inventory Management (SuperAdmin Reporting, Products, Categories, Brands)
        Route::prefix('inventory')->group(function () {
            Route::get('/clinics/options', [ClinicManagementController::class, 'options']);
            Route::get('/overview', [SuperAdminInventoryController::class, 'overview']);
            Route::get('/reports', [SuperAdminInventoryController::class, 'reports']);
            Route::get('/reports/filter-options', [SuperAdminInventoryController::class, 'reportFilterOptions']);
            Route::get('/stocks', [SuperAdminInventoryController::class, 'stocks']);
            Route::get('/stocks/low-stock', [SuperAdminInventoryController::class, 'lowStock']);
            Route::post('/stocks/{id}/add', [SuperAdminInventoryController::class, 'addStock']);
            Route::match(['put', 'post'], '/stocks/{id}', [SuperAdminInventoryController::class, 'updateStock']);
            Route::get('/stocks/{id}/logs', [SuperAdminInventoryController::class, 'stockLogs']);
            Route::get('/products', [SuperAdminInventoryController::class, 'products']);
            Route::get('/products/{id}', [SuperAdminInventoryController::class, 'showProduct']);
            Route::match(['put', 'post'], '/products/{id}', [SuperAdminInventoryController::class, 'updateProduct']);
            Route::delete('/products/{id}', [SuperAdminInventoryController::class, 'destroyProduct']);
            Route::patch('/products/{id}/status', [SuperAdminInventoryController::class, 'updateProductStatus']);

            Route::get('/categories', [SuperAdminInventoryController::class, 'categories']);
            Route::match(['put', 'post'], '/categories/{id}', [SuperAdminInventoryController::class, 'updateCategory']);
            Route::delete('/categories/{id}', [SuperAdminInventoryController::class, 'destroyCategory']);

            Route::get('/brands', [SuperAdminInventoryController::class, 'brands']);
            Route::match(['put', 'post'], '/brands/{id}', [SuperAdminInventoryController::class, 'updateBrand']);
            Route::delete('/brands/{id}', [SuperAdminInventoryController::class, 'destroyBrand']);

            Route::get('/admin-report', [SuperAdminInventoryController::class, 'adminReport']);
        });

        // Payout Management (Vendor Payouts active; Staff Payouts & Payouts Ledger commented out)
        Route::prefix('payouts')->group(function () {
            Route::get('/stats', [PayoutController::class, 'stats']);
            // Route::get('/staff-options', [PayoutController::class, 'staffOptions']);
            Route::get('/vendor-options', [PayoutController::class, 'vendorOptions']);
            Route::get('/sales-options', [PayoutController::class, 'salesOptions']);
            // Route::get('/staff', [PayoutController::class, 'staffPayouts']);
            // Route::post('/staff', [PayoutController::class, 'storeStaffPayout']);
            // Route::put('/staff/{id}', [PayoutController::class, 'updateStaffPayout']);
            Route::get('/vendors', [PayoutController::class, 'vendorPayouts']);
            Route::post('/vendors', [PayoutController::class, 'storeVendorPayout']);
            Route::put('/vendors/{id}', [PayoutController::class, 'updateVendorPayout']);
            Route::get('/sales', [PayoutController::class, 'salesPayouts']);
            Route::post('/sales', [PayoutController::class, 'storeSalesPayout']);
            Route::put('/sales/{id}', [PayoutController::class, 'updateSalesPayout']);
            // Route::get('/ledger', [PayoutController::class, 'ledger']);
            Route::get('/{id}', [PayoutController::class, 'show']);
            Route::delete('/{id}', [PayoutController::class, 'destroy']);
        });

        // Appointment & Session Reports (SuperAdmin Oversight)
        Route::prefix('reports/appointments')->group(function () {
            Route::get('/', [AppointmentReportController::class, 'appointmentsReport']);
            Route::get('/sessions', [AppointmentReportController::class, 'sessionsReport']);
            Route::get('/filter-options', [AppointmentReportController::class, 'filterOptions']);
        });
        Route::get('/reports/sessions', [AppointmentReportController::class, 'sessionsReport']);
        Route::get('/reports/packages', [AppointmentReportController::class, 'packagesReport']);
        Route::get('/reports/categories', [AppointmentReportController::class, 'categoriesReport']);
        Route::get('/reports/packages/{id}/receipt', [AppointmentReportController::class, 'packageReceipt']);

        // Retail Product Sales Reports (SuperAdmin Oversight)
        Route::prefix('reports/retail')->group(function () {
            Route::get('/', [RetailReportController::class, 'index']);
            Route::get('/filter-options', [RetailReportController::class, 'filterOptions']);
        });
        Route::get('/reports/sales', [SalesAndTaxReportController::class, 'salesReport']);
        Route::get('/reports/tax', [SalesAndTaxReportController::class, 'taxReport']);
        Route::get('/reports/refunds', [RefundController::class, 'index']);
        Route::get('/reports/refunds/{id}', [RefundController::class, 'show']);

        // Client Management / Patient Directory (SuperAdmin Oversight)
        Route::get('/customers/stats', [CustomerManagementController::class, 'stats']);
        Route::get('/customers', [CustomerManagementController::class, 'index']);
        Route::get('/customers/{id}/account', [CustomerManagementController::class, 'accountDetails']);
        Route::get('/customers/{id}', [CustomerManagementController::class, 'show']);

        // ==========================================
        // CATEGORY, SUB-CATEGORY & SERVICE MANAGEMENT (SUPERADMIN)
        // ==========================================
        Route::prefix('services-management')->group(function () {
            Route::get('/tree', [ServiceManagementController::class, 'getTree']);
            Route::get('/staff-options', [ServiceManagementController::class, 'getStaffOptions']);

            // Categories
            Route::get('/categories', [ServiceManagementController::class, 'getCategories']);
            Route::post('/categories', [ServiceManagementController::class, 'storeCategory']);
            Route::put('/categories/{id}', [ServiceManagementController::class, 'updateCategory']);
            Route::delete('/categories/{id}', [ServiceManagementController::class, 'deleteCategory']);

            // Sub-Categories
            Route::get('/sub-categories', [ServiceManagementController::class, 'getSubCategories']);
            Route::post('/sub-categories', [ServiceManagementController::class, 'storeSubCategory']);
            Route::put('/sub-categories/{id}', [ServiceManagementController::class, 'updateSubCategory']);
            Route::delete('/sub-categories/{id}', [ServiceManagementController::class, 'deleteSubCategory']);

            // Services
            Route::get('/services', [ServiceManagementController::class, 'getServices']);
            Route::post('/services', [ServiceManagementController::class, 'storeService']);
            Route::put('/services/{id}', [ServiceManagementController::class, 'updateService']);
            Route::delete('/services/{id}', [ServiceManagementController::class, 'deleteService']);
        });
    });

/*
|--------------------------------------------------------------------------
| Admin Public Routes
|--------------------------------------------------------------------------
*/
Route::prefix('admin')->group(function () {
    Route::post('/login', [AdminAuthController::class, 'login'])
        ->middleware('throttle:15,1');

    Route::post('/forgot-password', [AdminAuthController::class, 'forgotPassword'])
        ->middleware('throttle:15,1');

    Route::post('/reset-password', [AdminAuthController::class, 'resetPassword'])
        ->middleware('throttle:15,1');
});

/*
|--------------------------------------------------------------------------
| Admin Protected Routes (Guarded & Authorized)
|--------------------------------------------------------------------------
*/
Route::prefix('admin')
    ->middleware(['auth:sanctum', 'auth.admin'])
    ->group(function () {
        Route::get('/me', [AdminAuthController::class, 'me']);
        Route::post('/logout', [AdminAuthController::class, 'logout']);
        Route::get('/dashboard', [AdminDashboardController::class, 'index']);
        Route::get('/settings/gst', [SystemSettingController::class, 'getGstSetting']);
        Route::put('/profile', [AdminProfileController::class, 'update']);
        Route::post('/profile/avatar', [AdminProfileController::class, 'uploadAvatar']);
        Route::post('/change-password', [AdminProfileController::class, 'changePassword']);
        Route::get('/sessions/{id}/receipt', [AppointmentSessionController::class, 'receipt']);

        // ==========================================
        // STAFF PERSONAL PORTAL: MY APPOINTMENTS & PAYMENTS
        // ==========================================
        Route::prefix('my-appointments')->group(function () {
            Route::get('/', [StaffAppointmentController::class, 'index']);
            Route::get('/consumable-products', [StaffAppointmentController::class, 'consumableProducts']);
            Route::get('/{id}/receipt', [StaffAppointmentController::class, 'receipt']);
            Route::get('/{id}', [StaffAppointmentController::class, 'show']);
            Route::post('/{id}/used-products', [StaffAppointmentController::class, 'addUsedProduct']);
            Route::delete('/{id}/used-products/{index}', [StaffAppointmentController::class, 'removeUsedProduct']);
            Route::patch('/{id}/status', [StaffAppointmentController::class, 'updateStatus']);
            Route::post('/{id}/execution-staff', [StaffAppointmentController::class, 'syncExecutionStaff']);
            Route::post('/{id}/image', [StaffAppointmentController::class, 'uploadImage']);
        });

        Route::prefix('my-payments')->group(function () {
            Route::get('/', [StaffPaymentController::class, 'index']);
            Route::get('/sessions', [StaffPaymentController::class, 'sessionCommissions']);
            Route::get('/products', [StaffPaymentController::class, 'productCommissions']);
            Route::get('/voucher/{id}', [StaffPaymentController::class, 'voucher']);
        });

        Route::get('/my-biz-commission', [StaffBizCommissionController::class, 'myBizCommission']);

        // Staff Personal KYC Submission & Status
        Route::get('/my-kyc', [StaffKycController::class, 'show']);
        Route::post('/my-kyc', [StaffKycController::class, 'store']);

        // ========================================================
        // ADMIN-ONLY MANAGEMENT MODULES (Staff access blocked 403)
        // ========================================================
        // Calendar View: Shared for Admin & Staff (Staff gets strictly their own assigned sessions)
        Route::get('/calendar/sessions', [AppointmentSessionController::class, 'calendar']);

        Route::middleware('auth.admin_only')->group(function () {
            // Clinic Options for Admin modules
            Route::get('/clinics/options', [ClinicManagementController::class, 'options']);

            // Clinic Management (Staff & Sales Team Details for Admin's Clinic)
            Route::prefix('clinic-management')->group(function () {
                Route::get('/staff', [StaffManagementController::class, 'index']);
                Route::get('/staff/departments', [StaffManagementController::class, 'departments']);
                Route::get('/staff-biz-commission', [StaffBizCommissionController::class, 'index']);
                Route::get('/staff-biz-commission/{id}', [StaffBizCommissionController::class, 'show']);
                Route::get('/staff/{id}', [StaffManagementController::class, 'show']);
                Route::get('/sales-members', [SalesMemberManagementController::class, 'index']);
                Route::get('/sales-members/departments', [SalesMemberManagementController::class, 'departments']);
                Route::get('/sales-members/territories', [SalesMemberManagementController::class, 'territories']);
                Route::get('/sales-members/{id}', [SalesMemberManagementController::class, 'show']);
            });

            // Customer Management
            Route::get('/customers/stats', [CustomerController::class, 'stats']);
            Route::get('/customers', [CustomerController::class, 'index']);
            Route::post('/customers', [CustomerController::class, 'store']);
            Route::get('/customers/{id}/account', [CustomerController::class, 'accountDetails']);
            Route::get('/customers/{id}', [CustomerController::class, 'show']);
            Route::match(['put', 'post'], '/customers/{id}', [CustomerController::class, 'update']);
            Route::delete('/customers/{id}', [CustomerController::class, 'destroy']);

            // Category Management (Admin Create, Edit, Update, Delete, List)
            Route::get('/categories/stats', [CategoryController::class, 'stats']);
            Route::get('/categories', [CategoryController::class, 'index']);
            Route::post('/categories', [CategoryController::class, 'store']);
            Route::get('/categories/{id}', [CategoryController::class, 'show']);
            Route::match(['put', 'post'], '/categories/{id}', [CategoryController::class, 'update']);
            Route::delete('/categories/{id}', [CategoryController::class, 'destroy']);

            // Appointment Management (Legacy compatibility)
            Route::get('/appointments/stats', [AppointmentController::class, 'stats']);
            Route::get('/appointments', [AppointmentController::class, 'index']);
            Route::post('/appointments', [AppointmentController::class, 'store']);
            Route::get('/appointments/{id}', [AppointmentController::class, 'show']);
            Route::put('/appointments/{id}', [AppointmentController::class, 'update']);
            Route::post('/appointments/{id}/reschedule', [AppointmentController::class, 'reschedule']);
            Route::post('/appointments/{id}/cancel', [AppointmentController::class, 'cancel']);
            Route::post('/appointments/{id}/assign-staff', [AppointmentController::class, 'assignStaff']);
            Route::patch('/appointments/{id}/status', [AppointmentController::class, 'updateStatus']);

            // Appointment Dropdown Options
            Route::get('/staff-options', [AppointmentController::class, 'staffOptions']);
            Route::get('/customer-options', [AppointmentController::class, 'customerOptions']);

            // Inventory Management (Products, Categories, Brands)
            Route::prefix('inventory')->group(function () {
                // Stocks & Updates
                Route::get('/stocks', [InventoryStockController::class, 'index']);
                Route::get('/stocks/low-stock', [InventoryStockController::class, 'lowStock']);
                Route::get('/stocks/stats', [InventoryStockController::class, 'stats']);
                Route::get('/stocks/vendors', [InventoryStockController::class, 'vendors']);
                Route::get('/stocks/{id}/logs', [InventoryStockController::class, 'logs']);
                Route::post('/stocks/{id}/add', [InventoryStockController::class, 'addStock']);
                Route::post('/stocks/{id}/issue', [InventoryStockController::class, 'issueStock']);
                Route::match(['put', 'post'], '/stocks/{id}', [InventoryStockController::class, 'updateStock']);

                // Reports
                Route::get('/reports', [InventoryStockController::class, 'reports']);
                Route::get('/reports/filter-options', [InventoryStockController::class, 'reportFilterOptions']);

                // Products
                Route::get('/products', [ProductController::class, 'index']);
                Route::post('/products', [ProductController::class, 'store']);
                Route::get('/products/{id}', [ProductController::class, 'show']);
                Route::match(['put', 'post'], '/products/{id}', [ProductController::class, 'update']);
                Route::delete('/products/{id}', [ProductController::class, 'destroy']);

                // Categories
                Route::get('/clinics/dropdown', [ClinicManagementController::class, 'options']);
                Route::get('/categories/dropdown', [InventoryCategoryController::class, 'dropdown']);
                Route::get('/categories', [InventoryCategoryController::class, 'index']);
                Route::post('/categories', [InventoryCategoryController::class, 'store']);
                Route::get('/categories/{id}', [InventoryCategoryController::class, 'show']);
                Route::match(['put', 'post'], '/categories/{id}', [InventoryCategoryController::class, 'update']);
                Route::delete('/categories/{id}', [InventoryCategoryController::class, 'destroy']);

                // Brands
                Route::get('/brands/dropdown', [InventoryBrandController::class, 'dropdown']);
                Route::get('/brands', [InventoryBrandController::class, 'index']);
                Route::post('/brands', [InventoryBrandController::class, 'store']);
                Route::get('/brands/{id}', [InventoryBrandController::class, 'show']);
                Route::match(['put', 'post'], '/brands/{id}', [InventoryBrandController::class, 'update']);
                Route::delete('/brands/{id}', [InventoryBrandController::class, 'destroy']);
            });

            // ==========================================
            // SELLING PRODUCT MODULE (Separate from Consumable Inventory)
            // ==========================================
            Route::prefix('selling-products')->group(function () {
                Route::get('/options', [SellingProductController::class, 'dropdownOptions']);
                Route::post('/categories', [SellingProductController::class, 'storeCategory']);
                Route::post('/sub-categories', [SellingProductController::class, 'storeSubCategory']);
                Route::post('/brands', [SellingProductController::class, 'storeBrand']);

                // Selling Product Stock Ledger (Manual Add, Auto Less on Patient Sale)
                Route::get('/stocks', [SellingProductController::class, 'stocks']);
                Route::post('/stocks/{id}/add', [SellingProductController::class, 'addStock']);
                Route::get('/stocks/{id}/logs', [SellingProductController::class, 'stockLogs']);

                // Patient-Wise Product Sell & Receipts
                Route::get('/sales/options', [ProductSaleController::class, 'options']);
                Route::get('/sales', [ProductSaleController::class, 'index']);
                Route::post('/sales', [ProductSaleController::class, 'store']);
                Route::get('/sales/{id}', [ProductSaleController::class, 'show']);
                Route::post('/sales/{id}/payments', [ProductSaleController::class, 'collectPayment']);
                Route::post('/sales/{id}/refunds', [RefundController::class, 'storeForProductSale']);

                // Selling Products CRUD
                Route::get('/', [SellingProductController::class, 'index']);
                Route::post('/', [SellingProductController::class, 'store']);
                Route::get('/{id}', [SellingProductController::class, 'show']);
                Route::match(['put', 'post'], '/{id}', [SellingProductController::class, 'update']);
                Route::delete('/{id}', [SellingProductController::class, 'destroy']);
            });

            // ==========================================
            // OPEN BOOKING MODULE (Advance Package Booking)
            // ==========================================
            Route::get('/open-bookings/options', [OpenBookingController::class, 'options']);
            Route::get('/open-bookings', [OpenBookingController::class, 'index']);
            Route::post('/open-bookings', [OpenBookingController::class, 'store']);
            Route::get('/open-bookings/{id}', [OpenBookingController::class, 'show']);
            Route::get('/open-bookings/{id}/receipt', [OpenBookingController::class, 'receipt']);
            Route::post('/open-bookings/{id}/refund', [OpenBookingController::class, 'refund']);
            Route::delete('/open-bookings/{id}', [OpenBookingController::class, 'destroy']);

            // ==========================================
            // MASTER APPOINTMENT & MULTIPLE SESSIONS SYSTEM
            // ==========================================
            Route::get('/master-appointments/stats', [MasterAppointmentController::class, 'stats']);
            Route::get('/master-appointments/options', [MasterAppointmentController::class, 'options']);
            Route::get('/master-appointments/retail-products', [MasterAppointmentController::class, 'retailProducts']);
            Route::get('/master-appointments', [MasterAppointmentController::class, 'index']);
            Route::post('/master-appointments', [MasterAppointmentController::class, 'store']);
            Route::get('/master-appointments/{id}', [MasterAppointmentController::class, 'show']);
            Route::get('/master-appointments/{id}/receipt', [MasterAppointmentController::class, 'receipt']);
            Route::put('/master-appointments/{id}', [MasterAppointmentController::class, 'update']);
            Route::delete('/master-appointments/{id}', [MasterAppointmentController::class, 'destroy']);

            // Patient Payment Collection, Retail Products & Transaction Receipts
            Route::post('/master-appointments/{id}/payments', [MasterAppointmentController::class, 'collectPayment']);
            Route::post('/master-appointments/{id}/refunds', [RefundController::class, 'storeForAppointment']);
            Route::post('/master-appointments/{id}/sales-partners', [MasterAppointmentController::class, 'addSalesPartner']);
            Route::post('/master-appointments/{id}/no-commission', [MasterAppointmentController::class, 'setNoCommission']);
            Route::delete('/master-appointments/{id}/sales-partners/{index}', [MasterAppointmentController::class, 'removeSalesPartner']);
            Route::get('/master-appointments/{id}/payments', [MasterAppointmentController::class, 'getPayments']);
            Route::get('/master-appointments/{id}/payments/{paymentId}/receipt', [MasterAppointmentController::class, 'getPaymentReceipt']);
            Route::post('/master-appointments/{id}/products', [MasterAppointmentController::class, 'addProduct']);
            Route::delete('/appointment-products/{productRowId}', [MasterAppointmentController::class, 'deleteProduct']);

            // Individual Session Management
            Route::post('/master-appointments/{id}/sessions', [AppointmentSessionController::class, 'store']);
            Route::post('/master-appointments/{id}/package-services', [AppointmentSessionController::class, 'storePackageService']);
            Route::post('/master-appointments/{id}/package-appointments', [AppointmentSessionController::class, 'storeBatch']);
            Route::put('/sessions/{id}', [AppointmentSessionController::class, 'update']);
            Route::patch('/sessions/{id}/status', [AppointmentSessionController::class, 'updateStatus']);
            Route::post('/sessions/{id}/repeat', [AppointmentSessionController::class, 'repeat']);
            Route::delete('/sessions/{id}', [AppointmentSessionController::class, 'destroy']);

            // Calendar Time Blocks
            Route::post('/calendar/time-blocks', [AppointmentSessionController::class, 'storeTimeBlock']);
            Route::delete('/calendar/time-blocks/{id}', [AppointmentSessionController::class, 'destroyTimeBlock']);
            
            // Session Reschedule & History (Strict Pending Validation & Concurrency Locked)
            Route::post('/sessions/{id}/reschedule', [SessionRescheduleController::class, 'reschedule']);
            Route::post('/sessions/{id}/reassign-staff', [SessionRescheduleController::class, 'reassignStaff']);
            Route::get('/sessions/{id}/reschedule-history', [SessionRescheduleController::class, 'history']);

            // ==========================================
            // CATEGORY, SUB-CATEGORY & SERVICE MANAGEMENT
            // ==========================================
            Route::prefix('services-management')->group(function () {
                Route::get('/tree', [ServiceManagementController::class, 'getTree']);
                Route::get('/staff-options', [ServiceManagementController::class, 'getStaffOptions']);

                // Categories
                Route::get('/categories', [ServiceManagementController::class, 'getCategories']);
                Route::post('/categories', [ServiceManagementController::class, 'storeCategory']);
                Route::put('/categories/{id}', [ServiceManagementController::class, 'updateCategory']);
                Route::delete('/categories/{id}', [ServiceManagementController::class, 'deleteCategory']);

                // Sub-Categories
                Route::get('/sub-categories', [ServiceManagementController::class, 'getSubCategories']);
                Route::post('/sub-categories', [ServiceManagementController::class, 'storeSubCategory']);
                Route::put('/sub-categories/{id}', [ServiceManagementController::class, 'updateSubCategory']);
                Route::delete('/sub-categories/{id}', [ServiceManagementController::class, 'deleteSubCategory']);

                // Services
                Route::get('/services', [ServiceManagementController::class, 'getServices']);
                Route::post('/services', [ServiceManagementController::class, 'storeService']);
                Route::put('/services/{id}', [ServiceManagementController::class, 'updateService']);
                Route::delete('/services/{id}', [ServiceManagementController::class, 'deleteService']);
            });

            // ==========================================
            // APPOINTMENT & SESSION REPORTS (CLINIC-WIDE)
            // ==========================================
            Route::prefix('reports/appointments')->group(function () {
                Route::get('/', [AppointmentReportController::class, 'appointmentsReport']);
                Route::get('/sessions', [AppointmentReportController::class, 'sessionsReport']);
                Route::get('/filter-options', [AppointmentReportController::class, 'filterOptions']);
            });
            Route::get('/reports/sessions', [AppointmentReportController::class, 'sessionsReport']);
        Route::get('/reports/packages', [AppointmentReportController::class, 'packagesReport']);
        Route::get('/reports/categories', [AppointmentReportController::class, 'categoriesReport']);
        Route::get('/reports/packages/{id}/receipt', [AppointmentReportController::class, 'packageReceipt']);

            // ==========================================
            // RETAIL PRODUCT REPORTS (CLINIC-WIDE)
            // ==========================================
            Route::prefix('reports/retail')->group(function () {
                Route::get('/', [RetailReportController::class, 'index']);
                Route::get('/filter-options', [RetailReportController::class, 'filterOptions']);
            });
            Route::get('/reports/sales', [SalesAndTaxReportController::class, 'salesReport']);
            Route::get('/reports/tax', [SalesAndTaxReportController::class, 'taxReport']);
            Route::get('/reports/refunds', [RefundController::class, 'index']);
            Route::get('/reports/refunds/{id}', [RefundController::class, 'show']);

            // ==========================================
            // PAYOUTS REPORTS & AUDIT STATEMENT (READ-ONLY)
            // ==========================================
            Route::prefix('reports/payouts')->group(function () {
                Route::get('/', [PayoutController::class, 'ledger']);
                Route::get('/staff-options', [PayoutController::class, 'staffOptions']);
                Route::get('/vendor-options', [PayoutController::class, 'vendorOptions']);
                Route::get('/sales-options', [PayoutController::class, 'salesOptions']);
                Route::get('/{id}', [PayoutController::class, 'show']);
            });
            // Route::get('/payouts/ledger', [PayoutController::class, 'ledger']);
        });
    });
