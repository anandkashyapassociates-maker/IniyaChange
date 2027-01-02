<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Models\AdminActivityLog;
use App\Models\Clinic;
use App\Models\Customer;
use App\Models\OpenBooking;
use App\Models\Refund;
use App\Models\Staff;
use App\Support\StaffPermissionCatalog;
use App\Models\SystemSetting;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Validation\ValidationException;

class OpenBookingController extends Controller
{
    /**
     * Load dropdown options for Create Openbooking (patients, clinic staff, default GST %).
     */
    public function options(Request $request): JsonResponse
    {
        $user = $request->user();
        $clinicId = $this->resolveClinicScope($user);

        $customerQuery = Customer::query()
            ->select(['id', 'name', 'mobile', 'email'])
            ->orderBy('name', 'asc');

        $staffQuery = Staff::query()
            ->select(['id', 'clinic_id', 'staff_code', 'name', 'department', 'designation', 'mobile'])
            ->where('status', 'active')
            ->orderBy('name', 'asc');

        if ($clinicId) {
            $staffQuery->where('clinic_id', $clinicId);
        }

        return response()->json([
            'success' => true,
            'data' => [
                'customers' => $customerQuery->get(),
                'staff' => $staffQuery->get(),
                'service_gst_percentage' => SystemSetting::getServiceGstPercentage(),
            ],
        ]);
    }

    /**
     * List Open Bookings for the admin's clinic.
     */
    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        $clinicId = $this->resolveClinicScope($user);

        $statusFilter = strtolower(trim((string) $request->input('status', OpenBooking::STATUS_ACTIVE)));
        if (! in_array($statusFilter, [OpenBooking::STATUS_ACTIVE, OpenBooking::STATUS_CONVERTED, OpenBooking::STATUS_REFUNDED, 'all'], true)) {
            $statusFilter = OpenBooking::STATUS_ACTIVE;
        }

        $baseQuery = OpenBooking::query();
        if ($clinicId) {
            $baseQuery->where('clinic_id', $clinicId);
        }

        $activeCount = (clone $baseQuery)->where('status', OpenBooking::STATUS_ACTIVE)->count();
        $convertedCount = (clone $baseQuery)->where('status', OpenBooking::STATUS_CONVERTED)->count();
        $refundedCount = (clone $baseQuery)->where('status', OpenBooking::STATUS_REFUNDED)->count();
        $activePaidTotal = round((float) (clone $baseQuery)->where('status', OpenBooking::STATUS_ACTIVE)->sum('paid_amount'), 2);
        $activePackageTotal = round((float) (clone $baseQuery)->where('status', OpenBooking::STATUS_ACTIVE)->sum('package_amount'), 2);

        $query = OpenBooking::with([
            'clinic:id,clinic_code,name,branch_name,location,address,city,state,postal_code,phone,email',
            'customer:id,name,mobile,email',
            'admin:id,name,email',
            'convertedMasterAppointment:id,appointment_number,appointment_date,appointment_fees',
        ]);

        if ($clinicId) {
            $query->where('clinic_id', $clinicId);
        }

        if ($statusFilter !== 'all') {
            $query->where('status', $statusFilter);
        }

        [$startDate, $endDate] = $this->resolveDateRange(
            $request->input('preset', 'all_time'),
            $request->input('from_date'),
            $request->input('to_date')
        );
        if ($startDate) {
            $query->whereDate('booking_date', '>=', $startDate);
        }
        if ($endDate) {
            $query->whereDate('booking_date', '<=', $endDate);
        }

        if ($search = trim((string) $request->input('search', ''))) {
            $query->where(function ($q) use ($search) {
                $q->where('open_booking_number', 'like', "%{$search}%")
                    ->orWhere('receipt_number', 'like', "%{$search}%")
                    ->orWhere('package_name', 'like', "%{$search}%")
                    ->orWhereHas('customer', function ($cq) use ($search) {
                        $cq->where('name', 'like', "%{$search}%")
                            ->orWhere('mobile', 'like', "%{$search}%")
                            ->orWhere('email', 'like', "%{$search}%");
                    });
            });
        }

