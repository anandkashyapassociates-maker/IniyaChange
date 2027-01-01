<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Models\Admin;
use App\Models\AdminActivityLog;
use App\Models\Customer;
use App\Models\MasterAppointment;
use App\Models\ProductSale;
use App\Models\Staff;
use App\Support\StaffPermissionCatalog;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class CustomerController extends Controller
{
    /**
     * Enforce Staff permission for patient directory actions (Admins always pass).
     */
    protected function ensureNotStaff(Request $request, string $permission = 'patients.view'): ?JsonResponse
    {
        $user = $request->user();
        if ($user instanceof Staff) {
            if ($user->hasPermission($permission)) {
                return null;
            }

            return response()->json([
                'message' => 'You do not have permission to perform this patient directory action.',
            ], 403);
        }

        return null;
    }

    /**
     * Display a listing of customers.
     */
    public function index(Request $request): JsonResponse
    {
        if ($restricted = $this->ensureNotStaff($request)) {
            return $restricted;
        }

        $admin = $request->user();
        $query = Customer::with('admin:id,name,email,clinic_id');

        // Search by name, mobile, or email
        if ($search = $request->input('search')) {
            $query->where(function ($q) use ($search) {
                $q->where('name', 'like', "%{$search}%")
                    ->orWhere('mobile', 'like', "%{$search}%")
                    ->orWhere('email', 'like', "%{$search}%");
            });
        }

        // Filter by gender
        if ($gender = $request->input('gender')) {
            if (in_array($gender, ['male', 'female', 'other'], true)) {
                $query->where('gender', $gender);
            }
        }

        // Filter by active status
        if ($request->has('status') && $request->input('status') !== '' && $request->input('status') !== 'all') {
            $isActive = filter_var($request->input('status'), FILTER_VALIDATE_BOOLEAN);
            $query->where('is_active', $isActive);
        }

        $perPage = min((int) $request->input('per_page', 10), 100);
        $customers = $query->orderBy('created_at', 'desc')->orderBy('id', 'desc')->paginate($perPage);

        return response()->json($customers);
    }

    /**
     * Store a newly created customer.
     */
    public function store(Request $request): JsonResponse
    {
        if ($restricted = $this->ensureNotStaff($request, 'patients.create')) {
            return $restricted;
        }

        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'mobile' => ['required', 'string', 'max:30'],
            'email' => ['nullable', 'email', 'max:255'],
            'gender' => ['required', Rule::in(['male', 'female', 'other'])],
            'age' => ['required', 'integer', 'min:1', 'max:150'],
            'address' => ['nullable', 'string', 'max:1000'],
            'image' => ['nullable'],
            'is_active' => ['sometimes', 'boolean'],
        ]);

        $admin = $request->user();

        $imagePath = null;
        if ($request->hasFile('image')) {
            $request->validate([
                'image' => ['file', 'mimes:jpeg,png,jpg,webp,gif,bmp,svg', 'max:5120'],
            ], [
                'image.file' => 'The customer photo must be a valid image file.',
                'image.mimes' => 'The customer photo must be a file of type: jpeg, png, jpg, webp, gif, bmp, svg.',
                'image.max' => 'The customer photo size cannot exceed 5MB.',
            ]);
            $imagePath = $request->file('image')->store('customers', 'public');
        } elseif ($request->filled('image') && is_string($request->input('image')) && str_starts_with($request->input('image'), 'data:image')) {
            $dataUri = $request->input('image');
            if (preg_match('/^data:image\/(\w+);base64,/', $dataUri, $type)) {
                $data = substr($dataUri, strpos($dataUri, ',') + 1);
                $type = strtolower($type[1]);
                $data = base64_decode($data);
                if ($data !== false) {
                    $fileName = 'customers/'.Str::random(40).'.'.$type;
                    Storage::disk('public')->put($fileName, $data);
                    $imagePath = $fileName;
                }
            }
        }

        $customer = Customer::create([
            'admin_id' => StaffPermissionCatalog::resolveAdminForeignId($admin),
            'name' => $validated['name'],
            'mobile' => $validated['mobile'],
            'email' => $validated['email'] ?? null,
            'gender' => $validated['gender'],
            'age' => $validated['age'],
            'address' => $validated['address'] ?? null,
            'image' => $imagePath,
            'is_active' => $validated['is_active'] ?? true,
        ]);

        AdminActivityLog::record(
            StaffPermissionCatalog::actorType($admin),
            $admin->id,
            'customer_created',
            "'{$admin->name}' created customer '{$customer->name}' (ID: {$customer->id}).",
            $request
        );

        return response()->json([
            'message' => 'Customer created successfully.',
            'customer' => $customer->load('admin:id,name,email'),
        ], 201);
    }

    /**
     * Display the specified customer.
     */
    public function show(Request $request, int $id): JsonResponse
    {
        if ($restricted = $this->ensureNotStaff($request)) {
            return $restricted;
        }

        $customer = Customer::with('admin:id,name,email,clinic_id')->findOrFail($id);

        return response()->json($customer);
    }

    /**
     * Display full client/patient account details:
     * personal profile, all packages/services/sessions, retail sales, and complete payment ledger.
     * Accessible to any admin across the system.
     */
    public function accountDetails(Request $request, int $id): JsonResponse
    {
        if ($restricted = $this->ensureNotStaff($request, 'patients.account_view')) {
            return $restricted;
        }

        $customer = Customer::with([
            'admin:id,name,email,clinic_id',
            'admin.clinic:id,clinic_code,name,branch_name,city',
        ])->findOrFail($id);

        $masterAppointments = MasterAppointment::with([
            'clinic:id,clinic_code,name,branch_name,city',
            'admin:id,name,email',
            'salesTeam:id,sales_code,name,department',
            'packageServices' => function ($q) {
                $q->with([
                    'service:id,service_category_id,name,price',
                    'service.category:id,name',
                    'staff:id,staff_code,name,designation',
                ])->orderBy('id');
            },
            'sessions' => function ($q) {
                $q->with([
                    'service:id,name,price',
                    'staff:id,staff_code,name,designation',
                    'executedBy:id,staff_code,name,designation',
                ])->orderBy('session_number');
            },
            'products:id,master_appointment_id,inventory_product_id,product_name,business_unit,quantity,unit_price,total_price,paid_amount',
            'payments' => function ($q) {
                $q->with('admin:id,name,email')->orderByDesc('payment_date')->orderByDesc('id');
            },
        ])
            ->where('customer_id', $customer->id)
            ->orderByDesc('appointment_date')
            ->orderByDesc('id')
            ->get();

        $productSales = ProductSale::with([
            'clinic:id,clinic_code,name,branch_name,city',
            'admin:id,name,email',
            'salesMember:id,sales_code,name',
            'items:id,product_sale_id,product_id,product_name,business_unit,quantity,unit_price,gst_percentage,discount,total_price',
            'payments' => function ($q) {
                $q->with('admin:id,name,email')->orderByDesc('payment_date')->orderByDesc('id');
            },
        ])
            ->where('customer_id', $customer->id)
            ->orderByDesc('sale_date')
            ->orderByDesc('id')
            ->get();

        // Build unified chronological payment ledger
        $payments = [];
        $packagesTotalBilled = 0.0;
        $packagesTotalPaid = 0.0;
        $packagesTotalDiscount = 0.0;
        $packagesTotalPending = 0.0;
        $totalSessionsCount = 0;
        $completedSessionsCount = 0;
        $totalPackagesCount = 0;
        $totalCounsellingsCount = 0;

        foreach ($masterAppointments as $master) {
            $fee = (float) ($master->appointment_fees ?? 0);
            $paid = (float) $master->total_paid;
            $discount = (float) $master->total_discount;
            $pending = (float) $master->balance_remaining;

            $packagesTotalBilled += $fee;
            $packagesTotalPaid += $paid;
            $packagesTotalDiscount += $discount;
            $packagesTotalPending += $pending;

            if ($master->booking_type === 'counselling') {
                $totalCounsellingsCount++;
            } else {
                $totalPackagesCount++;
            }

            $totalSessionsCount += $master->sessions->count();
            $completedSessionsCount += $master->sessions->where('status', 'completed')->count();

            if ($master->payments->isNotEmpty()) {
                foreach ($master->payments as $p) {
                    $payments[] = [
                        'id' => 'apt-' . $p->id,
                        'payment_id' => $p->id,
                        'source_type' => 'appointment',
                        'booking_type' => $master->booking_type ?? 'appointment',
                        'reference_id' => $master->id,
                        'reference_number' => $master->appointment_number,
                        'receipt_number' => $p->receipt_number,
                        'payment_date' => $p->payment_date ? $p->payment_date->format('Y-m-d') : ($p->created_at ? $p->created_at->format('Y-m-d') : null),
                        'created_at' => $p->created_at?->toIso8601String(),
                        'payment_mode' => $p->payment_mode,
                        'amount' => (float) $p->amount,
                        'service_amount' => (float) ($p->service_amount ?? 0),
                        'product_amount' => (float) ($p->product_amount ?? 0),
                        'discount_amount' => (float) ($p->service_discount ?? 0) + (float) ($p->product_discount ?? 0),
                        'balance_remaining' => (float) ($p->balance_remaining ?? 0),
                        'payment_notes' => $p->payment_notes,
                        'collected_by' => $p->admin ? [
                            'id' => $p->admin->id,
                            'name' => $p->admin->name,
                            'email' => $p->admin->email,
                        ] : null,
                        'clinic' => $master->clinic ? [
                            'id' => $master->clinic->id,
                            'name' => $master->clinic->name,
                            'branch_name' => $master->clinic->branch_name,
                        ] : null,
                    ];
                }
            } else {
                // Legacy fallback if payments were recorded directly on sessions
                foreach ($master->sessions as $s) {
                    if ((float) ($s->payment_amount ?? 0) > 0) {
                        $payments[] = [
                            'id' => 'ses-' . $s->id,
                            'payment_id' => $s->id,
                            'source_type' => 'session_legacy',
                            'booking_type' => $master->booking_type ?? 'appointment',
                            'reference_id' => $master->id,
                            'reference_number' => $master->appointment_number,
                            'receipt_number' => null,
                            'payment_date' => $s->payment_date ?: ($s->session_date ?: $master->appointment_date),
                            'created_at' => $s->created_at?->toIso8601String(),
                            'payment_mode' => $s->payment_mode ?: 'cash',
                            'amount' => (float) $s->payment_amount,
                            'service_amount' => (float) $s->payment_amount,
                            'product_amount' => 0.0,
                            'discount_amount' => 0.0,
                            'balance_remaining' => $pending,
                            'payment_notes' => $s->payment_notes,
                            'collected_by' => $master->admin ? [
                                'id' => $master->admin->id,
                                'name' => $master->admin->name,
                                'email' => $master->admin->email,
                            ] : null,
                            'clinic' => $master->clinic ? [
                                'id' => $master->clinic->id,
                                'name' => $master->clinic->name,
                                'branch_name' => $master->clinic->branch_name,
                            ] : null,
                        ];
                    }
                }
            }
        }

        $retailTotalBilled = 0.0;
        $retailTotalPaid = 0.0;
        $retailTotalDiscount = 0.0;
        $retailTotalPending = 0.0;

        foreach ($productSales as $sale) {
            $total = (float) ($sale->total_amount ?? 0);
            $paid = (float) ($sale->paid_amount ?? 0);
            $paymentDisc = (float) $sale->payments->sum(fn ($p) => (float) ($p->discount_amount ?? 0));
            $saleDisc = (float) ($sale->discount_amount ?? 0);
            $pending = max(0.0, $total - ($paid + $paymentDisc));

            $retailTotalBilled += $total;
            $retailTotalPaid += $paid;
            $retailTotalDiscount += $saleDisc + $paymentDisc;
            $retailTotalPending += $pending;

            if ($sale->payments->isNotEmpty()) {
                foreach ($sale->payments as $sp) {
                    $payments[] = [
                        'id' => 'prd-' . $sp->id,
                        'payment_id' => $sp->id,
                        'source_type' => 'product_sale',
                        'booking_type' => 'retail',
                        'reference_id' => $sale->id,
                        'reference_number' => $sale->sale_number,
                        'receipt_number' => $sp->receipt_number ?: $sale->receipt_number,
                        'payment_date' => $sp->payment_date ? $sp->payment_date->format('Y-m-d') : ($sale->sale_date ? $sale->sale_date->format('Y-m-d') : null),
                        'created_at' => $sp->created_at?->toIso8601String(),
                        'payment_mode' => $sp->payment_mode,
                        'amount' => (float) $sp->amount,
                        'service_amount' => 0.0,
                        'product_amount' => (float) $sp->amount,
                        'discount_amount' => (float) ($sp->discount_amount ?? 0),
                        'balance_remaining' => (float) ($sp->balance_remaining ?? 0),
                        'payment_notes' => $sp->payment_notes,
                        'collected_by' => $sp->admin ? [
                            'id' => $sp->admin->id,
                            'name' => $sp->admin->name,
                            'email' => $sp->admin->email,
                        ] : null,
                        'clinic' => $sale->clinic ? [
                            'id' => $sale->clinic->id,
                            'name' => $sale->clinic->name,
                            'branch_name' => $sale->clinic->branch_name,
                        ] : null,
                    ];
                }
            } elseif ($paid > 0) {
                $payments[] = [
                    'id' => 'prd-sale-' . $sale->id,
                    'payment_id' => $sale->id,
                    'source_type' => 'product_sale',
                    'booking_type' => 'retail',
                    'reference_id' => $sale->id,
                    'reference_number' => $sale->sale_number,
                    'receipt_number' => $sale->receipt_number,
                    'payment_date' => $sale->sale_date ? $sale->sale_date->format('Y-m-d') : null,
                    'created_at' => $sale->created_at?->toIso8601String(),
                    'payment_mode' => $sale->payment_mode,
                    'amount' => $paid,
                    'service_amount' => 0.0,
                    'product_amount' => $paid,
                    'discount_amount' => $saleDisc,
                    'balance_remaining' => $pending,
                    'payment_notes' => $sale->notes,
                    'collected_by' => $sale->admin ? [
                        'id' => $sale->admin->id,
                        'name' => $sale->admin->name,
                        'email' => $sale->admin->email,
                    ] : null,
                    'clinic' => $sale->clinic ? [
                        'id' => $sale->clinic->id,
                        'name' => $sale->clinic->name,
                        'branch_name' => $sale->clinic->branch_name,
                    ] : null,
                ];
            }
        }

        // Sort all payments newest first
        usort($payments, function ($a, $b) {
            $dateCmp = strcmp((string) ($b['payment_date'] ?? ''), (string) ($a['payment_date'] ?? ''));
            if ($dateCmp !== 0) {
                return $dateCmp;
            }
            return strcmp((string) ($b['created_at'] ?? ''), (string) ($a['created_at'] ?? ''));
        });

        return response()->json([
            'customer' => $customer,
            'summary' => [
                'grand_total_billed' => round($packagesTotalBilled + $retailTotalBilled, 2),
                'grand_total_paid' => round($packagesTotalPaid + $retailTotalPaid, 2),
                'grand_total_discount' => round($packagesTotalDiscount + $retailTotalDiscount, 2),
                'grand_total_pending' => round($packagesTotalPending + $retailTotalPending, 2),
                'packages_total_billed' => round($packagesTotalBilled, 2),
                'packages_total_paid' => round($packagesTotalPaid, 2),
                'packages_total_discount' => round($packagesTotalDiscount, 2),
                'packages_total_pending' => round($packagesTotalPending, 2),
                'retail_total_billed' => round($retailTotalBilled, 2),
                'retail_total_paid' => round($retailTotalPaid, 2),
                'retail_total_discount' => round($retailTotalDiscount, 2),
                'retail_total_pending' => round($retailTotalPending, 2),
                'total_packages_count' => $totalPackagesCount,
                'total_counsellings_count' => $totalCounsellingsCount,
                'total_sessions_count' => $totalSessionsCount,
                'completed_sessions_count' => $completedSessionsCount,
                'total_retail_sales_count' => $productSales->count(),
                'total_payments_count' => count($payments),
            ],
            'payments' => $payments,
            'packages' => $masterAppointments,
            'product_sales' => $productSales,
        ]);
    }

    /**
     * Update the specified customer.
     */
    public function update(Request $request, int $id): JsonResponse
    {
        if ($restricted = $this->ensureNotStaff($request, 'patients.edit')) {
            return $restricted;
        }

        $customer = Customer::findOrFail($id);

        $admin = $request->user();
        $creator = $customer->admin ?: ($customer->admin_id ? Admin::find($customer->admin_id) : null);
        $isSameClinic = $admin->clinic_id && $creator && $creator->clinic_id && (int) $admin->clinic_id === (int) $creator->clinic_id;

        if (! ($admin instanceof Staff) && $customer->admin_id && (int) $customer->admin_id !== (int) $admin->id && ! $isSameClinic) {
            return response()->json([
                'message' => 'Unauthorized. You can only edit customers registered by you or your clinic.',
            ], 403);
        }
        if ($admin instanceof Staff && $customer->admin_id && $creator && $creator->clinic_id && $admin->clinic_id && (int) $admin->clinic_id !== (int) $creator->clinic_id) {
            return response()->json([
                'message' => 'Unauthorized. You can only edit customers in your clinic.',
            ], 403);
        }

        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'mobile' => ['required', 'string', 'max:30'],
            'email' => ['nullable', 'email', 'max:255'],
            'gender' => ['required', Rule::in(['male', 'female', 'other'])],
            'age' => ['required', 'integer', 'min:1', 'max:150'],
            'address' => ['nullable', 'string', 'max:1000'],
            'image' => ['nullable'],
            'remove_image' => ['sometimes', 'boolean'],
            'is_active' => ['sometimes', 'boolean'],
        ]);

        $imagePath = $customer->image;

        if ($request->hasFile('image')) {
            $request->validate([
                'image' => ['file', 'mimes:jpeg,png,jpg,webp,gif,bmp,svg', 'max:5120'],
            ], [
                'image.file' => 'The customer photo must be a valid image file.',
                'image.mimes' => 'The customer photo must be a file of type: jpeg, png, jpg, webp, gif, bmp, svg.',
                'image.max' => 'The customer photo size cannot exceed 5MB.',
            ]);
            // Delete old file if present
            if ($customer->image && Storage::disk('public')->exists($customer->image)) {
                Storage::disk('public')->delete($customer->image);
            }
            $imagePath = $request->file('image')->store('customers', 'public');
        } elseif ($request->filled('image') && is_string($request->input('image')) && str_starts_with($request->input('image'), 'data:image')) {
            if ($customer->image && Storage::disk('public')->exists($customer->image)) {
                Storage::disk('public')->delete($customer->image);
            }
            $dataUri = $request->input('image');
            if (preg_match('/^data:image\/(\w+);base64,/', $dataUri, $type)) {
                $data = substr($dataUri, strpos($dataUri, ',') + 1);
                $type = strtolower($type[1]);
                $data = base64_decode($data);
                if ($data !== false) {
                    $fileName = 'customers/'.Str::random(40).'.'.$type;
                    Storage::disk('public')->put($fileName, $data);
                    $imagePath = $fileName;
                }
            }
        } elseif ($request->boolean('remove_image')) {
            if ($customer->image && Storage::disk('public')->exists($customer->image)) {
                Storage::disk('public')->delete($customer->image);
            }
            $imagePath = null;
        }

        $customer->update([
            'name' => $validated['name'],
            'mobile' => $validated['mobile'],
            'email' => $validated['email'] ?? null,
            'gender' => $validated['gender'],
            'age' => $validated['age'],
            'address' => $validated['address'] ?? null,
            'image' => $imagePath,
            'is_active' => $validated['is_active'] ?? $customer->is_active,
        ]);

        $admin = $request->user();
        AdminActivityLog::record(
            StaffPermissionCatalog::actorType($admin),
            $admin->id,
            'customer_updated',
            "'{$admin->name}' updated customer '{$customer->name}' (ID: {$customer->id}).",
            $request
        );

        return response()->json([
            'message' => 'Customer updated successfully.',
            'customer' => $customer->load('admin:id,name,email'),
        ]);
    }

    /**
     * Remove the specified customer.
     */
    public function destroy(Request $request, int $id): JsonResponse
    {
        if ($restricted = $this->ensureNotStaff($request, 'patients.delete')) {
            return $restricted;
        }

        $customer = Customer::findOrFail($id);

        $admin = $request->user();
        $creator = $customer->admin ?: ($customer->admin_id ? Admin::find($customer->admin_id) : null);
        $isSameClinic = $admin->clinic_id && $creator && $creator->clinic_id && (int) $admin->clinic_id === (int) $creator->clinic_id;

        if (! ($admin instanceof Staff) && $customer->admin_id && (int) $customer->admin_id !== (int) $admin->id && ! $isSameClinic) {
            return response()->json([
                'message' => 'Unauthorized. You can only delete customers registered by you or your clinic.',
            ], 403);
        }
        if ($admin instanceof Staff && $customer->admin_id && $creator && $creator->clinic_id && $admin->clinic_id && (int) $admin->clinic_id !== (int) $creator->clinic_id) {
            return response()->json([
                'message' => 'Unauthorized. You can only delete customers in your clinic.',
            ], 403);
        }

        $customerName = $customer->name;

        if ($customer->image && Storage::disk('public')->exists($customer->image)) {
            Storage::disk('public')->delete($customer->image);
        }

        $customer->delete();

        $admin = $request->user();
        AdminActivityLog::record(
            StaffPermissionCatalog::actorType($admin),
            $admin->id,
            'customer_deleted',
            "'{$admin->name}' deleted customer '{$customerName}' (ID: {$id}).",
            $request
        );

        return response()->json([
            'message' => 'Customer deleted successfully.',
        ]);
    }

    /**
     * Quick statistics for customers.
     */
    public function stats(Request $request): JsonResponse
    {
        if ($restricted = $this->ensureNotStaff($request)) {
            return $restricted;
        }

        $total = Customer::count();
        $active = Customer::where('is_active', true)->count();
        $inactive = Customer::where('is_active', false)->count();

        return response()->json([
            'total' => $total,
            'active' => $active,
            'inactive' => $inactive,
        ]);
    }
}
