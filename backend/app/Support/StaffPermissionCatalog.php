<?php

namespace App\Support;

use App\Models\Admin;
use App\Models\Staff;

class StaffPermissionCatalog
{
    /**
     * Complete structured catalog matching every Admin Sidebar section, sub-section,
     * and granular inside-section action permissions.
     *
     * @return array<int, array<string, mixed>>
     */
    public static function sections(): array
    {
        return [
            [
                'key' => 'clinic_management',
                'label' => 'Clinic Management',
                'description' => 'Access clinic branch staff directory and profiles.',
                'groups' => [
                    [
                        'key' => 'staff_details',
                        'label' => 'Staff Details',
                        'permissions' => [
                            ['key' => 'clinic_management.staff.view', 'label' => 'View Staff Details & Profiles', 'type' => 'view'],
                        ],
                    ],
                ],
            ],
            [
                'key' => 'patients',
                'label' => 'Patient Directory',
                'description' => 'View, register, update, delete patients and inspect patient ledger accounts.',
                'groups' => [
                    [
                        'key' => 'patient_directory',
                        'label' => 'Patient Directory',
                        'permissions' => [
                            ['key' => 'patients.view', 'label' => 'View Patient Directory & Profile', 'type' => 'view'],
                            ['key' => 'patients.create', 'label' => 'Register New Patient', 'type' => 'create'],
                            ['key' => 'patients.edit', 'label' => 'Edit Patient Information', 'type' => 'edit'],
                            ['key' => 'patients.delete', 'label' => 'Delete Patient Record', 'type' => 'delete'],
                            ['key' => 'patients.account_view', 'label' => 'View Patient Financial Account & History', 'type' => 'view'],
                        ],
                    ],
                ],
            ],
            [
                'key' => 'packages',
                'label' => 'Packages',
                'description' => 'Book packages, manage packages directory, clinic appointment details, and service calendar.',
                'groups' => [
                    [
                        'key' => 'book_packages',
                        'label' => 'Book Packages',
                        'permissions' => [
                            ['key' => 'packages.book.create', 'label' => 'Book New Package', 'type' => 'create'],
                        ],
                    ],
                    [
                        'key' => 'packages_directory',
                        'label' => 'Packages Directory',
                        'permissions' => [
                            ['key' => 'packages.directory.view', 'label' => 'View Packages Directory & Details', 'type' => 'view'],
                            ['key' => 'packages.directory.edit', 'label' => 'Edit Package, Sessions & Reschedule', 'type' => 'edit'],
                            ['key' => 'packages.directory.delete', 'label' => 'Delete Package / Session', 'type' => 'delete'],
                            ['key' => 'packages.directory.collect_payment', 'label' => 'Collect Payment & Print Receipts', 'type' => 'action'],
                            ['key' => 'packages.directory.manage_products', 'label' => 'Add / Remove Retail Products in Package', 'type' => 'action'],
                            ['key' => 'packages.directory.manage_partners', 'label' => 'Manage Sales / Staff Commission Partners', 'type' => 'action'],
                        ],
                    ],
                    [
                        'key' => 'appointment_details',
                        'label' => 'Appointment Details',
                        'permissions' => [
                            ['key' => 'packages.appointments_list.view', 'label' => 'View Clinic Appointment Details List', 'type' => 'view'],
                            ['key' => 'packages.appointments_list.manage_status', 'label' => 'Manage Consumables & Clinic Session Actions', 'type' => 'action'],
                        ],
                    ],
                    [
                        'key' => 'service_calendar',
                        'label' => 'Service Calendar',
                        'permissions' => [
                            ['key' => 'packages.calendar.view', 'label' => 'View Full Clinic Service Calendar', 'type' => 'view'],
                            ['key' => 'packages.calendar.book', 'label' => 'Add Service / Book Slot / Block Time', 'type' => 'create'],
                        ],
                    ],
                    [
                        'key' => 'my_appointments',
                        'label' => 'My Appointments',
                        'permissions' => [
                            ['key' => 'packages.my_appointments.view', 'label' => 'View Assigned Staff Appointments & Sessions', 'type' => 'view'],
                        ],
                    ],
                ],
            ],
            [
                'key' => 'service_execution',
                'label' => 'Service Execution',
                'description' => 'Select patient, view all booked services, assign execution staff commission, collect rating, feedback & digital signature, and complete service execution.',
                'groups' => [
                    [
                        'key' => 'service_execution_ops',
                        'label' => 'Service Execution Operations',
                        'permissions' => [
                            ['key' => 'service_execution.view', 'label' => 'Select Patient & View Attached Services', 'type' => 'view'],
                            ['key' => 'service_execution.execute', 'label' => 'Execute Service, Assign Staff Commission, Rating, Feedback & Signature', 'type' => 'action'],
                        ],
                    ],
                ],
            ],
            [
                'key' => 'open_bookings',
                'label' => 'Open Booking',
                'description' => 'Create advance open bookings, convert them to packages, or process refunds.',
                'groups' => [
                    [
                        'key' => 'create_openbooking',
                        'label' => 'Create Openbooking',
                        'permissions' => [
                            ['key' => 'open_bookings.create', 'label' => 'Create Openbooking & View Advance Receipt', 'type' => 'create'],
                        ],
                    ],
                    [
                        'key' => 'openbooking_details',
                        'label' => 'Openbooking Details',
                        'permissions' => [
                            ['key' => 'open_bookings.view', 'label' => 'View Openbooking Details & Receipts', 'type' => 'view'],
                            ['key' => 'open_bookings.convert', 'label' => 'Convert Openbooking to Package Booking', 'type' => 'action'],
                            ['key' => 'open_bookings.refund', 'label' => 'Process Openbooking Refund', 'type' => 'action'],
                            ['key' => 'open_bookings.delete', 'label' => 'Delete Refunded Openbooking', 'type' => 'delete'],
                        ],
                    ],
                ],
            ],
            [
                'key' => 'counselling',
                'label' => 'Counselling',
                'description' => 'Create and manage clinic counselling bookings and fee collections.',
                'groups' => [
                    [
                        'key' => 'create_counselling',
                        'label' => 'Create Counselling',
                        'permissions' => [
                            ['key' => 'counselling.create', 'label' => 'Create New Counselling Booking', 'type' => 'create'],
                        ],
                    ],
                    [
                        'key' => 'counselling_directory',
                        'label' => 'Counselling Directory',
                        'permissions' => [
                            ['key' => 'counselling.view', 'label' => 'View Counselling Directory & Details', 'type' => 'view'],
                            ['key' => 'counselling.edit', 'label' => 'Edit Counselling Booking', 'type' => 'edit'],
                            ['key' => 'counselling.delete', 'label' => 'Delete Counselling Booking', 'type' => 'delete'],
                            ['key' => 'counselling.collect_payment', 'label' => 'Collect Counselling Payment & Receipt', 'type' => 'action'],
                        ],
                    ],
                ],
            ],
            [
                'key' => 'inventory',
                'label' => 'Inventory Management',
                'description' => 'Manage consumable sub-categories, products, stock additions, and stock issues.',
                'groups' => [
                    [
                        'key' => 'inventory_subcategories',
                        'label' => 'Sub-Categories',
                        'permissions' => [
                            ['key' => 'inventory.subcategories.view', 'label' => 'View Inventory Sub-Categories', 'type' => 'view'],
                            ['key' => 'inventory.subcategories.create', 'label' => 'Create Sub-Category', 'type' => 'create'],
                            ['key' => 'inventory.subcategories.edit', 'label' => 'Edit Sub-Category', 'type' => 'edit'],
                            ['key' => 'inventory.subcategories.delete', 'label' => 'Delete Sub-Category', 'type' => 'delete'],
                        ],
                    ],
                    [
                        'key' => 'inventory_products',
                        'label' => 'Create Product & All Products',
                        'permissions' => [
                            ['key' => 'inventory.products.view', 'label' => 'View All Products', 'type' => 'view'],
                            ['key' => 'inventory.products.create', 'label' => 'Create New Product', 'type' => 'create'],
                            ['key' => 'inventory.products.edit', 'label' => 'Edit Product Details', 'type' => 'edit'],
                            ['key' => 'inventory.products.delete', 'label' => 'Delete Product', 'type' => 'delete'],
                        ],
                    ],
                    [
                        'key' => 'inventory_stocks',
                        'label' => 'Stock Ledger',
                        'permissions' => [
                            ['key' => 'inventory.stocks.view', 'label' => 'View Stock Ledger & Passbook Logs', 'type' => 'view'],
                            ['key' => 'inventory.stocks.add', 'label' => 'Add / Purchase Stock & Edit Stock Info', 'type' => 'action'],
                            ['key' => 'inventory.stocks.issue', 'label' => 'Issue / Less Consumable Stock', 'type' => 'action'],
                        ],
                    ],
                ],
            ],
            [
                'key' => 'retail_products',
                'label' => 'Retail Products',
                'description' => 'Sell retail products, view billing history, print receipts, and collect due amounts.',
                'groups' => [
                    [
                        'key' => 'product_billing',
                        'label' => 'Product Billing',
                        'permissions' => [
                            ['key' => 'retail_products.sell', 'label' => 'Create Retail Product Bill / Sale', 'type' => 'create'],
                        ],
                    ],
                    [
                        'key' => 'billing_history',
                        'label' => 'Billing History',
                        'permissions' => [
                            ['key' => 'retail_products.history.view', 'label' => 'View Billing History & Print Receipts', 'type' => 'view'],
                            ['key' => 'retail_products.history.collect_due', 'label' => 'Collect Due Balance on Retail Bills', 'type' => 'action'],
                        ],
                    ],
                ],
            ],
            [
                'key' => 'reports',
                'label' => 'Reports',
                'description' => 'Access clinic-wide operational, sales, tax, inventory, and staff analytics reports.',
                'groups' => [
                    [
                        'key' => 'clinic_reports',
                        'label' => 'Report Sections',
                        'permissions' => [
                            ['key' => 'reports.appointments.view', 'label' => 'Appointment Reports', 'type' => 'view'],
                            ['key' => 'reports.services.view', 'label' => 'Service Reports', 'type' => 'view'],
                            ['key' => 'reports.packages.view', 'label' => 'Package Reports', 'type' => 'view'],
                            ['key' => 'reports.categories.view', 'label' => 'Category Reports', 'type' => 'view'],
                            ['key' => 'reports.counselling.view', 'label' => 'Counselling Reports', 'type' => 'view'],
                            ['key' => 'reports.retail.view', 'label' => 'Retail Reports', 'type' => 'view'],
                            ['key' => 'reports.refunds.view', 'label' => 'Refund Reports', 'type' => 'view'],
                            ['key' => 'reports.sales.view', 'label' => 'Sales Report', 'type' => 'view'],
                            ['key' => 'reports.tax.view', 'label' => 'Tax Report', 'type' => 'view'],
                            ['key' => 'reports.inventory.view', 'label' => 'Inventory Reports', 'type' => 'view'],
                            ['key' => 'reports.staff.view', 'label' => 'Staff Reports (Clinic-Wide)', 'type' => 'view'],
                        ],
                    ],
                ],
            ],
        ];
    }

