<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Models\AdminActivityLog;
use App\Models\AppointmentPayment;
use App\Models\AppointmentProduct;
use App\Models\AppointmentSession;
use App\Models\Clinic;
use App\Models\Customer;
use App\Models\InventoryProduct;
use App\Models\InventoryStockLog;
use App\Models\MasterAppointment;
use App\Models\MasterAppointmentService;
use App\Models\OpenBooking;
use App\Models\Payout;
use App\Models\SalesMember;
use App\Models\Service;
use App\Models\ServiceCategory;
use App\Models\Staff;
use App\Models\StaffCommission;
use App\Models\SystemSetting;
use App\Support\StaffPermissionCatalog;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class MasterAppointmentController extends Controller
{
    /**
     * Display a listing of master appointments with filters, search, and session summaries.
     */
    public function index(Request $request): JsonResponse
    {
        $query = MasterAppointment::with([
            'clinic:id,clinic_code,name,branch_name,location,address,city,state,postal_code,phone,email',
            'customer:id,name,mobile,email,gender',
            'salesTeam:id,sales_code,name,email,mobile,department',
            'admin:id,name,email',
            'payments',
            'products.product.category:id,name,slug',
            'products.product.brand:id,name',
            'packageServices' => function ($pq) {
                $pq->with([
                    'staff:id,staff_code,name,department,designation',
                    'service:id,service_category_id,name,price,slots,per_slot_price',
                    'service.category:id,parent_id,name',
                    'service.category.parent:id,name',
                ])->orderBy('id');
            },
            'sessions' => function ($q) {
                $q->with([
                    'staff:id,staff_code,name,department,designation',
                    'executedBy:id,staff_code,name,department,designation',
                    'inventoryProduct:id,product_name,business_unit',
                    'service:id,service_category_id,name,price,slots,per_slot_price',
                    'service.category:id,parent_id,name',
                    'service.category.parent:id,name',
                ])->orderBy('session_number');
            },
        ]);

        // Enforce clinic isolation: Logged-in admin/staff must strictly access appointments of their assigned clinic
        $user = $request->user();
        $clinicInput = $request->input('clinic_id');
        if ($user && ! empty($user->clinic_id)) {
            $query->where('clinic_id', $user->clinic_id);
        } elseif (! empty($clinicInput) && $clinicInput !== 'all') {
            $query->where('clinic_id', $clinicInput);
        }

        // Optional filter by booking_type ('appointment' | 'counselling')
        if ($bookingType = $request->input('booking_type')) {
            if (in_array($bookingType, ['appointment', 'counselling'], true)) {
                $query->where('booking_type', $bookingType);
            }
        }

        // Search by appointment number, customer name/mobile, or sales member name/code
        if ($search = trim((string) $request->input('search'))) {
            $query->where(function ($q) use ($search) {
                $q->where('appointment_number', 'like', "%{$search}%")
                    ->orWhereHas('customer', function ($cq) use ($search) {
                        $cq->where('name', 'like', "%{$search}%")
                            ->orWhere('mobile', 'like', "%{$search}%")
                            ->orWhere('email', 'like', "%{$search}%");
                    })
                    ->orWhereHas('salesTeam', function ($sq) use ($search) {
                        $sq->where('name', 'like', "%{$search}%")
                            ->orWhere('sales_code', 'like', "%{$search}%")
                            ->orWhere('department', 'like', "%{$search}%");
                    })
                    ->orWhereHas('sessions', function ($sesQ) use ($search) {
                        $sesQ->where('treatment_details', 'like', "%{$search}%");
                    });
            });
        }

        // Filter by Customer
        if ($customerId = $request->input('customer_id')) {
            $query->where('customer_id', $customerId);
        }

        // Filter by Sales Team / Sales Member
        if ($salesTeamId = $request->input('sales_team_id')) {
            $query->where('sales_team_id', $salesTeamId);
        }

        // Filter by Date (today, upcoming, previous, preview, or exact date)
        if ($dateFilter = $request->input('date')) {
            $today = Carbon::today()->toDateString();
            if ($dateFilter === 'current' || $dateFilter === 'today') {
                $query->whereDate('appointment_date', $today);
            } elseif ($dateFilter === 'preview' || $dateFilter === 'other') {
                $query->whereDate('appointment_date', '!=', $today);
            } elseif ($dateFilter === 'upcoming') {
                $query->whereDate('appointment_date', '>', $today);
            } elseif ($dateFilter === 'previous') {
                $query->whereDate('appointment_date', '<', $today);
            } elseif (preg_match('/^\d{4}-\d{2}-\d{2}$/', $dateFilter)) {
                $query->whereDate('appointment_date', $dateFilter);
            }
        }

        // Filter for Running Packages (unscheduled slots remain OR pending/in_progress sessions OR no sessions yet)
        if ($request->boolean('running_only')) {
            $this->applyRunningPackageScope($query);
        }

        // Filter by Session Status (e.g. show appointments that have sessions with this status)
        if ($status = $request->input('status')) {
            if ($status !== 'all' && in_array($status, AppointmentSession::ALL_STATUSES, true)) {
                $query->whereHas('sessions', function ($sq) use ($status) {
                    $sq->where('status', $status);
                });
            }
        }

        $perPage = (int) $request->input('per_page', 10);
        $appointments = $query->orderByDesc('appointment_date')
            ->orderByDesc('id')
            ->paginate($perPage);

        // Append session & package slot count statistics to each master appointment
        $appointments->getCollection()->transform(function (MasterAppointment $appt) {
            $sessions = $appt->sessions;
            $products = $appt->products;
            $packageServices = $appt->packageServices;

            // Self-heal BEFORE assigning non-DB virtual attributes so saveQuietly() never includes them
            if ($packageServices->isNotEmpty() || $sessions->isNotEmpty() || $products->isNotEmpty()) {
                $appt->recalculateFees();
            }

            $appt->total_sessions_count = $sessions->count();
            $appt->pending_sessions_count = $sessions->where('status', AppointmentSession::STATUS_PENDING)->count();
            $appt->in_progress_sessions_count = $sessions->where('status', AppointmentSession::STATUS_IN_PROGRESS)->count();
            $appt->completed_sessions_count = $sessions
                ->where('status', AppointmentSession::STATUS_COMPLETED)
                ->sum(function ($ses) use ($packageServices) {
                    $pkgSvc = $ses->master_appointment_service_id
                        ? $packageServices->firstWhere('id', $ses->master_appointment_service_id)
                        : null;

                    return $ses->resolveSlotsConsumed($pkgSvc);
                });
            $appt->cancelled_sessions_count = $sessions->where('status', AppointmentSession::STATUS_CANCELLED)->count();

            $activeSessionsCount = $sessions->where('status', '!=', AppointmentSession::STATUS_CANCELLED)->count();
            if ($packageServices->isNotEmpty()) {
                $totalPurchasedQty = (int) $packageServices->sum(fn($ps) => $ps->resolveQuantity());
                $scheduledPackageQty = (int) $packageServices->sum(function ($ps) use ($sessions) {
                    $psTotal = $ps->resolveQuantity();
                    $slotsPerUnit = max(1, (int) ($ps->service?->slots ?? 1));
                    $completedForPs = $sessions
                        ->where('master_appointment_service_id', $ps->id)
                        ->where('status', AppointmentSession::STATUS_COMPLETED);

                    if ($slotsPerUnit > 1) {
                        $usedSlots = (int) $completedForPs->sum(fn($s) => max(1, (int) ($s->slots_used ?? 1)));
                        return min($psTotal, intdiv($usedSlots, $slotsPerUnit));
                    }

                    $completedQty = (int) $completedForPs->sum(fn($s) => max(1, (int) ($s->quantity_used ?? 1)));

                    return min($psTotal, $completedQty);
                });
                $closedSessionsCount = $appt->completed_sessions_count + $appt->cancelled_sessions_count;
                $appt->total_purchased_slots = $totalPurchasedQty;
                $appt->scheduled_slots_count = $scheduledPackageQty;
                $appt->remaining_slots_count = max(0, $totalPurchasedQty - $scheduledPackageQty);
                $appt->is_running_package = $sessions->isEmpty()
                    || $appt->pending_sessions_count > 0
                    || $appt->in_progress_sessions_count > 0
                    || $totalPurchasedQty > $closedSessionsCount;
            } else {
                $appt->total_purchased_slots = $sessions->count();
                $appt->scheduled_slots_count = $activeSessionsCount;
                $appt->remaining_slots_count = $appt->pending_sessions_count + $appt->in_progress_sessions_count;
                $appt->is_running_package = $sessions->isEmpty()
                    || $appt->pending_sessions_count > 0
                    || $appt->in_progress_sessions_count > 0;
            }

            return $appt;
        });

        return response()->json([
            'success' => true,
            'data' => $appointments,
        ]);
    }

    /**
     * Get aggregate statistics for the dashboard cards.
     */
    public function stats(Request $request): JsonResponse
    {
        $admin = $request->user();
        $adminId = $admin?->id;
        if ($admin && ! empty($admin->clinic_id)) {
            $clinicId = $admin->clinic_id;
        } else {
            $clinicInput = $request->input('clinic_id');
            $clinicId = (! empty($clinicInput) && $clinicInput !== 'all') ? $clinicInput : null;
        }
        $isStaffUser = ($admin instanceof Staff)
            && ! $admin->hasAnyPermission(['packages.directory.view', 'packages.appointments_list.view', 'counselling.view', 'packages.book.create', 'counselling.create']);

        $bookingTypeFilter = $request->input('booking_type');
        $hasBookingTypeFilter = in_array($bookingTypeFilter, ['appointment', 'counselling'], true);
        $runningOnly = $request->boolean('running_only');

        $todayStr = Carbon::today()->toDateString();
        $masterQuery = MasterAppointment::query();
        if ($clinicId) {
            $masterQuery->where('clinic_id', $clinicId);
        }
        if ($hasBookingTypeFilter) {
            $masterQuery->where('booking_type', $bookingTypeFilter);
        }
        if ($runningOnly) {
            $this->applyRunningPackageScope($masterQuery);
        }

        $totalMasterAppointments = $isStaffUser ? 0 : (clone $masterQuery)->count();
        $todayMasterAppointments = $isStaffUser ? 0 : (clone $masterQuery)->whereDate('appointment_date', $todayStr)->count();

        $sessionsQuery = AppointmentSession::whereHas('masterAppointment', function ($mq) use ($clinicId, $hasBookingTypeFilter, $bookingTypeFilter, $runningOnly) {
            if ($clinicId) {
                $mq->where('clinic_id', $clinicId);
            }
            if ($hasBookingTypeFilter) {
                $mq->where('booking_type', $bookingTypeFilter);
            }
            if ($runningOnly) {
                $this->applyRunningPackageScope($mq);
            }
        });

        if ($isStaffUser && $adminId) {
            $sessionsQuery->forStaff($adminId);
        }

        $totalSessions = (clone $sessionsQuery)->count();
        $todaySessions = (clone $sessionsQuery)->whereDate('session_date', $todayStr)
            ->where('status', '!=', AppointmentSession::STATUS_CANCELLED)
            ->count();
        $upcomingSessions = (clone $sessionsQuery)->where('session_date', '>=', $todayStr)
            ->whereIn('status', [AppointmentSession::STATUS_PENDING, AppointmentSession::STATUS_IN_PROGRESS])
            ->count();
        $pendingSessions = (clone $sessionsQuery)->where('status', AppointmentSession::STATUS_PENDING)->count();
        $inProgressSessions = (clone $sessionsQuery)->where('status', AppointmentSession::STATUS_IN_PROGRESS)->count();
        $completedSessions = (clone $sessionsQuery)->where('status', AppointmentSession::STATUS_COMPLETED)->count();
        $cancelledSessions = (clone $sessionsQuery)->where('status', AppointmentSession::STATUS_CANCELLED)->count();

        if ($isStaffUser && $adminId) {
            $todayRevenue = (float) (clone $sessionsQuery)->whereDate('session_date', $todayStr)
                ->where('status', AppointmentSession::STATUS_COMPLETED)
                ->sum('staff_commission');
            $totalRevenue = (float) (clone $sessionsQuery)
                ->where('status', AppointmentSession::STATUS_COMPLETED)
                ->sum('staff_commission');
        } else {
            $todayRevenue = (float) (clone $masterQuery)->whereDate('appointment_date', $todayStr)->sum('appointment_fees');
            $totalRevenue = (float) (clone $masterQuery)->sum('appointment_fees');
        }

        $pkgServiceRows = MasterAppointmentService::with('service:id,slots')
            ->whereIn('master_appointment_id', (clone $masterQuery)->select('id'))
            ->get();
        $totalPurchasedSlots = (int) $pkgServiceRows->sum(fn(MasterAppointmentService $ps) => $ps->resolveQuantity());
        $scheduledPackageSlots = (int) (clone $sessionsQuery)
            ->whereNotNull('master_appointment_service_id')
            ->where('status', AppointmentSession::STATUS_COMPLETED)
            ->get()
            ->sum(fn(AppointmentSession $s) => max(1, (int) ($s->quantity_used ?? 1)));
        $remainingPackageSlots = max(0, $totalPurchasedSlots - $scheduledPackageSlots);

        return response()->json([
            'success' => true,
            'data' => [
                'total_master' => $totalMasterAppointments,
                'today_master' => $todayMasterAppointments,
                'total_sessions' => $totalSessions,
                'today_sessions' => $todaySessions,
                'upcoming_sessions' => $upcomingSessions,
                'pending_sessions' => $pendingSessions,
                'in_progress_sessions' => $inProgressSessions,
                'completed_sessions' => $completedSessions,
                'cancelled_sessions' => $cancelledSessions,
                'today_revenue' => $todayRevenue,
                'total_revenue' => $totalRevenue,
                'total_purchased_slots' => $totalPurchasedSlots,
                'scheduled_slots' => $scheduledPackageSlots,
                'remaining_slots' => $remainingPackageSlots,
                'total_quantities' => $totalPurchasedSlots,
                'used_quantities' => $scheduledPackageSlots,
                'pending_quantities' => $remainingPackageSlots,
            ],
        ]);
    }

    /**
     * Scope query to running (non-finished) appointment packages.
     */
    private function applyRunningPackageScope($query): void
    {
        $query->where('booking_type', 'appointment')
            ->where(function ($rq) {
                $rq->doesntHave('sessions')
                    ->orWhereHas('sessions', function ($sq) {
                        $sq->whereIn('status', [AppointmentSession::STATUS_PENDING, AppointmentSession::STATUS_IN_PROGRESS]);
                    })
                    ->orWhereRaw(
                        '(SELECT COALESCE(SUM(slots), 0) FROM master_appointment_services WHERE master_appointment_services.master_appointment_id = master_appointments.id) > (SELECT COALESCE(SUM(CASE WHEN s.status = ? AND COALESCE(mas.per_slot_fee, sv.per_slot_price, 0) > 0 AND COALESCE(s.consultation_fee, 0) > COALESCE(mas.per_slot_fee, sv.per_slot_price, 0) THEN ROUND(s.consultation_fee / COALESCE(mas.per_slot_fee, sv.per_slot_price)) ELSE 1 END), 0) FROM appointment_sessions s LEFT JOIN master_appointment_services mas ON mas.id = s.master_appointment_service_id LEFT JOIN services sv ON sv.id = s.service_id WHERE s.master_appointment_id = master_appointments.id AND s.status IN (?, ?))',
                        [AppointmentSession::STATUS_COMPLETED, AppointmentSession::STATUS_COMPLETED, AppointmentSession::STATUS_CANCELLED]
                    );
            });
    }

    /**
     * Provide options for searchable dropdowns (Customers, Sales Members, Staff, Inventory Products).
     * Scoped clinic-wise for Staff, Sales Members, and Inventory Products; Customers remain global.
     */
    public function options(Request $request): JsonResponse
    {
        $user = $request->user();
        $clinicId = $user?->clinic_id;

        // Customers remain global across clinics as explicitly requested
        $customers = Customer::where('is_active', true)
            ->select('id', 'name', 'mobile', 'email', 'gender')
            ->orderBy('name')
            ->get();

        $salesQuery = SalesMember::where('status', SalesMember::STATUS_ACTIVE);
        if ($clinicId) {
            $salesQuery->where('clinic_id', $clinicId);
        }
        $salesMembers = $salesQuery
            ->select('id', 'clinic_id', 'sales_code', 'name', 'email', 'mobile', 'department', 'designation')
            ->orderBy('name')
            ->get();

        $staffQuery = Staff::where('is_active', true)
            ->where('status', Staff::STATUS_ACTIVE);
        if ($clinicId) {
            $staffQuery->where('clinic_id', $clinicId);
        }
        $staff = $staffQuery
            ->select('id', 'clinic_id', 'staff_code', 'name', 'email', 'mobile', 'department', 'designation')
            ->orderBy('name')
            ->get();

        // Inventory consumable products remain global across clinics for session consumables selection
        $inventoryProducts = InventoryProduct::consumableInventory()
            ->where('status', 'active')
            ->select('id', 'clinic_id', 'product_name', 'business_unit', 'product_type')
            ->orderBy('product_name')
            ->get();

        $consumableFillersQuery = InventoryProduct::where('status', 'active')
            ->whereHas('category', function ($q) {
                $q->whereIn('product_type', ['Consumable Fillers', 'Consumables Fillers'])
                    ->orWhere('name', 'like', '%filler%')
                    ->orWhere('slug', 'like', '%filler%');
            })
            ->with([
                'category:id,name,slug,product_type',
                'brand:id,name',
            ]);
        if ($clinicId) {
            $consumableFillersQuery->where(function ($q) use ($clinicId) {
                $q->where('clinic_id', $clinicId)->orWhereNull('clinic_id');
            });
        }
        $consumableFillers = $consumableFillersQuery
            ->orderBy('product_name')
            ->get([
                'id',
                'clinic_id',
                'category_id',
                'brand_id',
                'product_name',
                'business_unit',
                'product_unit',
                'quantity',
                'buy_price',
                'mrp',
                'selling_price',
                'product_type',
            ]);

        $servicesTree = ServiceCategory::categories()
            ->where('status', 'active')
            ->with([
                'children' => function ($q) {
                    $q->where('status', 'active')->orderBy('name')->with([
                        'services' => function ($sq) {
                            $sq->where('status', 'active')->orderBy('name');
                        },
                    ]);
                },
            ])
            ->orderBy('name')
            ->get();

        $clinicsQuery = Clinic::where('status', Clinic::STATUS_ACTIVE);
        if ($clinicId) {
            $clinicsQuery->where('id', $clinicId);
        }
        $clinics = $clinicsQuery
            ->select('id', 'name', 'branch_name', 'location', 'clinic_code')
            ->orderBy('name')
            ->get();

        return response()->json([
            'success' => true,
            'data' => [
                'customers' => $customers,
                'sales_teams' => $salesMembers,
                'staff' => $staff,
                'inventory_products' => $inventoryProducts,
                'consumable_fillers' => $consumableFillers,
                'services_tree' => $servicesTree,
                'clinics' => $clinics,
                'service_gst_percentage' => SystemSetting::getServiceGstPercentage(),
            ],
        ]);
    }

    /**
     * Store a new Master Appointment along with unlimited dynamic sessions in a database transaction.
     */
    public function store(Request $request): JsonResponse
    {
        if (is_string($request->input('sessions'))) {
            $decodedSessions = json_decode($request->input('sessions'), true);
            if (is_array($decodedSessions)) {
                $request->merge(['sessions' => $decodedSessions]);
            }
        }
        if (is_string($request->input('package_services'))) {
            $decodedPackageServices = json_decode($request->input('package_services'), true);
            if (is_array($decodedPackageServices)) {
                $request->merge(['package_services' => $decodedPackageServices]);
            }
        }
        if (is_string($request->input('consumable_fillers'))) {
            $decodedFillers = json_decode($request->input('consumable_fillers'), true);
            if (is_array($decodedFillers)) {
                $request->merge(['consumable_fillers' => $decodedFillers]);
            }
        }

        $bookingType = $request->input('booking_type', 'appointment');
        if (! in_array($bookingType, ['appointment', 'counselling'], true)) {
            $bookingType = 'appointment';
        }
        $isCounselling = $bookingType === 'counselling';

        $validated = $request->validate([
            'open_booking_id' => ['nullable', 'integer', 'exists:open_bookings,id'],
            'booking_type' => ['nullable', 'string', 'in:appointment,counselling'],
            'customer_id' => ['required', 'exists:customers,id'],
            'appointment_date' => ['nullable', 'date', 'after_or_equal:today'],
            'sales_team_id' => ['nullable', 'exists:sales_members,id'],
            'sales_commission' => ['nullable', 'numeric', 'min:0'],
            'appointment_fees' => ['required', 'numeric', 'min:0'],
            'subtotal_amount' => ['nullable', 'numeric', 'min:0'],
            'gst_amount' => ['nullable', 'numeric', 'min:0'],
            'is_custom_pricing' => ['nullable', 'boolean'],
            'apply_gst' => ['nullable', 'boolean'],
            'gst_percentage' => ['nullable', 'numeric', 'min:0', 'max:100'],
            'notes' => ['nullable', 'string', 'max:5000'],
            'package_services' => ['required_without_all:sessions,consumable_fillers', 'array', 'min:1'],
            'package_services.*.service_id' => ['required', 'exists:services,id'],
            'package_services.*.quantity' => ['nullable', 'integer', 'min:1'],
            'package_services.*.slots' => ['nullable', 'integer', 'min:1'],
            'package_services.*.unit_price' => ['nullable', 'numeric', 'min:0'],
            'package_services.*.discount' => ['nullable', 'numeric', 'min:0'],
            'package_services.*.gst_rate' => ['nullable', 'numeric', 'min:0', 'max:100'],
            'package_services.*.gst_amount' => ['nullable', 'numeric', 'min:0'],
            'package_services.*.service_fee' => ['required', 'numeric', 'min:0'],
            'package_services.*.staff_id' => ['required', 'exists:staff,id'],
            'package_services.*.treatment_details' => ['nullable', 'string', 'max:5000'],
            'consumable_fillers' => ['nullable', 'array'],
            'consumable_fillers.*.product_id' => ['required', 'integer', 'exists:inventory_products,id'],
            'consumable_fillers.*.quantity' => ['required', 'integer', 'min:1'],
            'consumable_fillers.*.unit_price' => ['nullable', 'numeric', 'min:0'],
            'consumable_fillers.*.discount' => ['nullable', 'numeric', 'min:0'],
            'consumable_fillers.*.notes' => ['nullable', 'string', 'max:500'],
            'sessions' => ['required_without_all:package_services,consumable_fillers', 'array', 'min:1'],
            'sessions.*.service_id' => [$isCounselling ? 'nullable' : 'required', 'exists:services,id'],
            'sessions.*.consultation_fee' => ['required', 'numeric', 'min:0'],
            'sessions.*.treatment_details' => [$isCounselling ? 'required' : 'nullable', 'string', 'max:5000'],
            'sessions.*.session_date' => ['required', 'date', 'after_or_equal:today'],
            'sessions.*.session_time' => ['nullable', 'string', 'max:20'],
            'sessions.*.duration_minutes' => ['nullable', 'integer', 'min:5', 'max:480'],
            'sessions.*.room' => ['nullable', 'string', 'max:100'],
            'sessions.*.request_preference' => ['nullable', 'string', 'max:50'],
            'sessions.*.session_notes' => ['nullable', 'string', 'max:5000'],
            'sessions.*.staff_id' => ['required', 'exists:staff,id'],
            'sessions.*.executed_by_staff_id' => ['nullable', 'exists:staff,id'],
            'sessions.*.staff_commission' => ['nullable', 'numeric', 'min:0'],
            'sessions.*.inventory_product_id' => ['nullable'],
            'sessions.*.inventory_product_ids' => ['nullable', 'array'],
            'sessions.*.inventory_product_ids.*' => ['integer', 'exists:inventory_products,id'],
            'sessions.*.image' => ['nullable'],
        ]);

        // Process mandatory appointment image
        $imagePath = null;
        if ($request->hasFile('image')) {
            $request->validate([
                'image' => ['file', 'mimes:jpeg,png,jpg,webp,gif,bmp,svg', 'max:10240'],
            ], [
                'image.file' => 'The appointment image must be a valid image file.',
                'image.mimes' => 'The appointment image must be a file of type: jpeg, png, jpg, webp, gif, bmp, svg.',
                'image.max' => 'The appointment image size cannot exceed 10MB.',
            ]);
            $imagePath = $request->file('image')->store('appointments', 'public');
        } elseif ($request->filled('image') && is_string($request->input('image')) && str_starts_with($request->input('image'), 'data:image')) {
            $dataUri = $request->input('image');
            if (preg_match('/^data:image\/(\w+);base64,/', $dataUri, $type)) {
                $data = substr($dataUri, strpos($dataUri, ',') + 1);
                $type = strtolower($type[1]);
                $data = base64_decode($data);
                if ($data !== false) {
                    $fileName = 'appointments/' . Str::random(40) . '.' . $type;
                    Storage::disk('public')->put($fileName, $data);
                    $imagePath = $fileName;
                }
            }
        }

        // Appointment/package image is optional
        $today = Carbon::today()->toDateString();
        $now = Carbon::now()->subMinutes(5);
        $apptDate = $validated['appointment_date'] ?? $today;

        foreach (($validated['sessions'] ?? []) as $idx => $sessionData) {
            if ($sessionData['session_date'] < $apptDate) {
                throw ValidationException::withMessages([
                    "sessions.{$idx}.session_date" => ['Session #' . ($idx + 1) . " date ({$sessionData['session_date']}) cannot be earlier than Consultation Date ({$apptDate})."],
                ]);
            }

            if ($sessionData['session_date'] === $today && ! empty($sessionData['session_time'])) {
                try {
                    $timeClean = trim((string) $sessionData['session_time']);
                    $sessionDateTime = Carbon::parse("{$today} {$timeClean}");
                    if ($sessionDateTime->lt($now)) {
                        throw ValidationException::withMessages([
                            "sessions.{$idx}.session_time" => ['Session #' . ($idx + 1) . " time ({$sessionData['session_time']}) is in the past for today."],
                        ]);
                    }
                } catch (\Exception $e) {
                    if ($e instanceof ValidationException) {
                        throw $e;
                    }
                }
            }
        }

        $user = $request->user();
        $clinicId = $user?->clinic_id ?? $request->input('clinic_id') ?? \App\Models\Clinic::orderBy('id')->value('id');

        // Enforce clinic integrity: sales member, staff, and inventory products must belong to the clinic
        if ($clinicId) {
            if (! empty($validated['sales_team_id'])) {
                $salesValid = SalesMember::where('id', $validated['sales_team_id'])
                    ->where('clinic_id', $clinicId)
                    ->exists();
                if (! $salesValid) {
                    throw ValidationException::withMessages([
                        'sales_team_id' => ['Selected sales member does not belong to your assigned clinic.'],
                    ]);
                }
            }

            foreach (($validated['sessions'] ?? []) as $idx => $sData) {
                $staffValid = Staff::where('id', $sData['staff_id'])
                    ->where('clinic_id', $clinicId)
                    ->exists();
                if (! $staffValid) {
                    throw ValidationException::withMessages([
                        "sessions.{$idx}.staff_id" => ['Selected staff member does not belong to your assigned clinic.'],
                    ]);
                }
            }

            foreach (($validated['package_services'] ?? []) as $idx => $psData) {
                $staffValid = Staff::where('id', $psData['staff_id'])
                    ->where('clinic_id', $clinicId)
                    ->exists();
                if (! $staffValid) {
                    throw ValidationException::withMessages([
                        "package_services.{$idx}.staff_id" => ['Selected staff member does not belong to your assigned clinic.'],
                    ]);
                }
            }
        }

        $shouldApplyGst = $request->boolean('apply_gst') || $request->has('gst_percentage');
        $effectiveGstPct = $shouldApplyGst
            ? ($request->filled('gst_percentage')
                ? round(max(0.0, min(100.0, (float) $validated['gst_percentage'])), 2)
                : SystemSetting::getServiceGstPercentage())
            : 0.0;

        $masterAppointment = DB::transaction(function () use ($validated, $request, $imagePath, $clinicId, $bookingType, $apptDate, $effectiveGstPct, $user) {
            $openBooking = null;
            $openBookingId = $validated['open_booking_id'] ?? null;
            if (! empty($openBookingId)) {
                $openBooking = OpenBooking::lockForUpdate()->findOrFail((int) $openBookingId);
                if ($openBooking->status !== OpenBooking::STATUS_ACTIVE) {
                    throw ValidationException::withMessages([
                        'open_booking_id' => [
                            $openBooking->status === OpenBooking::STATUS_CONVERTED
                                ? 'This Open Booking has already been converted to a Package Booking.'
                                : 'This Open Booking has already been refunded and cannot be converted.',
                        ],
                    ]);
                }
                if ($clinicId && ! empty($openBooking->clinic_id) && (int) $openBooking->clinic_id !== (int) $clinicId) {
                    throw ValidationException::withMessages([
                        'open_booking_id' => ['Selected Open Booking belongs to a different clinic branch.'],
                    ]);
                }
                if ((int) $validated['customer_id'] !== (int) $openBooking->customer_id) {
                    throw ValidationException::withMessages([
                        'customer_id' => ['Patient must match the Open Booking patient during conversion.'],
                    ]);
                }
            }

            $appointmentNumber = MasterAppointment::generateUniqueNumber($apptDate, $bookingType);

            $isCustomPricing = ! empty($validated['is_custom_pricing']);
            $finalAppointmentFees = round((float) $validated['appointment_fees'], 2);
            $finalSubtotalAmount = isset($validated['subtotal_amount']) && $validated['subtotal_amount'] !== ''
                ? round((float) $validated['subtotal_amount'], 2)
                : $finalAppointmentFees;
            $finalGstAmount = isset($validated['gst_amount']) && $validated['gst_amount'] !== ''
                ? round((float) $validated['gst_amount'], 2)
                : round(max(0.0, $finalAppointmentFees - $finalSubtotalAmount), 2);

            $master = MasterAppointment::create([
                'clinic_id' => $clinicId,
                'appointment_number' => $appointmentNumber,
                'booking_type' => $bookingType,
                'customer_id' => $validated['customer_id'],
                'appointment_date' => $apptDate,
                'sales_team_id' => $validated['sales_team_id'] ?? null,
                'sales_commission' => $validated['sales_commission'] ?? 0.00,
                'sales_partners' => ($openBooking && is_array($openBooking->sales_partners) && ! empty($openBooking->sales_partners))
                    ? array_values($openBooking->sales_partners)
                    : null,
                'appointment_fees' => $finalAppointmentFees,
                'subtotal_amount' => $finalSubtotalAmount,
                'gst_percentage' => $effectiveGstPct,
                'gst_amount' => $finalGstAmount,
                'is_custom_pricing' => $isCustomPricing,
                'notes' => $validated['notes'] ?? null,
                'image' => $imagePath,
                'admin_id' => StaffPermissionCatalog::resolveAdminForeignId($request->user()),
            ]);

            foreach (($validated['package_services'] ?? []) as $psData) {
                $serviceModel = Service::find($psData['service_id']);
                $qtyCount = max(1, (int) ($psData['quantity'] ?? $psData['slots'] ?? 1));
                $slotsCount = max(1, (int) ($psData['quantity'] ?? $psData['slots'] ?? $serviceModel?->slots ?? 1));
                $serviceFee = (float) ($psData['service_fee'] ?? $serviceModel?->price ?? 0);
                $unitPrice = isset($psData['unit_price']) && $psData['unit_price'] !== ''
                    ? round((float) $psData['unit_price'], 2)
                    : round($serviceFee / $qtyCount, 2);
                $discount = isset($psData['discount']) && $psData['discount'] !== ''
                    ? max(0.0, round((float) $psData['discount'], 2))
                    : 0.0;
                $svcGstRate = isset($psData['gst_rate']) && $psData['gst_rate'] !== ''
                    ? round(max(0.0, min(100.0, (float) $psData['gst_rate'])), 2)
                    : ($serviceModel && $serviceModel->gst_rate !== null
                        ? round((float) $serviceModel->gst_rate, 2)
                        : $effectiveGstPct);
                $svcGstAmount = isset($psData['gst_amount']) && $psData['gst_amount'] !== ''
                    ? round(max(0.0, (float) $psData['gst_amount']), 2)
                    : round(($serviceFee * $svcGstRate) / 100, 2);
                $perSlotFee = round($serviceFee / $slotsCount, 2);

                MasterAppointmentService::create([
                    'master_appointment_id' => $master->id,
                    'service_id' => $psData['service_id'],
                    'staff_id' => $psData['staff_id'],
                    'quantity' => $qtyCount,
                    'slots' => $slotsCount,
                    'unit_price' => $unitPrice,
                    'discount' => $discount,
                    'gst_rate' => $svcGstRate,
                    'gst_amount' => $svcGstAmount,
                    'service_fee' => $serviceFee,
                    'per_slot_fee' => $perSlotFee,
                    'treatment_details' => ! empty(trim((string) ($psData['treatment_details'] ?? '')))
                        ? trim((string) $psData['treatment_details'])
                        : null,
                ]);
            }

            foreach (($validated['consumable_fillers'] ?? []) as $cfData) {
                $qty = (int) $cfData['quantity'];
                $product = InventoryProduct::where('id', $cfData['product_id'])
                    ->lockForUpdate()
                    ->firstOrFail();

                if ($clinicId && ! empty($product->clinic_id) && (int) $product->clinic_id !== (int) $clinicId) {
                    throw ValidationException::withMessages([
                        'consumable_fillers' => ["Product '{$product->product_name}' does not belong to your assigned clinic."],
                    ]);
                }

                $available = (int) ($product->quantity ?? 0);
                if ($qty > $available) {
                    throw ValidationException::withMessages([
                        'consumable_fillers' => ["Insufficient stock for '{$product->product_name}'. Available: {$available}, Requested: {$qty}."],
                    ]);
                }

                $unitPrice = isset($cfData['unit_price']) && $cfData['unit_price'] !== ''
                    ? round((float) $cfData['unit_price'], 2)
                    : round((float) ($product->mrp ?? $product->selling_price ?? $product->buy_price ?? 0), 2);
                $discount = isset($cfData['discount']) && $cfData['discount'] !== ''
                    ? max(0.0, round((float) $cfData['discount'], 2))
                    : 0.0;
                $grossPrice = round($unitPrice * $qty, 2);
                $totalPrice = round(max(0.0, $grossPrice - min($discount, $grossPrice)), 2);

                $product->decrement('quantity', $qty);
                if (! $product->is_used) {
                    $product->is_used = true;
                    $product->saveQuietly();
                }

                InventoryStockLog::create([
                    'product_id' => $product->id,
                    'vendor_id' => null,
                    'admin_id' => StaffPermissionCatalog::resolveRequiredAdminForeignId($request->user(), $product->created_by_admin_id),
                    'customer_id' => $validated['customer_id'],
                    'quantity' => -$qty,
                    'business_unit' => $product->business_unit ?? 'Piece',
                    'buy_price' => $product->buy_price,
                    'mrp' => $unitPrice,
                    'average_price' => $product->average_price,
                    'type' => 'issue',
                    'notes' => "Consumable filler added to Package #{$master->appointment_number}",
                ]);

                AppointmentProduct::create([
                    'master_appointment_id' => $master->id,
                    'inventory_product_id' => $product->id,
                    'product_name' => $product->product_name,
                    'business_unit' => $product->business_unit ?? 'Piece',
                    'quantity' => $qty,
                    'unit_price' => $unitPrice,
                    'total_price' => $totalPrice,
                    'paid_amount' => 0,
                    'admin_id' => StaffPermissionCatalog::resolveAdminForeignId($request->user()),
                    'notes' => ! empty(trim((string) ($cfData['notes'] ?? '')))
                        ? trim((string) $cfData['notes'])
                        : null,
                ]);
            }

            foreach (($validated['sessions'] ?? []) as $i => $sData) {
                $productIds = ! empty($sData['inventory_product_ids'])
                    ? array_map('intval', (array) $sData['inventory_product_ids'])
                    : (! empty($sData['inventory_product_id']) ? [(int) $sData['inventory_product_id']] : []);

                // Process optional session image
                $sessionImagePath = null;
                if ($request->hasFile("session_images.{$i}")) {
                    $sessionImagePath = $request->file("session_images.{$i}")->store('appointment_sessions', 'public');
                } elseif ($request->hasFile("sessions.{$i}.image")) {
                    $sessionImagePath = $request->file("sessions.{$i}.image")->store('appointment_sessions', 'public');
                } elseif (! empty($sData['image']) && is_string($sData['image']) && str_starts_with($sData['image'], 'data:image')) {
                    $sDataUri = $sData['image'];
                    if (preg_match('/^data:image\/(\w+);base64,/', $sDataUri, $sType)) {
                        $sDataDecoded = substr($sDataUri, strpos($sDataUri, ',') + 1);
                        $sTypeStr = strtolower($sType[1]);
                        $sBinary = base64_decode($sDataDecoded);
                        if ($sBinary !== false) {
                            $sFileName = 'appointment_sessions/' . Str::random(40) . '.' . $sTypeStr;
                            Storage::disk('public')->put($sFileName, $sBinary);
                            $sessionImagePath = $sFileName;
                        }
                    }
                }

                AppointmentSession::create([
                    'master_appointment_id' => $master->id,
                    'session_number' => $i + 1,
                    'service_id' => ! empty($sData['service_id']) ? $sData['service_id'] : null,
                    'consultation_fee' => isset($sData['consultation_fee']) && $sData['consultation_fee'] !== '' ? $sData['consultation_fee'] : (! empty($sData['service_price']) ? $sData['service_price'] : null),
                    'treatment_details' => $sData['treatment_details'] ?? '',
                    'image' => $sessionImagePath,
                    'session_date' => $sData['session_date'],
                    'session_time' => ! empty($sData['session_time']) ? $sData['session_time'] : Carbon::now()->format('H:i'),
                    'duration_minutes' => $sData['duration_minutes'] ?? ($serviceModel?->duration_minutes ? max(5, (int) $serviceModel->duration_minutes) : 30),
                    'room' => $sData['room'] ?? null,
                    'request_preference' => $sData['request_preference'] ?? 'Any',
                    'session_notes' => $sData['session_notes'] ?? null,
                    'staff_id' => $sData['staff_id'],
                    'executed_by_staff_id' => ! empty($sData['executed_by_staff_id']) ? $sData['executed_by_staff_id'] : null,
                    'staff_commission' => $sData['staff_commission'] ?? 0,
                    'inventory_product_id' => ! empty($productIds) ? $productIds[0] : null,
                    'inventory_product_ids' => ! empty($productIds) ? $productIds : null,
                    'status' => AppointmentSession::STATUS_PENDING,
                ]);
            }

            if (! $master->is_custom_pricing) {
                $master->recalculateFees();
            }

            if ($openBooking) {
                $this->convertOpenBookingIntoInitialPayment($master, $openBooking, $user);
                $openBooking->status = OpenBooking::STATUS_CONVERTED;
                $openBooking->converted_master_appointment_id = $master->id;
                $openBooking->converted_at = Carbon::now();
                $openBooking->save();
            }

            return $master->load([
                'customer:id,name,mobile,email',
                'salesTeam:id,sales_code,name,department',
                'packageServices.staff:id,staff_code,name,department',
                'packageServices.service.category.parent',
                'products',
                'payments.admin:id,name,email',
                'sessions.staff:id,staff_code,name,department',
                'sessions.executedBy:id,staff_code,name,department',
                'sessions.inventoryProduct:id,product_name',
                'sessions.service.category.parent',
            ]);
        });

        $pkgSvcCount = count($validated['package_services'] ?? []);
        $sessCount = count($validated['sessions'] ?? []);
        $wasConverted = ! empty($validated['open_booking_id']);
        $successMsg = $wasConverted
            ? 'Open Booking converted into Package Booking and Invoice generated successfully.'
            : ($pkgSvcCount > 0 && $sessCount === 0
                ? 'Package booked with '.$pkgSvcCount.' service(s) successfully.'
                : 'Master appointment with '.$sessCount.' session(s) created successfully.');

        return response()->json([
            'success' => true,
            'message' => $successMsg,
            'data' => $masterAppointment,
        ], 201);
    }

    /**
     * Convert an OpenBooking's advance payment into the converted MasterAppointment's
     * first AppointmentPayment (generating the real package invoice/receipt & commission payouts).
     */
    protected function convertOpenBookingIntoInitialPayment(MasterAppointment $master, OpenBooking $openBooking, $admin): ?AppointmentPayment
    {
        $advancePaid = round((float) ($openBooking->paid_amount ?? 0), 2);
        if ($advancePaid <= 0) {
            return null;
        }

        $totalFees = round((float) ($master->appointment_fees ?? 0), 2);
        if ($advancePaid > ($totalFees + 0.01)) {
            throw ValidationException::withMessages([
                'appointment_fees' => [
                    'Package total (₹' . number_format($totalFees, 2) . ') cannot be less than Open Booking advance paid (₹' . number_format($advancePaid, 2) . ').',
                ],
            ]);
        }

        $products = $master->products()->orderBy('id')->get();
        $totalProductFees = (float) $products->sum(fn ($ap) => (float) ($ap->total_price ?? 0.0));
        $totalServiceFees = max(0.0, round($totalFees - $totalProductFees, 2));

        $serviceAmount = min($advancePaid, $totalServiceFees);
        $productAmount = round(max(0.0, $advancePaid - $serviceAmount), 2);
        $paymentDate = $openBooking->booking_date
            ? Carbon::parse($openBooking->booking_date)->toDateString()
            : Carbon::today()->toDateString();
        $paymentMode = $openBooking->payment_mode ?: 'cash';
        $paymentNotes = "Converted from Open Booking #{$openBooking->open_booking_number} (Advance Receipt: {$openBooking->receipt_number})";

        $unallocatedProduct = $productAmount;
        foreach ($products as $ap) {
            $prodTotal = (float) ($ap->total_price ?? 0.0);
            $allocatedForProduct = min($unallocatedProduct, $prodTotal);
            $unallocatedProduct = max(0.0, $unallocatedProduct - $allocatedForProduct);
            $ap->paid_amount = $allocatedForProduct;
            $ap->saveQuietly();
        }

        $effectivePartners = is_array($master->sales_partners) ? $master->sales_partners : [];
        $salesPartnerCommissions = collect($effectivePartners)
            ->filter(fn (array $sp) => ($sp['partner_type'] ?? null) !== 'none'
                && empty($sp['no_commission'])
                && ! empty($sp['partner_id']))
            ->map(function (array $sp) use ($serviceAmount, $productAmount) {
                $servicePct = round((float) ($sp['service_percentage'] ?? $sp['percentage'] ?? 0), 2);
                $productPct = round((float) ($sp['product_percentage'] ?? 0), 2);
                $serviceCommAmt = round(($serviceAmount * $servicePct) / 100, 2);
                $productCommAmt = round(($productAmount * $productPct) / 100, 2);
                $totalCommAmt = round($serviceCommAmt + $productCommAmt, 2);

                return [
                    'session_id' => $sp['session_id'] ?? null,
                    'partner_type' => $sp['partner_type'],
                    'partner_id' => (int) $sp['partner_id'],
                    'name' => $sp['name'] ?? null,
                    'code' => $sp['code'] ?? null,
                    'percentage' => $servicePct,
                    'service_percentage' => $servicePct,
                    'product_percentage' => $productPct,
                    'service_commission_amount' => $serviceCommAmt,
                    'product_commission_amount' => $productCommAmt,
                    'commission_amount' => $totalCommAmt,
                ];
            })
            ->values()
            ->all();

        $receiptNumber = AppointmentPayment::generateReceiptNumber($paymentDate);

        $payment = AppointmentPayment::create([
            'receipt_number' => $receiptNumber,
            'master_appointment_id' => $master->id,
            'admin_id' => StaffPermissionCatalog::resolveAdminForeignId($admin),
            'amount' => $advancePaid,
            'service_amount' => $serviceAmount,
            'product_amount' => $productAmount,
            'service_discount' => 0.00,
            'product_discount' => 0.00,
            'payment_date' => $paymentDate,
            'payment_mode' => $paymentMode,
            'payment_notes' => $paymentNotes,
            'total_appointment_fees' => $totalFees,
            'previous_paid_amount' => 0.00,
            'current_paid_amount' => $advancePaid,
            'balance_remaining' => max(0.0, round($totalFees - $advancePaid, 2)),
            'sales_partner_commissions' => ! empty($salesPartnerCommissions) ? $salesPartnerCommissions : null,
            'session_allocations' => [],
        ]);

        foreach ($salesPartnerCommissions as $sp) {
            if (($sp['partner_type'] ?? null) === 'staff' && (float) ($sp['commission_amount'] ?? 0) > 0) {
                $commAmt = (float) $sp['commission_amount'];
                Payout::create([
                    'payout_number' => Payout::generateUniqueNumber(Payout::TYPE_STAFF),
                    'payout_type' => Payout::TYPE_STAFF,
                    'staff_id' => (int) $sp['partner_id'],
                    'total_amount' => $commAmt,
                    'paid_amount' => 0,
                    'balance_amount' => $commAmt,
                    'amount' => 0,
                    'payout_date' => $paymentDate,
                    'status' => Payout::STATUS_PENDING,
                    'note' => "Commission for {$master->appointment_number} (Receipt {$receiptNumber})",
                ]);
            }
        }

        return $payment;
    }

    /**
     * Display a single master appointment with all sessions and complete details.
     */
    public function show(int $id): JsonResponse
    {
        $master = MasterAppointment::with([
            'clinic:id,clinic_code,name,branch_name,location,address,city,state,postal_code,phone,email',
            'customer',
            'salesTeam',
            'admin:id,name,email',
            'payments.admin:id,name,email',
            'refunds.admin:id,name,email',
            'products.product.category:id,name,slug',
            'products.product.brand:id,name',
            'packageServices' => function ($pq) {
                $pq->with([
                    'staff:id,staff_code,name,department,designation',
                    'service.category.parent',
                ])->orderBy('id');
            },
            'sessions' => function ($q) {
                $q->with([
                    'staff',
                    'executedBy',
                    'inventoryProduct',
                    'service.category.parent',
                    'packageService',
                    'rescheduleHistories.oldStaff',
                    'rescheduleHistories.newStaff',
                ])->orderBy('session_number');
            },
        ])->findOrFail($id);

        $user = request()->user();
        if ($user && ! empty($user->clinic_id) && (int) $master->clinic_id !== (int) $user->clinic_id) {
            return response()->json([
                'message' => 'Unauthorized: This master appointment belongs to a different clinic branch.',
            ], 403);
        }

        if ($master->packageServices->isNotEmpty() || $master->sessions->isNotEmpty() || $master->products->isNotEmpty()) {
            if (! $master->is_custom_pricing) {
                $master->recalculateFees();
            }
        }

        return response()->json([
            'success' => true,
            'data' => $master,
        ]);
    }

    /**
     * Update the master appointment level fields (appointment_date, sales_team_id, appointment_fees, notes).
     */
    public function update(Request $request, int $id): JsonResponse
    {
        $master = MasterAppointment::findOrFail($id);

        $user = $request->user();
        if ($user && ! empty($user->clinic_id) && (int) $master->clinic_id !== (int) $user->clinic_id) {
            return response()->json([
                'message' => 'Unauthorized: This master appointment belongs to a different clinic branch.',
            ], 403);
        }

        $validated = $request->validate([
            'customer_id' => ['sometimes', 'required', 'exists:customers,id'],
            'appointment_date' => ['sometimes', 'required', 'date'],
            'sales_team_id' => ['sometimes', 'required', 'exists:sales_members,id'],
            'sales_commission' => ['sometimes', 'required', 'numeric', 'min:0'],
            'appointment_fees' => ['sometimes', 'required', 'numeric', 'min:0'],
            'notes' => ['nullable', 'string', 'max:5000'],
            'package_services' => ['sometimes', 'array'],
            'package_services.*.id' => ['nullable', 'integer'],
            'package_services.*.service_id' => ['required', 'integer', 'exists:services,id'],
            'package_services.*.staff_id' => ['required', 'integer', 'exists:staff,id'],
            'package_services.*.quantity' => ['required', 'integer', 'min:1'],
            'package_services.*.unit_price' => ['required', 'numeric', 'min:0'],
            'package_services.*.discount' => ['nullable', 'numeric', 'min:0'],
            'package_services.*.gst_rate' => ['nullable', 'numeric', 'min:0', 'max:100'],
            'package_services.*.treatment_details' => ['nullable', 'string', 'max:5000'],
            'removed_standalone_session_ids' => ['sometimes', 'array'],
            'removed_standalone_session_ids.*' => ['integer'],
        ]);

        if ($request->hasFile('image')) {
            $request->validate([
                'image' => ['file', 'mimes:jpeg,png,jpg,webp,gif,bmp,svg', 'max:10240'],
            ], [
                'image.file' => 'The appointment image must be a valid image file.',
                'image.mimes' => 'The appointment image must be of type: jpeg, png, jpg, webp, gif, bmp, svg.',
                'image.max' => 'The appointment image size cannot exceed 10MB.',
            ]);
            if ($master->image && Storage::disk('public')->exists($master->image)) {
                Storage::disk('public')->delete($master->image);
            }
            $validated['image'] = $request->file('image')->store('appointments', 'public');
        } elseif ($request->filled('image') && is_string($request->input('image')) && str_starts_with($request->input('image'), 'data:image')) {
            $dataUri = $request->input('image');
            if (preg_match('/^data:image\/(\w+);base64,/', $dataUri, $type)) {
                $data = substr($dataUri, strpos($dataUri, ',') + 1);
                $type = strtolower($type[1]);
                $data = base64_decode($data);
                if ($data !== false) {
                    if ($master->image && Storage::disk('public')->exists($master->image)) {
                        Storage::disk('public')->delete($master->image);
                    }
                    $fileName = 'appointments/' . Str::random(40) . '.' . $type;
                    Storage::disk('public')->put($fileName, $data);
                    $validated['image'] = $fileName;
                }
            }
        }

        $master = DB::transaction(function () use ($master, $request, $validated) {
            $lockedMaster = MasterAppointment::lockForUpdate()->findOrFail($master->id);

            $masterFields = collect($validated)->only([
                'customer_id',
                'appointment_date',
                'sales_team_id',
                'sales_commission',
                'appointment_fees',
                'notes',
                'image',
            ])->all();

            if (! empty($masterFields)) {
                $lockedMaster->update($masterFields);
            }

            $removedSessionIds = [];
            $servicesModified = false;

            // Helper to clean up a removable pending/unused session & any commission/biz_volume references
            $cleanupSession = function (AppointmentSession $session) use ($lockedMaster, &$removedSessionIds) {
                $removedSessionIds[] = (int) $session->id;

                if ((float) ($session->biz_volume ?? 0) > 0) {
                    $partners = is_array($lockedMaster->sales_partners) ? $lockedMaster->sales_partners : [];
                    $sessPartners = array_values(array_filter(
                        $partners,
                        fn($sp) => (int) ($sp['session_id'] ?? 0) === (int) $session->id
                    ));
                    $effectiveBizPartners = ! empty($sessPartners)
                        ? $sessPartners
                        : array_values(array_filter($partners, fn($sp) => ($sp['session_id'] ?? null) === null));

                    $slotFee = (float) ($session->consultation_fee ?? 0);
                    foreach ($effectiveBizPartners as $sp) {
                        if (($sp['partner_type'] ?? null) === 'none' || ! empty($sp['no_commission']) || empty($sp['partner_id'])) {
                            continue;
                        }
                        $pct = (float) ($sp['service_percentage'] ?? $sp['percentage'] ?? 0);
                        $bizAmt = round(($slotFee * $pct) / 100, 2);
                        if ($bizAmt > 0) {
                            Staff::where('id', (int) $sp['partner_id'])
                                ->where('biz_volume', '>=', $bizAmt)
                                ->decrement('biz_volume', $bizAmt);
                        }
                    }
                }

                StaffCommission::where('appointment_session_id', $session->id)->delete();
                if ($session->image && Storage::disk('public')->exists($session->image)) {
                    Storage::disk('public')->delete($session->image);
                }
                $session->rescheduleHistories()->delete();
                $session->delete();
            };

            if ($request->has('package_services') && $lockedMaster->booking_type !== 'counselling') {
                $servicesModified = true;
                $packageServicesInput = $validated['package_services'] ?? [];
                $existingPkgServices = MasterAppointmentService::where('master_appointment_id', $lockedMaster->id)
                    ->with(['sessions.service', 'service'])
                    ->get()
                    ->keyBy('id');

                if (! empty($lockedMaster->clinic_id)) {
                    foreach ($packageServicesInput as $idx => $psData) {
                        $staffValid = Staff::where('id', $psData['staff_id'])
                            ->where('clinic_id', $lockedMaster->clinic_id)
                            ->exists();
                        if (! $staffValid) {
                            throw ValidationException::withMessages([
                                "package_services.{$idx}.staff_id" => ['Selected staff member does not belong to this clinic branch.'],
                            ]);
                        }
                    }
                }

                $submittedIds = collect($packageServicesInput)
                    ->pluck('id')
                    ->filter()
                    ->map(fn($v) => (int) $v)
                    ->all();

                // 1. Remove package services omitted from payload (only if pending & 0 qty used)
                foreach ($existingPkgServices as $existingId => $existingPs) {
                    if (in_array((int) $existingId, $submittedIds, true)) {
                        continue;
                    }

                    $hasUsedOrNonPending = $existingPs->sessions->contains(function (AppointmentSession $s) {
                        if ($s->status === AppointmentSession::STATUS_CANCELLED) {
                            return false;
                        }
                        if ($s->status !== AppointmentSession::STATUS_PENDING) {
                            return true;
                        }
                        return (int) ($s->quantity_used ?? 0) > 0 || (int) ($s->slots_used ?? 0) > 0;
                    });

                    if ($hasUsedOrNonPending) {
                        $svcName = $existingPs->service?->name ?? $existingPs->treatment_details ?? "Service #{$existingId}";
                        throw ValidationException::withMessages([
                            'package_services' => ["Cannot remove '{$svcName}' because it is already in progress/completed or has used quantity."],
                        ]);
                    }

                    foreach ($existingPs->sessions as $session) {
                        $cleanupSession($session);
                    }
                    $existingPs->delete();
                }

                // 2. Update existing or create new package services
                foreach ($packageServicesInput as $psData) {
                    $serviceModel = Service::findOrFail($psData['service_id']);
                    $slotsPerUnit = max(1, (int) ($serviceModel->slots ?? 1));
                    $newQty = max(1, (int) $psData['quantity']);
                    $unitPrice = round((float) $psData['unit_price'], 2);
                    $gross = round($unitPrice * $newQty, 2);
                    $discount = round(min($gross, max(0.0, (float) ($psData['discount'] ?? 0))), 2);
                    $serviceFee = round(max(0.0, $gross - $discount), 2);
                    $gstRate = isset($psData['gst_rate']) && $psData['gst_rate'] !== null && $psData['gst_rate'] !== ''
                        ? round(max(0.0, min(100.0, (float) $psData['gst_rate'])), 2)
                        : round((float) ($serviceModel->gst_rate ?? $lockedMaster->gst_percentage ?? 0), 2);
                    $gstAmount = round(($serviceFee * $gstRate) / 100, 2);
                    $perSlotFee = round($serviceFee / max(1, $newQty * $slotsPerUnit), 2);
                    $treatmentDetails = ! empty(trim((string) ($psData['treatment_details'] ?? '')))
                        ? trim((string) $psData['treatment_details'])
                        : ($serviceModel->name ?? null);

                    if (! empty($psData['id'])) {
                        /** @var MasterAppointmentService|null $existingPs */
                        $existingPs = $existingPkgServices->get((int) $psData['id']);
                        if (! $existingPs) {
                            throw ValidationException::withMessages([
                                'package_services' => ['Invalid package service reference.'],
                            ]);
                        }

                        $completedSessions = $existingPs->sessions->where('status', AppointmentSession::STATUS_COMPLETED);
                        if ($slotsPerUnit > 1) {
                            $usedSlotsPool = (int) $completedSessions->sum(fn(AppointmentSession $s) => max(1, (int) ($s->slots_used ?? 1)));
                            $minQty = $usedSlotsPool > 0 ? max(1, (int) ceil($usedSlotsPool / $slotsPerUnit)) : 0;
                        } else {
                            $minQty = (int) $completedSessions->sum(fn(AppointmentSession $s) => max(1, (int) ($s->quantity_used ?? 1)));
                        }

                        if ($newQty < $minQty) {
                            throw ValidationException::withMessages([
                                'package_services' => ["Quantity for '{$serviceModel->name}' cannot be less than already used quantity ({$minQty})."],
                            ]);
                        }

                        $oldPerSlotFee = (float) ($existingPs->per_slot_fee ?? 0);

                        $existingPs->update([
                            'service_id' => $serviceModel->id,
                            'staff_id' => (int) $psData['staff_id'],
                            'quantity' => $newQty,
                            'slots' => $newQty,
                            'unit_price' => $unitPrice,
                            'discount' => $discount,
                            'gst_rate' => $gstRate,
                            'gst_amount' => $gstAmount,
                            'service_fee' => $serviceFee,
                            'per_slot_fee' => $perSlotFee,
                            'treatment_details' => $treatmentDetails,
                        ]);

                        // If per_slot_fee changed on a service with completed sessions, resync session biz_volume & staff.biz_volume
                        if (abs($oldPerSlotFee - $perSlotFee) > 0.009 && $completedSessions->isNotEmpty()) {
                            $partners = is_array($lockedMaster->sales_partners) ? $lockedMaster->sales_partners : [];
                            foreach ($completedSessions as $cs) {
                                $unitsInSession = $slotsPerUnit > 1
                                    ? max(1, (int) ($cs->slots_used ?? 1))
                                    : max(1, (int) ($cs->quantity_used ?? 1));
                                $newSessionFee = round($perSlotFee * $unitsInSession, 2);
                                $oldBiz = (float) ($cs->biz_volume ?? 0);

                                $sessPartners = array_values(array_filter(
                                    $partners,
                                    fn($sp) => (int) ($sp['session_id'] ?? 0) === (int) $cs->id
                                ));
                                $effectiveBizPartners = ! empty($sessPartners)
                                    ? $sessPartners
                                    : array_values(array_filter($partners, fn($sp) => ($sp['session_id'] ?? null) === null));

                                $newBizTotal = 0.0;
                                if ($oldBiz > 0 || ! empty($effectiveBizPartners)) {
                                    $oldSessionFee = (float) ($cs->consultation_fee ?? 0);
                                    foreach ($effectiveBizPartners as $sp) {
                                        if (($sp['partner_type'] ?? null) === 'none' || ! empty($sp['no_commission']) || empty($sp['partner_id'])) {
                                            continue;
                                        }
                                        $pct = (float) ($sp['service_percentage'] ?? $sp['percentage'] ?? 0);
                                        $oldPartnerBiz = $oldBiz > 0 ? round(($oldSessionFee * $pct) / 100, 2) : 0.0;
                                        $newPartnerBiz = round(($newSessionFee * $pct) / 100, 2);
                                        $delta = round($newPartnerBiz - $oldPartnerBiz, 2);
                                        if ($oldBiz > 0 && abs($delta) > 0.009) {
                                            if ($delta > 0) {
                                                Staff::where('id', (int) $sp['partner_id'])->increment('biz_volume', $delta);
                                            } else {
                                                Staff::where('id', (int) $sp['partner_id'])
                                                    ->where('biz_volume', '>=', abs($delta))
                                                    ->decrement('biz_volume', abs($delta));
                                            }
                                        }
                                        $newBizTotal += $newPartnerBiz;
                                    }
                                }

                                $cs->update([
                                    'consultation_fee' => $newSessionFee,
                                    'biz_volume' => $oldBiz > 0 ? round($newBizTotal, 2) : $cs->biz_volume,
                                ]);
                            }
                        }
                    } else {
                        MasterAppointmentService::create([
                            'master_appointment_id' => $lockedMaster->id,
                            'service_id' => $serviceModel->id,
                            'staff_id' => (int) $psData['staff_id'],
                            'quantity' => $newQty,
                            'slots' => $newQty,
                            'unit_price' => $unitPrice,
                            'discount' => $discount,
                            'gst_rate' => $gstRate,
                            'gst_amount' => $gstAmount,
                            'service_fee' => $serviceFee,
                            'per_slot_fee' => $perSlotFee,
                            'treatment_details' => $treatmentDetails,
                        ]);
                    }
                }
            }

            // 3. Handle removal of pending standalone sessions (for legacy appointments without packageServices)
            if (! empty($validated['removed_standalone_session_ids'])) {
                $servicesModified = true;
                $standaloneIds = array_map('intval', $validated['removed_standalone_session_ids']);
                $standaloneToRemove = AppointmentSession::where('master_appointment_id', $lockedMaster->id)
                    ->whereNull('master_appointment_service_id')
                    ->whereIn('id', $standaloneIds)
                    ->get();

                foreach ($standaloneToRemove as $s) {
                    if ($s->status !== AppointmentSession::STATUS_PENDING || (int) ($s->quantity_used ?? 0) > 0 || (int) ($s->slots_used ?? 0) > 0) {
                        throw ValidationException::withMessages([
                            'removed_standalone_session_ids' => ["Cannot remove session #{$s->session_number} because it is not pending or already has used quantity."],
                        ]);
                    }
                    $cleanupSession($s);
                }
            }

            // 4. Remove any deleted session_id references from master->sales_partners & payments->sales_partner_commissions
            if (! empty($removedSessionIds)) {
                $partners = is_array($lockedMaster->sales_partners) ? $lockedMaster->sales_partners : [];
                if (! empty($partners)) {
                    $lockedMaster->sales_partners = array_values(array_filter(
                        $partners,
                        fn($sp) => ! isset($sp['session_id']) || ! in_array((int) $sp['session_id'], $removedSessionIds, true)
                    ));
                    $lockedMaster->saveQuietly();
                }

                $payments = $lockedMaster->payments()->get();
                foreach ($payments as $pmt) {
                    $commRows = is_array($pmt->sales_partner_commissions) ? $pmt->sales_partner_commissions : [];
                    if (! empty($commRows)) {
                        $filtered = array_values(array_filter(
                            $commRows,
                            fn($sp) => ! isset($sp['session_id']) || ! in_array((int) $sp['session_id'], $removedSessionIds, true)
                        ));
                        if (count($filtered) !== count($commRows)) {
                            $pmt->sales_partner_commissions = ! empty($filtered) ? $filtered : null;
                            $pmt->saveQuietly();
                        }
                    }
                }
            }

            // 5. Recalculate MasterAppointment financial totals when services were modified
            if ($servicesModified) {
                $lockedMaster->load(['packageServices', 'sessions.service', 'products', 'payments']);
                $serviceSubtotal = 0.0;
                $serviceGst = 0.0;

                foreach ($lockedMaster->packageServices as $ps) {
                    $serviceSubtotal += (float) ($ps->service_fee ?? 0);
                    $serviceGst += (float) ($ps->gst_amount ?? 0);
                }

                $standaloneSessions = $lockedMaster->sessions->whereNull('master_appointment_service_id')
                    ->where('status', '!=', AppointmentSession::STATUS_CANCELLED);
                $masterGstPct = max(0.0, (float) ($lockedMaster->gst_percentage ?? 0));
                foreach ($standaloneSessions as $ss) {
                    $ssFee = $ss->consultation_fee !== null && (float) $ss->consultation_fee >= 0
                        ? (float) $ss->consultation_fee
                        : (float) ($ss->service?->price ?? $ss->payment_amount ?? 0);
                    $serviceSubtotal += $ssFee;
                    $serviceGst += round(($ssFee * $masterGstPct) / 100, 2);
                }

                $productFee = (float) $lockedMaster->products->sum('total_price');
                $newSubtotal = round($serviceSubtotal + $productFee, 2);
                $newGst = round($serviceGst, 2);
                $newTotalFees = round($newSubtotal + $newGst, 2);

                $lockedMaster->subtotal_amount = $newSubtotal;
                $lockedMaster->gst_amount = $newGst;
                $lockedMaster->appointment_fees = $newTotalFees;
                $lockedMaster->saveQuietly();

                // Sync latest payment ledger balance_remaining & total_appointment_fees if payments exist
                $latestPayment = $lockedMaster->payments->first();
                if ($latestPayment) {
                    $totalSettled = (float) $lockedMaster->total_paid + (float) $lockedMaster->total_discount;
                    $latestPayment->total_appointment_fees = $newTotalFees;
                    $latestPayment->balance_remaining = max(0.0, round($newTotalFees - $totalSettled, 2));
                    $latestPayment->saveQuietly();
                }
            }

            return $lockedMaster;
        });

        return response()->json([
            'success' => true,
            'message' => 'Master appointment details updated successfully.',
            'data' => $master->fresh([
                'customer',
                'salesTeam',
                'packageServices.service.category.parent',
                'packageServices.staff:id,staff_code,name,department,designation',
                'sessions.staff',
                'sessions.service',
            ]),
        ]);
    }

    /**
     * Delete a master appointment and all its child sessions.
     */
    public function destroy(int $id): JsonResponse
    {
        $master = MasterAppointment::find($id);

        if (! $master) {
            return response()->json([
                'success' => true,
                'message' => 'Master appointment already removed.',
            ]);
        }

        $user = request()->user();
        if ($user && ! empty($user->clinic_id) && (int) $master->clinic_id !== (int) $user->clinic_id) {
            return response()->json([
                'message' => 'Unauthorized: This master appointment belongs to a different clinic branch.',
            ], 403);
        }

        DB::transaction(function () use ($master) {
            foreach ($master->sessions as $session) {
                if ($session->image && Storage::disk('public')->exists($session->image)) {
                    Storage::disk('public')->delete($session->image);
                }
                $session->rescheduleHistories()->delete();
                $session->delete();
            }

            if ($master->image && Storage::disk('public')->exists($master->image)) {
                Storage::disk('public')->delete($master->image);
            }

            $master->delete();
        });

        return response()->json([
            'success' => true,
            'message' => 'Master appointment and its sessions deleted successfully.',
        ]);
    }

    /**
     * Get receipt data for a master appointment.
     */
    public function receipt(Request $request, int $id): JsonResponse
    {
        $master = MasterAppointment::with(MasterAppointment::receiptRelations())->findOrFail($id);

        $user = $request->user();
        if ($user && ! empty($user->clinic_id) && (int) $master->clinic_id !== (int) $user->clinic_id) {
            return response()->json([
                'message' => 'Unauthorized: This master appointment belongs to a different clinic branch.',
            ], 403);
        }

        if ($master->packageServices->isNotEmpty() || $master->sessions->isNotEmpty() || $master->products->isNotEmpty()) {
            if (! $master->is_custom_pricing) {
                $master->recalculateFees();
            }
        }

        $admin = $request->user();
        if ($admin) {
            AdminActivityLog::record(
                'admin',
                $admin->id,
                'master_appointment_receipt_viewed',
                "Admin '{$admin->name}' generated receipt for Master Appointment #{$master->appointment_number}.",
                $request
            );
        }

        $payment = null;
        if ($paymentId = $request->input('payment_id')) {
            $payment = AppointmentPayment::with('admin:id,name,email')
                ->where('master_appointment_id', $master->id)
                ->find($paymentId);
        }

        return response()->json([
            'success' => true,
            'data' => [
                'receipt_number' => $payment?->receipt_number ?: ('RCP-M' . str_pad((string) $master->id, 5, '0', STR_PAD_LEFT)),
                'receipt_date' => Carbon::now()->toIso8601String(),
                'appointment' => $master,
                'payment' => $payment,
            ],
        ]);
    }

    /**
     * Collect / record a patient payment for a master appointment.
     * Automatically applies FIFO sequential allocation across sessions.
     */
    public function addSalesPartner(Request $request, int $id): JsonResponse
    {
        $masterAppointment = MasterAppointment::findOrFail($id);

        if ($masterAppointment->payments()->exists()) {
            return response()->json([
                'status' => false,
                'message' => 'Commission configuration is locked once the first payment has been recorded.',
            ], 422);
        }

        $validated = $request->validate([
            'session_id' => ['nullable', 'integer'],
            'apply_to_all' => ['nullable', 'boolean'],
            'partner_type' => ['required', 'string', 'in:sales_team,staff'],
            'partner_id' => ['required', 'integer', 'min:1'],
            'name' => ['nullable', 'string', 'max:255'],
            'code' => ['nullable', 'string', 'max:100'],
            'service_percentage' => ['required', 'numeric', 'min:1', 'max:100'],
            'product_percentage' => ['nullable', 'numeric', 'min:0', 'max:100'],
        ]);

        $partners = is_array($masterAppointment->sales_partners) ? $masterAppointment->sales_partners : [];
        $applyToAll = $request->boolean('apply_to_all');
        $reqSessionId = isset($validated['session_id']) ? (int) $validated['session_id'] : null;

        if ($applyToAll) {
            $targetSessionIds = $masterAppointment->sessions()
                ->where('status', '!=', AppointmentSession::STATUS_CANCELLED)
                ->pluck('id')
                ->map(fn($sid) => (int) $sid)
                ->values()
                ->all();
            if (empty($targetSessionIds)) {
                $targetSessionIds = [$reqSessionId];
            }
        } else {
            $targetSessionIds = [$reqSessionId];
        }

        $newPct = round((float) ($validated['service_percentage'] ?? 0), 2);
        $newProdPct = round((float) ($validated['product_percentage'] ?? 0), 2);

        // Validate across all target sessions before mutating
        $sessionsAdded = 0;
        foreach ($targetSessionIds as $targetSid) {
            $alreadyExists = collect($partners)->contains(function ($existing) use ($targetSid, $validated) {
                $existingSid = isset($existing['session_id']) ? (int) $existing['session_id'] : null;

                return $existingSid === $targetSid
                    && ($existing['partner_type'] ?? null) === $validated['partner_type']
                    && (int) ($existing['partner_id'] ?? 0) === (int) $validated['partner_id'];
            });

            if ($alreadyExists) {
                if (! $applyToAll) {
                    return response()->json([
                        'status' => false,
                        'message' => 'This partner is already added for this service.',
                    ], 422);
                }
                continue;
            }

            $existingPctSum = collect($partners)
                ->filter(function ($p) use ($targetSid) {
                    $sid = isset($p['session_id']) ? (int) $p['session_id'] : null;

                    return $sid === $targetSid
                        && ($p['partner_type'] ?? null) !== 'none'
                        && empty($p['no_commission']);
                })
                ->sum(fn($p) => (float) ($p['service_percentage'] ?? 0));

            if ($existingPctSum + $newPct > 100) {
                return response()->json([
                    'status' => false,
                    'message' => 'Total commission cannot exceed 100% for this service.',
                ], 422);
            }
            $sessionsAdded++;
        }

        if ($applyToAll && $sessionsAdded === 0) {
            return response()->json([
                'status' => false,
                'message' => 'This partner is already added for all services in this package.',
            ], 422);
        }

        // Remove any "no_commission" / "none" placeholder for target sessions, then append partner
        $partners = array_values(array_filter($partners, function ($existing) use ($targetSessionIds) {
            $existingSid = isset($existing['session_id']) ? (int) $existing['session_id'] : null;
            $isNoneMarker = ($existing['partner_type'] ?? null) === 'none' || ! empty($existing['no_commission']);

            return ! ($isNoneMarker && in_array($existingSid, $targetSessionIds, true));
        }));

        foreach ($targetSessionIds as $targetSid) {
            $alreadyExists = collect($partners)->contains(function ($existing) use ($targetSid, $validated) {
                $existingSid = isset($existing['session_id']) ? (int) $existing['session_id'] : null;

                return $existingSid === $targetSid
                    && ($existing['partner_type'] ?? null) === $validated['partner_type']
                    && (int) ($existing['partner_id'] ?? 0) === (int) $validated['partner_id'];
            });
            if ($alreadyExists) {
                continue;
            }

            $partners[] = [
                'session_id' => $targetSid,
                'partner_type' => $validated['partner_type'],
                'partner_id' => (int) $validated['partner_id'],
                'name' => $validated['name'] ?? null,
                'code' => $validated['code'] ?? null,
                'service_percentage' => $newPct,
                'product_percentage' => $newProdPct,
            ];
        }

        $masterAppointment->sales_partners = array_values($partners);
        $masterAppointment->save();

        return response()->json([
            'status' => true,
            'message' => 'Partner added successfully.',
            'data' => $masterAppointment->sales_partners,
        ]);
    }

    public function setNoCommission(Request $request, int $id): JsonResponse
    {
        $masterAppointment = MasterAppointment::findOrFail($id);

        if ($masterAppointment->payments()->exists()) {
            return response()->json([
                'status' => false,
                'message' => 'Commission configuration is locked once the first payment has been recorded.',
            ], 422);
        }

        $validated = $request->validate([
            'session_id' => ['nullable', 'integer'],
            'apply_to_all' => ['nullable', 'boolean'],
        ]);

        $applyToAll = $request->boolean('apply_to_all');
        $reqSessionId = isset($validated['session_id']) ? (int) $validated['session_id'] : null;

        if ($applyToAll) {
            $targetSessionIds = $masterAppointment->sessions()
                ->where('status', '!=', AppointmentSession::STATUS_CANCELLED)
                ->pluck('id')
                ->map(fn($sid) => (int) $sid)
                ->values()
                ->all();
            if (empty($targetSessionIds)) {
                $targetSessionIds = [$reqSessionId];
            }
        } else {
            $targetSessionIds = [$reqSessionId];
        }

        $partners = is_array($masterAppointment->sales_partners) ? $masterAppointment->sales_partners : [];
        $partners = array_values(array_filter($partners, function ($existing) use ($targetSessionIds) {
            $existingSid = isset($existing['session_id']) ? (int) $existing['session_id'] : null;

            return ! in_array($existingSid, $targetSessionIds, true);
        }));

        foreach ($targetSessionIds as $targetSid) {
            $partners[] = [
                'session_id' => $targetSid,
                'partner_type' => 'none',
                'partner_id' => 0,
                'no_commission' => true,
                'name' => "No Staff's Commission",
                'code' => null,
                'service_percentage' => 0,
                'product_percentage' => 0,
            ];
        }

        $masterAppointment->sales_partners = array_values($partners);
        $masterAppointment->save();

        return response()->json([
            'status' => true,
            'message' => 'No commission saved successfully.',
            'data' => $masterAppointment->sales_partners,
        ]);
    }

    public function removeSalesPartner(Request $request, int $id, int $index): JsonResponse
    {
        $masterAppointment = MasterAppointment::findOrFail($id);

        if ($masterAppointment->payments()->exists()) {
            return response()->json([
                'status' => false,
                'message' => 'Commission configuration is locked once the first payment has been recorded.',
            ], 422);
        }

        $partners = is_array($masterAppointment->sales_partners) ? $masterAppointment->sales_partners : [];
        if (array_key_exists($index, $partners)) {
            array_splice($partners, $index, 1);
            $masterAppointment->sales_partners = array_values($partners);
            $masterAppointment->save();
        }

        return response()->json([
            'status' => true,
            'message' => 'Partner removed successfully.',
            'data' => $masterAppointment->sales_partners ?? [],
        ]);
    }

    public function collectPayment(Request $request, int $id): JsonResponse
    {
        $validated = $request->validate([
            'amount' => ['nullable', 'numeric', 'min:0'],
            'service_amount' => ['nullable', 'numeric', 'min:0'],
            'product_amount' => ['nullable', 'numeric', 'min:0'],
            'service_discount' => ['nullable', 'numeric', 'min:0'],
            'product_discount' => ['nullable', 'numeric', 'min:0'],
            'payment_date' => ['nullable', 'date'],
            'payment_mode' => ['required', 'string', 'max:50'],
            'payment_notes' => ['nullable', 'string', 'max:1000'],
            'sales_partners' => ['nullable', 'array'],
            'sales_partners.*.session_id' => ['nullable', 'integer'],
            'sales_partners.*.partner_type' => ['required_with:sales_partners', 'string', 'in:sales_team,staff'],
            'sales_partners.*.partner_id' => ['required_with:sales_partners', 'integer', 'min:1'],
            'sales_partners.*.name' => ['nullable', 'string', 'max:255'],
            'sales_partners.*.code' => ['nullable', 'string', 'max:100'],
            'sales_partners.*.percentage' => ['nullable', 'numeric', 'min:0', 'max:100'],
            'sales_partners.*.service_percentage' => ['nullable', 'numeric', 'min:0', 'max:100'],
            'sales_partners.*.product_percentage' => ['nullable', 'numeric', 'min:0', 'max:100'],
        ]);

        $master = MasterAppointment::with([
            'clinic',
            'customer',
            'salesTeam',
            'admin:id,name,email',
            'payments.admin:id,name,email',
            'refunds.admin:id,name,email',
            'products.product.category:id,name,slug',
            'products.product.brand:id,name',
            'sessions' => function ($q) {
                $q->with([
                    'staff:id,staff_code,name,department,designation',
                    'executedBy:id,staff_code,name,department,designation',
                    'service:id,service_category_id,name,price',
                ])->orderBy('session_number');
            },
            'payments',
        ])->findOrFail($id);

        $admin = $request->user();
        if ($admin && ! empty($admin->clinic_id) && (int) $master->clinic_id !== (int) $admin->clinic_id) {
            return response()->json([
                'message' => 'Unauthorized: This master appointment belongs to a different clinic branch.',
            ], 403);
        }

        $totalFees = (float) $master->recalculateFees();
        $sessions = $master->sessions()->with('service')->orderBy('session_number')->get();

        // if ($master->booking_type !== 'counselling' && $sessions->count() > 0 && ! $sessions->contains('status', 'completed')) {
        //     return response()->json([
        //         'success' => false,
        //         'message' => 'At least one service must be completed before collecting payment.',
        //     ], 422);
        // }

        // if ($master->booking_type !== 'counselling' && $sessions->count() > 0) {
        //     $completedServiceFees = (float) $sessions->where('status', '!=', 'cancelled')->sum(
        //         fn ($s) => (float) ($s->consultation_fee ?? $s->service?->price ?? 0.0)
        //     );
        //     $completedServicePaid = (float) $sessions->where('status', '!=', 'cancelled')->sum(
        //         fn ($s) => (float) ($s->payment_amount ?? 0.0)
        //     );
        //     $completedServiceRemaining = max(0.0, round($completedServiceFees - $completedServicePaid, 2));
        //     $reqServiceSettled = (float) ($validated['service_amount'] ?? $validated['amount'] ?? 0) + (float) ($validated['service_discount'] ?? 0);
        //     if ($reqServiceSettled > $completedServiceRemaining + 0.009) {
        //         return response()->json([
        //             'success' => false,
        //             'message' => "Payment cannot exceed the remaining balance of completed services (₹{$completedServiceRemaining}).",
        //         ], 422);
        //     }
        // }
        $products = $master->products()->orderBy('id')->get();

        $totalProductFees = (float) $products->sum(fn($ap) => (float) ($ap->total_price ?? 0.0));
        $totalServiceFees = max(0.0, round($totalFees - $totalProductFees, 2));

        $previousSessionSettled = (float) $sessions->sum(fn($s) => (float) ($s->payment_amount ?? 0.0));
        $previousPaymentServiceSettled = (float) $master->payments()->sum(DB::raw('COALESCE(service_amount, amount, 0) + COALESCE(service_discount, 0)'));
        $previousServiceSettled = max($previousSessionSettled, $previousPaymentServiceSettled);
        $previousProductSettled = (float) $products->sum(fn($ap) => (float) ($ap->paid_amount ?? 0.0));

        $serviceBalanceBefore = max(0.0, round($totalServiceFees - $previousServiceSettled, 2));
        $productBalanceBefore = max(0.0, round($totalProductFees - $previousProductSettled, 2));

        $previousPaid = (float) $master->payments()->sum('amount');
        $previousDiscount = (float) $master->payments()->sum(DB::raw('COALESCE(service_discount, 0) + COALESCE(product_discount, 0)'));
        $previousSettled = $previousPaid + $previousDiscount;

        $hasSplitFields = $request->hasAny(['service_amount', 'product_amount', 'service_discount', 'product_discount']);
        if (! $hasSplitFields && isset($validated['amount'])) {
            $legacyAmt = round((float) $validated['amount'], 2);
            $totalBalanceBefore = round($serviceBalanceBefore + $productBalanceBefore, 2);
            if ($legacyAmt > ($totalBalanceBefore + 0.01)) {
                return response()->json([
                    'message' => 'Payment amount (₹' . number_format($legacyAmt, 2) . ') exceeds the remaining balance of ₹' . number_format($totalBalanceBefore, 2) . '.',
                ], 422);
            }
            $serviceAmount = min($legacyAmt, $serviceBalanceBefore);
            $productAmount = round(max(0.0, $legacyAmt - $serviceAmount), 2);
            $serviceDiscount = 0.0;
            $productDiscount = 0.0;
        } else {
            $serviceAmount = round((float) ($validated['service_amount'] ?? 0), 2);
            $productAmount = round((float) ($validated['product_amount'] ?? 0), 2);
            $serviceDiscount = round((float) ($validated['service_discount'] ?? 0), 2);
            $productDiscount = round((float) ($validated['product_discount'] ?? 0), 2);
        }

        $serviceSettled = round($serviceAmount + $serviceDiscount, 2);
        $productSettled = round($productAmount + $productDiscount, 2);
        $totalCashReceived = round($serviceAmount + $productAmount, 2);
        $totalDiscountGiven = round($serviceDiscount + $productDiscount, 2);
        $totalSettledNow = round($totalCashReceived + $totalDiscountGiven, 2);

        if ($totalSettledNow <= 0) {
            return response()->json([
                'message' => 'Please enter a service or product received amount or discount greater than ₹0.00.',
            ], 422);
        }

        if ($serviceSettled > ($serviceBalanceBefore + 0.01)) {
            return response()->json([
                'message' => 'Service received + discount (₹' . number_format($serviceSettled, 2) . ') exceeds the remaining service balance of ₹' . number_format($serviceBalanceBefore, 2) . '.',
            ], 422);
        }

        if ($productSettled > ($productBalanceBefore + 0.01)) {
            return response()->json([
                'message' => 'Product received + discount (₹' . number_format($productSettled, 2) . ') exceeds the remaining retail product balance of ₹' . number_format($productBalanceBefore, 2) . '.',
            ], 422);
        }

        $partnerKeys = collect($validated['sales_partners'] ?? [])
            ->map(fn(array $sp) => ((int) ($sp['session_id'] ?? 0)) . ':' . ($sp['partner_type'] ?? 'sales_team') . ':' . (int) ($sp['partner_id'] ?? 0));
        if ($partnerKeys->count() !== $partnerKeys->unique()->count()) {
            return response()->json([
                'message' => 'The same Sales Partner cannot be added more than once.',
            ], 422);
        }

        $paymentDate = $validated['payment_date'] ?? Carbon::today()->toDateString();
        $paymentMode = $validated['payment_mode'];
        $paymentNotes = $validated['payment_notes'] ?? null;

        $payment = DB::transaction(function () use (
            $master,
            $admin,
            $sessions,
            $products,
            $serviceAmount,
            $productAmount,
            $serviceDiscount,
            $productDiscount,
            $serviceSettled,
            $productSettled,
            $totalCashReceived,
            $totalSettledNow,
            $paymentDate,
            $paymentMode,
            $paymentNotes,
            $totalFees,
            $previousPaid,
            $previousSettled,
            $previousServiceSettled,
            $previousProductSettled,
            $validated
        ) {
            $newCumulativePaid = $previousPaid + $totalCashReceived;
            $newCumulativeSettled = $previousSettled + $totalSettledNow;
            $balanceRemaining = max(0.0, $totalFees - $newCumulativeSettled);

            // Allocate service settlement sequentially across sessions
            $unallocatedService = $previousServiceSettled + $serviceSettled;
            $allocations = [];
            $sessionThisPaymentMap = [];

            foreach ($sessions->where('status', '!=', AppointmentSession::STATUS_CANCELLED) as $session) {
                $fee = (float) ($session->consultation_fee ?? $session->service?->price ?? 0.0);
                $prevSessPaid = (float) ($session->payment_amount ?? 0.0);
                $allocatedForThisSession = min($unallocatedService, $fee);
                $sessionBalance = max(0.0, $fee - $allocatedForThisSession);
                $unallocatedService = max(0.0, $unallocatedService - $allocatedForThisSession);

                $thisSessCash = max(0.0, $allocatedForThisSession - $prevSessPaid);
                if ($serviceSettled > 0 && $serviceAmount < $serviceSettled) {
                    $thisSessCash = round($thisSessCash * ($serviceAmount / $serviceSettled), 2);
                }
                $sessionThisPaymentMap[$session->id] = $thisSessCash;

                $session->payment_amount = $allocatedForThisSession;
                if ($allocatedForThisSession > 0 && ! $session->payment_date) {
                    $session->payment_date = $paymentDate;
                }
                if ($allocatedForThisSession > 0 && ! $session->payment_mode) {
                    $session->payment_mode = $paymentMode;
                }
                $session->saveQuietly();

                $allocations[] = [
                    'session_id' => $session->id,
                    'session_number' => $session->session_number,
                    'service_name' => $session->service?->name ?? $session->treatment_details ?? "Session #{$session->session_number}",
                    'treatment_details' => $session->treatment_details,
                    'fee' => $fee,
                    'allocated_amount' => $allocatedForThisSession,
                    'balance' => $sessionBalance,
                    'status' => ($allocatedForThisSession >= $fee && $fee > 0) ? 'paid' : ($allocatedForThisSession > 0 ? 'partial' : 'unpaid'),
                ];
            }

            // Allocate product settlement sequentially across retail products
            $unallocatedProduct = $previousProductSettled + $productSettled;
            foreach ($products as $ap) {
                $prodTotal = (float) ($ap->total_price ?? 0.0);
                $allocatedForThisProduct = min($unallocatedProduct, $prodTotal);
                $unallocatedProduct = max(0.0, $unallocatedProduct - $allocatedForThisProduct);

                $ap->paid_amount = $allocatedForThisProduct;
                $ap->saveQuietly();
            }

            // Lock & apply the first-time commission ratio across all remaining installment payments
            $hasPreviousPayments = $master->payments()->exists();
            $storedPartners = is_array($master->sales_partners) ? $master->sales_partners : [];

            if ($hasPreviousPayments) {
                $effectivePartners = $storedPartners;
            } elseif (! empty($storedPartners)) {
                $effectivePartners = $storedPartners;
            } elseif (! empty($validated['sales_partners'])) {
                $effectivePartners = array_values($validated['sales_partners']);
                $master->sales_partners = $effectivePartners;
                $master->saveQuietly();
            } else {
                $effectivePartners = [];
            }

            $salesPartnerCommissions = collect($effectivePartners)
                ->filter(fn(array $sp) => ($sp['partner_type'] ?? null) !== 'none'
                    && empty($sp['no_commission'])
                    && ! empty($sp['partner_id']))
                ->map(function (array $sp) use ($serviceAmount, $productAmount, $sessionThisPaymentMap) {
                    $servicePct = round((float) ($sp['service_percentage'] ?? $sp['percentage'] ?? 0), 2);
                    $productPct = round((float) ($sp['product_percentage'] ?? 0), 2);
                    $sid = isset($sp['session_id']) ? (int) $sp['session_id'] : null;
                    $baseServiceCash = $sid ? (float) ($sessionThisPaymentMap[$sid] ?? 0.0) : $serviceAmount;
                    $serviceCommAmt = round(($baseServiceCash * $servicePct) / 100, 2);
                    $productCommAmt = round(($productAmount * $productPct) / 100, 2);
                    $totalCommAmt = round($serviceCommAmt + $productCommAmt, 2);

                    return [
                        'session_id' => $sid,
                        'partner_type' => $sp['partner_type'],
                        'partner_id' => (int) $sp['partner_id'],
                        'name' => $sp['name'] ?? null,
                        'code' => $sp['code'] ?? null,
                        'percentage' => $servicePct,
                        'service_percentage' => $servicePct,
                        'product_percentage' => $productPct,
                        'service_commission_amount' => $serviceCommAmt,
                        'product_commission_amount' => $productCommAmt,
                        'commission_amount' => $totalCommAmt,
                    ];
                })
                ->values()
                ->all();

            $receiptNumber = AppointmentPayment::generateReceiptNumber($paymentDate);

            $payment = AppointmentPayment::create([
                'receipt_number' => $receiptNumber,
                'master_appointment_id' => $master->id,
                'admin_id' => StaffPermissionCatalog::resolveAdminForeignId($admin),
                'amount' => $totalCashReceived,
                'service_amount' => $serviceAmount,
                'product_amount' => $productAmount,
                'service_discount' => $serviceDiscount,
                'product_discount' => $productDiscount,
                'payment_date' => $paymentDate,
                'payment_mode' => $paymentMode,
                'payment_notes' => $paymentNotes,
                'total_appointment_fees' => $totalFees,
                'previous_paid_amount' => $previousPaid,
                'current_paid_amount' => $newCumulativePaid,
                'balance_remaining' => $balanceRemaining,
                'sales_partner_commissions' => ! empty($salesPartnerCommissions) ? $salesPartnerCommissions : null,
                'session_allocations' => $allocations,
            ]);

            foreach ($salesPartnerCommissions as $sp) {
                if (($sp['partner_type'] ?? null) === 'staff' && (float) ($sp['commission_amount'] ?? 0) > 0) {
                    $commAmt = (float) $sp['commission_amount'];
                    \App\Models\Payout::create([
                        'payout_number' => \App\Models\Payout::generateUniqueNumber(\App\Models\Payout::TYPE_STAFF),
                        'payout_type' => \App\Models\Payout::TYPE_STAFF,
                        'staff_id' => (int) $sp['partner_id'],
                        'total_amount' => $commAmt,
                        'paid_amount' => 0,
                        'balance_amount' => $commAmt,
                        'amount' => 0,
                        'payout_date' => $paymentDate ?? now()->toDateString(),
                        'status' => \App\Models\Payout::STATUS_PENDING,
                        'note' => "Commission for {$master->appointment_number} (Receipt {$receiptNumber})",
                    ]);
                }
            }

            return $payment;
        });

        $discountSuffix = $totalDiscountGiven > 0 ? ' + Discount ₹' . number_format($totalDiscountGiven, 2) : '';

        if ($admin) {
            AdminActivityLog::record(
                'admin',
                $admin->id,
                'appointment_payment_collected',
                "Admin '{$admin->name}' collected payment of ₹" . number_format($totalCashReceived, 2) . $discountSuffix . " ({$paymentMode}) for Appointment #{$master->appointment_number}. Receipt: {$payment->receipt_number}",
                $request
            );
        }

        $freshMaster = $master->fresh(MasterAppointment::receiptRelations());

        return response()->json([
            'success' => true,
            'message' => 'Payment of ₹' . number_format($totalCashReceived, 2) . $discountSuffix . " successfully recorded. Receipt {$payment->receipt_number} generated.",
            'payment' => $payment->load('admin:id,name,email'),
            'appointment' => $freshMaster,
        ]);
    }

    /**
     * Get all payment transaction history for a master appointment.
     */
    public function getPayments(Request $request, int $id): JsonResponse
    {
        $master = MasterAppointment::findOrFail($id);

        $admin = $request->user();
        if ($admin && ! empty($admin->clinic_id) && (int) $master->clinic_id !== (int) $admin->clinic_id) {
            return response()->json([
                'message' => 'Unauthorized: This master appointment belongs to a different clinic branch.',
            ], 403);
        }

        $payments = $master->payments()->with('admin:id,name,email')->orderByDesc('id')->get();

        return response()->json([
            'success' => true,
            'data' => $payments,
            'summary' => [
                'total_fees' => (float) $master->appointment_fees,
                'total_paid' => (float) $master->total_paid,
                'balance_remaining' => (float) $master->balance_remaining,
                'payment_status' => $master->payment_status,
            ],
        ]);
    }

    /**
     * Get details and receipt data for a single payment transaction.
     */
    public function getPaymentReceipt(Request $request, int $id, int $paymentId): JsonResponse
    {
        $master = MasterAppointment::with(MasterAppointment::receiptRelations())->findOrFail($id);

        $payment = AppointmentPayment::with('admin:id,name,email')
            ->where('master_appointment_id', $master->id)
            ->findOrFail($paymentId);

        $admin = $request->user();
        if ($admin && ! empty($admin->clinic_id) && (int) $master->clinic_id !== (int) $admin->clinic_id) {
            return response()->json([
                'message' => 'Unauthorized: This master appointment belongs to a different clinic branch.',
            ], 403);
        }

        return response()->json([
            'success' => true,
            'data' => [
                'payment' => $payment,
                'appointment' => $master,
            ],
        ]);
    }

    /**
     * List active Retail Products available to add to an appointment.
     */
    public function retailProducts(Request $request): JsonResponse
    {
        $user = $request->user();
        $clinicId = $user?->clinic_id ?? $request->input('clinic_id');

        $query = InventoryProduct::where('status', 'active')
            ->whereHas('category', function ($q) {
                $q->where('slug', 'like', '%retail%')
                    ->orWhere('name', 'like', '%retail%');
            })
            ->with([
                'category:id,name,slug',
                'brand:id,name',
                'clinic:id,name,clinic_code',
            ]);

        if ($clinicId) {
            $query->where(function ($q) use ($clinicId) {
                $q->where('clinic_id', $clinicId)->orWhereNull('clinic_id');
            });
        }

        $products = $query->orderBy('product_name', 'asc')->get([
            'id',
            'clinic_id',
            'category_id',
            'brand_id',
            'product_name',
            'product_image',
            'business_unit',
            'product_unit',
            'quantity',
            'buy_price',
            'mrp',
            'selling_price',
        ]);

        return response()->json([
            'success' => true,
            'data' => $products,
        ]);
    }

    /**
     * Add a Retail Product to a Master Appointment.
     */
    public function addProduct(Request $request, int $id): JsonResponse
    {
        $validated = $request->validate([
            'inventory_product_id' => ['required', 'integer', 'exists:inventory_products,id'],
            'quantity' => ['required', 'integer', 'min:1'],
            'unit_price' => ['nullable', 'numeric', 'min:0'],
            'notes' => ['nullable', 'string', 'max:500'],
        ], [
            'inventory_product_id.required' => 'Please select a retail product.',
            'quantity.required' => 'Please enter quantity.',
            'quantity.min' => 'Quantity must be at least 1.',
        ]);

        $master = MasterAppointment::findOrFail($id);
        $admin = $request->user();
        if ($admin && ! empty($admin->clinic_id) && (int) $master->clinic_id !== (int) $admin->clinic_id) {
            return response()->json([
                'message' => 'Unauthorized: This master appointment belongs to a different clinic branch.',
            ], 403);
        }

        $qty = (int) $validated['quantity'];

        $item = DB::transaction(function () use ($validated, $master, $admin, $qty) {
            $product = InventoryProduct::with('category:id,name,slug')
                ->where('id', $validated['inventory_product_id'])
                ->lockForUpdate()
                ->firstOrFail();

            $available = (int) ($product->quantity ?? 0);
            if ($qty > $available) {
                throw ValidationException::withMessages([
                    'quantity' => ["Insufficient stock for '{$product->product_name}'. Available: {$available}, Requested: {$qty}."],
                ]);
            }

            $unitPrice = isset($validated['unit_price']) && $validated['unit_price'] !== ''
                ? round((float) $validated['unit_price'], 2)
                : round((float) ($product->mrp ?? $product->selling_price ?? $product->buy_price ?? 0), 2);
            $totalPrice = round($unitPrice * $qty, 2);

            $product->decrement('quantity', $qty);
            if (! $product->is_used) {
                $product->is_used = true;
                $product->saveQuietly();
            }

            InventoryStockLog::create([
                'product_id' => $product->id,
                'vendor_id' => null,
                'admin_id' => StaffPermissionCatalog::resolveRequiredAdminForeignId($admin, $product->created_by_admin_id),
                'customer_id' => $master->customer_id,
                'quantity' => -$qty,
                'business_unit' => $product->business_unit ?? 'Piece',
                'buy_price' => $product->buy_price,
                'mrp' => $unitPrice,
                'average_price' => $product->average_price,
                'type' => 'issue',
                'notes' => "Retail product added to Appointment #{$master->appointment_number}",
            ]);

            return AppointmentProduct::create([
                'master_appointment_id' => $master->id,
                'inventory_product_id' => $product->id,
                'product_name' => $product->product_name,
                'business_unit' => $product->business_unit ?? 'Piece',
                'quantity' => $qty,
                'unit_price' => $unitPrice,
                'total_price' => $totalPrice,
                'paid_amount' => 0,
                'admin_id' => StaffPermissionCatalog::resolveAdminForeignId($admin),
                'notes' => $validated['notes'] ?? null,
            ]);
        });

        $freshMaster = $master->fresh(MasterAppointment::receiptRelations());

        return response()->json([
            'success' => true,
            'message' => "Added '{$item->product_name}' (×{$item->quantity}) to appointment.",
            'item' => $item,
            'appointment' => $freshMaster,
        ], 201);
    }

    /**
     * Remove a Retail Product from a Master Appointment (only if no payment allocated yet).
     */
    public function deleteProduct(Request $request, int $productRowId): JsonResponse
    {
        $item = AppointmentProduct::findOrFail($productRowId);
        $master = MasterAppointment::findOrFail($item->master_appointment_id);

        $admin = $request->user();
        if ($admin && ! empty($admin->clinic_id) && (int) $master->clinic_id !== (int) $admin->clinic_id) {
            return response()->json([
                'message' => 'Unauthorized: This master appointment belongs to a different clinic branch.',
            ], 403);
        }

        if ((float) ($item->paid_amount ?? 0) > 0) {
            return response()->json([
                'message' => 'Cannot remove this product because payment has already been allocated to it.',
            ], 422);
        }

        DB::transaction(function () use ($item, $master, $admin) {
            $product = InventoryProduct::where('id', $item->inventory_product_id)->lockForUpdate()->first();
            if ($product) {
                $product->increment('quantity', $item->quantity);
                InventoryStockLog::create([
                    'product_id' => $product->id,
                    'vendor_id' => null,
                    'admin_id' => StaffPermissionCatalog::resolveRequiredAdminForeignId($admin, $product->created_by_admin_id),
                    'customer_id' => $master->customer_id,
                    'quantity' => $item->quantity,
                    'business_unit' => $product->business_unit ?? 'Piece',
                    'buy_price' => $product->buy_price,
                    'mrp' => $item->unit_price,
                    'average_price' => $product->average_price,
                    'type' => 'purchase',
                    'notes' => "Retail product removed from Appointment #{$master->appointment_number}",
                ]);
            }

            $item->delete();
        });

        $freshMaster = $master->fresh(MasterAppointment::receiptRelations());

        return response()->json([
            'success' => true,
            'message' => 'Retail product removed from appointment.',
            'appointment' => $freshMaster,
        ]);
    }
}
