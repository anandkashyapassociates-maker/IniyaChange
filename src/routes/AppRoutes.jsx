import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';

// Super Admin Module (Dedicated, Isolated Architecture)
import SuperAdminLayout from '../superadmin/layouts/SuperAdminLayout';
import SuperAdminProtectedRoute from '../superadmin/auth/SuperAdminProtectedRoute';
import SuperAdminGuestRoute from './SuperAdminGuestRoute';
import SuperAdminLoginPage from '../superadmin/pages/SuperAdminLoginPage';
import SuperAdminForgotPasswordPage from '../superadmin/pages/SuperAdminForgotPasswordPage';
import SuperAdminResetPasswordPage from '../superadmin/pages/SuperAdminResetPasswordPage';
import SuperAdminDashboardPage from '../superadmin/pages/SuperAdminDashboardPage';
import AdminCreationPage from '../superadmin/admin-management/AdminCreationPage';
import AdminDetailsPage from '../superadmin/admin-management/AdminDetailsPage';
import AdminEditPage from '../superadmin/admin-management/AdminEditPage';
import StaffCreationPage from '../superadmin/staff-management/StaffCreationPage';
import StaffDetailsPage from '../superadmin/staff-management/StaffDetailsPage';
import StaffEditPage from '../superadmin/staff-management/StaffEditPage';
import SuperAdminStaffKycPage from '../superadmin/staff-management/StaffKycPage';
import SuperAdminPermissionsPage from '../superadmin/pages/SuperAdminPermissionsPage';
import SuperAdminStaffBizCommissionPage, { SuperAdminStaffBizVolumeDetailPage } from '../superadmin/pages/SuperAdminStaffBizCommissionPage';
import VendorCreationPage from '../superadmin/vendor-management/VendorCreationPage';
import VendorDetailsPage from '../superadmin/vendor-management/VendorDetailsPage';
import SalesMemberCreationPage from '../superadmin/sales-management/SalesMemberCreationPage';
import SalesMemberDetailsPage from '../superadmin/sales-management/SalesMemberDetailsPage';
import ClinicDetailsPage from '../superadmin/clinic-management/ClinicDetailsPage';
import ClinicCreationPage from '../superadmin/clinic-management/ClinicCreationPage';
import SuperAdminEditAdminPage from '../pages/superadmin/SuperAdminEditAdminPage';
import SuperAdminProfilePage from '../pages/superadmin/SuperAdminProfilePage';
import SuperAdminServiceDetailsPage from '../pages/superadmin/SuperAdminServiceDetailsPage';
import SuperAdminCategoriesPage from '../superadmin/categories/SuperAdminCategoriesPage';

// Super Admin Inventory Module
import SuperAdminInventoryOverviewPage from '../superadmin/inventory/SuperAdminInventoryOverviewPage';
import SuperAdminProductsPage from '../superadmin/inventory/SuperAdminProductsPage';
import SuperAdminInventoryCategoriesPage from '../superadmin/inventory/SuperAdminInventoryCategoriesPage';
import SuperAdminInventoryBrandsPage from '../superadmin/inventory/SuperAdminInventoryBrandsPage';
import SuperAdminInventoryStocksPage from '../superadmin/inventory/SuperAdminInventoryStocksPage';
import SuperAdminStockDetailsPage from '../superadmin/inventory/SuperAdminStockDetailsPage';
import SuperAdminInventoryReportsPage from '../superadmin/inventory/SuperAdminInventoryReportsPage';

// Super Admin Payouts Module
// import StaffPayoutsPage from '../superadmin/payouts/StaffPayoutsPage';
// import StaffPayoutCreatePage from '../superadmin/payouts/StaffPayoutCreatePage';
import VendorPayoutsPage from '../superadmin/payouts/VendorPayoutsPage';
import SalesPayoutsPage from '../superadmin/payouts/SalesPayoutsPage';
// import PayoutsLedgerPage from '../superadmin/payouts/PayoutsLedgerPage';

