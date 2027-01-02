<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Models\AdminActivityLog;
use App\Models\AppointmentSession;
use App\Models\Clinic;
use App\Models\InventoryProduct;
use App\Models\InventoryStockLog;
use App\Models\MasterAppointment;
use App\Models\OpenBooking;
use App\Models\ProductSale;
use App\Models\Refund;
use App\Models\Staff;
use App\Models\StaffCommission;
use App\Support\StaffScope;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Validation\ValidationException;

class RefundController extends Controller
{
    /**
     * List refunds with filters & summary (Admin & SuperAdmin).
     */
    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        if ($user instanceof Staff && ! $user->hasPermission('reports.refunds.view')) {
            return response()->json([
                'success' => false,
                'message' => 'Staff members are not authorized to view refund reports.',
            ], 403);
        }

        $clinicId = $user?->clinic_id ?: $request->input('clinic_id');
        $scopedClinicId = ($clinicId && $clinicId !== 'all') ? (int) $clinicId : null;

        $hasOpenBookingCol = Schema::hasColumn('refunds', 'open_booking_id');

        // Auto-sync any previously refunded Open Bookings into refunds if not yet recorded
        if ($hasOpenBookingCol) {
            $missingObs = OpenBooking::where('status', OpenBooking::STATUS_REFUNDED)
                ->where('paid_amount', '>', 0)
                ->whereNotExists(function ($sub) {
                    $sub->select(DB::raw(1))
                        ->from('refunds')
                        ->whereColumn('refunds.open_booking_id', 'open_bookings.id');
                })
                ->get();

            foreach ($missingObs as $ob) {
                $rDate = $ob->refunded_at
                    ? Carbon::parse($ob->refunded_at)->toDateString()
                    : ($ob->booking_date ?: Carbon::today()->toDateString());
                Refund::create([
                    'refund_number' => Refund::generateUniqueNumber($rDate),
                    'refund_type' => Refund::TYPE_OPEN_BOOKING,
                    'open_booking_id' => $ob->id,
                    'clinic_id' => $ob->clinic_id,
                    'customer_id' => $ob->customer_id,
                    'admin_id' => $ob->refunded_by_admin_id ?? $ob->admin_id,
                    'refund_amount' => round((float) $ob->paid_amount, 2),
                    'refund_mode' => $ob->payment_mode ?: 'Cash',
                    'refund_date' => $rDate,
                    'reason' => $ob->refund_note ?: 'Open Booking Refund',
                    'notes' => "Open Booking #{$ob->open_booking_number}" . ($ob->receipt_number ? " | Receipt: {$ob->receipt_number}" : ''),
                    'status' => 'processed',
                ]);
            }
        }

        $relations = [
            'clinic:id,clinic_code,name,branch_name',
            'customer:id,name,mobile,email',
            'admin:id,name,email',
            'masterAppointment:id,appointment_number,booking_type,appointment_fees',
            'productSale:id,sale_number,receipt_number,total_amount,paid_amount',
        ];
        if ($hasOpenBookingCol) {
            $relations[] = 'openBooking:id,open_booking_number,receipt_number,package_name,package_amount,paid_amount';
        }

        $query = Refund::with($relations);

        if ($scopedClinicId) {
            $query->where('clinic_id', $scopedClinicId);
        }

        if ($staffScopeId = StaffScope::staffIdFor($user)) {
            $allowedRefundIds = StaffScope::matchingRefundIds($staffScopeId, $scopedClinicId);
            $query->whereIn('refunds.id', ! empty($allowedRefundIds) ? $allowedRefundIds : [0]);
        }

        if ($type = $request->input('refund_type')) {
            if (in_array($type, ['package', 'counselling', 'retail_product', 'open_booking'], true)) {
                $query->where('refund_type', $type);
            }
        }

        if ($mode = $request->input('refund_mode')) {
            if ($mode !== 'all') {
                $query->where('refund_mode', $mode);
            }
        }

        if ($startDate = $request->input('start_date')) {
            $query->whereDate('refund_date', '>=', $startDate);
        }
        if ($endDate = $request->input('end_date')) {
            $query->whereDate('refund_date', '<=', $endDate);
        }

