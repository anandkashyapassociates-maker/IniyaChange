<?php

namespace Tests\Feature;

use App\Models\Admin;
use App\Models\AppointmentSession;
use App\Models\Clinic;
use App\Models\Customer;
use App\Models\MasterAppointment;
use App\Models\MasterAppointmentService;
use App\Models\Service;
use App\Models\ServiceCategory;
use App\Models\Staff;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class AdminDashboardBusinessVolumeTest extends TestCase
{
    use RefreshDatabase;

    public function test_admin_dashboard_counts_only_completed_slots_scoped_to_clinic(): void
    {
        $clinicA = Clinic::create([
            'clinic_code' => 'CLN-ADMA',
            'name' => 'Clinic Alpha',
            'location' => 'Delhi',
            'address' => '10 South Ex',
            'phone' => '9876540001',
            'status' => Clinic::STATUS_ACTIVE,
        ]);

        $clinicB = Clinic::create([
            'clinic_code' => 'CLN-ADMB',
            'name' => 'Clinic Beta',
            'location' => 'Mumbai',
            'address' => '20 Bandra',
            'phone' => '9876540002',
            'status' => Clinic::STATUS_ACTIVE,
        ]);

        $adminA = Admin::create([
            'clinic_id' => $clinicA->id,
            'name' => 'Admin Alpha',
            'email' => 'admin_a_'.uniqid().'@example.com',
            'password' => Hash::make('Password@2026!'),
            'is_active' => true,
            'status' => 'active',
        ]);

        $customer = Customer::create([
            'admin_id' => $adminA->id,
            'name' => 'Neha Sharma',
            'mobile' => '9876540010',
            'email' => 'neha@example.com',
            'gender' => 'female',
            'is_active' => true,
        ]);

        $staffA = Staff::create([
            'clinic_id' => $clinicA->id,
            'staff_code' => 'STF-ADMA',
            'name' => 'Dr. Kabir',
            'email' => 'kabir_'.uniqid().'@example.com',
            'mobile' => '9876540011',
            'department' => 'Aesthetics',
            'status' => Staff::STATUS_ACTIVE,
            'is_active' => true,
        ]);

        $staffB = Staff::create([
            'clinic_id' => $clinicB->id,
            'staff_code' => 'STF-ADMB',
            'name' => 'Dr. Other',
            'email' => 'other_'.uniqid().'@example.com',
            'mobile' => '9876540012',
            'department' => 'Aesthetics',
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

        // 5-slot package @ 2000 per slot = 10000
        $service = Service::create([
            'service_category_id' => $sub->id,
            'name' => '5-Slot Laser Package',
            'slots' => 5,
            'per_slot_price' => 2000.00,
            'price' => 10000.00,
            'status' => 'active',
        ]);

        $todayStr = Carbon::today()->toDateString();
        $yesterdayStr = Carbon::yesterday()->toDateString();

        $masterA = MasterAppointment::create([
            'appointment_number' => 'MAPT-ADMA-0001',
            'clinic_id' => $clinicA->id,
            'admin_id' => $adminA->id,
            'customer_id' => $customer->id,
            'appointment_date' => $yesterdayStr,
            'appointment_fees' => 10000.00,
        ]);

        $pkgA = MasterAppointmentService::create([
            'master_appointment_id' => $masterA->id,
            'service_id' => $service->id,
            'staff_id' => $staffA->id,
            'slots' => 5,
            'service_fee' => 10000.00,
            'per_slot_fee' => 2000.00,
        ]);

        // Slot 1: Completed yesterday
        AppointmentSession::create([
            'master_appointment_id' => $masterA->id,
            'master_appointment_service_id' => $pkgA->id,
            'session_number' => 1,
            'slot_number' => 1,
            'service_id' => $service->id,
            'treatment_details' => 'Slot 1',
            'consultation_fee' => 2000.00,
            'session_date' => $yesterdayStr,
            'session_time' => '10:00',
            'staff_id' => $staffA->id,
            'executed_by_staff_id' => $staffA->id,
            'status' => AppointmentSession::STATUS_COMPLETED,
        ]);

        // Slot 2: Completed today (fallback to per_slot_fee)
        AppointmentSession::create([
            'master_appointment_id' => $masterA->id,
            'master_appointment_service_id' => $pkgA->id,
            'session_number' => 2,
            'slot_number' => 2,
            'service_id' => $service->id,
            'treatment_details' => 'Slot 2',
            'consultation_fee' => null,
            'session_date' => $todayStr,
            'session_time' => '11:00',
            'staff_id' => $staffA->id,
            'executed_by_staff_id' => $staffA->id,
            'status' => AppointmentSession::STATUS_COMPLETED,
        ]);

        // Slot 3: Pending (must NOT count)
        AppointmentSession::create([
            'master_appointment_id' => $masterA->id,
            'master_appointment_service_id' => $pkgA->id,
            'session_number' => 3,
            'slot_number' => 3,
            'service_id' => $service->id,
            'treatment_details' => 'Slot 3',
            'consultation_fee' => 2000.00,
            'session_date' => $todayStr,
            'session_time' => '12:00',
            'staff_id' => $staffA->id,
            'status' => AppointmentSession::STATUS_PENDING,
        ]);

        // Another clinic's completed session (must NOT leak into Clinic Alpha Admin)
        $masterB = MasterAppointment::create([
            'appointment_number' => 'MAPT-ADMB-0001',
            'clinic_id' => $clinicB->id,
            'admin_id' => $adminA->id,
            'customer_id' => $customer->id,
            'appointment_date' => $todayStr,
            'appointment_fees' => 5000.00,
        ]);

        AppointmentSession::create([
            'master_appointment_id' => $masterB->id,
            'session_number' => 1,
            'service_id' => $service->id,
            'treatment_details' => 'Other Clinic Slot',
            'consultation_fee' => 5000.00,
            'session_date' => $todayStr,
            'session_time' => '15:00',
            'staff_id' => $staffB->id,
            'executed_by_staff_id' => $staffB->id,
            'status' => AppointmentSession::STATUS_COMPLETED,
        ]);

        Sanctum::actingAs($adminA, ['role:admin']);

        $response = $this->getJson('/api/admin/dashboard');

        $response->assertStatus(200)
            ->assertJsonPath('stats.total_staff_business_volume', 4000)
            ->assertJsonPath('stats.today_staff_business_volume', 2000)
            ->assertJsonPath('stats.completed_staff_slots_count', 2)
            ->assertJsonPath('stats.today_completed_staff_slots_count', 1);
    }
}