// Admin Module (Panel 2 - Separate Team Developer)
import AdminLayout from '../layouts/AdminLayout';
import AdminProtectedRoute from './AdminProtectedRoute';
import AdminGuestRoute from './AdminGuestRoute';
import AdminOnlyRoute from './AdminOnlyRoute';
import StaffOnlyRoute from './StaffOnlyRoute';
import PermissionRoute from './PermissionRoute';
import AdminLoginPage from '../pages/admin/AdminLoginPage';
import AdminForgotPasswordPage from '../pages/admin/AdminForgotPasswordPage';
import AdminResetPasswordPage from '../pages/admin/AdminResetPasswordPage';
import AdminDashboardPage from '../pages/admin/AdminDashboardPage';
import AdminCustomersPage from '../pages/admin/AdminCustomersPage';
import AdminCustomerCreatePage from '../pages/admin/AdminCustomerCreatePage';
import AdminCustomerDetailsPage from '../pages/admin/AdminCustomerDetailsPage';
import AdminCustomerEditPage from '../pages/admin/AdminCustomerEditPage';
import AdminProfilePage from '../pages/admin/AdminProfilePage';
import AdminChangePasswordPage from '../pages/admin/AdminChangePasswordPage';
import AdminMasterAppointmentsPage from '../pages/admin/AdminMasterAppointmentsPage';
import AdminAppointmentDetailsListPage from '../pages/admin/AdminAppointmentDetailsListPage';
import AdminMasterAppointmentCreatePage from '../pages/admin/AdminMasterAppointmentCreatePage';
import AdminOpenBookingCreatePage from '../pages/admin/AdminOpenBookingCreatePage';
import AdminOpenBookingDetailsPage from '../pages/admin/AdminOpenBookingDetailsPage';
import AdminCounsellingCreatePage from '../pages/admin/AdminCounsellingCreatePage';
import AdminMasterAppointmentEditPage from '../pages/admin/AdminMasterAppointmentEditPage';
import AdminMasterAppointmentDetailsPage from '../pages/admin/AdminMasterAppointmentDetailsPage';
import AdminAppointmentCollectionPage from '../pages/admin/AdminAppointmentCollectionPage';
import AdminAppointmentCalendarPage from '../pages/admin/AdminAppointmentCalendarPage';
import AdminCalendarAddServicePage from '../pages/admin/AdminCalendarAddServicePage';
import ServiceExecutionListPage from '../pages/admin/ServiceExecutionListPage';
import ServiceExecutionDetailsAllPage from '../pages/admin/ServiceExecutionDetailsAllPage';
import ServiceExecutionDetailPage from '../pages/admin/ServiceExecutionDetailPage';
import AdminServicesManagementPage from '../pages/admin/AdminServicesManagementPage';

// Admin Inventory Management Module
import AdminProductsPage from '../pages/admin/inventory/AdminProductsPage';
import AdminProductCreatePage from '../pages/admin/inventory/AdminProductCreatePage';
import AdminProductEditPage from '../pages/admin/inventory/AdminProductEditPage';
import AdminInventoryCategoryListPage from '../pages/admin/inventory/AdminCategoryListPage';
import AdminInventoryCategoryCreatePage from '../pages/admin/inventory/AdminCategoryCreatePage';
import AdminInventoryCategoryEditPage from '../pages/admin/inventory/AdminCategoryEditPage';
import AdminBrandsPage from '../pages/admin/inventory/AdminBrandsPage';
import AdminBrandCreatePage from '../pages/admin/inventory/AdminBrandCreatePage';
import AdminBrandEditPage from '../pages/admin/inventory/AdminBrandEditPage';
import AdminInventoryStocksPage from '../pages/admin/inventory/AdminInventoryStocksPage';
import AdminStockDetailsPage from '../pages/admin/inventory/AdminStockDetailsPage';
import AdminInventoryReportsPage from '../pages/admin/inventory/AdminInventoryReportsPage';
import AdminPayoutsReportsPage from '../pages/admin/reports/AdminPayoutsReportsPage';
import AppointmentReportsPage from '../pages/admin/reports/AppointmentReportsPage';
import PackageReportsPage from '../pages/admin/reports/PackageReportsPage';
import CategoryReportsPage from '../pages/admin/reports/CategoryReportsPage';
import RetailReportsPage from '../pages/admin/reports/RetailReportsPage';
import SalesReportsPage from '../pages/admin/reports/SalesReportsPage';
import TaxReportsPage from '../pages/admin/reports/TaxReportsPage';
import RefundReportsPage from '../pages/admin/reports/RefundReportsPage';
import StaffMyAppointmentsPage from '../pages/admin/staff/StaffMyAppointmentsPage';
import StaffAppointmentDetailsPage from '../pages/admin/staff/StaffAppointmentDetailsPage';
import StaffPaymentsReportPage from '../pages/admin/staff/StaffPaymentsReportPage';
import StaffMyBizCommissionPage from '../pages/admin/staff/StaffMyBizCommissionPage';
import StaffMyCommissionReportPage from '../pages/admin/staff/StaffMyCommissionReportPage';
import StaffKycPage from '../pages/admin/staff/StaffKycPage';
import ActivityLogsPage from '../pages/admin/ActivityLogsPage';

