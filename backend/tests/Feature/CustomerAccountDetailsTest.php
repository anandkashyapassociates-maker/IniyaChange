<?php

namespace Tests\Feature;

use App\Models\Admin;
use App\Models\AppointmentPayment;
use App\Models\AppointmentSession;
use App\Models\Clinic;
use App\Models\Customer;
use App\Models\InventoryCategory;
use App\Models\InventoryProduct;
use App\Models\MasterAppointment;
use App\Models\MasterAppointmentService;
use App\Models\ProductSale;
use App\Models\ProductSaleItem;
use App\Models\ProductSalePayment;
use App\Models\Service;
use App\Models\ServiceCategory;
use App\Models\Staff;
use App\Models\SuperAdmin;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class CustomerAccountDetailsTest extends TestCase
{
    use RefreshDatabase;

    public function test_any_admin_and_superadmin_can_view_complete_client_account_details_while_staff_is_blocked(): void
    {
        $superAdmin = SuperAdmin::create([
            'name' => 'Root SuperAdmin',
            'email' => 'sa_client_'.uniqid().'@example.com',
            'password' => Hash::make('Password@2026!'),
            'is_active' => true,
        ]);

        $clinicA = Clinic::create([
            'clinic_code' => 'CLN-ACC-1',
            'name' => 'Iniya Delhi',
            'location' => 'Delhi',
            'address' => '10 Delhi Road',
            'phone' => '9876500001',
            'status' => Clinic::STATUS_ACTIVE,
        ]);

        $clinicB = Clinic::create([
            'clinic_code' => 'CLN-ACC-2',
            'name' => 'Iniya Mumbai',
            'location' => 'Mumbai',
            'address' => '20 Mumbai Road',
            'phone' => '9876500002',
            'status' => Clinic::STATUS_ACTIVE,
        ]);

        $adminA = Admin::create([
            'clinic_id' => $clinicA->id,
            'name' => 'Admin Delhi',
            'email' => 'admindelhi_'.uniqid().'@example.com',
            'password' => Hash::make('Password@2026!'),
            'is_active' => true,
            'status' => 'active',
        ]);

        $adminB = Admin::create([
            'clinic_id' => $clinicB->id,
            'name' => 'Admin Mumbai',
            'email' => 'adminmumbai_'.uniqid().'@example.com',
            'password' => Hash::make('Password@2026!'),
            'is_active' => true,
            'status' => 'active',
        ]);

        $staff = Staff::create([
            'clinic_id' => $clinicA->id,
            'staff_code' => 'STF-ACC-01',
            'name' => 'Dr. Kavya',
            'email' => 'kavya_'.uniqid().'@example.com',
            'mobile' => '9811111100',
            'department' => 'Skin Care',
            'status' => Staff::STATUS_ACTIVE,
            'is_active' => true,
        ]);

        $customer = Customer::create([
            'admin_id' => $adminA->id,
            'name' => 'Riya Kapoor',
            'mobile' => '9876543219',
            'email' => 'riya@example.com',
            'gender' => 'female',
            'age' => 31,
            'address' => '14 Connaught Place, New Delhi',
            'is_active' => true,
        ]);

        $cat = ServiceCategory::create([
            'name' => 'Skin Treatments',
            'type' => 'category',
            'status' => 'active',
        ]);
        $sub = ServiceCategory::create([
            'parent_id' => $cat->id,
            'name' => 'Laser Therapy',
            'type' => 'sub_category',
            'status' => 'active',
        ]);
        $service = Service::create([
            'service_category_id' => $sub->id,
            'name' => 'Laser Toning',
            'slots' => 3,
            'price' => 5000,
            'status' => 'active',
        ]);

        $package = MasterAppointment::create([
            'appointment_number' => 'APT-ACC-0001',
            'booking_type' => 'appointment',
            'clinic_id' => $clinicA->id,
            'customer_id' => $customer->id,
            'appointment_date' => '2026-12-10',
            'subtotal_amount' => 5000,
            'gst_percentage' => 18,
            'gst_amount' => 900,
            'appointment_fees' => 5900,
            'admin_id' => $adminA->id,
        ]);

        $pkgService = MasterAppointmentService::create([
            'master_appointment_id' => $package->id,
            'service_id' => $service->id,
            'slots' => 3,
            'staff_id' => $staff->id,
            'service_fee' => 5000,
            'treatment_details' => '3-session laser toning package',
        ]);

        AppointmentSession::create([
            'master_appointment_id' => $package->id,
            'master_appointment_service_id' => $pkgService->id,
            'service_id' => $service->id,
            'session_number' => 1,
            'session_date' => '2026-12-10',
            'session_time' => '11:00 AM',
            'staff_id' => $staff->id,
            'treatment_details' => 'Laser toning session 1 completed',
            'status' => 'completed',
            'executed_by_staff_id' => $staff->id,
        ]);

        AppointmentPayment::create([
            'receipt_number' => 'RCPT-PKG-001',
            'master_appointment_id' => $package->id,
            'admin_id' => $adminA->id,
            'amount' => 4000,
            'service_amount' => 4000,
            'product_amount' => 0,
            'service_discount' => 200,
            'product_discount' => 0,
            'payment_date' => '2026-12-10',
            'payment_mode' => 'upi',
            'payment_notes' => 'Advance UPI payment',
            'total_appointment_fees' => 5900,
            'previous_paid_amount' => 0,
            'current_paid_amount' => 4000,
            'balance_remaining' => 1700,
        ]);

        $invCat = InventoryCategory::create([
            'name' => 'Sunscreen Care',
            'slug' => 'sunscreen-care',
            'status' => 'active',
        ]);

        $product = InventoryProduct::create([
            'clinic_id' => $clinicB->id,
            'category_id' => $invCat->id,
            'product_name' => 'SPF 50 Gel',
            'sku' => 'SKU-SPF-50',
            'business_unit' => 'Piece',
            'product_unit' => 1,
            'product_type' => 'Selling',
            'quantity' => 20,
            'selling_price' => 750,
            'created_by_admin_id' => $adminB->id,
            'status' => 'active',
        ]);

        $sale = ProductSale::create([
            'sale_number' => 'PRD-ACC-0001',
            'receipt_number' => 'RCPT-PRD-001',
            'clinic_id' => $clinicB->id,
            'customer_id' => $customer->id,
            'admin_id' => $adminB->id,
            'sale_date' => '2026-12-15',
            'subtotal' => 1500,
            'discount_amount' => 0,
            'tax_amount' => 0,
            'total_amount' => 1500,
            'paid_amount' => 1500,
            'payment_mode' => 'card',
            'payment_status' => 'paid',
        ]);

        ProductSaleItem::create([
            'product_sale_id' => $sale->id,
            'product_id' => $product->id,
            'product_name' => 'SPF 50 Gel',
            'quantity' => 2,
            'unit_price' => 750,
            'gst_percentage' => 0,
            'discount' => 0,
            'total_price' => 1500,
        ]);

        ProductSalePayment::create([
            'receipt_number' => 'RCPT-PRD-001',
            'product_sale_id' => $sale->id,
            'admin_id' => $adminB->id,
            'amount' => 1500,
            'discount_amount' => 0,
            'payment_date' => '2026-12-15',
            'payment_mode' => 'card',
            'payment_notes' => 'Paid at Mumbai clinic',
            'total_bill_amount' => 1500,
            'previous_paid_amount' => 0,
            'current_paid_amount' => 1500,
            'balance_remaining' => 0,
        ]);

        // 1. Cross-clinic Admin (Admin B from Clinic B) can list & view full account details of Clinic A customer
        Sanctum::actingAs($adminB, ['role:admin']);
        $this->getJson('/api/admin/customers')
            ->assertStatus(200)
            ->assertJsonFragment(['name' => 'Riya Kapoor']);

        $accountRes = $this->getJson("/api/admin/customers/{$customer->id}/account");
        $accountRes->assertStatus(200)
            ->assertJsonPath('customer.name', 'Riya Kapoor')
            ->assertJsonPath('customer.mobile', '9876543219')
            ->assertJsonPath('customer.admin.clinic.name', 'Iniya Delhi')
            ->assertJsonPath('summary.grand_total_billed', 7400)
            ->assertJsonPath('summary.grand_total_paid', 5500)
            ->assertJsonPath('summary.grand_total_discount', 200)
            ->assertJsonPath('summary.grand_total_pending', 1700)
            ->assertJsonPath('summary.total_packages_count', 1)
            ->assertJsonPath('summary.total_sessions_count', 1)
            ->assertJsonPath('summary.completed_sessions_count', 1)
            ->assertJsonPath('summary.total_retail_sales_count', 1)
            ->assertJsonPath('summary.total_payments_count', 2)
            ->assertJsonPath('payments.0.receipt_number', 'RCPT-PRD-001')
            ->assertJsonPath('payments.1.receipt_number', 'RCPT-PKG-001')
            ->assertJsonPath('packages.0.appointment_number', 'APT-ACC-0001')
            ->assertJsonPath('packages.0.package_services.0.service.name', 'Laser Toning')
            ->assertJsonPath('product_sales.0.sale_number', 'PRD-ACC-0001');

        // 2. SuperAdmin can also access client account details
        Sanctum::actingAs($superAdmin, ['*']);
        $this->getJson("/api/superadmin/customers/{$customer->id}/account")
            ->assertStatus(200)
            ->assertJsonPath('customer.name', 'Riya Kapoor')
            ->assertJsonPath('summary.total_payments_count', 2);

        // 3. Staff cannot access client account details
        Sanctum::actingAs($staff, ['role:staff']);
        $this->getJson("/api/admin/customers/{$customer->id}/account")
            ->assertStatus(403);
    }
}
