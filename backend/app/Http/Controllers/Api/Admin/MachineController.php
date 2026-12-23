<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Models\Clinic;
use App\Models\Machine;
use App\Models\MasterAppointmentService;
use App\Models\ServiceCategory;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class MachineController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = Machine::withCount('services')->orderBy('category')->orderBy('name');

        if ($search = trim((string) $request->input('search'))) {
            $query->where(function ($q) use ($search) {
                $q->where('name', 'like', "%{$search}%")
                    ->orWhere('category', 'like', "%{$search}%")
                    ->orWhere('description', 'like', "%{$search}%");
            });
        }

        if ($category = trim((string) $request->input('category'))) {
            if ($category !== 'all') {
                $query->where('category', $category);
            }
        }

        if ($status = trim((string) $request->input('status'))) {
            if ($status !== 'all') {
                $query->where('status', $status);
            }
        }

        $machines = $query->get();

        $serviceCategories = ServiceCategory::categories()->orderBy('name')->pluck('name')->all();
        $machineCategories = Machine::query()->distinct()->orderBy('category')->pluck('category')->all();
        $allCategories = array_values(array_unique(array_filter(array_merge($serviceCategories, $machineCategories))));
        sort($allCategories);

        return response()->json([
            'success' => true,
            'data' => $machines,
            'categories' => $allCategories,
        ]);
    }

    public function options(): JsonResponse
    {
        $machines = Machine::active()
            ->orderBy('category')
            ->orderBy('name')
            ->get(['id', 'category', 'name', 'description', 'status']);

        return response()->json([
            'success' => true,
            'data' => $machines,
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'category' => ['required', 'string', 'max:150'],
            'name' => ['required', 'string', 'max:150'],
            'description' => ['nullable', 'string', 'max:2000'],
            'status' => ['nullable', Rule::in(['active', 'inactive'])],
        ]);

        $machine = Machine::create([
            'category' => trim($validated['category']),
            'name' => trim($validated['name']),
            'description' => isset($validated['description']) && trim($validated['description']) !== ''
                ? trim($validated['description'])
                : null,
            'status' => $validated['status'] ?? 'active',
        ]);

        return response()->json([
            'success' => true,
            'message' => 'Machine added successfully.',
            'data' => $machine->loadCount('services'),
        ], 201);
    }

    public function update(Request $request, int $id): JsonResponse
    {
        $machine = Machine::findOrFail($id);

        $validated = $request->validate([
            'category' => ['required', 'string', 'max:150'],
            'name' => ['required', 'string', 'max:150'],
            'description' => ['nullable', 'string', 'max:2000'],
            'status' => ['nullable', Rule::in(['active', 'inactive'])],
        ]);

        $machine->update([
            'category' => trim($validated['category']),
            'name' => trim($validated['name']),
            'description' => isset($validated['description']) && trim($validated['description']) !== ''
                ? trim($validated['description'])
                : null,
            'status' => $validated['status'] ?? $machine->status ?? 'active',
        ]);

        return response()->json([
            'success' => true,
            'message' => 'Machine updated successfully.',
            'data' => $machine->fresh()->loadCount('services'),
        ]);
    }

    public function destroy(int $id): JsonResponse
    {
        $machine = Machine::findOrFail($id);

        $attachedServices = $machine->services()->count();
        if ($attachedServices > 0) {
            return response()->json([
                'success' => false,
                'message' => "Cannot delete Machine '{$machine->name}' because it is attached to {$attachedServices} clinical service(s). Detach it first.",
            ], 422);
        }

        $usedInBookings = DB::table('master_appointment_service_machines')
            ->where('machine_id', $machine->id)
            ->count();
        if ($usedInBookings > 0) {
            return response()->json([
                'success' => false,
                'message' => "Cannot delete Machine '{$machine->name}' because it has historical booking volume records.",
            ], 422);
        }

        $machine->delete();

        return response()->json([
            'success' => true,
            'message' => 'Machine deleted successfully.',
        ]);
    }

    /**
     * Monthly / Yearly Machine Business Volume Report (Admin & SuperAdmin).
     */
    public function report(Request $request): JsonResponse
    {
        $mode = $request->input('mode', 'monthly') === 'yearly' ? 'yearly' : 'monthly';
        $year = max(2020, min(2100, (int) ($request->input('year') ?: now()->year)));
        $month = max(1, min(12, (int) ($request->input('month') ?: now()->month)));
        $machineIdFilter = $request->input('machine_id') ? (int) $request->input('machine_id') : null;

        $user = $request->user();
        $isSuperAdmin = $user && method_exists($user, 'getTable') && $user->getTable() === 'super_admins';
        $clinicIdFilter = $isSuperAdmin
            ? ($request->input('clinic_id') ? (int) $request->input('clinic_id') : null)
            : ($user?->clinic_id ? (int) $user->clinic_id : null);

        $startDate = $mode === 'yearly'
            ? Carbon::create($year, 1, 1)->startOfDay()
            : Carbon::create($year, $month, 1)->startOfDay();
        $endDate = $mode === 'yearly'
            ? Carbon::create($year, 12, 31)->endOfDay()
            : Carbon::create($year, $month, 1)->endOfMonth()->endOfDay();

        $allMachines = Machine::orderBy('category')->orderBy('name')->get();
        $machineStats = [];
        foreach ($allMachines as $m) {
            if ($machineIdFilter && (int) $m->id !== $machineIdFilter) {
                continue;
            }
            $machineStats[$m->id] = [
                'id' => $m->id,
                'name' => $m->name,
                'category' => $m->category,
                'description' => $m->description,
                'status' => $m->status,
                'bookings_count' => 0,
                'total_quantity' => 0,
                'base_volume' => 0.0,
                'gst_volume' => 0.0,
                'total_volume' => 0.0,
            ];
        }

        // Monthly trend buckets (1..12 for yearly) or daily buckets for monthly
        $trend = [];
        if ($mode === 'yearly') {
            for ($m = 1; $m <= 12; $m++) {
                $trend[$m] = [
                    'label' => Carbon::create($year, $m, 1)->format('M'),
                    'month' => $m,
                    'total_volume' => 0.0,
                    'bookings_count' => 0,
                ];
            }
        }

        $packageServices = MasterAppointmentService::with([
            'masterAppointment:id,clinic_id,appointment_date,gst_percentage,status,created_at',
            'machines:id,name,category,status',
            'service:id,name,gst_rate',
            'service.machines:id,name,category,status',
        ])
            ->whereHas('masterAppointment', function ($q) use ($startDate, $endDate, $clinicIdFilter) {
                $q->where(function ($dq) use ($startDate, $endDate) {
                    $dq->whereBetween('appointment_date', [$startDate->toDateString(), $endDate->toDateString()])
                        ->orWhere(function ($cq) use ($startDate, $endDate) {
                            $cq->whereNull('appointment_date')
                                ->whereBetween('created_at', [$startDate, $endDate]);
                        });
                });
                $q->where(function ($sq) {
                    $sq->whereNull('status')->orWhere('status', '!=', 'cancelled');
                });
                if ($clinicIdFilter) {
                    $q->where('clinic_id', $clinicIdFilter);
                }
            })
            ->get();

        $totalUniqueBookings = 0;
        $totalOverallVolume = 0.0;

        foreach ($packageServices as $ps) {
            $attachedMachines = $ps->machines->isNotEmpty()
                ? $ps->machines
                : ($ps->service?->machines ?? collect());

            if ($attachedMachines->isEmpty()) {
                continue;
            }

            $baseVol = round((float) ($ps->service_fee ?? 0), 2);
            $gstVol = $ps->gst_amount !== null
                ? round((float) $ps->gst_amount, 2)
                : round(($baseVol * (float) ($ps->gst_rate ?? $ps->service?->gst_rate ?? $ps->masterAppointment?->gst_percentage ?? 0)) / 100, 2);
            $lineVolume = round($baseVol + $gstVol, 2);
            $qty = max(1, (int) ($ps->quantity ?? 1));

            $apptDate = $ps->masterAppointment?->appointment_date
                ? Carbon::parse($ps->masterAppointment->appointment_date)
                : ($ps->masterAppointment?->created_at ? Carbon::parse($ps->masterAppointment->created_at) : null);

            $creditedAny = false;
            foreach ($attachedMachines as $m) {
                if ($machineIdFilter && (int) $m->id !== $machineIdFilter) {
                    continue;
                }
                if (! isset($machineStats[$m->id])) {
                    $machineStats[$m->id] = [
                        'id' => $m->id,
                        'name' => $m->name,
                        'category' => $m->category,
                        'description' => $m->description ?? null,
                        'status' => $m->status ?? 'active',
                        'bookings_count' => 0,
                        'total_quantity' => 0,
                        'base_volume' => 0.0,
                        'gst_volume' => 0.0,
                        'total_volume' => 0.0,
                    ];
                }

                $machineStats[$m->id]['bookings_count'] += 1;
                $machineStats[$m->id]['total_quantity'] += $qty;
                $machineStats[$m->id]['base_volume'] = round($machineStats[$m->id]['base_volume'] + $baseVol, 2);
                $machineStats[$m->id]['gst_volume'] = round($machineStats[$m->id]['gst_volume'] + $gstVol, 2);
                $machineStats[$m->id]['total_volume'] = round($machineStats[$m->id]['total_volume'] + $lineVolume, 2);
                $creditedAny = true;
            }

            if ($creditedAny) {
                $totalUniqueBookings += 1;
                $totalOverallVolume = round($totalOverallVolume + $lineVolume, 2);
                if ($mode === 'yearly' && $apptDate) {
                    $mNum = (int) $apptDate->month;
                    if (isset($trend[$mNum])) {
                        $trend[$mNum]['total_volume'] = round($trend[$mNum]['total_volume'] + $lineVolume, 2);
                        $trend[$mNum]['bookings_count'] += 1;
                    }
                }
            }
        }

        $machineList = array_values($machineStats);
        usort($machineList, fn ($a, $b) => $b['total_volume'] <=> $a['total_volume']);

        $activeMachinesUsed = count(array_filter($machineList, fn ($m) => $m['bookings_count'] > 0));
        $topMachine = ! empty($machineList) && $machineList[0]['total_volume'] > 0 ? $machineList[0] : null;

        return response()->json([
            'success' => true,
            'data' => [
                'mode' => $mode,
                'year' => $year,
                'month' => $month,
                'machines' => $machineList,
                'monthly_trend' => $mode === 'yearly' ? array_values($trend) : [],
                'summary' => [
                    'total_volume' => $totalOverallVolume,
                    'total_bookings' => $totalUniqueBookings,
                    'active_machines_used' => $activeMachinesUsed,
                    'total_machines' => count($machineList),
                    'top_machine' => $topMachine,
                ],
                'clinics' => $isSuperAdmin ? Clinic::orderBy('name')->get(['id', 'name', 'branch_name', 'clinic_code']) : [],
            ],
        ]);
    }
}