        if ($search = trim((string) $request->input('search'))) {
            $query->where(function ($q) use ($search, $hasOpenBookingCol) {
                $q->where('refund_number', 'like', "%{$search}%")
                    ->orWhere('reason', 'like', "%{$search}%")
                    ->orWhere('notes', 'like', "%{$search}%")
                    ->orWhereHas('customer', function ($cq) use ($search) {
                        $cq->where('name', 'like', "%{$search}%")
                            ->orWhere('mobile', 'like', "%{$search}%");
                    })
                    ->orWhereHas('masterAppointment', function ($mq) use ($search) {
                        $mq->where('appointment_number', 'like', "%{$search}%");
                    })
                    ->orWhereHas('productSale', function ($pq) use ($search) {
                        $pq->where('receipt_number', 'like', "%{$search}%")
                            ->orWhere('sale_number', 'like', "%{$search}%");
                    });
                if ($hasOpenBookingCol) {
                    $q->orWhereHas('openBooking', function ($oq) use ($search) {
                        $oq->where('open_booking_number', 'like', "%{$search}%")
                            ->orWhere('receipt_number', 'like', "%{$search}%")
                            ->orWhere('package_name', 'like', "%{$search}%");
                    });
                }
            });
        }

        $summaryBase = clone $query;
        $today = Carbon::today()->toDateString();

        $totalRefunds = (clone $summaryBase)->count();
        $totalRefundAmount = round((float) ((clone $summaryBase)->sum('refund_amount') ?? 0), 2);
        $todayRefundAmount = round((float) ((clone $summaryBase)->whereDate('refund_date', $today)->sum('refund_amount') ?? 0), 2);
        $byType = [
            'package' => round((float) ((clone $summaryBase)->where('refund_type', Refund::TYPE_PACKAGE)->sum('refund_amount') ?? 0), 2),
            'counselling' => round((float) ((clone $summaryBase)->where('refund_type', Refund::TYPE_COUNSELLING)->sum('refund_amount') ?? 0), 2),
            'retail_product' => round((float) ((clone $summaryBase)->where('refund_type', Refund::TYPE_RETAIL_PRODUCT)->sum('refund_amount') ?? 0), 2),
            'open_booking' => round((float) ((clone $summaryBase)->where('refund_type', Refund::TYPE_OPEN_BOOKING)->sum('refund_amount') ?? 0), 2),
        ];

        $perPage = max(1, min(100, (int) $request->input('per_page', 20)));
        $refunds = $query->orderByDesc('refund_date')->orderByDesc('id')->paginate($perPage);

        $clinicsQuery = Clinic::where('status', 'active')
            ->select('id', 'clinic_code', 'name', 'branch_name')
            ->orderBy('name');
        if ($user && ! empty($user->clinic_id)) {
            $clinicsQuery->where('id', (int) $user->clinic_id);
        }