    /**
     * Flat list of all valid permission keys.
     *
     * @return array<int, string>
     */
    public static function allKeys(): array
    {
        $keys = [];
        foreach (self::sections() as $section) {
            foreach ($section['groups'] as $group) {
                foreach ($group['permissions'] as $perm) {
                    $keys[] = $perm['key'];
                }
            }
        }

        return $keys;
    }

    /**
     * Preset templates SuperAdmin can apply with 1 click and then customize.
     *
     * @return array<string, array<string, mixed>>
     */
    public static function presets(): array
    {
        return [
            'basic_staff' => [
                'label' => 'Basic Staff (Personal Only)',
                'description' => 'Default staff portal only (Staff Reports: Business Volume & Commission, KYC, Profile).',
                'permissions' => [],
            ],
            'front_desk' => [
                'label' => 'Front Desk / Receptionist',
                'description' => 'Patients, Package Booking & Collections, Open Booking, Counselling, Retail Billing & Calendar.',
                'permissions' => [
                    'patients.view', 'patients.create', 'patients.edit', 'patients.account_view',
                    'packages.book.create', 'packages.directory.view', 'packages.directory.edit', 'packages.directory.collect_payment',
                    'packages.appointments_list.view', 'packages.appointments_list.manage_status', 'packages.my_appointments.view',
                    'service_execution.view', 'service_execution.execute',
                    'packages.calendar.view', 'packages.calendar.book',
                    'open_bookings.create', 'open_bookings.view', 'open_bookings.convert',
                    'counselling.create', 'counselling.view', 'counselling.edit', 'counselling.collect_payment',
                    'retail_products.sell', 'retail_products.history.view', 'retail_products.history.collect_due',
                ],
            ],
            'inventory_coordinator' => [
                'label' => 'Inventory & Retail Coordinator',
                'description' => 'Full Inventory Management, Retail Billing, Stock Ledger & Inventory/Retail Reports.',
                'permissions' => [
                    'inventory.subcategories.view', 'inventory.subcategories.create', 'inventory.subcategories.edit',
                    'inventory.products.view', 'inventory.products.create', 'inventory.products.edit',
                    'inventory.stocks.view', 'inventory.stocks.add', 'inventory.stocks.issue',
                    'retail_products.sell', 'retail_products.history.view', 'retail_products.history.collect_due',
                    'reports.inventory.view', 'reports.retail.view',
                ],
            ],
            'clinic_manager' => [
                'label' => 'Clinic Manager (Full Clinic Access)',
                'description' => 'Access to all Admin sidebar sections and operations across their assigned clinic.',
                'permissions' => self::allKeys(),
            ],
        ];
    }

