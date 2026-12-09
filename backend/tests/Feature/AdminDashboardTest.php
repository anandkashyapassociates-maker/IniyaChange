<?php

namespace Tests\Feature;

use App\Models\Admin;
use App\Models\AppointmentPayment;
use App\Models\AppointmentSession;
use App\Models\Customer;
use App\Models\InventoryBrand;
use App\Models\InventoryCategory;
use App\Models\InventoryProduct;
use App\Models\MasterAppointment;
use App\Models\Payout;
use App\Models\ProductSale;
use App\Models\ProductSalePayment;
use App\Models\SalesMember;
use App\Models\Service;
use App\Models\ServiceCategory;
use App\Models\Staff;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class AdminDashboardTest extends TestCase
{
    use RefreshDatabase;

    protected Admin $admin;

    protected Customer $customer;

    protected Staff $staff;

    protected Service $service;

    protected MasterAppointment $masterAppointment;

    protected AppointmentSession $session;

    protected function setUp(): void
    {
        parent::setUp();

        $this->admin = Admin::create([
            'name' => 'Executive Director',
            'email' => 'admin_dash_'.uniqid().'@example.com',
            'password' => Hash::make('AdminPass@2026!'),
            'role' => 'admin',
            'is_active' => true,
            'status' => 'active',
        ]);

        $this->customer = Customer::create([
            'name' => 'Meera Kapoor',
            'mobile' => '9822334455',
            'email' => 'meera@example.com',
            'gender' => 'female',
            'age' => 31,
            'address' => '45 Marine Drive, Mumbai',
            'is_active' => true,
        ]);

        $this->staff = Staff::create([
            'staff_code' => 'STF-DOC-01',
            'name' => 'Dr. Ananya Roy',
            'email' => 'ananya_'.uniqid().'@example.com',
            'mobile' => '9988112233',
            'department' => 'Dermatology',
            'designation' => 'Lead Dermatologist',
            'status' => 'active',
            'is_active' => true,
        ]);

        $category = ServiceCategory::create([
            'name' => 'Laser Treatments',
            'slug' => 'laser-treatments-'.uniqid(),
            'status' => 'active',
        ]);

        $this->service = Service::create([
            'service_category_id' => $category->id,
            'name' => 'Laser Skin Rejuvenation',
            'price' => 5000.00,
            'status' => 'active',
        ]);

        $sales = SalesMember::create([
            'sales_code' => 'SLS-DASH-01',
            'name' => 'Vikas Malhotra',
            'email' => 'vikas_'.uniqid().'@example.com',
            'mobile' => '9888112233',
            'status' => 'active',
            'is_active' => true,
        ]);

        $this->masterAppointment = MasterAppointment::create([
            'appointment_number' => 'MAPT-20261104-9001',
            'customer_id' => $this->customer->id,
            'sales_team_id' => $sales->id,
            'appointment_date' => now()->toDateString(),
            'appointment_fees' => 5000.00,
            'notes' => 'Priority OPD Laser session.',
            'admin_id' => $this->admin->id,
        ]);

        $this->session = AppointmentSession::create([
            'master_appointment_id' => $this->masterAppointment->id,
            'session_number' => 1,
            'service_id' => $this->service->id,
            'treatment_details' => 'Full face laser toning.',
            'session_date' => now()->toDateString(),
            'session_time' => '11:30 AM',
            'staff_id' => $this->staff->id,
            'staff_commission' => 1200.00,
            'status' => AppointmentSession::STATUS_COMPLETED,
            'payment_amount' => 5000.00,
            'payment_date' => now()->toDateString(),
            'payment_mode' => 'upi',
            'payment_notes' => 'Received via Google Pay QR.',
        ]);

        $invCat = InventoryCategory::create([
            'name' => 'Serums & Topicals',
            'slug' => 'serums-topicals-'.uniqid(),
            'status' => 'active',
        ]);

        $invBrand = InventoryBrand::create([
            'name' => 'Dermacare Elite',
            'slug' => 'dermacare-elite-'.uniqid(),
            'status' => 'active',
        ]);

        InventoryProduct::create([
            'category_id' => $invCat->id,
            'brand_id' => $invBrand->id,
            'product_name' => 'Hydrating Hyaluronic Serum',
            'business_unit' => 'Bottle',
            'product_unit' => 1,
            'product_type' => 'Consumable',
            'quantity' => 2,
            'low_stock_threshold' => 5,
            'status' => 'active',
            'created_by_admin_id' => $this->admin->id,
        ]);
    }

    /**
     * Unauthenticated guest cannot access dashboard.
     */
    public function test_guest_cannot_access_dashboard_api(): void
    {
        $response = $this->getJson('/api/admin/dashboard');
        $response->assertStatus(401);
    }

    /**
     * Authenticated Admin can fetch full operational dashboard analytics.
     */
    public function test_admin_can_fetch_full_dashboard(): void
    {
        Sanctum::actingAs($this->admin, ['role:admin']);

        $response = $this->getJson('/api/admin/dashboard');

        $response->assertStatus(200)
            ->assertJsonStructure([
                'stats' => [
                    'total_customers',
                    'new_customers_this_month',
                    'total_appointments',
                    'today_appointments',
                    'total_sessions',
                    'today_sessions',
                    'session_completion_rate',
                    'today_revenue',
                    'total_revenue',
                    'today_patient_paid',
                    'total_patient_paid',
                    'today_staff_commission',
                    'total_staff_commission',
                    'active_packages',
                    'active_staff_count',
                    'low_stock_count',
                ],
                'account' => [
                    'name',
                    'email',
                    'role',
                    'status',
                ],
                'payment_modes' => [
                    'cash',
                    'upi',
                    'card',
                    'bank',
                ],
                'revenue_chart' => [
                    'Last 6 Months',
                    'Last 30 Days',
                    'This Year',
                ],
                'doctors_on_duty',
                'top_services',
                'low_stock_products',
                'recent_patients',
                'schedule_sessions',
            ]);

        // Assert accurate values
        $this->assertEquals(1, $response->json('stats.total_customers'));
        $this->assertEquals(5000.00, (float) $response->json('stats.total_revenue'));
        $this->assertEquals(5000.00, (float) $response->json('stats.total_patient_paid'));
        $this->assertEquals(5000.00, (float) $response->json('payment_modes.upi'));
        $this->assertNotEmpty($response->json('schedule_sessions'));
        $this->assertNotEmpty($response->json('low_stock_products'));
    }

    /**
     * Authenticated Staff can access dashboard summary tailored to their profile.
     */
    public function test_staff_can_access_dashboard(): void
    {
        Sanctum::actingAs($this->staff, ['role:staff']);

        $response = $this->getJson('/api/admin/dashboard');
        $response->assertStatus(200);
        $this->assertEquals('Staff Practitioner', $response->json('account.role'));
        $this->assertTrue($response->json('account.is_staff'));
        // Staff cannot view patient registrations
        $this->assertEmpty($response->json('recent_patients'));
        // Staff cannot view other doctors on duty list
        $this->assertEmpty($response->json('doctors_on_duty'));
    }

    /**
     * Staff dashboard is strictly isolated to the logged-in staff's personal data.
     */
    public function test_staff_dashboard_strictly_isolated_to_own_data_and_never_leaks_other_staff(): void
    {
        // Create another staff member with their own session
        $otherStaff = Staff::create([
            'staff_code' => 'STF-DOC-99',
            'name' => 'Dr. Rohit Verma',
            'email' => 'rohit_'.uniqid().'@example.com',
            'mobile' => '9988998899',
            'department' => 'Cosmetology',
            'designation' => 'Cosmetologist',
            'status' => 'active',
            'is_active' => true,
        ]);

        $otherSession = AppointmentSession::create([
            'master_appointment_id' => $this->masterAppointment->id,
            'session_number' => 2,
            'service_id' => $this->service->id,
            'treatment_details' => 'Chemical Peel.',
            'session_date' => now()->toDateString(),
            'session_time' => '02:00 PM',
            'staff_id' => $otherStaff->id,
            'staff_commission' => 2500.00,
            'status' => AppointmentSession::STATUS_COMPLETED,
            'payment_amount' => 7000.00,
            'payment_date' => now()->toDateString(),
            'payment_mode' => 'cash',
        ]);

        // Login as first staff ($this->staff)
        Sanctum::actingAs($this->staff, ['role:staff']);

        $response = $this->getJson('/api/admin/dashboard');
        $response->assertStatus(200);

        // 1. Must only count their own sessions (1 session), NOT otherStaff's session
        $this->assertEquals(1, $response->json('stats.total_sessions'));
        $this->assertEquals(1, $response->json('stats.today_sessions'));

        // 2. Must only show their own commission (1200), NOT otherStaff's 2500
        $this->assertEquals(1200.00, (float) $response->json('stats.total_staff_commission'));
        $this->assertEquals(1200.00, (float) $response->json('stats.today_staff_commission'));

        // 3. Payment collections must only include their own session payments (5000 UPI, 0 Cash)
        $this->assertEquals(5000.00, (float) $response->json('stats.total_patient_paid'));
        $this->assertEquals(5000.00, (float) $response->json('payment_modes.upi'));
        $this->assertEquals(0.00, (float) $response->json('payment_modes.cash'));

        // 4. Schedule feed must strictly only contain this staff's sessions
        $schedule = collect($response->json('schedule_sessions'));
        $this->assertCount(1, $schedule);
        $this->assertEquals($this->session->id, $schedule->first()['id']);

        // 5. Doctors on duty and recent patients must be empty collections
        $this->assertEmpty($response->json('doctors_on_duty'));
        $this->assertEmpty($response->json('recent_patients'));
    }

    /**
     * Admin dashboard accurately reconciles AppointmentPayment, Retail ProductSale,
     * staff partner commissions, payouts, active catalog count, and overdue completion rate.
     */
    public function test_admin_dashboard_reconciles_payments_retail_sales_commissions_and_rates(): void
    {
        // Inactive service must NOT count toward active_packages
        Service::create([
            'service_category_id' => $this->service->service_category_id,
            'name' => 'Inactive Treatment',
            'price' => 1000.00,
            'status' => 'inactive',
        ]);

        // Add a past pending session so completion rate reflects overdue unclosed sessions (1 / 2 = 50%)
        AppointmentSession::create([
            'master_appointment_id' => $this->masterAppointment->id,
            'session_number' => 2,
            'service_id' => $this->service->id,
            'treatment_details' => 'Follow-up pending',
            'session_date' => now()->subDays(2)->toDateString(),
            'session_time' => '10:00 AM',
            'staff_id' => $this->staff->id,
            'consultation_fee' => 1000.00,
            'status' => AppointmentSession::STATUS_PENDING,
        ]);

        // Authoritative AppointmentPayment for masterAppointment (replaces legacy session fallback without double counting)
        AppointmentPayment::create([
            'receipt_number' => 'RCP-P00901',
            'master_appointment_id' => $this->masterAppointment->id,
            'admin_id' => $this->admin->id,
            'amount' => 4500.00,
            'service_amount' => 4500.00,
            'product_amount' => 0,
            'service_discount' => 500.00,
            'product_discount' => 0,
            'payment_date' => now()->toDateString(),
            'payment_mode' => 'upi',
            'total_appointment_fees' => 5000.00,
            'previous_paid_amount' => 0,
            'current_paid_amount' => 4500.00,
            'balance_remaining' => 0,
            'sales_partner_commissions' => [
                [
                    'partner_type' => 'staff',
                    'partner_id' => $this->staff->id,
                    'commission_amount' => 300.00,
                ],
            ],
        ]);

        // Retail Product Sale + Bank Transfer Payment + Staff Partner Commission
        $sale = ProductSale::create([
            'sale_number' => 'SL-20261209-9001',
            'receipt_number' => 'RCP-PRD-20261209-9001',
            'customer_id' => $this->customer->id,
            'admin_id' => $this->admin->id,
            'sale_date' => now()->toDateString(),
            'subtotal' => 2000.00,
            'discount_amount' => 0,
            'tax_amount' => 0,
            'total_amount' => 2000.00,
            'paid_amount' => 2000.00,
            'payment_mode' => 'bank_transfer',
            'payment_status' => 'paid',
            'receipt_status' => 'ready',
            'sales_partner_commissions' => [
                [
                    'partner_type' => 'staff',
                    'partner_id' => $this->staff->id,
                    'commission_amount' => 200.00,
                ],
            ],
        ]);

        ProductSalePayment::create([
            'receipt_number' => 'RCP-PRD-PAY-20261209-9001',
            'product_sale_id' => $sale->id,
            'admin_id' => $this->admin->id,
            'amount' => 2000.00,
            'discount_amount' => 0,
            'payment_date' => now()->toDateString(),
            'payment_mode' => 'bank_transfer',
            'total_bill_amount' => 2000.00,
            'previous_paid_amount' => 0,
            'current_paid_amount' => 2000.00,
            'balance_remaining' => 0,
        ]);

        // Staff payout partial clearance (₹400 paid, ₹100 pending)
        Payout::create([
            'payout_number' => 'PAY-STF-9001',
            'payout_type' => Payout::TYPE_STAFF,
            'staff_id' => $this->staff->id,
            'total_amount' => 500.00,
            'paid_amount' => 400.00,
            'balance_amount' => 100.00,
            'amount' => 400.00,
            'payout_date' => now()->toDateString(),
            'status' => Payout::STATUS_PARTIAL,
        ]);

        Sanctum::actingAs($this->admin, ['role:admin']);
        $response = $this->getJson('/api/admin/dashboard');
        $response->assertStatus(200);

        // Booked Value = 6000 (appointment: 5000 session 1 + 1000 session 2 via recalculateFees) + 2000 (retail sale) = 8000
        $this->assertEquals(8000.00, (float) $response->json('stats.total_revenue'));
        // Collections Received = 4500 (AppointmentPayment, NO double count with session) + 2000 (ProductSalePayment) = 6500
        $this->assertEquals(6500.00, (float) $response->json('stats.total_patient_paid'));
        $this->assertEquals(4500.00, (float) $response->json('payment_modes.upi'));
        $this->assertEquals(2000.00, (float) $response->json('payment_modes.bank'));
        // Staff Commission = 1200 (session) + 300 (AppointmentPayment partner) + 200 (ProductSale partner) = 1700
        $this->assertEquals(1700.00, (float) $response->json('stats.total_staff_commission'));
        $this->assertEquals(400.00, (float) $response->json('stats.cleared_staff_commission'));
        $this->assertEquals(1300.00, (float) $response->json('stats.pending_staff_commission'));
        // Only active service counted
        $this->assertEquals(1, $response->json('stats.active_packages'));
        // Overdue pending session lowers completion rate to 50% (1 completed / 2 non-cancelled)
        $this->assertEquals(50, $response->json('stats.session_completion_rate'));

        // Verify Staff login dashboard reflects true pending commission, partner commissions, and today schedule flag
        Sanctum::actingAs($this->staff, ['role:staff']);
        $staffRes = $this->getJson('/api/admin/dashboard');
        $staffRes->assertStatus(200);
        $this->assertEquals(1700.00, (float) $staffRes->json('stats.total_staff_commission'));
        $this->assertEquals(1700.00, (float) $staffRes->json('stats.today_staff_commission'));
        $this->assertEquals(400.00, (float) $staffRes->json('stats.cleared_staff_commission'));
        $this->assertEquals(1300.00, (float) $staffRes->json('stats.pending_staff_commission'));
        $this->assertEquals(1, $staffRes->json('stats.today_sessions'));
        $this->assertEquals(0, $staffRes->json('stats.today_active_sessions'));
        $this->assertEquals(1, $staffRes->json('stats.today_completed_sessions'));
        $this->assertEquals(50, $staffRes->json('stats.session_completion_rate'));
        $todayRows = collect($staffRes->json('schedule_sessions'))->where('is_today', true);
        $this->assertCount(1, $todayRows);
        $this->assertEquals(1500.00, (float) $todayRows->first()['staff_commission']);
    }
}