        $perPage = max(1, min(100, (int) $request->input('per_page', 15)));
        $bookings = $query->orderByDesc('booking_date')
            ->orderByDesc('id')
            ->paginate($perPage);

        return response()->json([
            'success' => true,
            'summary' => [
                'active_count' => $activeCount,
                'converted_count' => $convertedCount,
                'refunded_count' => $refundedCount,
                'active_paid_total' => $activePaidTotal,
                'active_package_total' => $activePackageTotal,
            ],
            'data' => $bookings,
        ]);
    }

    /**
     * Create a new Open Booking (advance payment receipt only, no invoice, counts in Sales Report only).
     */
    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'customer_id' => ['required', 'integer', 'exists:customers,id'],
            'package_name' => ['required', 'string', 'max:255'],
            'booking_date' => ['nullable', 'date'],
            'package_amount' => ['nullable', 'numeric', 'min:0'],
            'subtotal_amount' => ['nullable', 'numeric', 'min:0'],
            'paid_amount' => ['required', 'numeric', 'gt:0'],
            'gst_percentage' => ['nullable', 'numeric', 'in:0,5,18'],
            'payment_mode' => ['required', 'string', 'max:50'],
            'notes' => ['nullable', 'string', 'max:5000'],
            'sales_partners' => ['nullable', 'array'],
            'sales_partners.*.partner_id' => ['required_with:sales_partners', 'integer', 'min:1', 'exists:staff,id'],
            'sales_partners.*.service_percentage' => ['required_with:sales_partners', 'numeric', 'min:0.01', 'max:100'],
        ]);

        $user = $request->user();
        $clinicId = $this->resolveClinicScope($user) ?? Clinic::orderBy('id')->value('id');

        Customer::findOrFail($validated['customer_id']);

        $gstPct = isset($validated['gst_percentage']) && $validated['gst_percentage'] !== ''
            ? round((float) $validated['gst_percentage'], 2)
            : 18.0;

        $paidAmount = round((float) $validated['paid_amount'], 2);
        $subtotalAmount = $gstPct > 0
            ? round($paidAmount / (1 + ($gstPct / 100)), 2)
            : $paidAmount;
        $gstAmount = round(max(0.0, $paidAmount - $subtotalAmount), 2);

        $packageAmount = isset($validated['package_amount']) && (float) $validated['package_amount'] > 0
            ? round((float) $validated['package_amount'], 2)
            : $paidAmount;

        $balanceAmount = round(max(0.0, $packageAmount - $paidAmount), 2);

        $rawPartners = $validated['sales_partners'] ?? [];
        $partnerIds = collect($rawPartners)->pluck('partner_id')->map(fn ($id) => (int) $id)->all();
        if (count($partnerIds) !== count(array_unique($partnerIds))) {
            throw ValidationException::withMessages([
                'sales_partners' => ['The same staff member cannot be added twice.'],
            ]);
        }

        $totalCommPct = collect($rawPartners)->sum(fn ($p) => (float) ($p['service_percentage'] ?? 0));
        if ($totalCommPct > 100.009) {
            throw ValidationException::withMessages([
                'sales_partners' => ['Total staff commission percentage cannot exceed 100%.'],
            ]);
        }

        $staffModels = ! empty($partnerIds)
            ? Staff::whereIn('id', $partnerIds)->get()->keyBy('id')
            : collect();

        $normalizedPartners = [];
        $staffCommissionTotal = 0.0;
        foreach ($rawPartners as $sp) {
            $sid = (int) $sp['partner_id'];
            $staffModel = $staffModels->get($sid);
            if (! $staffModel) {
                throw ValidationException::withMessages([
                    'sales_partners' => ['Selected staff member not found.'],
                ]);
            }
            if ($clinicId && ! empty($staffModel->clinic_id) && (int) $staffModel->clinic_id !== (int) $clinicId) {
                throw ValidationException::withMessages([
                    'sales_partners' => ["Staff '{$staffModel->name}' does not belong to your clinic."],
                ]);
            }
            $pct = round((float) $sp['service_percentage'], 2);
            $commAmt = round(($paidAmount * $pct) / 100, 2);
            $staffCommissionTotal = round($staffCommissionTotal + $commAmt, 2);

            $normalizedPartners[] = [
                'session_id' => null,
                'partner_type' => 'staff',
                'partner_id' => $staffModel->id,
                'name' => $staffModel->name,
                'code' => $staffModel->staff_code,
                'percentage' => $pct,
                'service_percentage' => $pct,
                'product_percentage' => 0.0,
                'commission_amount' => $commAmt,
            ];
        }

        $bookingDate = ! empty($validated['booking_date'])
            ? Carbon::parse($validated['booking_date'])->toDateString()
            : Carbon::today()->toDateString();

        $openBooking = DB::transaction(function () use (
            $validated,
            $user,
            $clinicId,
            $bookingDate,
            $packageAmount,
            $subtotalAmount,
            $gstPct,
            $gstAmount,
            $paidAmount,
            $balanceAmount,
            $normalizedPartners,
            $staffCommissionTotal
        ) {
            $numbers = OpenBooking::generateNumbers($bookingDate);

            return OpenBooking::create([
                'open_booking_number' => $numbers['open_booking_number'],
                'receipt_number' => $numbers['receipt_number'],
                'clinic_id' => $clinicId,
                'customer_id' => (int) $validated['customer_id'],
                'admin_id' => StaffPermissionCatalog::resolveAdminForeignId($user),
                'package_name' => trim($validated['package_name']),
                'booking_date' => $bookingDate,
                'package_amount' => $packageAmount,
                'subtotal_amount' => $subtotalAmount,
                'gst_percentage' => $gstPct,
                'gst_amount' => $gstAmount,
                'paid_amount' => $paidAmount,
                'balance_amount' => $balanceAmount,
                'payment_mode' => trim($validated['payment_mode']),
                'sales_partners' => ! empty($normalizedPartners) ? $normalizedPartners : null,
                'staff_commission_total' => $staffCommissionTotal,
                'notes' => ! empty(trim((string) ($validated['notes'] ?? '')))
                    ? trim((string) $validated['notes'])
                    : null,
                'status' => OpenBooking::STATUS_ACTIVE,
            ]);
        });

        if ($user) {
            AdminActivityLog::record(
                StaffPermissionCatalog::actorType($user),
                $user->id,
                'open_booking_created',
                "'{$user->name}' created Open Booking #{$openBooking->open_booking_number} ({$openBooking->package_name}) with Advance Paid ₹" . number_format($paidAmount, 2) . ".",
                $request
            );
        }

        $openBooking->load([
            'clinic:id,clinic_code,name,branch_name,location,address,city,state,postal_code,phone,email',
            'customer:id,name,mobile,email',
            'admin:id,name,email',
        ]);

        return response()->json([
            'success' => true,
            'message' => "Open Booking {$openBooking->open_booking_number} created and Advance Receipt {$openBooking->receipt_number} generated.",
            'data' => $openBooking,
        ], 201);
    }

    /**
     * Show single Open Booking details (used by Book Packages conversion & receipt modal).
     */
    public function show(Request $request, int $id): JsonResponse
    {
        $openBooking = OpenBooking::with([
            'clinic:id,clinic_code,name,branch_name,location,address,city,state,postal_code,phone,email',
            'customer:id,name,mobile,email',
            'admin:id,name,email',
            'convertedMasterAppointment:id,appointment_number,appointment_date,appointment_fees',
        ])->findOrFail($id);

        $this->authorizeClinicAccess($request->user(), $openBooking);

        return response()->json([
            'success' => true,
            'data' => $openBooking,
        ]);
    }

    /**
     * Return receipt data for an Open Booking (Advance Receipt, not a Tax Invoice).
     */
    public function receipt(Request $request, int $id): JsonResponse
    {
        return $this->show($request, $id);
    }

    /**
     * Refund an active Open Booking and record a standard Credit Note in the refunds ledger.
     */
    public function refund(Request $request, int $id): JsonResponse
    {
        $validated = $request->validate([
            'refund_note' => ['nullable', 'string', 'max:1000'],
            'refund_mode' => ['nullable', 'string', 'max:50'],
            'refund_date' => ['nullable', 'date'],
        ]);

        $user = $request->user();

        $result = DB::transaction(function () use ($id, $validated, $user, $request) {
            $openBooking = OpenBooking::lockForUpdate()->findOrFail($id);
            $this->authorizeClinicAccess($user, $openBooking);

            if ($openBooking->status !== OpenBooking::STATUS_ACTIVE) {
                return [
                    'error' => response()->json([
                        'success' => false,
                        'message' => $openBooking->status === OpenBooking::STATUS_CONVERTED
                            ? 'Converted Open Booking cannot be refunded here.'
                            : 'This Open Booking has already been refunded.',
                    ], 422),
                ];
            }

            $refundDate = ! empty($validated['refund_date'])
                ? Carbon::parse($validated['refund_date'])->toDateString()
                : Carbon::today()->toDateString();
            $refundAmount = round((float) ($openBooking->paid_amount ?? 0), 2);
            $refundMode = ! empty(trim((string) ($validated['refund_mode'] ?? '')))
                ? trim((string) $validated['refund_mode'])
                : ($openBooking->payment_mode ?: 'Cash');
            $refundReason = ! empty(trim((string) ($validated['refund_note'] ?? '')))
                ? trim((string) $validated['refund_note'])
                : 'Open Booking Refund';

            // Reverse proportional staff biz_volume if any sales_partners were attached
            $reversedStaffBiz = [];
            $partners = is_array($openBooking->sales_partners) ? $openBooking->sales_partners : [];
            foreach ($partners as $sp) {
                if (($sp['partner_type'] ?? 'staff') !== 'staff' || empty($sp['partner_id'])) {
                    continue;
                }
                $sid = (int) $sp['partner_id'];
                $pct = (float) ($sp['service_percentage'] ?? $sp['percentage'] ?? 0);
                $revAmt = round(($refundAmount * $pct) / 100, 2);
                if ($revAmt > 0) {
                    $staffRow = Staff::lockForUpdate()->find($sid);
                    if ($staffRow) {
                        $staffRow->biz_volume = max(0.0, round(((float) ($staffRow->biz_volume ?? 0)) - $revAmt, 2));
                        $staffRow->saveQuietly();
                    }
                    $reversedStaffBiz[] = [
                        'staff_id' => $sid,
                        'name' => $sp['name'] ?? null,
                        'code' => $sp['code'] ?? null,
                        'percentage' => $pct,
                        'reversed_amount' => $revAmt,
                    ];
                }
            }

            $openBooking->status = OpenBooking::STATUS_REFUNDED;
            $openBooking->refunded_at = Carbon::now();
            $openBooking->refund_note = $refundReason;
            $openBooking->refunded_by_admin_id = StaffPermissionCatalog::resolveAdminForeignId($user);
            $openBooking->save();

            $refundData = [
                'refund_number' => Refund::generateUniqueNumber($refundDate),
                'refund_type' => Refund::TYPE_OPEN_BOOKING,
                'clinic_id' => $openBooking->clinic_id,
                'customer_id' => $openBooking->customer_id,
                'admin_id' => StaffPermissionCatalog::resolveAdminForeignId($user),
                'refund_amount' => $refundAmount,
                'refund_mode' => $refundMode,
                'refund_date' => $refundDate,
                'reason' => $refundReason,
                'notes' => "Open Booking #{$openBooking->open_booking_number}" . ($openBooking->receipt_number ? " | Receipt: {$openBooking->receipt_number}" : ''),
                'reversed_staff_biz' => ! empty($reversedStaffBiz) ? $reversedStaffBiz : null,
                'status' => 'processed',
            ];

            if (Schema::hasColumn('refunds', 'open_booking_id')) {
                $refundData['open_booking_id'] = $openBooking->id;
            }

            $refund = Refund::create($refundData);

            if ($user) {
                AdminActivityLog::record(
                    StaffPermissionCatalog::actorType($user),
                    $user->id,
                    'open_booking_refunded',
                    "'{$user->name}' refunded Open Booking #{$openBooking->open_booking_number} (Advance ₹" . number_format($refundAmount, 2) . ") • Credit Note {$refund->refund_number}.",
                    $request
                );
            }

            return [
                'booking' => $openBooking->fresh(['clinic', 'customer', 'admin:id,name,email']),
                'refund' => $refund,
            ];
        });

        if (isset($result['error'])) {
            return $result['error'];
        }

        return response()->json([
            'success' => true,
            'message' => "Open Booking {$result['booking']->open_booking_number} refunded and Refund Credit Note {$result['refund']->refund_number} recorded in Refund Reports.",
            'data' => $result['booking'],
            'refund' => $result['refund'],
        ]);
    }

    /**
     * Permanently delete an Open Booking.
     */
    public function destroy(Request $request, int $id): JsonResponse
    {
        $openBooking = OpenBooking::findOrFail($id);
        $user = $request->user();
        $this->authorizeClinicAccess($user, $openBooking);

        $num = $openBooking->open_booking_number;
        $openBooking->delete();

        if ($user) {
            AdminActivityLog::record(
                StaffPermissionCatalog::actorType($user),
                $user->id,
                'open_booking_deleted',
                "'{$user->name}' deleted Open Booking #{$num}.",
                $request
            );
        }

        return response()->json([
            'success' => true,
            'message' => "Open Booking {$num} deleted successfully.",
        ]);
    }

    protected function resolveClinicScope($user): ?int
    {
        return ! empty($user?->clinic_id) ? (int) $user->clinic_id : null;
    }

    protected function authorizeClinicAccess($user, OpenBooking $openBooking): void
    {
        if ($user && ! empty($user->clinic_id) && ! empty($openBooking->clinic_id) && (int) $user->clinic_id !== (int) $openBooking->clinic_id) {
            abort(403, 'Unauthorized: This Open Booking belongs to a different clinic branch.');
        }
    }

    /**
     * @return array{0: string|null, 1: string|null}
     */
    protected function resolveDateRange(?string $preset, ?string $fromDate, ?string $toDate): array
    {
        $now = Carbon::now();
        if ($preset && ! in_array($preset, ['all_time', 'custom'], true)) {
            return match ($preset) {
                'today' => [$now->toDateString(), $now->toDateString()],
                'this_week' => [$now->copy()->startOfWeek()->toDateString(), $now->copy()->endOfWeek()->toDateString()],
                'this_month' => [$now->copy()->startOfMonth()->toDateString(), $now->copy()->endOfMonth()->toDateString()],
                'last_30_days' => [$now->copy()->subDays(29)->toDateString(), $now->toDateString()],
                default => [null, null],
            };
        }

        if ($preset === 'all_time') {
            return [null, null];
        }

        $start = ($fromDate && preg_match('/^\d{4}-\d{2}-\d{2}$/', $fromDate)) ? $fromDate : null;
        $end = ($toDate && preg_match('/^\d{4}-\d{2}-\d{2}$/', $toDate)) ? $toDate : null;

        return [$start, $end];
    }
}