// Admin Clinic Management Module (Branch Scoped Staff & Sales Team)
import AdminClinicStaffPage from '../pages/admin/clinic/AdminClinicStaffPage';
import AdminStaffBizCommissionPage, { AdminStaffBizVolumeDetailPage } from '../pages/admin/clinic/AdminStaffBizCommissionPage';
import AdminClinicSalesPage from '../pages/admin/clinic/AdminClinicSalesPage';

// Admin Selling Product Module (Separate from Consumable Inventory)
import SellingProductCreatePage from '../pages/admin/selling/SellingProductCreatePage';
import SellingProductEditPage from '../pages/admin/selling/SellingProductEditPage';
import SellingProductsPage from '../pages/admin/selling/SellingProductsPage';
import SellingProductStocksPage from '../pages/admin/selling/SellingProductStocksPage';
import SellingProductStockDetailsPage from '../pages/admin/selling/SellingProductStockDetailsPage';
import SellingProductSellPage from '../pages/admin/selling/SellingProductSellPage';
import SellingProductBillingHistoryPage from '../pages/admin/selling/SellingProductBillingHistoryPage';

// Portal Root
import LandingPage from '../pages/LandingPage';

export default function AppRoutes() {
  return (
    <Routes>
      {/* Root Portal / Default Route -> Admin Login Page (Replaces old LandingPage) */}
      {/* <Route path="/" element={<LandingPage />} /> */}
      <Route element={<AdminGuestRoute />}>
        <Route path="/" element={<AdminLoginPage />} />
      </Route>

      {/* ======================================================== */}
      {/* 1. Super Admin Public / Guest Routes (Dedicated Auth)    */}
      {/* ======================================================== */}
      <Route element={<SuperAdminGuestRoute />}>
        <Route path="/superadmin" element={<SuperAdminLoginPage />} />
        <Route path="/superadmin/login" element={<SuperAdminLoginPage />} />
        <Route path="/superadmin/forgot-password" element={<SuperAdminForgotPasswordPage />} />
        <Route path="/superadmin/reset-password" element={<SuperAdminResetPasswordPage />} />
      </Route>

      {/* ======================================================== */}
      {/* 2. Super Admin Protected Routes                          */}
      {/* ======================================================== */}
      <Route element={<SuperAdminProtectedRoute />}>
        <Route element={<SuperAdminLayout />}>
          <Route path="/superadmin/dashboard" element={<SuperAdminDashboardPage />} />
          
          {/* Clinic Management Submodule Routes (Multi-Clinic Network) */}
          <Route path="/superadmin/clinics" element={<ClinicDetailsPage />} />
          <Route path="/superadmin/clinics/create" element={<ClinicCreationPage />} />
          <Route path="/superadmin/clinic-management" element={<Navigate to="/superadmin/clinics" replace />} />
          <Route path="/superadmin/clinic-management/details" element={<Navigate to="/superadmin/clinics" replace />} />
          <Route path="/superadmin/clinic-management/create" element={<Navigate to="/superadmin/clinics/create" replace />} />

          {/* Phase 2: Admin Management Submodule Routes */}
          <Route path="/superadmin/admin-management/create" element={<AdminCreationPage />} />
          <Route path="/superadmin/admin-management/details" element={<AdminDetailsPage />} />
          <Route path="/superadmin/admin-management/:id/edit" element={<AdminEditPage />} />
          
          {/* Phase 3: Staff Management Submodule Routes */}
          <Route path="/superadmin/staff-management/create" element={<StaffCreationPage />} />
          <Route path="/superadmin/staff-management/details" element={<StaffDetailsPage />} />
          <Route path="/superadmin/staff-management/kyc" element={<SuperAdminStaffKycPage />} />
          <Route path="/superadmin/staff-management/permissions" element={<SuperAdminPermissionsPage />} />
          <Route path="/superadmin/permissions" element={<SuperAdminPermissionsPage />} />
          <Route path="/superadmin/staff-management/biz-commission" element={<SuperAdminStaffBizCommissionPage />} />
          <Route path="/superadmin/staff-management/biz-commission/:id" element={<SuperAdminStaffBizVolumeDetailPage />} />
          <Route path="/superadmin/staff-management/biz-volume" element={<SuperAdminStaffBizCommissionPage />} />
          <Route path="/superadmin/staff-management/biz-volume/:id" element={<SuperAdminStaffBizVolumeDetailPage />} />
          <Route path="/superadmin/staff-management/:id/edit" element={<StaffEditPage />} />

          {/* Phase 4: Vendor Management Submodule Routes */}
          <Route path="/superadmin/vendors" element={<VendorDetailsPage />} />
          <Route path="/superadmin/vendors/create" element={<VendorCreationPage />} />
          <Route path="/superadmin/vendor-management" element={<Navigate to="/superadmin/vendors" replace />} />
          <Route path="/superadmin/vendor-management/details" element={<Navigate to="/superadmin/vendors" replace />} />
          <Route path="/superadmin/vendor-management/create" element={<Navigate to="/superadmin/vendors/create" replace />} />

          {/* Phase 5: Sales Team Management Submodule Routes */}
          {/* <Route path="/superadmin/sales-members" element={<SalesMemberDetailsPage />} />
          <Route path="/superadmin/sales-members/create" element={<SalesMemberCreationPage />} />
          <Route path="/superadmin/sales-team" element={<Navigate to="/superadmin/sales-members" replace />} />
          <Route path="/superadmin/sales-team/create" element={<Navigate to="/superadmin/sales-members/create" replace />} /> */}
          
          {/* Backward Compatibility Aliases */}
          <Route path="/superadmin/admins" element={<Navigate to="/superadmin/admin-management/details" replace />} />
          <Route path="/superadmin/admins/create" element={<Navigate to="/superadmin/admin-management/create" replace />} />
          <Route path="/superadmin/admins/:id/edit" element={<AdminEditPage />} />
          <Route path="/superadmin/staff" element={<Navigate to="/superadmin/staff-management/details" replace />} />
          <Route path="/superadmin/staff/create" element={<Navigate to="/superadmin/staff-management/create" replace />} />
          <Route path="/superadmin/staff/:id/edit" element={<StaffEditPage />} />
          
          {/* Executive Category Oversight */}
          <Route path="/superadmin/categories" element={<Navigate to="/superadmin/inventory/categories" replace />} />

          {/* Super Admin Inventory Management Module */}
          <Route path="/superadmin/inventory" element={<Navigate to="/superadmin/inventory/overview" replace />} />
          <Route path="/superadmin/inventory/overview" element={<SuperAdminInventoryOverviewPage />} />
          <Route path="/superadmin/inventory/products" element={<SuperAdminProductsPage />} />
          <Route path="/superadmin/inventory/stocks" element={<SuperAdminInventoryStocksPage />} />
          <Route path="/superadmin/inventory/stocks/:id" element={<SuperAdminStockDetailsPage />} />
          <Route path="/superadmin/inventory/reports" element={<SuperAdminInventoryReportsPage />} />
          <Route path="/superadmin/reports/appointments" element={<AppointmentReportsPage role="superadmin" defaultTab="appointments" />} />
          <Route path="/superadmin/reports/counselling" element={<PackageReportsPage role="superadmin" reportMode="counselling" />} />
          <Route path="/superadmin/reports/sessions" element={<AppointmentReportsPage role="superadmin" defaultTab="sessions" />} />
          <Route path="/superadmin/reports/packages" element={<PackageReportsPage role="superadmin" />} />
          <Route path="/superadmin/reports/categories" element={<CategoryReportsPage role="superadmin" />} />
          <Route path="/superadmin/reports/staff-biz-volume" element={<SuperAdminStaffBizCommissionPage />} />
          <Route path="/superadmin/reports/staff-biz-volume/:id" element={<SuperAdminStaffBizVolumeDetailPage />} />
          <Route path="/superadmin/reports/retail" element={<RetailReportsPage role="superadmin" />} />
          <Route path="/superadmin/reports/sales" element={<SalesReportsPage role="superadmin" />} />
          <Route path="/superadmin/reports/tax" element={<TaxReportsPage role="superadmin" />} />
          <Route path="/superadmin/reports/refunds" element={<RefundReportsPage role="superadmin" />} />
          <Route path="/superadmin/reports" element={<Navigate to="/superadmin/reports/appointments" replace />} />
          <Route path="/superadmin/inventory/low-stock" element={<Navigate to="/superadmin/inventory/stocks" replace />} />
          <Route path="/superadmin/inventory/categories" element={<SuperAdminInventoryCategoriesPage />} />
          <Route path="/superadmin/inventory/sub-categories" element={<SuperAdminInventoryBrandsPage />} />
          <Route path="/superadmin/inventory/brands" element={<Navigate to="/superadmin/inventory/sub-categories" replace />} />

          {/* Super Admin Payouts Management Module */}
          <Route path="/superadmin/payouts" element={<Navigate to="/superadmin/payouts/vendors" replace />} />
          {/* <Route path="/superadmin/payouts/staff" element={<StaffPayoutsPage />} />
          <Route path="/superadmin/payouts/staff/:staffId" element={<StaffPayoutsPage />} />
          <Route path="/superadmin/payouts/staff/create" element={<StaffPayoutCreatePage />} />
          <Route path="/superadmin/payouts/staff/edit/:id" element={<StaffPayoutCreatePage />} /> */}
          <Route path="/superadmin/payouts/vendors" element={<VendorPayoutsPage />} />
          <Route path="/superadmin/payouts/vendors/:vendorId" element={<VendorPayoutsPage />} />
          {/* <Route path="/superadmin/payouts/sales" element={<SalesPayoutsPage />} /> */}
          {/* <Route path="/superadmin/payouts/ledger" element={<PayoutsLedgerPage />} /> */}

          <Route path="/superadmin/profile" element={<SuperAdminProfilePage />} />
          <Route path="/superadmin/activity-logs" element={<ActivityLogsPage role="superadmin" />} />
          <Route path="/superadmin/services" element={<AdminServicesManagementPage />} />
          <Route path="/superadmin/services/details" element={<SuperAdminServiceDetailsPage />} />
          <Route path="/superadmin/service-details" element={<Navigate to="/superadmin/services/details" replace />} />
          <Route path="/superadmin/create-services" element={<Navigate to="/superadmin/services" replace />} />
          <Route path="/superadmin/appointments/services" element={<Navigate to="/superadmin/services" replace />} />

          {/* Super Admin Client Management / Patient Directory */}
          <Route path="/superadmin/customers" element={<AdminCustomersPage role="superadmin" />} />
          <Route path="/superadmin/customers/:id" element={<AdminCustomerDetailsPage role="superadmin" />} />
          <Route path="/superadmin/clients" element={<Navigate to="/superadmin/customers" replace />} />

          {/* Super Admin Service Execution Oversight (Read-Only) */}
          <Route path="/superadmin/service-execution" element={<ServiceExecutionListPage role="superadmin" />} />
          <Route path="/superadmin/service-execution/details" element={<ServiceExecutionDetailsAllPage role="superadmin" />} />
          <Route path="/superadmin/service-execution/session/:sessionId/execution/:executionId" element={<ServiceExecutionDetailPage role="superadmin" />} />
        </Route>
      </Route>

      {/* ======================================================== */}
      {/* 3. Admin Public / Guest Routes (Panel 2 - Isolated)      */}
      {/* ======================================================== */}
      <Route element={<AdminGuestRoute />}>
        {/* /admin route commented out as requested; default route '/' now serves AdminLoginPage */}
        {/* <Route path="/admin" element={<AdminLoginPage />} /> */}
        <Route path="/admin/login" element={<AdminLoginPage />} />
        <Route path="/admin/forgot-password" element={<AdminForgotPasswordPage />} />
        <Route path="/admin/reset-password" element={<AdminResetPasswordPage />} />
      </Route>

      {/* ======================================================== */}
      {/* 4. Admin Protected Routes (Panel 2 - Isolated)           */}
      {/* ======================================================== */}
      <Route element={<AdminProtectedRoute />}>
        <Route element={<AdminLayout />}>
          {/* Shared Routes: Accessible to both Admin and Staff */}
          <Route path="/admin/dashboard" element={<AdminDashboardPage />} />
          <Route path="/admin/profile" element={<AdminProfilePage />} />
          <Route path="/admin/change-password" element={<AdminChangePasswordPage />} />
          <Route path="/admin/appointments/calendar" element={<AdminAppointmentCalendarPage />} />
          <Route path="/admin/appointment-details/:id" element={<StaffAppointmentDetailsPage hideTopStatusButton />} />

          {/* Staff Personal Portal: Accessible only to Staff */}
          <Route element={<StaffOnlyRoute />}>
            <Route path="/admin/kyc" element={<StaffKycPage />} />
            <Route path="/admin/my-biz-commission" element={<StaffMyBizCommissionPage />} />
            <Route path="/admin/my-biz-volume" element={<StaffMyBizCommissionPage />} />
            <Route path="/admin/my-commissions" element={<StaffMyCommissionReportPage />} />
            <Route element={<PermissionRoute anyOf={['packages.my_appointments.view']} />}>
              <Route path="/admin/my-appointments" element={<StaffMyAppointmentsPage />} />
              <Route path="/admin/my-appointments/:id" element={<StaffAppointmentDetailsPage />} />
            </Route>
          </Route>
          {/* <Route path="/admin/my-payments" element={<StaffPaymentsReportPage />} />
          <Route path="/admin/staff/payments-report" element={<Navigate to="/admin/my-payments" replace />} />
          <Route path="/admin/payments-report" element={<Navigate to="/admin/my-payments" replace />} /> */}

          {/* PERMISSION-GATED CLINIC MODULES (Admins always have full access; Staff access follows SuperAdmin permissions) */}
          <Route element={<PermissionRoute anyOf={['clinic_management.staff.view']} />}>
            <Route path="/admin/clinic-management" element={<Navigate to="/admin/clinic-management/staff" replace />} />
            <Route path="/admin/clinic-management/staff" element={<AdminClinicStaffPage />} />
          </Route>

          <Route element={<PermissionRoute anyOf={['reports.staff.view']} />}>
            <Route path="/admin/clinic-management/staff-biz-commission" element={<AdminStaffBizCommissionPage />} />
            <Route path="/admin/clinic-management/staff-biz-commission/:id" element={<AdminStaffBizVolumeDetailPage />} />
            <Route path="/admin/reports/staff-biz-volume" element={<AdminStaffBizCommissionPage />} />
            <Route path="/admin/reports/staff-biz-volume/:id" element={<AdminStaffBizVolumeDetailPage />} />
          </Route>

          {/* Packages & Appointments Management */}
          <Route element={<PermissionRoute anyOf={['packages.directory.view']} />}>
            <Route path="/admin/appointments" element={<AdminMasterAppointmentsPage />} />
            <Route path="/admin/appointments/running" element={<Navigate to="/admin/appointments" replace />} />
            <Route path="/admin/running-packages" element={<Navigate to="/admin/appointments" replace />} />
            <Route path="/admin/appointments/services" element={<Navigate to="/admin/appointments" replace />} />
            <Route path="/admin/services" element={<Navigate to="/admin/appointments" replace />} />
            <Route path="/admin/appointments/:id" element={<AdminMasterAppointmentDetailsPage />} />
          </Route>
          <Route element={<PermissionRoute anyOf={['packages.appointments_list.view']} />}>
            <Route path="/admin/appointment-details" element={<AdminAppointmentDetailsListPage />} />
          </Route>
          <Route element={<PermissionRoute anyOf={['packages.book.create', 'open_bookings.convert']} />}>
            <Route path="/admin/package/create" element={<AdminMasterAppointmentCreatePage />} />
            <Route path="/admin/appointments/create" element={<Navigate to="/admin/package/create" replace />} />
          </Route>
          <Route element={<PermissionRoute anyOf={['packages.directory.collect_payment']} />}>
            <Route path="/admin/appointments/:id/collection" element={<AdminAppointmentCollectionPage />} />
          </Route>
          <Route element={<PermissionRoute anyOf={['packages.directory.edit']} />}>
            <Route path="/admin/appointments/:id/edit" element={<AdminMasterAppointmentEditPage />} />
          </Route>
          <Route element={<PermissionRoute anyOf={['packages.calendar.book']} />}>
            <Route path="/admin/appointments/calendar/add-service" element={<AdminCalendarAddServicePage />} />
          </Route>

          {/* Service Execution System (Patient Services -> Execute Service -> All Execution Details / Single Execution View) */}
          <Route element={<PermissionRoute anyOf={['service_execution.view', 'service_execution.execute']} />}>
            <Route path="/admin/service-execution" element={<ServiceExecutionListPage />} />
            <Route path="/admin/service-execution/details" element={<ServiceExecutionDetailsAllPage />} />
            <Route path="/admin/service-execution/session/:sessionId/execution/:executionId" element={<ServiceExecutionDetailPage />} />
            <Route path="/admin/service-execution/:id" element={<ServiceExecutionDetailPage />} />
          </Route>

          {/* Open Booking Management */}
          <Route element={<PermissionRoute anyOf={['open_bookings.create']} />}>
            <Route path="/admin/open-bookings/create" element={<AdminOpenBookingCreatePage />} />
          </Route>
          <Route element={<PermissionRoute anyOf={['open_bookings.view']} />}>
            <Route path="/admin/open-bookings" element={<AdminOpenBookingDetailsPage />} />
          </Route>

          {/* Counselling Management */}
          <Route element={<PermissionRoute anyOf={['counselling.view']} />}>
            <Route path="/admin/counselling" element={<AdminMasterAppointmentsPage mode="counselling" />} />
            <Route path="/admin/counselling/:id" element={<AdminMasterAppointmentDetailsPage />} />
          </Route>
          <Route element={<PermissionRoute anyOf={['counselling.create']} />}>
            <Route path="/admin/counselling/create" element={<AdminCounsellingCreatePage />} />
            <Route path="/admin/appointments/counselling/create" element={<Navigate to="/admin/counselling/create" replace />} />
          </Route>
          <Route element={<PermissionRoute anyOf={['counselling.collect_payment']} />}>
            <Route path="/admin/counselling/:id/collection" element={<AdminAppointmentCollectionPage />} />
          </Route>
          <Route element={<PermissionRoute anyOf={['counselling.edit']} />}>
            <Route path="/admin/counselling/:id/edit" element={<AdminMasterAppointmentEditPage />} />
          </Route>

          {/* Patient Directory & Client Management */}
          <Route element={<PermissionRoute anyOf={['patients.view']} />}>
            <Route path="/admin/customers" element={<AdminCustomersPage />} />
            <Route path="/admin/customers/:id" element={<AdminCustomerDetailsPage />} />
          </Route>
          <Route element={<PermissionRoute anyOf={['patients.create']} />}>
            <Route path="/admin/customers/create" element={<AdminCustomerCreatePage />} />
          </Route>
          <Route element={<PermissionRoute anyOf={['patients.edit']} />}>
            <Route path="/admin/customers/:id/edit" element={<AdminCustomerEditPage />} />
          </Route>

          {/* Inventory Management & Stocks */}
          <Route element={<PermissionRoute anyOf={['inventory.stocks.view', 'inventory.stocks.add', 'inventory.stocks.issue']} />}>
            <Route path="/admin/inventory" element={<Navigate to="/admin/inventory/stocks" replace />} />
            <Route path="/admin/inventory/stocks" element={<AdminInventoryStocksPage />} />
            <Route path="/admin/inventory/stocks/:id" element={<AdminStockDetailsPage />} />
            <Route path="/admin/inventory/low-stock" element={<Navigate to="/admin/inventory/stocks" replace />} />
          </Route>
          <Route element={<PermissionRoute anyOf={['inventory.products.view']} />}>
            <Route path="/admin/inventory/products" element={<AdminProductsPage />} />
          </Route>
          <Route element={<PermissionRoute anyOf={['inventory.products.create']} />}>
            <Route path="/admin/inventory/products/create" element={<AdminProductCreatePage />} />
          </Route>
          <Route element={<PermissionRoute anyOf={['inventory.products.edit']} />}>
            <Route path="/admin/inventory/products/:id/edit" element={<AdminProductEditPage />} />
          </Route>
          <Route element={<PermissionRoute anyOf={['inventory.subcategories.view', 'inventory.subcategories.create', 'inventory.subcategories.edit']} />}>
            <Route path="/admin/inventory/brands" element={<AdminBrandsPage />} />
          </Route>
          <Route element={<PermissionRoute anyOf={['inventory.subcategories.create']} />}>
            <Route path="/admin/inventory/brands/create" element={<AdminBrandCreatePage />} />
          </Route>
          <Route element={<PermissionRoute anyOf={['inventory.subcategories.edit']} />}>
            <Route path="/admin/inventory/brands/:id/edit" element={<AdminBrandEditPage />} />
          </Route>
          <Route element={<PermissionRoute anyOf={['reports.inventory.view']} />}>
            <Route path="/admin/inventory/reports" element={<AdminInventoryReportsPage />} />
          </Route>

          {/* Retail Products Billing & History */}
          <Route element={<PermissionRoute anyOf={['retail_products.sell']} />}>
            <Route path="/admin/selling-products/sell" element={<SellingProductSellPage />} />
          </Route>
          <Route element={<PermissionRoute anyOf={['retail_products.history.view']} />}>
            <Route path="/admin/selling-products/billing-history" element={<SellingProductBillingHistoryPage />} />
          </Route>

          {/* Reports Module */}
          <Route element={<PermissionRoute anyOf={['reports.appointments.view']} />}>
            <Route path="/admin/reports/appointments" element={<AppointmentReportsPage role="admin" defaultTab="appointments" />} />
          </Route>
          <Route element={<PermissionRoute anyOf={['reports.services.view']} />}>
            <Route path="/admin/reports/sessions" element={<AppointmentReportsPage role="admin" defaultTab="sessions" />} />
          </Route>
          <Route element={<PermissionRoute anyOf={['reports.packages.view']} />}>
            <Route path="/admin/reports/packages" element={<PackageReportsPage role="admin" />} />
          </Route>
          <Route element={<PermissionRoute anyOf={['reports.categories.view']} />}>
            <Route path="/admin/reports/categories" element={<CategoryReportsPage role="admin" />} />
          </Route>
          <Route element={<PermissionRoute anyOf={['reports.counselling.view']} />}>
            <Route path="/admin/reports/counselling" element={<PackageReportsPage role="admin" reportMode="counselling" />} />
          </Route>
          <Route element={<PermissionRoute anyOf={['reports.retail.view']} />}>
            <Route path="/admin/reports/retail" element={<RetailReportsPage role="admin" />} />
          </Route>
          <Route element={<PermissionRoute anyOf={['reports.refunds.view']} />}>
            <Route path="/admin/reports/refunds" element={<RefundReportsPage role="admin" />} />
          </Route>
          <Route element={<PermissionRoute anyOf={['reports.sales.view']} />}>
            <Route path="/admin/reports/sales" element={<SalesReportsPage role="admin" />} />
          </Route>
          <Route element={<PermissionRoute anyOf={['reports.tax.view']} />}>
            <Route path="/admin/reports/tax" element={<TaxReportsPage role="admin" />} />
          </Route>

          {/* STRICT ADMIN-ONLY MODULES (Never delegated to Staff) */}
          <Route element={<AdminOnlyRoute />}>
            <Route path="/admin/categories" element={<Navigate to="/admin/inventory/categories" replace />} />
            <Route path="/admin/inventory/categories" element={<AdminInventoryCategoryListPage />} />
            <Route path="/admin/inventory/categories/create" element={<AdminInventoryCategoryCreatePage />} />
            <Route path="/admin/inventory/categories/:id/edit" element={<AdminInventoryCategoryEditPage />} />

            <Route path="/admin/selling-products" element={<Navigate to="/admin/selling-products/products" replace />} />
            <Route path="/admin/selling-products/create" element={<SellingProductCreatePage />} />
            <Route path="/admin/selling-products/products" element={<SellingProductsPage />} />
            <Route path="/admin/selling-products/:id/edit" element={<SellingProductEditPage />} />
            <Route path="/admin/selling-products/stocks" element={<SellingProductStocksPage />} />
            <Route path="/admin/selling-products/stocks/:id" element={<SellingProductStockDetailsPage />} />

            <Route path="/admin/reports" element={<Navigate to="/admin/reports/appointments" replace />} />
            <Route path="/admin/activity-logs" element={<ActivityLogsPage role="admin" />} />
          </Route>
        </Route>
      </Route>

      {/* Fallback to root (LandingPage will redirect if logged in) */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
