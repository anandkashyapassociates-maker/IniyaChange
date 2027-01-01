<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Models\AdminActivityLog;
use App\Models\AppointmentSession;
use App\Models\MasterAppointment;
use App\Models\MasterAppointmentService;
use App\Models\Service;
use App\Models\Staff;
use App\Models\StaffTimeBlock;
use App\Support\StaffPermissionCatalog;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class AppointmentSessionController extends Controller
{
    /**
     * Add an individual session to an existing master appointment.
     */
    public function store(Request $request, int $masterAppointmentId): JsonResponse
    {
        $master = MasterAppointment::findOrFail($masterAppointmentId);

        $user = $request->user();
        if ($user && ! empty($user->clinic_id) && (int) $master->clinic_id !== (int) $user->clinic_id) {
            return response()->json([
                'message' => 'Unauthorized: This master appointment belongs to a different clinic branch.',
            ], 403);
        }

        $validated = $request->validate([
            'master_appointment_service_id' => ['nullable', 'integer', 'exists:master_appointment_services,id'],
            'service_id' => ['required', 'exists:services,id'],
            'treatment_details' => ['nullable', 'string', 'max:5000'],
            'session_date' => ['nullable', 'date', 'after_or_equal:today'],
            'session_time' => ['nullable', 'string', 'max:20'],
            'duration_minutes' => ['nullable', 'integer', 'min:5', 'max:1440'],
            'room' => ['nullable', 'string', 'max:100'],
            'request_preference' => ['nullable', 'string', 'max:50'],
            'session_notes' => ['nullable', 'string', 'max:5000'],
            'staff_id' => ['required', 'exists:staff,id'],
            // 'staff_commission' => ['nullable', 'numeric', 'min:0'],
            'consultation_fee' => ['nullable', 'numeric', 'min:0'],
            // 'inventory_product_id' => ['nullable'],
            // 'inventory_product_ids' => ['nullable', 'array'],
            // 'inventory_product_ids.*' => ['integer', 'exists:inventory_products,id'],
            'image' => ['nullable'],
        ]);

        $pkgService = null;
        $slotNumber = null;
        if (! empty($validated['master_appointment_service_id'])) {
            $pkgService = MasterAppointmentService::with('service:id,slots')
                ->where('id', $validated['master_appointment_service_id'])
                ->where('master_appointment_id', $master->id)
                ->firstOrFail();

            $totalQty = $pkgService->resolveQuantity();
            $slotsPerUnit = max(1, (int) ($pkgService->service?->slots ?? 1));
            $completedSessions = $master->sessions()
                ->where('master_appointment_service_id', $pkgService->id)
                ->where('status', AppointmentSession::STATUS_COMPLETED)
                ->get();

            if ($slotsPerUnit > 1) {
                $totalPool = $totalQty * $slotsPerUnit;
                $usedPool = (int) $completedSessions->sum(fn (AppointmentSession $s) => max(1, (int) ($s->slots_used ?? 1)));
                if ($usedPool >= $totalPool) {
                    throw ValidationException::withMessages([
                        'master_appointment_service_id' => ['All '.$totalPool.' slot(s) for this package service have already been used/completed.'],
                    ]);
                }
            } else {
                $completedQty = (int) $completedSessions->sum(fn (AppointmentSession $s) => max(1, (int) ($s->quantity_used ?? 1)));
                if ($completedQty >= $totalQty) {
                    throw ValidationException::withMessages([
                        'master_appointment_service_id' => ['All '.$totalQty.' quantity for this package service has already been used/completed.'],
                    ]);
                }
            }
            $slotNumber = 1;
        }

        $nextSessionNumber = ($master->sessions()->max('session_number') ?? 0) + 1;
        $serviceModel = Service::find($validated['service_id']);
        $resolvedDuration = ! empty($validated['duration_minutes'])
            ? max(5, (int) $validated['duration_minutes'])
            : ($serviceModel && $serviceModel->duration_minutes
                ? max(5, (int) $serviceModel->duration_minutes)
                : 30);

        $sessionDateStr = ! empty($validated['session_date']) ? $validated['session_date'] : Carbon::today()->toDateString();
        $sessionTimeStr = ! empty($validated['session_time']) ? trim((string) $validated['session_time']) : Carbon::now()->format('H:i');

        $reqMins = $this->parseTimeToMinutes($sessionTimeStr);
        if ($reqMins !== null) {
            $busyIntervals = $this->getStaffBusyIntervals((int) $validated['staff_id'], $sessionDateStr);
            $conflict = $this->findConflictInterval($reqMins, $resolvedDuration, $busyIntervals);
            if ($conflict) {
                $busyFrom = $this->formatMinutesToTime($conflict['start']);
                $busyTo = $this->formatMinutesToTime($conflict['end']);
                throw ValidationException::withMessages([
                    'session_time' => ["Selected doctor/staff is busy from {$busyFrom} to {$busyTo}. Next available slot is {$busyTo} or later."],
                ]);
            }
        }
        $consultationFee = array_key_exists('consultation_fee', $validated) && $validated['consultation_fee'] !== null
            ? $validated['consultation_fee']
            : ($pkgService ? ($pkgService->per_slot_fee ?? round((float) $pkgService->service_fee / max(1, $pkgService->slots), 2)) : ($serviceModel?->price ?? 0));
        $treatmentDetails = ! empty(trim((string) ($validated['treatment_details'] ?? '')))
            ? trim((string) $validated['treatment_details'])
            : ($serviceModel?->name ?? '');

        // $productIds = ! empty($validated['inventory_product_ids'])
        //     ? array_map('intval', (array) $validated['inventory_product_ids'])
        //     : (! empty($validated['inventory_product_id']) ? [(int) $validated['inventory_product_id']] : []);

        $sessionImagePath = null;
        if ($request->hasFile('image')) {
            $sessionImagePath = $request->file('image')->store('appointment_sessions', 'public');
        } elseif ($request->filled('image') && is_string($request->input('image')) && str_starts_with($request->input('image'), 'data:image')) {
            $dataUri = $request->input('image');
            if (preg_match('/^data:image\/(\w+);base64,/', $dataUri, $type)) {
                $data = substr($dataUri, strpos($dataUri, ',') + 1);
                $type = strtolower($type[1]);
                $data = base64_decode($data);
                if ($data !== false) {
                    $fileName = 'appointment_sessions/'.Str::random(40).'.'.$type;
                    Storage::disk('public')->put($fileName, $data);
                    $sessionImagePath = $fileName;
                }
            }
        }

        $session = AppointmentSession::create([
            'master_appointment_id' => $master->id,
            'master_appointment_service_id' => $pkgService?->id,
            'session_number' => $nextSessionNumber,
            'slot_number' => $slotNumber,
            'service_id' => $validated['service_id'] ?? null,
            'consultation_fee' => $consultationFee,
            'treatment_details' => $treatmentDetails,
            'image' => $sessionImagePath,
            'session_date' => $sessionDateStr,
            'session_time' => $sessionTimeStr,
            'duration_minutes' => $resolvedDuration,
            'room' => $validated['room'] ?? null,
            'request_preference' => $validated['request_preference'] ?? 'Any',
            'session_notes' => $validated['session_notes'] ?? null,
            'staff_id' => $validated['staff_id'],
            // 'staff_commission' => $validated['staff_commission'] ?? 0,
            'staff_commission' => 0,
            // 'inventory_product_id' => ! empty($productIds) ? $productIds[0] : null,
            // 'inventory_product_ids' => ! empty($productIds) ? $productIds : null,
            'status' => AppointmentSession::STATUS_PENDING,
        ]);

        $master->recalculateFees();

        return response()->json([
            'success' => true,
            'message' => 'New session added successfully.',
            'data' => $session->load(['staff', 'executedBy', 'inventoryProduct', 'service.category.parent']),
            'new_appointment_fees' => (float) $master->appointment_fees,
        ], 201);
    }

    /**
     * Add an extra service (with slots & service fee) to an existing booked package.
     */
    public function storePackageService(Request $request, int $masterAppointmentId): JsonResponse
    {
        $master = MasterAppointment::findOrFail($masterAppointmentId);

        $user = $request->user();
        if ($user && ! empty($user->clinic_id) && (int) $master->clinic_id !== (int) $user->clinic_id) {
            return response()->json([
                'message' => 'Unauthorized: This package belongs to a different clinic branch.',
            ], 403);
        }

        $validated = $request->validate([
            'service_id' => ['required', 'exists:services,id'],
            'slots' => ['nullable', 'integer', 'min:1'],
            'service_fee' => ['required', 'numeric', 'min:0'],
            'staff_id' => ['required', 'exists:staff,id'],
            'treatment_details' => ['nullable', 'string', 'max:5000'],
        ]);

        if (! empty($master->clinic_id)) {
            $staffValid = Staff::where('id', $validated['staff_id'])
                ->where('clinic_id', $master->clinic_id)
                ->exists();
            if (! $staffValid) {
                throw ValidationException::withMessages([
                    'staff_id' => ['Selected staff member does not belong to this clinic branch.'],
                ]);
            }
        }

        $pkgService = DB::transaction(function () use ($master, $validated) {
            $lockedMaster = MasterAppointment::lockForUpdate()->findOrFail($master->id);
            $serviceModel = Service::find($validated['service_id']);
            $slotsCount = max(1, (int) ($validated['slots'] ?? $serviceModel?->slots ?? 1));
            $serviceFee = (float) ($validated['service_fee'] ?? $serviceModel?->price ?? 0);
            $perSlotFee = round($serviceFee / $slotsCount, 2);

            $created = MasterAppointmentService::create([
                'master_appointment_id' => $lockedMaster->id,
                'service_id' => $validated['service_id'],
                'staff_id' => $validated['staff_id'],
                'slots' => $slotsCount,
                'service_fee' => $serviceFee,
                'per_slot_fee' => $perSlotFee,
                'treatment_details' => ! empty(trim((string) ($validated['treatment_details'] ?? '')))
                    ? trim((string) $validated['treatment_details'])
                    : null,
            ]);

            $lockedMaster->recalculateFees();

            return $created->load(['staff:id,staff_code,name,department,designation', 'service.category.parent']);
        });

        $master->refresh();

        return response()->json([
            'success' => true,
            'message' => 'Extra service added to package successfully.',
            'data' => $pkgService,
            'new_appointment_fees' => (float) $master->appointment_fees,
        ], 201);
    }

    /**
     * Create one or multiple appointments under a running package's services.
     * Supports either date+time shorthand (book all due services or one specific package service
     * with automatic +30 min doctor conflict shifting) or explicit appointments array.
     */
    public function storeBatch(Request $request, int $masterAppointmentId): JsonResponse
    {
        $master = MasterAppointment::findOrFail($masterAppointmentId);

        $user = $request->user();
        if ($user && ! empty($user->clinic_id) && (int) $master->clinic_id !== (int) $user->clinic_id) {
            return response()->json([
                'message' => 'Unauthorized: This package belongs to a different clinic branch.',
            ], 403);
        }

        $today = Carbon::today()->toDateString();
        $now = Carbon::now()->subMinutes(5);

        $resolveDoctorTime = function (int $staffId, string $dateStr, string $requestedTime, int $durationMins, array &$batchBookedByStaff): string {
            return $this->resolveAvailableSlot($staffId, $dateStr, $requestedTime, $durationMins, $batchBookedByStaff);
        };

        // Mode A: Clean Date & Time shorthand (+ New Appointment for all due services, or single Book Appointment)
        if (! $request->has('appointments')) {
            $shorthand = $request->validate([
                'session_date' => ['required', 'date', 'after_or_equal:today'],
                'session_time' => ['required', 'string', 'max:20'],
                'master_appointment_service_id' => ['nullable', 'integer', 'exists:master_appointment_services,id'],
            ]);

            $reqDate = $shorthand['session_date'];
            $reqTime = trim((string) $shorthand['session_time']);

            if ($reqDate === $today) {
                try {
                    $sessionDateTime = Carbon::parse("{$today} {$reqTime}");
                    if ($sessionDateTime->lt($now)) {
                        throw ValidationException::withMessages([
                            'session_time' => ['Appointment time cannot be in the past for today.'],
                        ]);
                    }
                } catch (\Exception $e) {
                    if ($e instanceof ValidationException) {
                        throw $e;
                    }
                }
            }

            $createdSessions = DB::transaction(function () use ($master, $shorthand, $reqDate, $reqTime, $resolveDoctorTime) {
                $lockedMaster = MasterAppointment::lockForUpdate()->findOrFail($master->id);
                $nextSessionNumber = ($lockedMaster->sessions()->max('session_number') ?? 0);

                $pkgServicesQuery = MasterAppointmentService::where('master_appointment_id', $lockedMaster->id)
                    ->lockForUpdate()
                    ->with('service:id,name,price,slots,duration_minutes,per_slot_price')
                    ->orderBy('id');

                $targetPkgServiceId = ! empty($shorthand['master_appointment_service_id'])
                    ? (int) $shorthand['master_appointment_service_id']
                    : null;

                if ($targetPkgServiceId) {
                    $pkgSvc = (clone $pkgServicesQuery)->where('id', $targetPkgServiceId)->first();
                    if (! $pkgSvc) {
                        throw ValidationException::withMessages([
                            'master_appointment_service_id' => ['Selected service does not belong to this package.'],
                        ]);
                    }
                    $candidates = collect([$pkgSvc]);
                } else {
                    $candidates = $pkgServicesQuery->get();
                }

                if ($candidates->isEmpty()) {
                    throw ValidationException::withMessages([
                        'appointments' => ['No services found inside this package.'],
                    ]);
                }

                $toSchedule = [];
                $activeCountsByPkgSvc = [];
                $allocatedFeesByPkgSvc = [];

                foreach ($candidates as $pkgSvc) {
                    $existingActive = $lockedMaster->sessions()
                        ->where('master_appointment_service_id', $pkgSvc->id)
                        ->where('status', '!=', AppointmentSession::STATUS_CANCELLED)
                        ->with(['service'])
                        ->get();
                    $activeCount = $pkgSvc->scheduledSlotsCount($existingActive);
                    $remaining = max(0, (int) $pkgSvc->slots - $activeCount);

                    if ($remaining <= 0) {
                        if ($targetPkgServiceId) {
                            $svcName = $pkgSvc->service?->name ?? 'Service';
                            throw ValidationException::withMessages([
                                'master_appointment_service_id' => ["All {$pkgSvc->slots} slot(s) for {$svcName} are already scheduled."],
                            ]);
                        }
                        // In New Appointment (all-due) mode, skip services with no slots left
                        continue;
                    }

                    $activeCountsByPkgSvc[$pkgSvc->id] = $activeCount;
                    $allocatedFeesByPkgSvc[$pkgSvc->id] = (float) $existingActive->sum('consultation_fee');
                    $toSchedule[] = $pkgSvc;
                }

                if (empty($toSchedule)) {
                    throw ValidationException::withMessages([
                        'appointments' => ['All slots for every service in this package have already been scheduled.'],
                    ]);
                }

                $batchBookedByStaff = [];
                $created = [];

                foreach ($toSchedule as $pkgSvc) {
                    $staffId = (int) ($pkgSvc->staff_id ?: Staff::where('clinic_id', $lockedMaster->clinic_id)->value('id'));
                    if (! $staffId) {
                        throw ValidationException::withMessages([
                            'staff_id' => ['No active doctor/staff found for this clinic branch.'],
                        ]);
                    }

                    $durationMins = max(5, (int) ($pkgSvc->service?->duration_minutes ?? 30));
                    $resolvedTime = $resolveDoctorTime($staffId, $reqDate, $reqTime, $durationMins, $batchBookedByStaff);

                    $currentActive = $activeCountsByPkgSvc[$pkgSvc->id];
                    $slotNumber = $currentActive + 1;
                    $remainingSlotsBefore = max(1, (int) $pkgSvc->slots - $currentActive);

                    if ($remainingSlotsBefore === 1) {
                        $fee = max(0.0, round((float) $pkgSvc->service_fee - $allocatedFeesByPkgSvc[$pkgSvc->id], 2));
                    } else {
                        $fee = round((float) ($pkgSvc->per_slot_fee ?? ((float) $pkgSvc->service_fee / max(1, (int) $pkgSvc->slots))), 2);
                    }

                    $nextSessionNumber++;
                    $details = ! empty(trim((string) ($pkgSvc->treatment_details ?? '')))
                        ? trim((string) $pkgSvc->treatment_details)
                        : ($pkgSvc->service?->name ?? '');

                    $created[] = AppointmentSession::create([
                        'master_appointment_id' => $lockedMaster->id,
                        'master_appointment_service_id' => $pkgSvc->id,
                        'session_number' => $nextSessionNumber,
                        'slot_number' => $slotNumber,
                        'service_id' => $pkgSvc->service_id,
                        'consultation_fee' => $fee,
                        'treatment_details' => $details,
                        'session_date' => $reqDate,
                        'session_time' => $resolvedTime,
                        'duration_minutes' => $durationMins,
                        'request_preference' => 'Any',
                        'staff_id' => $staffId,
                        'staff_commission' => 0,
                        'status' => AppointmentSession::STATUS_PENDING,
                    ]);
                }

                $lockedMaster->recalculateFees();

                return collect($created)->map(fn ($s) => $s->load(['staff', 'executedBy', 'service.category.parent', 'packageService']));
            });

            return response()->json([
                'success' => true,
                'message' => count($createdSessions).' appointment(s) scheduled successfully.',
                'data' => $createdSessions,
            ], 201);
        }

        // Mode B: Explicit appointments array
        $validated = $request->validate([
            'appointments' => ['required', 'array', 'min:1', 'max:25'],
            'appointments.*.master_appointment_service_id' => ['nullable', 'integer', 'exists:master_appointment_services,id'],
            'appointments.*.service_id' => ['required', 'integer', 'exists:services,id'],
            'appointments.*.staff_id' => ['required', 'integer', 'exists:staff,id'],
            'appointments.*.session_date' => ['required', 'date', 'after_or_equal:today'],
            'appointments.*.session_time' => ['required', 'string', 'max:20'],
            'appointments.*.treatment_details' => ['nullable', 'string', 'max:5000'],
        ]);

        if (! empty($master->clinic_id)) {
            foreach ($validated['appointments'] as $idx => $item) {
                $staffValid = Staff::where('id', $item['staff_id'])
                    ->where('clinic_id', $master->clinic_id)
                    ->exists();
                if (! $staffValid) {
                    throw ValidationException::withMessages([
                        "appointments.{$idx}.staff_id" => ['Selected staff member does not belong to this clinic branch.'],
                    ]);
                }
            }
        }

        foreach ($validated['appointments'] as $idx => $item) {
            if ($item['session_date'] === $today && ! empty($item['session_time'])) {
                try {
                    $sessionDateTime = Carbon::parse("{$today} ".trim((string) $item['session_time']));
                    if ($sessionDateTime->lt($now)) {
                        throw ValidationException::withMessages([
                            "appointments.{$idx}.session_time" => ['Appointment #'.($idx + 1).' time cannot be in the past for today.'],
                        ]);
                    }
                } catch (\Exception $e) {
                    if ($e instanceof ValidationException) {
                        throw $e;
                    }
                }
            }
        }

        $createdSessions = DB::transaction(function () use ($master, $validated, $resolveDoctorTime) {
            $lockedMaster = MasterAppointment::lockForUpdate()->findOrFail($master->id);
            $nextSessionNumber = ($lockedMaster->sessions()->max('session_number') ?? 0);

            $pkgServicesMap = MasterAppointmentService::where('master_appointment_id', $lockedMaster->id)
                ->lockForUpdate()
                ->with('service:id,name,price,slots,duration_minutes,per_slot_price')
                ->get()
                ->keyBy('id');

            // Pre-check slot quotas per package service
            $incomingByPkgSvc = [];
            foreach ($validated['appointments'] as $idx => $item) {
                if (! empty($item['master_appointment_service_id'])) {
                    $psId = (int) $item['master_appointment_service_id'];
                    if (! $pkgServicesMap->has($psId)) {
                        throw ValidationException::withMessages([
                            "appointments.{$idx}.master_appointment_service_id" => ['Selected service does not belong to this package.'],
                        ]);
                    }
                    $incomingByPkgSvc[$psId] = ($incomingByPkgSvc[$psId] ?? 0) + 1;
                }
            }

            $activeCountsByPkgSvc = [];
            $allocatedFeesByPkgSvc = [];
            foreach ($incomingByPkgSvc as $psId => $incomingCount) {
                $pkgSvc = $pkgServicesMap->get($psId);
                $existingActive = $lockedMaster->sessions()
                    ->where('master_appointment_service_id', $psId)
                    ->where('status', '!=', AppointmentSession::STATUS_CANCELLED)
                    ->with(['service'])
                    ->get();
                $activeCount = $pkgSvc->scheduledSlotsCount($existingActive);
                $remaining = max(0, (int) $pkgSvc->slots - $activeCount);

                if ($incomingCount > $remaining) {
                    $svcName = $pkgSvc->service?->name ?? 'Service';
                    throw ValidationException::withMessages([
                        'appointments' => ["Cannot create {$incomingCount} appointment(s) for {$svcName}: only {$remaining} slot(s) remaining out of {$pkgSvc->slots}."],
                    ]);
                }

                $activeCountsByPkgSvc[$psId] = $activeCount;
                $allocatedFeesByPkgSvc[$psId] = (float) $existingActive->sum('consultation_fee');
            }

            $batchBookedByStaff = [];
            $created = [];
            foreach ($validated['appointments'] as $item) {
                $nextSessionNumber++;
                $serviceModel = Service::find($item['service_id']);
                $psId = ! empty($item['master_appointment_service_id']) ? (int) $item['master_appointment_service_id'] : null;
                $slotNumber = null;

                if ($psId && $pkgServicesMap->has($psId)) {
                    $pkgSvc = $pkgServicesMap->get($psId);
                    $currentActive = $activeCountsByPkgSvc[$psId];
                    $slotNumber = $currentActive + 1;
                    $remainingSlotsBefore = max(1, (int) $pkgSvc->slots - $currentActive);

                    if ($remainingSlotsBefore === 1) {
                        $fee = max(0.0, round((float) $pkgSvc->service_fee - $allocatedFeesByPkgSvc[$psId], 2));
                    } else {
                        $fee = round((float) ($pkgSvc->per_slot_fee ?? ((float) $pkgSvc->service_fee / max(1, (int) $pkgSvc->slots))), 2);
                    }

                    $activeCountsByPkgSvc[$psId] = $currentActive + 1;
                    $allocatedFeesByPkgSvc[$psId] += $fee;
                } else {
                    $fee = (float) ($serviceModel?->price ?? 0);
                }

                $durationMins = max(5, (int) ($serviceModel?->duration_minutes ?? ($psId && $pkgServicesMap->has($psId) ? $pkgServicesMap->get($psId)->service?->duration_minutes : null) ?? 30));
                $resolvedTime = $resolveDoctorTime((int) $item['staff_id'], $item['session_date'], $item['session_time'], $durationMins, $batchBookedByStaff);

                $details = ! empty(trim((string) ($item['treatment_details'] ?? '')))
                    ? trim((string) $item['treatment_details'])
                    : ($serviceModel?->name ?? '');

                $created[] = AppointmentSession::create([
                    'master_appointment_id' => $lockedMaster->id,
                    'master_appointment_service_id' => $psId,
                    'session_number' => $nextSessionNumber,
                    'slot_number' => $slotNumber,
                    'service_id' => $item['service_id'],
                    'consultation_fee' => $fee,
                    'treatment_details' => $details,
                    'session_date' => $item['session_date'],
                    'session_time' => $resolvedTime,
                    'duration_minutes' => $durationMins,
                    'request_preference' => 'Any',
                    'staff_id' => $item['staff_id'],
                    'staff_commission' => 0,
                    'status' => AppointmentSession::STATUS_PENDING,
                ]);
            }

            $lockedMaster->recalculateFees();

            return collect($created)->map(fn ($s) => $s->load(['staff', 'executedBy', 'service.category.parent', 'packageService']));
        });

        return response()->json([
            'success' => true,
            'message' => count($createdSessions).' appointment(s) scheduled successfully.',
            'data' => $createdSessions,
        ], 201);
    }

    /**
     * Update session details (treatment, staff, commission, product).
     */
    public function update(Request $request, int $id): JsonResponse
    {
        $session = AppointmentSession::with('masterAppointment')->findOrFail($id);

        $user = $request->user();
        if ($user && ! empty($user->clinic_id) && (int) $session->masterAppointment?->clinic_id !== (int) $user->clinic_id) {
            return response()->json([
                'message' => 'Unauthorized: This appointment session belongs to a different clinic branch.',
            ], 403);
        }

        $validated = $request->validate([
            'service_id' => ['sometimes', 'nullable', 'exists:services,id'],
            'treatment_details' => ['sometimes', 'nullable', 'string', 'max:5000'],
            'session_date' => ['sometimes', 'required', 'date'],
            'session_time' => ['sometimes', 'required', 'string', 'max:20'],
            'duration_minutes' => ['sometimes', 'nullable', 'integer', 'min:5', 'max:1440'],
            'room' => ['sometimes', 'nullable', 'string', 'max:100'],
            'request_preference' => ['sometimes', 'nullable', 'string', 'max:50'],
            'session_notes' => ['sometimes', 'nullable', 'string', 'max:5000'],
            'staff_id' => ['sometimes', 'required', 'exists:staff,id'],
            'staff_commission' => ['sometimes', 'required', 'numeric', 'min:0'],
            'consultation_fee' => ['sometimes', 'nullable', 'numeric', 'min:0'],
            'inventory_product_id' => ['nullable'],
            'inventory_product_ids' => ['nullable', 'array'],
            'inventory_product_ids.*' => ['integer', 'exists:inventory_products,id'],
            'status' => ['sometimes', 'required', Rule::in(AppointmentSession::ALL_STATUSES)],
            'master_notes' => ['sometimes', 'nullable', 'string', 'max:5000'],
            'customer_mobile' => ['sometimes', 'nullable', 'string', 'max:30'],
            'customer_email' => ['sometimes', 'nullable', 'email', 'max:255'],
            'customer_gender' => ['sometimes', 'nullable', 'string', 'max:30'],
        ]);

        if (array_key_exists('staff_id', $validated) && $session->executed_by_staff_id) {
            $validated['executed_by_staff_id'] = $validated['staff_id'];
        }

        if (array_key_exists('inventory_product_ids', $validated)) {
            $validated['inventory_product_id'] = ! empty($validated['inventory_product_ids'])
                ? (int) $validated['inventory_product_ids'][0]
                : null;
        }

        if ($request->hasFile('image')) {
            if ($session->image && Storage::disk('public')->exists($session->image)) {
                Storage::disk('public')->delete($session->image);
            }
            $validated['image'] = $request->file('image')->store('appointment_sessions', 'public');
        } elseif ($request->filled('image') && is_string($request->input('image')) && str_starts_with($request->input('image'), 'data:image')) {
            $dataUri = $request->input('image');
            if (preg_match('/^data:image\/(\w+);base64,/', $dataUri, $type)) {
                $data = substr($dataUri, strpos($dataUri, ',') + 1);
                $type = strtolower($type[1]);
                $data = base64_decode($data);
                if ($data !== false) {
                    if ($session->image && Storage::disk('public')->exists($session->image)) {
                        Storage::disk('public')->delete($session->image);
                    }
                    $fileName = 'appointment_sessions/'.Str::random(40).'.'.$type;
                    Storage::disk('public')->put($fileName, $data);
                    $validated['image'] = $fileName;
                }
            }
        }

        $masterNotes = array_key_exists('master_notes', $validated) ? $validated['master_notes'] : null;
        $hasMasterNotes = array_key_exists('master_notes', $validated);
        $customerFields = [];
        foreach (['customer_mobile' => 'mobile', 'customer_email' => 'email', 'customer_gender' => 'gender'] as $inKey => $col) {
            if (array_key_exists($inKey, $validated) && $validated[$inKey] !== null && $validated[$inKey] !== '') {
                $customerFields[$col] = $validated[$inKey];
            }
            unset($validated[$inKey]);
        }
        unset($validated['master_notes']);

        $targetStatus = $validated['status'] ?? $session->status;
        if ($targetStatus !== AppointmentSession::STATUS_CANCELLED && (
            array_key_exists('session_date', $validated) ||
            array_key_exists('session_time', $validated) ||
            array_key_exists('staff_id', $validated) ||
            array_key_exists('duration_minutes', $validated)
        )) {
            $checkStaffId = (int) ($validated['staff_id'] ?? $session->staff_id);
            $checkDate = (string) ($validated['session_date'] ?? $session->session_date);
            $checkTime = (string) ($validated['session_time'] ?? $session->session_time);
            $checkDur = max(5, (int) ($validated['duration_minutes'] ?? $session->duration_minutes ?? 30));
            $reqMins = $this->parseTimeToMinutes($checkTime);

            if ($checkStaffId && $checkDate && $reqMins !== null) {
                $busyIntervals = $this->getStaffBusyIntervals($checkStaffId, $checkDate, $session->id);
                $conflict = $this->findConflictInterval($reqMins, $checkDur, $busyIntervals);
                if ($conflict) {
                    $busyFrom = $this->formatMinutesToTime($conflict['start']);
                    $busyTo = $this->formatMinutesToTime($conflict['end']);
                    throw ValidationException::withMessages([
                        'session_time' => ["Selected doctor/staff is busy from {$busyFrom} to {$busyTo}. Next available slot is {$busyTo} or later."],
                    ]);
                }
            }
        }

        $session->update($validated);
        if ($hasMasterNotes && $session->masterAppointment) {
            $session->masterAppointment->update(['notes' => $masterNotes]);
        }
        if (! empty($customerFields) && $session->masterAppointment?->customer) {
            $session->masterAppointment->customer->update($customerFields);
        }
        $session->masterAppointment?->recalculateFees();

        return response()->json([
            'success' => true,
            'message' => 'Session details updated successfully.',
            'data' => $session->fresh(['staff', 'executedBy', 'inventoryProduct', 'service.category.parent', 'masterAppointment.customer']),
        ]);
    }

    /**
     * Update session status independently (pending, in_progress, completed, cancelled).
     */
    public function updateStatus(Request $request, int $id): JsonResponse
    {
        $session = AppointmentSession::with('masterAppointment')->findOrFail($id);

        $user = $request->user();
        if ($user && ! empty($user->clinic_id) && (int) $session->masterAppointment?->clinic_id !== (int) $user->clinic_id) {
            return response()->json([
                'message' => 'Unauthorized: This appointment session belongs to a different clinic branch.',
            ], 403);
        }

        $validated = $request->validate([
            'status' => ['required', Rule::in(AppointmentSession::ALL_STATUSES)],
        ]);

        $updatePayload = [
            'status' => $validated['status'],
        ];

        if ($user instanceof \App\Models\Staff && in_array($validated['status'], [
            AppointmentSession::STATUS_IN_PROGRESS,
            AppointmentSession::STATUS_COMPLETED,
            AppointmentSession::STATUS_CANCELLED,
        ], true)) {
            $updatePayload['executed_by_staff_id'] = $user->id;
        }

        $session->update($updatePayload);

        return response()->json([
            'success' => true,
            'message' => "Session status updated to '{$validated['status']}'.",
            'data' => $session->fresh(['staff', 'executedBy', 'inventoryProduct']),
        ]);
    }

    /**
     * Delete an individual session.
     */
    public function destroy(int $id): JsonResponse
    {
        $session = AppointmentSession::findOrFail($id);
        $master = $session->masterAppointment;

        $user = request()->user();
        if ($user && ! empty($user->clinic_id) && $master && (int) $master->clinic_id !== (int) $user->clinic_id) {
            return response()->json([
                'message' => 'Unauthorized: This appointment session belongs to a different clinic branch.',
            ], 403);
        }

        if ($session->image && Storage::disk('public')->exists($session->image)) {
            Storage::disk('public')->delete($session->image);
        }

        $session->delete();

        if ($master) {
            $remaining = $master->sessions()->orderBy('session_number')->get();
            foreach ($remaining as $idx => $s) {
                $newNum = $idx + 1;
                if ($s->session_number !== $newNum) {
                    $s->session_number = $newNum;
                    $s->saveQuietly();
                }
            }
            $master->recalculateFees();
        }

        return response()->json([
            'success' => true,
            'message' => 'Session deleted successfully.',
            'data' => [
                'master_appointment_id' => $master?->id,
                'new_appointment_fees' => $master ? (float) $master->appointment_fees : 0,
            ],
        ]);
    }

    /**
     * Calendar view endpoint: fetch all sessions by date range with staff, guest stats, and time blocks.
     */
    public function calendar(Request $request): JsonResponse
    {
        $query = AppointmentSession::with([
            'masterAppointment.customer:id,name,mobile,email,gender',
            'masterAppointment.salesTeam:id,sales_code,name',
            'masterAppointment.payments',
            'masterAppointment.sessions' => function ($q) {
                $q->with([
                    'staff:id,staff_code,name,department,designation',
                    'executedBy:id,staff_code,name,department,designation',
                    'service:id,service_category_id,name,price',
                ])->orderBy('session_number');
            },
            'staff:id,staff_code,name,department,designation,profile_photo',
            'executedBy:id,staff_code,name,department,designation,profile_photo',
            'inventoryProduct:id,product_name',
            'service:id,service_category_id,name,price',
            'service.category:id,parent_id,name',
            'service.category.parent:id,name',
        ]);

        $startDate = $request->input('start_date') ?: Carbon::now()->startOfMonth()->toDateString();
        $endDate = $request->input('end_date') ?: Carbon::now()->endOfMonth()->toDateString();

        $query->whereDate('session_date', '>=', $startDate)
            ->whereDate('session_date', '<=', $endDate);

        // Filter by Staff (Isolated unless logged-in Staff holds clinic calendar permission)
        $user = $request->user() ?? auth('sanctum')->user();
        $canViewClinicCalendar = ($user instanceof Staff)
            && $user->hasAnyPermission(['packages.calendar.view', 'packages.calendar.book']);
        $isStaff = ! $canViewClinicCalendar && (
            ($user instanceof Staff)
            || (isset($user->role) && in_array(strtolower($user->role), ['staff', 'staff practitioner']))
            || (isset($user->user_type) && strtolower($user->user_type) === 'staff')
            || ($user && ! empty($user->staff_code))
            || ($user && method_exists($user, 'tokenCan') && $user->tokenCan('role:staff'))
        );

        $clinicId = $user?->clinic_id;
        $scopedStaffId = null;

        if ($isStaff) {
            $staffId = $user?->id;
            if (! $staffId && $user?->email) {
                $staffRecord = Staff::where('email', $user->email)->first();
                $staffId = $staffRecord?->id;
            }
            if ($staffId) {
                $scopedStaffId = (int) $staffId;
                $query->forStaff($scopedStaffId);
            }
        } else {
            // Operational Admin: Strictly scope calendar sessions to appointments of their clinic
            if ($clinicId) {
                $query->whereHas('masterAppointment', function ($mq) use ($clinicId) {
                    $mq->where('clinic_id', $clinicId);
                });
            }

            if ($staffId = $request->input('staff_id')) {
                $scopedStaffId = (int) $staffId;
                $query->forStaff($scopedStaffId);
            }
        }

        // Filter by Status
        if ($status = $request->input('status')) {
            if ($status !== 'all' && in_array($status, AppointmentSession::ALL_STATUSES, true)) {
                $query->where('status', $status);
            }
        }

        $sessions = $query->orderBy('session_date')->orderBy('session_time')->get();

        // Batch-compute customer visit stats without N+1 queries
        $customerIds = $sessions->pluck('masterAppointment.customer_id')->filter()->unique()->values()->all();
        if (! empty($customerIds)) {
            $visitRows = MasterAppointment::whereIn('customer_id', $customerIds)
                ->selectRaw('customer_id, COUNT(*) as total_visits, MAX(appointment_date) as last_visit')
                ->groupBy('customer_id')
                ->get()
                ->keyBy('customer_id');

            $openRows = AppointmentSession::join('master_appointments', 'appointment_sessions.master_appointment_id', '=', 'master_appointments.id')
                ->whereIn('master_appointments.customer_id', $customerIds)
                ->whereIn('appointment_sessions.status', [AppointmentSession::STATUS_PENDING, AppointmentSession::STATUS_IN_PROGRESS])
                ->selectRaw('master_appointments.customer_id as cid, COUNT(*) as open_apps')
                ->groupBy('master_appointments.customer_id')
                ->get()
                ->keyBy('cid');

            foreach ($sessions as $s) {
                $cid = $s->masterAppointment?->customer_id;
                if ($cid) {
                    $vr = $visitRows->get($cid);
                    $or = $openRows->get($cid);
                    $s->setAttribute('guest_stats', [
                        'total_visits' => (int) ($vr?->total_visits ?? 1),
                        'last_visit' => $vr?->last_visit ? Carbon::parse($vr->last_visit)->format('d-m-Y') : null,
                        'open_apps' => (int) ($or?->open_apps ?? 0),
                    ]);
                }
            }
        }

        // Fetch clinic staff list & blocked time slots in date range
        $staffQuery = Staff::where('is_active', true)->where('status', Staff::STATUS_ACTIVE);
        if ($clinicId) {
            $staffQuery->where('clinic_id', $clinicId);
        }
        if ($isStaff && $scopedStaffId) {
            $staffQuery->where('id', $scopedStaffId);
        }
        $staffList = $staffQuery
            ->select('id', 'clinic_id', 'staff_code', 'name', 'department', 'designation', 'profile_photo')
            ->orderBy('name')
            ->get();

        $blocksQuery = StaffTimeBlock::whereDate('block_date', '>=', $startDate)
            ->whereDate('block_date', '<=', $endDate);
        if ($clinicId) {
            $blocksQuery->where('clinic_id', $clinicId);
        }
        if ($scopedStaffId) {
            $blocksQuery->where('staff_id', $scopedStaffId);
        }
        $timeBlocks = $blocksQuery->orderBy('block_date')->orderBy('start_time')->get();

        return response()->json([
            'success' => true,
            'data' => $sessions,
            'staff' => $staffList,
            'time_blocks' => $timeBlocks,
        ]);
    }

    /**
     * Repeat / clone an existing session onto future date(s) under its master appointment.
     */
    public function repeat(Request $request, int $id): JsonResponse
    {
        $source = AppointmentSession::with('masterAppointment')->findOrFail($id);
        $master = $source->masterAppointment;

        $user = $request->user();
        if ($user && ! empty($user->clinic_id) && $master && (int) $master->clinic_id !== (int) $user->clinic_id) {
            return response()->json([
                'message' => 'Unauthorized: This appointment session belongs to a different clinic branch.',
            ], 403);
        }

        $validated = $request->validate([
            'repeat_date' => ['required', 'date', 'after_or_equal:today'],
            'repeat_time' => ['nullable', 'string', 'max:20'],
            'staff_id' => ['nullable', 'exists:staff,id'],
            'repeat_count' => ['nullable', 'integer', 'min:1', 'max:12'],
            'interval_days' => ['nullable', 'integer', 'min:1', 'max:90'],
            'duration_minutes' => ['nullable', 'integer', 'min:5', 'max:480'],
            'room' => ['nullable', 'string', 'max:100'],
        ]);

        $count = (int) ($validated['repeat_count'] ?? 1);
        $interval = (int) ($validated['interval_days'] ?? 7);
        $baseDate = Carbon::parse($validated['repeat_date']);
        $targetTime = $validated['repeat_time'] ?? $source->session_time ?? '10:00';
        $targetStaffId = ! empty($validated['staff_id']) ? (int) $validated['staff_id'] : ($source->executed_by_staff_id ?? $source->staff_id);
        $duration = $validated['duration_minutes'] ?? $source->duration_minutes ?? 60;
        $room = array_key_exists('room', $validated) ? $validated['room'] : $source->room;

        $created = DB::transaction(function () use ($source, $master, $count, $interval, $baseDate, $targetTime, $targetStaffId, $duration, $room) {
            $nextNumber = ($master->sessions()->max('session_number') ?? 0);
            $items = [];

            for ($i = 0; $i < $count; $i++) {
                $nextNumber++;
                $dateStr = $baseDate->copy()->addDays($i * $interval)->toDateString();
                $items[] = AppointmentSession::create([
                    'master_appointment_id' => $master->id,
                    'session_number' => $nextNumber,
                    'service_id' => $source->service_id,
                    'consultation_fee' => $source->consultation_fee,
                    'treatment_details' => $source->treatment_details,
                    'session_date' => $dateStr,
                    'session_time' => $targetTime,
                    'duration_minutes' => $duration,
                    'room' => $room,
                    'request_preference' => $source->request_preference ?? 'Any',
                    'session_notes' => $source->session_notes,
                    'staff_id' => $targetStaffId,
                    'staff_commission' => $source->staff_commission ?? 0,
                    'inventory_product_id' => $source->inventory_product_id,
                    'inventory_product_ids' => $source->inventory_product_ids,
                    'status' => AppointmentSession::STATUS_PENDING,
                ]);
            }

            $master->recalculateFees();

            return $items;
        });

        return response()->json([
            'success' => true,
            'message' => count($created).' repeated session(s) scheduled successfully.',
            'data' => $created,
        ], 201);
    }

    /**
     * Block out time on a staff member's calendar timeline.
     */
    public function storeTimeBlock(Request $request): JsonResponse
    {
        $user = $request->user();
        $clinicId = $user?->clinic_id;

        $validated = $request->validate([
            'staff_id' => ['required', 'exists:staff,id'],
            'block_date' => ['required', 'date'],
            'start_time' => ['required', 'string', 'max:20'],
            'duration_minutes' => ['nullable', 'integer', 'min:15', 'max:480'],
            'reason' => ['nullable', 'string', 'max:255'],
        ]);

        if ($clinicId) {
            $staffValid = Staff::where('id', $validated['staff_id'])->where('clinic_id', $clinicId)->exists();
            if (! $staffValid) {
                return response()->json([
                    'message' => 'Selected staff member does not belong to your clinic branch.',
                ], 403);
            }
        }

        $block = StaffTimeBlock::create([
            'clinic_id' => $clinicId,
            'staff_id' => $validated['staff_id'],
            'block_date' => $validated['block_date'],
            'start_time' => $validated['start_time'],
            'duration_minutes' => $validated['duration_minutes'] ?? 30,
            'reason' => $validated['reason'] ?? 'Blocked Out',
            'created_by' => StaffPermissionCatalog::resolveAdminForeignId($user),
        ]);

        return response()->json([
            'success' => true,
            'message' => 'Time slot blocked successfully.',
            'data' => $block,
        ], 201);
    }

    /**
     * Remove a blocked out time slot from a staff member's calendar timeline.
     */
    public function destroyTimeBlock(Request $request, int $id): JsonResponse
    {
        $block = StaffTimeBlock::findOrFail($id);
        $user = $request->user();
        if ($user && ! empty($user->clinic_id) && $block->clinic_id && (int) $block->clinic_id !== (int) $user->clinic_id) {
            return response()->json([
                'message' => 'Unauthorized: This blocked slot belongs to a different clinic branch.',
            ], 403);
        }

        $block->delete();

        return response()->json([
            'success' => true,
            'message' => 'Time block removed successfully.',
        ]);
    }

    /**
     * Get receipt data for an individual session.
     */
    public function receipt(Request $request, int $id): JsonResponse
    {
        $session = AppointmentSession::with([
            'masterAppointment.customer',
            'masterAppointment.salesTeam',
            'masterAppointment.clinic',
            'masterAppointment.admin:id,name,email',
            'staff',
            'executedBy',
            'inventoryProduct',
            'service.category.parent',
            'rescheduleHistories.oldStaff',
            'rescheduleHistories.newStaff',
        ])->findOrFail($id);

        $user = $request->user();
        if ($user && ! empty($user->clinic_id) && $session->masterAppointment && (int) $session->masterAppointment->clinic_id !== (int) $user->clinic_id) {
            return response()->json([
                'message' => 'Unauthorized: This appointment session belongs to a different clinic branch.',
            ], 403);
        }

        $admin = $request->user();
        if ($admin) {
            AdminActivityLog::record(
                'admin',
                $admin->id,
                'session_receipt_viewed',
                "Admin '{$admin->name}' generated receipt for Session #{$session->session_number} of Master Appointment #{$session->masterAppointment?->appointment_number}.",
                $request
            );
        }

        return response()->json([
            'success' => true,
            'data' => [
                'receipt_number' => 'RCP-S'.str_pad((string) $session->id, 5, '0', STR_PAD_LEFT),
                'receipt_date' => Carbon::now()->toIso8601String(),
                'session' => $session,
                'appointment' => $session->masterAppointment,
            ],
        ]);
    }

    protected function parseTimeToMinutes(?string $timeStr): ?int
    {
        if (! $timeStr) {
            return null;
        }
        try {
            $parsed = Carbon::parse(trim($timeStr));

            return ((int) $parsed->hour * 60) + (int) $parsed->minute;
        } catch (\Throwable) {
            return null;
        }
    }

    protected function formatMinutesToTime(int $minutes): string
    {
        $h = intdiv($minutes, 60);
        $m = $minutes % 60;

        return sprintf('%02d:%02d', $h, $m);
    }

    protected function getStaffBusyIntervals(int $staffId, string $dateStr, ?int $ignoreSessionId = null): array
    {
        $intervals = [];

        $sessionsQuery = AppointmentSession::where('staff_id', $staffId)
            ->whereDate('session_date', $dateStr)
            ->where('status', '!=', AppointmentSession::STATUS_CANCELLED);

        if ($ignoreSessionId) {
            $sessionsQuery->where('id', '!=', $ignoreSessionId);
        }

        foreach ($sessionsQuery->get(['session_time', 'duration_minutes']) as $s) {
            $start = $this->parseTimeToMinutes($s->session_time);
            if ($start !== null) {
                $dur = max(5, (int) ($s->duration_minutes ?? 30));
                $intervals[] = ['start' => $start, 'end' => $start + $dur];
            }
        }

        foreach (StaffTimeBlock::where('staff_id', $staffId)->whereDate('block_date', $dateStr)->get(['start_time', 'duration_minutes']) as $b) {
            $start = $this->parseTimeToMinutes($b->start_time);
            if ($start !== null) {
                $dur = max(5, (int) ($b->duration_minutes ?? 30));
                $intervals[] = ['start' => $start, 'end' => $start + $dur];
            }
        }

        return $intervals;
    }

    protected function findConflictInterval(int $startMins, int $durationMins, array $intervals): ?array
    {
        $endMins = $startMins + max(5, $durationMins);
        foreach ($intervals as $iv) {
            if ($startMins < $iv['end'] && $endMins > $iv['start']) {
                return $iv;
            }
        }

        return null;
    }

    protected function resolveAvailableSlot(int $staffId, string $dateStr, string $requestedTime, int $durationMins, array &$batchBookedByStaff): string
    {
        $reqMins = $this->parseTimeToMinutes($requestedTime);
        if ($reqMins === null) {
            return $requestedTime;
        }

        if (! array_key_exists($staffId, $batchBookedByStaff)) {
            $batchBookedByStaff[$staffId] = $this->getStaffBusyIntervals($staffId, $dateStr);
        }

        $candidate = $reqMins;
        $dur = max(5, $durationMins);
        while (true) {
            $conflict = $this->findConflictInterval($candidate, $dur, $batchBookedByStaff[$staffId]);
            if (! $conflict) {
                break;
            }
            $candidate = $conflict['end'];
            if ($candidate + $dur > 1440) {
                throw ValidationException::withMessages([
                    'session_time' => ["No available {$dur}-minute slot remaining on {$dateStr} for the assigned doctor."],
                ]);
            }
        }

        $batchBookedByStaff[$staffId][] = ['start' => $candidate, 'end' => $candidate + $dur];

        return $this->formatMinutesToTime($candidate);
    }
}