    /**
     * Filter & deduplicate submitted permission keys against valid catalog keys.
     *
     * @param  array<int, mixed>  $permissions
     * @return array<int, string>
     */
    public static function sanitize(array $permissions): array
    {
        $validMap = array_flip(self::allKeys());
        $clean = [];
        foreach ($permissions as $key) {
            if (is_string($key) && isset($validMap[$key])) {
                $clean[$key] = true;
            }
        }

        return array_keys($clean);
    }

    /**
     * Safely resolve nullable admin_id foreign key (returns null when actor is Staff).
     */
    public static function resolveAdminForeignId(mixed $user): ?int
    {
        if ($user instanceof Admin) {
            return (int) $user->id;
        }

        return null;
    }

    /**
     * Safely resolve required (non-nullable) admin_id foreign key referencing admins.id.
     */
    public static function resolveRequiredAdminForeignId(mixed $user, ?int $preferredAdminId = null): int
    {
        if ($user instanceof Admin) {
            return (int) $user->id;
        }

        if ($preferredAdminId && Admin::whereKey($preferredAdminId)->exists()) {
            return $preferredAdminId;
        }

        if ($user && ! empty($user->clinic_id)) {
            $clinicAdminId = Admin::where('clinic_id', $user->clinic_id)->orderBy('id')->value('id');
            if ($clinicAdminId) {
                return (int) $clinicAdminId;
            }
        }

        return (int) (Admin::orderBy('id')->value('id') ?? 1);
    }

    /**
     * Resolve actor type ('staff' or 'admin') for AdminActivityLog.
     */
    public static function actorType(mixed $user): string
    {
        return ($user instanceof Staff) ? 'staff' : 'admin';
    }
}
