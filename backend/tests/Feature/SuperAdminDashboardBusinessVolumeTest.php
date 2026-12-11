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
use App\Models\SuperAdmin;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class SuperAdminDashboardBusinessVolumeTest extends TestCase
{
    use RefreshDatabase;

    public function test_superadmin_dashboard_counts_only_completed_slots_for_staff_business_volume(): void
    {
        $superAdmin = SuperAdmin::create([
            'name' => 'Root SuperAdmin',
            'email' => 'root_bv_'.uniqid().'@example.com',
            'password' => Hash::make('Password@2026!'),
            'is_active' => true,
        ]);

        $clinic = Clinic::create([
            'clinic_code' => 'CLN-BV01',
            'name' => 'Iniya Business Clinic',
            'location' => 'Delhi',
            'address' => '22 South Ex',
            'phone' => '9876543210',
            'status' => Clinic::STATUS_ACTIVE,
        ]);

        $admin = Admin::create([
            'clinic_id' => $clinic->id,
            'name' => 'Branch Admin',
            'email' => 'branch_bv_'.uniqid().'@example.com',
            'password' => Hash::make('Password@2026!'),
            'is_active' => true,
            'status' => 'active',
        ]);

        $customer = Customer::create([
            'admin_id' => $admin->id,
            'name' => 'Riya Verma',
            'mobile' => '9876500001',
            'email' => 'riya@example.com',
            'gender' => 'female',
            'is_active' => true,
        ]);

        $staff = Staff::create([
            'clinic_id' => $clinic->id,
            'staff_code' => 'STF-BV01',
            'name' => 'Dr. Arjun',
            'email' => 'arjun_bv_'.uniqid().'@example.com',
            'mobile' => '9876500002',
            'department' => 'Dermatology',
            'status' => Staff::STATUS_ACTIVE,
            'is_active' => true,
        ]);

        $cat = ServiceCategory::create([
            'name' => 'Skin Treatments',
            'type' => 'category',
            'status' => 'active',
        ]);
        $sub = ServiceCategory::create([
            'parent_id' => $cat->id,
            'name' => 'Package Therapies',
            'type' => 'sub_category',
            'status' => 'active',
        ]);

        // Service with 5 slots @ 2000 per slot = 10000 total package fee
        $service = Service::create([
            'service_category_id' => $sub->id,
            'name' => '5-Slot Laser Therapy',
            'slots' => 5,
            'per_slot_price' => 2000.00,
            'price' => 10000.00,
            'status' => 'active',
        ]);

        $todayStr = Carbon::today()->toDateString();
        $yesterdayStr = Carbon::yesterday()->toDateString();

        $master = MasterAppointment::create([
            'appointment_number' => 'MAPT-BV-0001',
            'clinic_id' => $clinic->id,
            'admin_id' => $admin->id,
            'customer_id' => $customer->id,
            'appointment_date' => $yesterdayStr,
            'appointment_fees' => 10000.00,
        ]);

        $pkgService = MasterAppointmentService::create([
            'master_appointment_id' => $master->id,
            'service_id' => $service->id,
            'staff_id' => $staff->id,
            'slots' => 5,
            'service_fee' => 10000.00,
            'per_slot_fee' => 2000.00,
        ]);

        // Slot 1: Completed yesterday
        AppointmentSession::create([
            'master_appointment_id' => $master->id,
            'master_appointment_service_id' => $pkgService->id,
            'session_number' => 1,
            'slot_number' => 1,
            'service_id' => $service->id,
            'treatment_details' => 'Laser Therapy Slot 1',
            'consultation_fee' => 2000.00,
            'session_date' => $yesterdayStr,
            'session_time' => '10:00',
            'staff_id' => $staff->id,
            'executed_by_staff_id' => $staff->id,
            'status' => AppointmentSession::STATUS_COMPLETED,
        ]);

        // Slot 2: Completed today (no explicit consultation_fee to verify fallback to per_slot_fee)
        AppointmentSession::create([
            'master_appointment_id' => $master->id,
            'master_appointment_service_id' => $pkgService->id,
            'session_number' => 2,
            'slot_number' => 2,
            'service_id' => $service->id,
            'treatment_details' => 'Laser Therapy Slot 2',
            'consultation_fee' => null,
            'session_date' => $todayStr,
            'session_time' => '11:00',
            'staff_id' => $staff->id,
            'executed_by_staff_id' => $staff->id,
            'status' => AppointmentSession::STATUS_COMPLETED,
        ]);

        // Slot 3: Pending today (must NOT count)
        AppointmentSession::create([
            'master_appointment_id' => $master->id,
            'master_appointment_service_id' => $pkgService->id,
            'session_number' => 3,
            'slot_number' => 3,
            'service_id' => $service->id,
            'treatment_details' => 'Laser Therapy Slot 3',
            'consultation_fee' => 2000.00,
            'session_date' => $todayStr,
            'session_time' => '12:00',
            'staff_id' => $staff->id,
            'status' => AppointmentSession::STATUS_PENDING,
        ]);

        // Slot 4: In Progress today (must NOT count)
        AppointmentSession::create([
            'master_appointment_id' => $master->id,
            'master_appointment_service_id' => $pkgService->id,
            'session_number' => 4,
            'slot_number' => 4,
            'service_id' => $service->id,
            'treatment_details' => 'Laser Therapy Slot 4',
            'consultation_fee' => 2000.00,
            'session_date' => $todayStr,
            'session_time' => '14:00',
            'staff_id' => $staff->id,
            'status' => AppointmentSession::STATUS_IN_PROGRESS,
        ]);

        Sanctum::actingAs($superAdmin, ['*']);

        $response = $this->getJson('/api/superadmin/dashboard');

        $response->assertStatus(200)
            ->assertJsonPath('summary.total_staff_business_volume', 4000)
            ->assertJsonPath('summary.today_staff_business_volume', 2000)
            ->assertJsonPath('summary.completed_staff_slots_count', 2)
            ->assertJsonPath('summary.today_completed_staff_slots_count', 1)
            ->assertJsonPath('modules.clinical.total_staff_business_volume', 4000)
            ->assertJsonPath('modules.clinical.today_staff_business_volume', 2000);
    }
}
