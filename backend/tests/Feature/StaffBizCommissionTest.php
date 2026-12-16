<?php

namespace Tests\Feature;

use App\Models\Admin;
use App\Models\AppointmentPayment;
use App\Models\AppointmentSession;
use App\Models\Clinic;
use App\Models\Customer;
use App\Models\MasterAppointment;
use App\Models\MasterAppointmentService;
use App\Models\Payout;
use App\Models\ProductSale;
use App\Models\Service;
use App\Models\ServiceCategory;
use App\Models\Staff;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class StaffBizCommissionTest extends TestCase
{
    use RefreshDatabase;

    public function test_admin_can_view_staff_biz_commission_and_due_balance_scoped_to_clinic(): void
    {
        $clinicA = Clinic::create([
            'clinic_code' => 'CLN-BC1',
            'name' => 'Clinic Alpha',
            'location' => 'Delhi',
            'address' => '12 Main Rd',
            'phone' => '9876543001',
            'status' => Clinic::STATUS_ACTIVE,
        ]);

        $clinicB = Clinic::create([
            'clinic_code' => 'CLN-BC2',
            'name' => 'Clinic Beta',
            'location' => 'Noida',
            'address' => '34 Sector 18',
            'phone' => '9876543002',
            'status' => Clinic::STATUS_ACTIVE,
        ]);

        $adminA = Admin::create([
            'clinic_id' => $clinicA->id,
            'name' => 'Admin Alpha',
            'email' => 'admin_bc_'.uniqid().'@example.com',
            'password' => Hash::make('Password@2026!'),
            'is_active' => true,
            'status' => 'active',
        ]);

        $customer = Customer::create([
            'admin_id' => $adminA->id,
            'name' => 'Priya Singh',
            'mobile' => '9876501111',
            'email' => 'priya@example.com',
            'gender' => 'female',
            'is_active' => true,
        ]);

        $staffA = Staff::create([
            'clinic_id' => $clinicA->id,
            'staff_code' => 'STF-BC01',
            'name' => 'Dr.Kavya',
            'email' => 'kavya_'.uniqid().'@example.com',
            'mobile' => '9876502222',
            'department' => 'Dermatology',
            'designation' => 'Senior Doctor',
            'status' => Staff::STATUS_ACTIVE,
            'is_active' => true,
        ]);

        $staffB = Staff::create([
            'clinic_id' => $clinicB->id,
            'staff_code' => 'STF-BC02',
            'name' => 'Dr. Other Branch',
            'email' => 'other_bc_'.uniqid().'@example.com',
            'mobile' => '9876503333',
            'department' => 'Dental',
            'status' => Staff::STATUS_ACTIVE,
            'is_active' => true,
        ]);

        $cat = ServiceCategory::create([
            'name' => 'Skin Care',
            'type' => 'category',
            'status' => 'active',
        ]);
        $sub = ServiceCategory::create([
            'parent_id' => $cat->id,
            'name' => 'Laser',
            'type' => 'sub_category',
            'status' => 'active',
        ]);

        $service = Service::create([
            'service_category_id' => $sub->id,
            'name' => '5-Slot Glow Package',
            'slots' => 5,
            'per_slot_price' => 2000.00,
            'price' => 10000.00,
            'status' => 'active',
        ]);

        $todayStr = Carbon::today()->toDateString();
        $yesterdayStr = Carbon::yesterday()->toDateString();

        $master = MasterAppointment::create([
            'appointment_number' => 'MAPT-BC-0001',
            'clinic_id' => $clinicA->id,
            'admin_id' => $adminA->id,
            'customer_id' => $customer->id,
            'appointment_date' => $yesterdayStr,
            'appointment_fees' => 10000.00,
        ]);

        $pkgSvc = MasterAppointmentService::create([
            'master_appointment_id' => $master->id,
            'service_id' => $service->id,
            'staff_id' => $staffA->id,
            'slots' => 5,
            'service_fee' => 10000.00,
            'per_slot_fee' => 2000.00,
        ]);

        // 2 completed slots = 4000 biz volume (today = 2000), session commission = 500
        AppointmentSession::create([
            'master_appointment_id' => $master->id,
            'master_appointment_service_id' => $pkgSvc->id,
            'session_number' => 1,
            'slot_number' => 1,
            'service_id' => $service->id,
            'treatment_details' => 'Slot 1',
            'consultation_fee' => 2000.00,
            'session_date' => $yesterdayStr,
            'session_time' => '10:00',
            'staff_id' => $staffA->id,
            'executed_by_staff_id' => $staffA->id,
            'staff_commission' => 250.00,
            'status' => AppointmentSession::STATUS_COMPLETED,
        ]);

        AppointmentSession::create([
            'master_appointment_id' => $master->id,
            'master_appointment_service_id' => $pkgSvc->id,
            'session_number' => 2,
            'slot_number' => 2,
            'service_id' => $service->id,
            'treatment_details' => 'Slot 2',
            'consultation_fee' => null,
            'session_date' => $todayStr,
            'session_time' => '11:00',
            'staff_id' => $staffA->id,
            'executed_by_staff_id' => $staffA->id,
            'staff_commission' => 250.00,
            'status' => AppointmentSession::STATUS_COMPLETED,
        ]);

        // 1 pending slot (excluded from biz volume & session commission)
        AppointmentSession::create([
            'master_appointment_id' => $master->id,
            'master_appointment_service_id' => $pkgSvc->id,
            'session_number' => 3,
            'slot_number' => 3,
            'service_id' => $service->id,
            'treatment_details' => 'Slot 3',
            'consultation_fee' => 2000.00,
            'session_date' => $todayStr,
            'session_time' => '12:00',
            'staff_id' => $staffA->id,
            'staff_commission' => 250.00,
            'status' => AppointmentSession::STATUS_PENDING,
        ]);

        // Installment package payments: ₹3,000 yesterday (10% = ₹300) + ₹7,000 today (10% = ₹700)
        // Total Biz Volume = ₹1,000 across 2 per-payment rows; Today Biz Volume = ₹700
        $pmt1 = AppointmentPayment::create([
            'receipt_number' => 'RCP-BC-0001',
            'master_appointment_id' => $master->id,
            'admin_id' => $adminA->id,
            'amount' => 3000.00,
            'service_amount' => 3000.00,
            'payment_date' => $yesterdayStr,
            'payment_mode' => 'cash',
            'total_appointment_fees' => 10000.00,
            'previous_paid_amount' => 0.00,
            'current_paid_amount' => 3000.00,
            'balance_remaining' => 7000.00,
            'sales_partner_commissions' => [
                [
                    'partner_type' => 'staff',
                    'partner_id' => $staffA->id,
                    'service_percentage' => 10,
                    'service_commission_amount' => 300.00,
                    'commission_amount' => 300.00,
                ],
            ],
        ]);

        $pmt2 = AppointmentPayment::create([
            'receipt_number' => 'RCP-BC-0002',
            'master_appointment_id' => $master->id,
            'admin_id' => $adminA->id,
            'amount' => 7000.00,
            'service_amount' => 7000.00,
            'payment_date' => $todayStr,
            'payment_mode' => 'upi',
            'total_appointment_fees' => 10000.00,
            'previous_paid_amount' => 3000.00,
            'current_paid_amount' => 10000.00,
            'balance_remaining' => 0.00,
            'sales_partner_commissions' => [
                [
                    'partner_type' => 'staff',
                    'partner_id' => $staffA->id,
                    'service_percentage' => 10,
                    'service_commission_amount' => 700.00,
                    'commission_amount' => 700.00,
                ],
            ],
        ]);

        // Paid retail product sale attributed to staffA = 3500
        ProductSale::create([
            'sale_number' => 'SL-BC-0001',
            'receipt_number' => 'RCP-PRD-BC01',
            'clinic_id' => $clinicA->id,
            'customer_id' => $customer->id,
            'admin_id' => $adminA->id,
            'sale_date' => $todayStr,
            'subtotal' => 3500.00,
            'discount_amount' => 0.00,
            'tax_amount' => 0.00,
            'total_amount' => 3500.00,
            'paid_amount' => 3500.00,
            'payment_mode' => 'upi',
            'payment_status' => 'paid',
            'receipt_status' => 'ready',
            'sales_partner_commissions' => [
                [
                    'partner_type' => 'staff',
                    'partner_id' => $staffA->id,
                    'product_percentage' => 10,
                    'product_commission_amount' => 350.00,
                    'commission_amount' => 350.00,
                ],
            ],
        ]);

        // Paid payout = 200 (earned package payment commission = 1000, paid = 200, due = 800)
        Payout::create([
            'payout_number' => 'PAY-BC-0001',
            'payout_type' => Payout::TYPE_STAFF,
            'staff_id' => $staffA->id,
            'total_amount' => 1000.00,
            'paid_amount' => 200.00,
            'balance_amount' => 800.00,
            'amount' => 200.00,
            'payout_date' => $todayStr,
            'account_type' => Payout::ACCOUNT_BANK,
            'status' => Payout::STATUS_PARTIAL,
        ]);

        // Verify staff cannot access admin-only endpoint
        Sanctum::actingAs($staffA, ['role:staff']);
        $this->getJson('/api/admin/clinic-management/staff-biz-commission')->assertStatus(403);

        // Verify admin sees only their clinic's staff & package-payment-wise biz volume / commission
        Sanctum::actingAs($adminA, ['role:admin']);
        $res = $this->getJson('/api/admin/clinic-management/staff-biz-commission');

        $res->assertStatus(200)
            ->assertJsonPath('summary.total_staff', 1)
            ->assertJsonPath('summary.total_paid_packages', 1)
            ->assertJsonPath('summary.total_biz_volume', 1000)
            ->assertJsonPath('summary.today_biz_volume', 700)
            ->assertJsonPath('summary.total_retail_volume', 3500)
            ->assertJsonPath('summary.today_retail_volume', 3500)
            ->assertJsonPath('summary.total_retail_sales', 1)
            ->assertJsonPath('summary.total_commission', 1000)
            ->assertJsonPath('summary.paid_commission', 200)
            ->assertJsonPath('summary.due_commission', 800)
            ->assertJsonPath('staff.data.0.id', $staffA->id)
            ->assertJsonPath('staff.data.0.paid_packages_count', 1)
            ->assertJsonPath('staff.data.0.pending_slots_count', 1)
            ->assertJsonPath('staff.data.0.total_biz_volume', 1000)
            ->assertJsonPath('staff.data.0.today_biz_volume', 700)
            ->assertJsonPath('staff.data.0.retail_product_volume', 3500)
            ->assertJsonPath('staff.data.0.retail_sales_count', 1)
            ->assertJsonPath('staff.data.0.due_commission', 800);

        // Verify detail endpoint returns 2 package payment rows + 1 retail row = 3 rows
        $detailRes = $this->getJson("/api/admin/clinic-management/staff-biz-commission/{$staffA->id}");
        $detailRes->assertStatus(200)
            ->assertJsonPath('staff.total_biz_volume', 1000)
            ->assertJsonPath('staff.due_commission', 800)
            ->assertJsonCount(3, 'records.data');

        $this->getJson("/api/admin/clinic-management/staff-biz-commission/{$staffB->id}")
            ->assertStatus(403);

        // Verify Admin invoice endpoint preserves full package fee (₹10,000) & supports ?payment_id=
        $this->getJson("/api/admin/master-appointments/{$master->id}/receipt?payment_id={$pmt1->id}")
            ->assertStatus(200)
            ->assertJsonPath('data.appointment.appointment_fees', '10000.00')
            ->assertJsonPath('data.payment.receipt_number', 'RCP-BC-0001')
            ->assertJsonPath('data.payment.amount', '3000.00');

        // Verify Staff personal endpoint returns logged-in staff's payment-wise package + retail records and forbids Admin
        $this->getJson('/api/admin/my-biz-commission')->assertStatus(403);

        Sanctum::actingAs($staffA, ['role:staff']);
        $myRes = $this->getJson('/api/admin/my-biz-commission');
        $myRes->assertStatus(200)
            ->assertJsonPath('staff.id', $staffA->id)
            ->assertJsonPath('staff.total_biz_volume', 1000)
            ->assertJsonPath('staff.today_biz_volume', 700)
            ->assertJsonPath('staff.paid_packages_count', 1)
            ->assertJsonPath('staff.retail_product_volume', 3500)
            ->assertJsonPath('staff.retail_sales_count', 1)
            ->assertJsonCount(3, 'records.data');

        // Verify Staff invoice endpoint works for specific payment & attributed package and forbids unassigned staff
        $this->getJson("/api/admin/my-appointments/{$master->id}/receipt?payment_id={$pmt2->id}")
            ->assertStatus(200)
            ->assertJsonPath('data.appointment.appointment_fees', '10000.00')
            ->assertJsonPath('data.payment.receipt_number', 'RCP-BC-0002')
            ->assertJsonPath('data.payment.amount', '7000.00');

        Sanctum::actingAs($staffB, ['role:staff']);
        $this->getJson("/api/admin/my-appointments/{$master->id}/receipt")
            ->assertStatus(403);

        // Verify SuperAdmin sees all clinics by default and can filter by clinic_id
        $superAdmin = \App\Models\SuperAdmin::create([
            'name' => 'Root SuperAdmin',
            'email' => 'sa_bc_'.uniqid().'@example.com',
            'password' => Hash::make('Password@2026!'),
            'is_active' => true,
        ]);

        Sanctum::actingAs($superAdmin, ['*']);
        $saAllRes = $this->getJson('/api/superadmin/staff/biz-commission');
        $saAllRes->assertStatus(200)
            ->assertJsonPath('summary.total_staff', 2)
            ->assertJsonPath('summary.total_biz_volume', 1000)
            ->assertJsonPath('summary.today_biz_volume', 700)
            ->assertJsonPath('summary.total_retail_volume', 3500)
            ->assertJsonCount(2, 'clinics');

        $saClinicBRes = $this->getJson("/api/superadmin/staff/biz-commission?clinic_id={$clinicB->id}");
        $saClinicBRes->assertStatus(200)
            ->assertJsonPath('summary.total_staff', 1)
            ->assertJsonPath('staff.data.0.id', $staffB->id);

        // Verify SuperAdmin staff detail breakdown returns payment-wise rows + retail product entries
        $saDetailAll = $this->getJson("/api/superadmin/staff/biz-commission/{$staffA->id}");
        $saDetailAll->assertStatus(200)
            ->assertJsonPath('staff.id', $staffA->id)
            ->assertJsonPath('staff.total_biz_volume', 1000)
            ->assertJsonPath('staff.retail_product_volume', 3500)
            ->assertJsonCount(3, 'records.data');

        $saDetailTodayPackage = $this->getJson("/api/superadmin/staff/biz-commission/{$staffA->id}?preset=today&type=package");
        $saDetailTodayPackage->assertStatus(200)
            ->assertJsonPath('staff.total_biz_volume', 700)
            ->assertJsonCount(1, 'records.data')
            ->assertJsonPath('records.data.0.record_type', 'package')
            ->assertJsonPath('records.data.0.reference_number', 'MAPT-BC-0001')
            ->assertJsonPath('records.data.0.receipt_number', 'RCP-BC-0002')
            ->assertJsonPath('records.data.0.biz_volume', 700);

        $saDetailRetail = $this->getJson("/api/superadmin/staff/biz-commission/{$staffA->id}?preset=today&type=retail");
        $saDetailRetail->assertStatus(200)
            ->assertJsonPath('staff.retail_product_volume', 3500)
            ->assertJsonCount(1, 'records.data')
            ->assertJsonPath('records.data.0.record_type', 'retail')
            ->assertJsonPath('records.data.0.biz_volume', 3500);

        // Verify SuperAdmin package invoice endpoint returns full package fee & specific payment
        $this->getJson("/api/superadmin/reports/packages/{$master->id}/receipt?payment_id={$pmt1->id}")
            ->assertStatus(200)
            ->assertJsonPath('data.appointment.appointment_fees', '10000.00')
            ->assertJsonPath('data.payment.receipt_number', 'RCP-BC-0001');
    }
}
