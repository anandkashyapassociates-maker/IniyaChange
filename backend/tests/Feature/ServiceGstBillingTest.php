<?php

namespace Tests\Feature;

use App\Models\Admin;
use App\Models\AppointmentSession;
use App\Models\Clinic;
use App\Models\Customer;
use App\Models\MasterAppointment;
use App\Models\ServiceCategory;
use App\Models\Staff;
use App\Models\SuperAdmin;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ServiceGstBillingTest extends TestCase
{
    use RefreshDatabase;

    public function test_superadmin_gst_configuration_service_standard_price_and_billing_gst(): void
    {
        $superAdmin = SuperAdmin::create([
            'name' => 'Root SuperAdmin',
            'email' => 'sa_gst_'.uniqid().'@example.com',
            'password' => Hash::make('Password@2026!'),
            'is_active' => true,
        ]);

        $clinic = Clinic::create([
            'clinic_code' => 'CLN-GST-1',
            'name' => 'GST Test Clinic',
            'location' => 'Delhi',
            'address' => '1 Main St',
            'phone' => '9876540000',
            'status' => Clinic::STATUS_ACTIVE,
        ]);

        $admin = Admin::create([
            'clinic_id' => $clinic->id,
            'name' => 'Clinic Admin',
            'email' => 'admin_gst_'.uniqid().'@example.com',
            'password' => Hash::make('Password@2026!'),
            'is_active' => true,
            'status' => 'active',
        ]);

        $staff = Staff::create([
            'clinic_id' => $clinic->id,
            'staff_code' => 'STF-GST-01',
            'name' => 'Dr. Meera',
            'email' => 'meera_gst_'.uniqid().'@example.com',
            'mobile' => '9876500001',
            'department' => 'Skin Care',
            'status' => Staff::STATUS_ACTIVE,
            'is_active' => true,
        ]);

        $customer = Customer::create([
            'admin_id' => $admin->id,
            'name' => 'Aarav Sharma',
            'mobile' => '9811122233',
            'gender' => 'male',
            'is_active' => true,
        ]);

        $cat = ServiceCategory::create([
            'name' => 'Skin Treatments',
            'type' => 'category',
            'status' => 'active',
        ]);
        $sub = ServiceCategory::create([
            'parent_id' => $cat->id,
            'name' => 'Glow Facials',
            'type' => 'sub_category',
            'status' => 'active',
        ]);

        // 1. Default GST is 18% and Admin cannot update SuperAdmin GST setting
        Sanctum::actingAs($admin, ['role:admin']);
        $this->getJson('/api/admin/settings/gst')
            ->assertStatus(200)
            ->assertJsonPath('data.service_gst_percentage', 18);

        $this->putJson('/api/superadmin/settings/gst', ['service_gst_percentage' => 12])
            ->assertStatus(403);

        // 2. SuperAdmin views & updates GST %, and creates Service with Name, Slots, Direct Standard Price (no per_slot_price)
        Sanctum::actingAs($superAdmin, ['*']);
        $this->getJson('/api/superadmin/settings/gst')
            ->assertStatus(200)
            ->assertJsonPath('data.service_gst_percentage', 18);

        $this->putJson('/api/superadmin/settings/gst', ['service_gst_percentage' => 12])
            ->assertStatus(200)
            ->assertJsonPath('data.service_gst_percentage', 12);

        $this->putJson('/api/superadmin/settings/gst', ['service_gst_percentage' => 18])
            ->assertStatus(200)
            ->assertJsonPath('data.service_gst_percentage', 18);

        $svcRes = $this->postJson('/api/superadmin/services-management/services', [
            'service_category_id' => $sub->id,
            'name' => 'Hydra Glow 5-Slot Package',
            'slots' => 5,
            'price' => 10000,
        ]);

        $svcRes->assertStatus(201)
            ->assertJsonPath('service_gst_percentage', 18)
            ->assertJsonPath('data.slots', 5)
            ->assertJsonPath('data.price', '10000.00')
            ->assertJsonPath('data.per_slot_price', null)
            ->assertJsonPath('data.status', 'active');

        $serviceId = $svcRes->json('data.id');

        // Extra single-slot service (2000 Before GST)
        $extraSvcRes = $this->postJson('/api/superadmin/services-management/services', [
            'service_category_id' => $sub->id,
            'name' => 'Vitamin C Booster',
            'slots' => 1,
            'price' => 2000,
            'status' => 'active',
        ])->assertStatus(201);
        $extraServiceId = $extraSvcRes->json('data.id');

        // 3. Admin books Package -> options return 18% GST and booking adds 18% GST on Before-GST price
        Sanctum::actingAs($admin, ['role:admin']);
        $this->getJson('/api/admin/master-appointments/options')
            ->assertStatus(200)
            ->assertJsonPath('data.service_gst_percentage', 18);

        $bookRes = $this->postJson('/api/admin/master-appointments', [
            'customer_id' => $customer->id,
            'appointment_fees' => 11800.00,
            'apply_gst' => true,
            'gst_percentage' => 18,
            'package_services' => [
                [
                    'service_id' => $serviceId,
                    'slots' => 5,
                    'service_fee' => 10000.00,
                    'staff_id' => $staff->id,
                ],
            ],
        ]);

        $bookRes->assertStatus(201);
        $masterId = $bookRes->json('data.id');
        $master = MasterAppointment::findOrFail($masterId);
        $this->assertEquals(10000.00, (float) $master->subtotal_amount);
        $this->assertEquals(18.00, (float) $master->gst_percentage);
        $this->assertEquals(1800.00, (float) $master->gst_amount);
        $this->assertEquals(11800.00, (float) $master->appointment_fees);

        // 4. Adding an extra service (2000 Before GST) recalculates Subtotal (12000), GST (2160), and Total (14160)
        $this->postJson("/api/admin/master-appointments/{$masterId}/package-services", [
            'service_id' => $extraServiceId,
            'slots' => 1,
            'service_fee' => 2000.00,
            'staff_id' => $staff->id,
        ])
            ->assertStatus(201)
            ->assertJsonPath('new_appointment_fees', 14160);

        $master->refresh();
        $this->assertEquals(12000.00, (float) $master->subtotal_amount);
        $this->assertEquals(2160.00, (float) $master->gst_amount);

        // 5. Show & Collect full payment (14160 incl. GST) preserves GST billing and clears balance
        $this->getJson("/api/admin/master-appointments/{$masterId}")
            ->assertStatus(200)
            ->assertJsonPath('data.appointment_fees', '14160.00')
            ->assertJsonPath('data.gst_amount', '2160.00');

        $payRes = $this->postJson("/api/admin/master-appointments/{$masterId}/payments", [
            'service_amount' => 14160.00,
            'service_discount' => 0,
            'payment_mode' => 'upi',
        ]);
        $payRes->assertStatus(200)
            ->assertJsonPath('payment.balance_remaining', '0.00')
            ->assertJsonPath('appointment.payment_status', 'paid');

        // Verify schedule session biz volume remains Pre-GST (2000 for 1 slot of 10000/5)
        $pkgSvcId = $bookRes->json('data.package_services.0.id');
        $sesRes = $this->postJson("/api/admin/master-appointments/{$masterId}/package-appointments", [
            'session_date' => now()->addDay()->toDateString(),
            'session_time' => '11:00',
            'master_appointment_service_id' => $pkgSvcId,
        ])->assertStatus(201);

        $sessionId = $sesRes->json('data.0.id');
        $this->assertEquals(2000.00, (float) AppointmentSession::findOrFail($sessionId)->resolveSlotBusinessVolume());
    }
}
