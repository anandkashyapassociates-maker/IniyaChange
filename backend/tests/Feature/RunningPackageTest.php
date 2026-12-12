<?php

namespace Tests\Feature;

use App\Models\Admin;
use App\Models\AppointmentSession;
use App\Models\Clinic;
use App\Models\Customer;
use App\Models\MasterAppointment;
use App\Models\Service;
use App\Models\ServiceCategory;
use App\Models\Staff;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class RunningPackageTest extends TestCase
{
    use RefreshDatabase;

    protected Clinic $clinic;

    protected Admin $admin;

    protected Customer $customer;

    protected Staff $staff;

    protected Service $service1;

    protected Service $service2;

    protected function setUp(): void
    {
        parent::setUp();

        $this->clinic = Clinic::create([
            'clinic_code' => 'CLN-TST1',
            'name' => 'Iniya Test Clinic',
            'location' => 'Delhi',
            'address' => '101 Karol Bagh',
            'phone' => '9876543210',
            'status' => Clinic::STATUS_ACTIVE,
        ]);

        $this->admin = Admin::create([
            'clinic_id' => $this->clinic->id,
            'name' => 'Package Admin',
            'email' => 'pkg_admin_'.uniqid().'@example.com',
            'password' => Hash::make('SecretPass123!'),
            'is_active' => true,
            'status' => 'active',
        ]);

        $this->customer = Customer::create([
            'admin_id' => $this->admin->id,
            'name' => 'Aarav Patel',
            'mobile' => '9876543211',
            'email' => 'aarav@example.com',
            'gender' => 'male',
            'is_active' => true,
        ]);

        $this->staff = Staff::create([
            'clinic_id' => $this->clinic->id,
            'staff_code' => 'STF-TST1',
            'name' => 'Dr. Meera',
            'email' => 'meera_'.uniqid().'@example.com',
            'mobile' => '9988776600',
            'department' => 'Dermatology',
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
            'name' => 'Facials',
            'type' => 'sub_category',
            'status' => 'active',
        ]);

        $this->service1 = Service::create([
            'service_category_id' => $sub->id,
            'name' => 'Hydra Facial',
            'slots' => 3,
            'per_slot_price' => 1000.00,
            'price' => 3000.00,
            'status' => 'active',
        ]);

        $this->service2 = Service::create([
            'service_category_id' => $sub->id,
            'name' => 'Laser Peel',
            'slots' => 2,
            'per_slot_price' => 1500.00,
            'price' => 3000.00,
            'status' => 'active',
        ]);
    }

    public function test_admin_can_book_package_view_in_running_packages_and_schedule_multiple_appointments(): void
    {
        Sanctum::actingAs($this->admin, ['role:admin']);

        // 1. Book Package (image optional, date optional, package_services payload)
        $bookRes = $this->postJson('/api/admin/master-appointments', [
            'customer_id' => $this->customer->id,
            'appointment_fees' => 6000.00,
            'package_services' => [
                [
                    'service_id' => $this->service1->id,
                    'slots' => 3,
                    'service_fee' => 3000.00,
                    'staff_id' => $this->staff->id,
                    'treatment_details' => '',
                ],
                [
                    'service_id' => $this->service2->id,
                    'slots' => 2,
                    'service_fee' => 3000.00,
                    'staff_id' => $this->staff->id,
                    'treatment_details' => 'Laser starter',
                ],
            ],
        ]);

        $bookRes->assertStatus(201)
            ->assertJsonPath('success', true)
            ->assertJsonCount(2, 'data.package_services')
            ->assertJsonCount(0, 'data.sessions');

        $masterId = $bookRes->json('data.id');
        $pkgSvc1Id = $bookRes->json('data.package_services.0.id');
        $pkgSvc2Id = $bookRes->json('data.package_services.1.id');

        // 2. Verify appears in Running Packages list
        $runningRes = $this->getJson('/api/admin/master-appointments?running_only=1');
        $runningRes->assertStatus(200)
            ->assertJsonPath('data.data.0.id', $masterId)
            ->assertJsonPath('data.data.0.total_purchased_slots', 5)
            ->assertJsonPath('data.data.0.scheduled_slots_count', 0)
            ->assertJsonPath('data.data.0.remaining_slots_count', 5);

        // 3. Schedule multiple appointments across package services
        $tomorrow = now()->addDay()->toDateString();
        $dayAfter = now()->addDays(2)->toDateString();

        $batchRes = $this->postJson("/api/admin/master-appointments/{$masterId}/package-appointments", [
            'appointments' => [
                [
                    'master_appointment_service_id' => $pkgSvc1Id,
                    'service_id' => $this->service1->id,
                    'staff_id' => $this->staff->id,
                    'session_date' => $tomorrow,
                    'session_time' => '11:00',
                    'treatment_details' => '',
                ],
                [
                    'master_appointment_service_id' => $pkgSvc1Id,
                    'service_id' => $this->service1->id,
                    'staff_id' => $this->staff->id,
                    'session_date' => $dayAfter,
                    'session_time' => '12:00',
                    'treatment_details' => 'Slot 2 hydration',
                ],
                [
                    'master_appointment_service_id' => $pkgSvc2Id,
                    'service_id' => $this->service2->id,
                    'staff_id' => $this->staff->id,
                    'session_date' => $tomorrow,
                    'session_time' => '15:00',
                ],
            ],
        ]);

        $batchRes->assertStatus(201)
            ->assertJsonCount(3, 'data')
            ->assertJsonPath('data.0.slot_number', 1)
            ->assertJsonPath('data.1.slot_number', 2)
            ->assertJsonPath('data.2.slot_number', 1);

        // Package fee must remain 6000.00 (no double counting)
        $master = MasterAppointment::findOrFail($masterId);
        $this->assertEquals(6000.00, (float) $master->appointment_fees);

        // 4. Exceeding remaining slot quota (Hydra Facial has 1 slot left, try adding 2) fails with 422
        $exceedRes = $this->postJson("/api/admin/master-appointments/{$masterId}/package-appointments", [
            'appointments' => [
                [
                    'master_appointment_service_id' => $pkgSvc1Id,
                    'service_id' => $this->service1->id,
                    'staff_id' => $this->staff->id,
                    'session_date' => $tomorrow,
                    'session_time' => '16:00',
                ],
                [
                    'master_appointment_service_id' => $pkgSvc1Id,
                    'service_id' => $this->service1->id,
                    'staff_id' => $this->staff->id,
                    'session_date' => $dayAfter,
                    'session_time' => '16:00',
                ],
            ],
        ]);

        $exceedRes->assertStatus(422)
            ->assertJsonValidationErrors(['appointments']);

        // 5. Schedule remaining 2 slots (1 for service1, 1 for service2) and complete all 5 -> leaves Running Packages
        $this->postJson("/api/admin/master-appointments/{$masterId}/package-appointments", [
            'appointments' => [
                [
                    'master_appointment_service_id' => $pkgSvc1Id,
                    'service_id' => $this->service1->id,
                    'staff_id' => $this->staff->id,
                    'session_date' => $dayAfter,
                    'session_time' => '17:00',
                ],
                [
                    'master_appointment_service_id' => $pkgSvc2Id,
                    'service_id' => $this->service2->id,
                    'staff_id' => $this->staff->id,
                    'session_date' => $dayAfter,
                    'session_time' => '18:00',
                ],
            ],
        ])->assertStatus(201);

        AppointmentSession::where('master_appointment_id', $masterId)
            ->update(['status' => AppointmentSession::STATUS_COMPLETED]);

        $afterCompleteRes = $this->getJson('/api/admin/master-appointments?running_only=1');
        $afterCompleteRes->assertStatus(200)
            ->assertJsonCount(0, 'data.data');
    }

    public function test_new_appointment_books_all_due_services_with_doctor_conflict_shift_and_single_service_booking(): void
    {
        Sanctum::actingAs($this->admin, ['role:admin']);

        // Book a package with service1 (1 slot) and service2 (2 slots) on same doctor
        $bookRes = $this->postJson('/api/admin/master-appointments', [
            'customer_id' => $this->customer->id,
            'appointment_fees' => 6000.00,
            'package_services' => [
                [
                    'service_id' => $this->service1->id,
                    'slots' => 1,
                    'service_fee' => 3000.00,
                    'staff_id' => $this->staff->id,
                ],
                [
                    'service_id' => $this->service2->id,
                    'slots' => 2,
                    'service_fee' => 3000.00,
                    'staff_id' => $this->staff->id,
                ],
            ],
        ])->assertStatus(201);

        $masterId = $bookRes->json('data.id');
        $pkgSvc1Id = $bookRes->json('data.package_services.0.id');
        $pkgSvc2Id = $bookRes->json('data.package_services.1.id');
        $targetDate = now()->addDays(3)->toDateString();

        // Top-right "+ New Appointment" shorthand at 16:00 -> books both due services;
        // same doctor automatically shifts 2nd service to 16:30!
        $allRes = $this->postJson("/api/admin/master-appointments/{$masterId}/package-appointments", [
            'session_date' => $targetDate,
            'session_time' => '16:00',
        ]);

        $allRes->assertStatus(201)
            ->assertJsonCount(2, 'data')
            ->assertJsonPath('data.0.master_appointment_service_id', $pkgSvc1Id)
            ->assertJsonPath('data.0.session_time', '16:00')
            ->assertJsonPath('data.1.master_appointment_service_id', $pkgSvc2Id)
            ->assertJsonPath('data.1.session_time', '16:30');

        // Second "+ New Appointment" at 16:00 -> service1 has 0 slots left (skipped!),
        // service2 has 1 slot left -> doctor already booked at 16:00 & 16:30 -> auto-shifts to 17:00!
        $allRes2 = $this->postJson("/api/admin/master-appointments/{$masterId}/package-appointments", [
            'session_date' => $targetDate,
            'session_time' => '16:00',
        ]);

        $allRes2->assertStatus(201)
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.master_appointment_service_id', $pkgSvc2Id)
            ->assertJsonPath('data.0.slot_number', 2)
            ->assertJsonPath('data.0.session_time', '17:00');

        // Single-service Book Appointment when service1 has 0 slots left returns 422
        $singleExhausted = $this->postJson("/api/admin/master-appointments/{$masterId}/package-appointments", [
            'master_appointment_service_id' => $pkgSvc1Id,
            'session_date' => $targetDate,
            'session_time' => '18:00',
        ]);
        $singleExhausted->assertStatus(422)
            ->assertJsonValidationErrors(['master_appointment_service_id']);

        // Add Extra Service to the package with Slots & Service Fee (no Date/Time required)
        $extraRes = $this->postJson("/api/admin/master-appointments/{$masterId}/package-services", [
            'service_id' => $this->service1->id,
            'slots' => 2,
            'service_fee' => 2000.00,
            'staff_id' => $this->staff->id,
            'treatment_details' => '',
        ]);

        $extraRes->assertStatus(201)
            ->assertJsonPath('data.slots', 2)
            ->assertJsonPath('new_appointment_fees', 8000);
    }

    public function test_multi_slot_completion_books_next_slot_as_single_slot_and_allows_completing_remaining_slots(): void
    {
        Sanctum::actingAs($this->admin, ['role:admin']);

        $fiveSlotService = Service::create([
            'service_category_id' => $this->service1->service_category_id,
            'name' => 'Demo 5-Slot Service',
            'slots' => 5,
            'per_slot_price' => 1000.00,
            'price' => 5000.00,
            'status' => 'active',
        ]);

        $bookRes = $this->postJson('/api/admin/master-appointments', [
            'customer_id' => $this->customer->id,
            'appointment_fees' => 5000.00,
            'package_services' => [
                [
                    'service_id' => $fiveSlotService->id,
                    'slots' => 5,
                    'service_fee' => 5000.00,
                    'staff_id' => $this->staff->id,
                ],
            ],
        ])->assertStatus(201);

        $masterId = $bookRes->json('data.id');
        $pkgSvcId = $bookRes->json('data.package_services.0.id');
        $tomorrow = now()->addDay()->toDateString();

        // 1. Book first appointment -> Slot 1 (1 slot, Rs 1000)
        $firstBook = $this->postJson("/api/admin/master-appointments/{$masterId}/package-appointments", [
            'session_date' => $tomorrow,
            'session_time' => '11:00',
            'master_appointment_service_id' => $pkgSvcId,
        ])->assertStatus(201)
            ->assertJsonPath('data.0.slot_number', 1);

        $session1Id = $firstBook->json('data.0.id');
        $this->assertEquals(1000.00, (float) $firstBook->json('data.0.consultation_fee'));

        // 2. Admin completes 1st appointment with 3 slots (Slot No. 3 -> Rs 3000)
        $this->patchJson("/api/admin/my-appointments/{$session1Id}/status", [
            'status' => 'completed',
            'slot_number' => 3,
            'no_commission' => true,
        ])->assertStatus(200)
            ->assertJsonPath('session.slot_number', 3);

        $this->assertEquals(3000.00, (float) AppointmentSession::findOrFail($session1Id)->consultation_fee);

        // 3. Book next appointment -> must be Slot 4 (1 slot, Rs 1000), leaving 1 slot balance after it
        $secondBook = $this->postJson("/api/admin/master-appointments/{$masterId}/package-appointments", [
            'session_date' => now()->addDays(2)->toDateString(),
            'session_time' => '12:00',
            'master_appointment_service_id' => $pkgSvcId,
        ])->assertStatus(201)
            ->assertJsonPath('data.0.slot_number', 4);

        $session2Id = $secondBook->json('data.0.id');
        $this->assertEquals(1000.00, (float) $secondBook->json('data.0.consultation_fee'));

        // 4. Admin completes 2nd appointment up to Slot 5 (covers slots 4 & 5 = 2 slots, Rs 2000) -> completes all 5 slots
        $this->patchJson("/api/admin/my-appointments/{$session2Id}/status", [
            'status' => 'completed',
            'slot_number' => 5,
            'no_commission' => true,
        ])->assertStatus(200)
            ->assertJsonPath('session.slot_number', 5);

        $this->assertEquals(2000.00, (float) AppointmentSession::findOrFail($session2Id)->consultation_fee);

        // 5. All 5 slots are now completed; package should no longer appear in Running Packages
        $this->getJson('/api/admin/master-appointments?running_only=1')
            ->assertStatus(200)
            ->assertJsonCount(0, 'data.data');
    }
}