        return response()->json([
            'success' => true,
            'data' => $refunds,
            'clinics' => $clinicsQuery->get(),
            'summary' => [
                'total_refunds' => $totalRefunds,
                'total_refund_amount' => $totalRefundAmount,
                'today_refund_amount' => $todayRefundAmount,
                'by_type' => $byType,
            ],
        ]);
    }

    /**
     * Show a single refund receipt/credit note.
     */
    public function show(Request $request, int $id): JsonResponse
    {
        $relations = [
            'clinic',
            'customer',
            'admin:id,name,email',
            'masterAppointment',
            'productSale.items',
        ];
        if (Schema::hasColumn('refunds', 'open_booking_id')) {
            $relations[] = 'openBooking';
        }
        $refund = Refund::with($relations)->findOrFail($id);

        $user = $request->user();
        if ($user && ! empty($user->clinic_id) && (int) $refund->clinic_id !== (int) $user->clinic_id) {
            return response()->json(['message' => 'Unauthorized clinic access.'], 403);
        }

        if ($staffScopeId = StaffScope::staffIdFor($user)) {
            $allowedRefundIds = StaffScope::matchingRefundIds($staffScopeId, $user->clinic_id ? (int) $user->clinic_id : null);
            if (! in_array((int) $refund->id, $allowedRefundIds, true)) {
                return response()->json(['message' => 'Unauthorized: You can only view refunds related to your own work.'], 403);
            }
        }

        return response()->json([
            'success' => true,
            'data' => $refund,
        ]);
    }

    /**
     * Issue a standard refund for Package, Counselling, or Open Booking (MasterAppointment).
     */
    public function storeForAppointment(Request $request, int $masterAppointmentId): JsonResponse
    {
        $validated = $request->validate([
            'refund_amount' => ['required', 'numeric', 'gt:0'],
            'refund_mode' => ['required', 'string', 'max:50'],
            'refund_date' => ['required', 'date'],
            'reason' => ['required', 'string', 'max:1000'],
            'notes' => ['nullable', 'string', 'max:2000'],
            'cancel_pending_sessions' => ['nullable', 'boolean'],
            'refund_type' => ['nullable', 'in:package,counselling,open_booking'],
        ]);

        $admin = $request->user();

        $refund = DB::transaction(function () use ($masterAppointmentId, $validated, $admin, $request) {
            $master = MasterAppointment::with(['payments', 'refunds', 'packageServices', 'sessions'])
                ->lockForUpdate()
                ->findOrFail($masterAppointmentId);

            if ($admin && ! empty($admin->clinic_id) && (int) $master->clinic_id !== (int) $admin->clinic_id) {
                throw ValidationException::withMessages([
                    'refund_amount' => ['Unauthorized: This booking belongs to a different clinic branch.'],
                ]);
            }

            $totalPaid = (float) $master->total_paid;
            $alreadyRefunded = (float) $master->total_refunded;
            $maxRefundable = round(max(0.0, $totalPaid - $alreadyRefunded), 2);
            $refundAmount = round((float) $validated['refund_amount'], 2);

            if ($maxRefundable <= 0) {
                throw ValidationException::withMessages([
                    'refund_amount' => ['No refundable paid balance remains for this booking.'],
                ]);
            }

            if ($refundAmount > $maxRefundable + 0.01) {
                throw ValidationException::withMessages([
                    'refund_amount' => ["Refund amount (₹{$refundAmount}) cannot exceed refundable paid amount (₹{$maxRefundable})."],
                ]);
            }

            $refundType = $validated['refund_type'] ?? (
                $master->booking_type === 'counselling'
                    ? Refund::TYPE_COUNSELLING
                    : ($master->packageServices->isEmpty() ? Refund::TYPE_OPEN_BOOKING : Refund::TYPE_PACKAGE)
            );

            // Calculate proportional staff biz_volume reversal from master->sales_partners
            $reversedStaffBiz = [];
            $partners = is_array($master->sales_partners) ? $master->sales_partners : [];
            $staffPctMap = [];

            foreach ($partners as $sp) {
                if (($sp['partner_type'] ?? null) !== 'staff' || ! empty($sp['no_commission']) || empty($sp['partner_id'])) {
                    continue;
                }
                $sid = (int) $sp['partner_id'];
                $pct = (float) ($sp['service_percentage'] ?? $sp['percentage'] ?? 0);
                if ($pct > 0) {
                    $staffPctMap[$sid] = [
                        'staff_id' => $sid,
                        'name' => $sp['name'] ?? null,
                        'code' => $sp['code'] ?? null,
                        'percentage' => $pct,
                    ];
                }
            }

            foreach ($staffPctMap as $sid => $info) {
                $revAmt = round(($refundAmount * $info['percentage']) / 100, 2);
                if ($revAmt > 0) {
                    $staffRow = Staff::lockForUpdate()->find($sid);
                    if ($staffRow) {
                        $currentBiz = (float) ($staffRow->biz_volume ?? 0);
                        $staffRow->biz_volume = max(0.0, round($currentBiz - $revAmt, 2));
                        $staffRow->saveQuietly();
                    }
                    $reversedStaffBiz[] = [
                        'staff_id' => $sid,
                        'name' => $info['name'],
                        'code' => $info['code'],
                        'percentage' => $info['percentage'],
                        'reversed_amount' => $revAmt,
                    ];
                }
            }

            $cancelPending = ! empty($validated['cancel_pending_sessions']);
            if ($cancelPending) {
                $pendingSessions = $master->sessions->where('status', AppointmentSession::STATUS_PENDING);
                foreach ($pendingSessions as $ps) {
                    $ps->status = AppointmentSession::STATUS_CANCELLED;
                    $ps->saveQuietly();
                    StaffCommission::where('appointment_session_id', $ps->id)->delete();
                }
            }

            $refundDate = Carbon::parse($validated['refund_date'])->toDateString();
            $refundNumber = Refund::generateUniqueNumber($refundDate);

            $created = Refund::create([
                'refund_number' => $refundNumber,
                'refund_type' => $refundType,
                'master_appointment_id' => $master->id,
                'clinic_id' => $master->clinic_id,
                'customer_id' => $master->customer_id,
                'admin_id' => $admin?->id,
                'refund_amount' => $refundAmount,
                'refund_mode' => $validated['refund_mode'],
                'refund_date' => $refundDate,
                'reason' => trim($validated['reason']),
                'notes' => ! empty($validated['notes']) ? trim($validated['notes']) : null,
                'reversed_staff_biz' => ! empty($reversedStaffBiz) ? $reversedStaffBiz : null,
                'cancel_pending_sessions' => $cancelPending,
                'status' => 'processed',
            ]);

            if ($admin) {
                AdminActivityLog::record(
                    'admin',
                    $admin->id,
                    'refund_issued',
                    "Admin '{$admin->name}' issued {$refundType} refund {$refundNumber} of ₹{$refundAmount} for #{$master->appointment_number}.",
                    $request
                );
            }

            return $created->load(['clinic', 'customer', 'admin:id,name,email', 'masterAppointment']);
        });

        return response()->json([
            'success' => true,
            'message' => "Refund {$refund->refund_number} of ₹".number_format((float) $refund->refund_amount, 2).' processed successfully.',
            'data' => $refund,
        ], 201);
    }

    /**
     * Issue a standard refund (with optional inventory restock) for a Retail Product Sale.
     */
    public function storeForProductSale(Request $request, int $productSaleId): JsonResponse
    {
        $validated = $request->validate([
            'refund_amount' => ['required', 'numeric', 'gt:0'],
            'refund_mode' => ['required', 'string', 'max:50'],
            'refund_date' => ['required', 'date'],
            'reason' => ['required', 'string', 'max:1000'],
            'notes' => ['nullable', 'string', 'max:2000'],
            'restock_inventory' => ['nullable', 'boolean'],
            'returned_items' => ['nullable', 'array'],
            'returned_items.*.product_id' => ['required_with:returned_items', 'integer', 'exists:inventory_products,id'],
            'returned_items.*.product_name' => ['nullable', 'string', 'max:255'],
            'returned_items.*.quantity' => ['required_with:returned_items', 'integer', 'min:1'],
            'returned_items.*.amount' => ['nullable', 'numeric', 'min:0'],
        ]);

        $admin = $request->user();

        $refund = DB::transaction(function () use ($productSaleId, $validated, $admin, $request) {
            $sale = ProductSale::with(['items', 'refunds'])
                ->lockForUpdate()
                ->findOrFail($productSaleId);

            if ($admin && ! empty($admin->clinic_id) && (int) $sale->clinic_id !== (int) $admin->clinic_id) {
                throw ValidationException::withMessages([
                    'refund_amount' => ['Unauthorized: This product sale belongs to a different clinic branch.'],
                ]);
            }

            $paidAmount = (float) ($sale->paid_amount ?? 0);
            $alreadyRefunded = (float) $sale->total_refunded;
            $maxRefundable = round(max(0.0, $paidAmount - $alreadyRefunded), 2);
            $refundAmount = round((float) $validated['refund_amount'], 2);

            if ($maxRefundable <= 0) {
                throw ValidationException::withMessages([
                    'refund_amount' => ['No refundable paid balance remains for this receipt.'],
                ]);
            }

            if ($refundAmount > $maxRefundable + 0.01) {
                throw ValidationException::withMessages([
                    'refund_amount' => ["Refund amount (₹{$refundAmount}) cannot exceed refundable paid amount (₹{$maxRefundable})."],
                ]);
            }

            $refundDate = Carbon::parse($validated['refund_date'])->toDateString();
            $refundNumber = Refund::generateUniqueNumber($refundDate);
            $restock = ! empty($validated['restock_inventory']);
            $returnedItems = $validated['returned_items'] ?? [];

            if ($restock && ! empty($returnedItems)) {
                foreach ($returnedItems as $ri) {
                    $qty = max(1, (int) $ri['quantity']);
                    $product = InventoryProduct::lockForUpdate()->find((int) $ri['product_id']);
                    if (! $product) {
                        continue;
                    }
                    $qtyBefore = (int) ($product->quantity ?? 0);
                    $qtyAfter = $qtyBefore + $qty;
                    $product->quantity = $qtyAfter;
                    $product->saveQuietly();

                    InventoryStockLog::create([
                        'product_id' => $product->id,
                        'clinic_id' => $sale->clinic_id,
                        'admin_id' => $admin?->id,
                        'product_sale_id' => $sale->id,
                        'type' => 'return',
                        'quantity_before' => $qtyBefore,
                        'quantity' => $qty,
                        'quantity_after' => $qtyAfter,
                        'buy_price' => $product->buy_price ?? 0,
                        'notes' => "Refund {$refundNumber} ({$sale->receipt_number}): ".trim($validated['reason']),
                    ]);
                }
            }

            // Reverse proportional staff biz_volume from ProductSale.sales_partner_commissions
            $reversedStaffBiz = [];
            $partners = is_array($sale->sales_partner_commissions) ? $sale->sales_partner_commissions : [];
            foreach ($partners as $sp) {
                if (($sp['partner_type'] ?? null) !== 'staff' || ! empty($sp['no_commission']) || empty($sp['partner_id'])) {
                    continue;
                }
                $sid = (int) $sp['partner_id'];
                $pct = (float) ($sp['product_percentage'] ?? $sp['percentage'] ?? 0);
                $revAmt = $pct > 0 ? round(($refundAmount * $pct) / 100, 2) : 0.0;
                if ($revAmt > 0) {
                    $staffRow = Staff::lockForUpdate()->find($sid);
                    if ($staffRow) {
                        $currentBiz = (float) ($staffRow->biz_volume ?? 0);
                        $staffRow->biz_volume = max(0.0, round($currentBiz - $revAmt, 2));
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

            $created = Refund::create([
                'refund_number' => $refundNumber,
                'refund_type' => Refund::TYPE_RETAIL_PRODUCT,
                'product_sale_id' => $sale->id,
                'clinic_id' => $sale->clinic_id,
                'customer_id' => $sale->customer_id,
                'admin_id' => $admin?->id,
                'refund_amount' => $refundAmount,
                'refund_mode' => $validated['refund_mode'],
                'refund_date' => $refundDate,
                'reason' => trim($validated['reason']),
                'notes' => ! empty($validated['notes']) ? trim($validated['notes']) : null,
                'returned_items' => ! empty($returnedItems) ? $returnedItems : null,
                'reversed_staff_biz' => ! empty($reversedStaffBiz) ? $reversedStaffBiz : null,
                'restock_inventory' => $restock,
                'status' => 'processed',
            ]);

            if ($alreadyRefunded + $refundAmount >= $paidAmount - 0.01) {
                $sale->receipt_status = 'refunded';
                $sale->saveQuietly();
            }

            if ($admin) {
                AdminActivityLog::record(
                    'admin',
                    $admin->id,
                    'retail_refund_issued',
                    "Admin '{$admin->name}' issued retail refund {$refundNumber} of ₹{$refundAmount} for #{$sale->receipt_number}.",
                    $request
                );
            }

            return $created->load(['clinic', 'customer', 'admin:id,name,email', 'productSale']);
        });

        return response()->json([
            'success' => true,
            'message' => "Refund {$refund->refund_number} of ₹".number_format((float) $refund->refund_amount, 2).' processed successfully.',
            'data' => $refund,
        ], 201);
    }
}
