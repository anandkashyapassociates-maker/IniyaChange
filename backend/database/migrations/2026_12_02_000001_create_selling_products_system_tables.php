<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        // 1. Extend inventory_categories with parent_id (for Sub-Categories) and product_type ('Consumable' vs 'Selling')
        if (Schema::hasTable('inventory_categories')) {
            Schema::table('inventory_categories', function (Blueprint $table) {
                if (! Schema::hasColumn('inventory_categories', 'parent_id')) {
                    $table->foreignId('parent_id')
                        ->nullable()
                        ->after('id')
                        ->constrained('inventory_categories')
                        ->nullOnDelete();
                }
                if (! Schema::hasColumn('inventory_categories', 'product_type')) {
                    $table->string('product_type', 50)->default('Consumable')->after('parent_id')->index();
                }
            });

            // Relax global unique on name so Consumable / Selling / Sub-Categories can share names cleanly
            try {
                $indexes = DB::select("SHOW INDEX FROM inventory_categories WHERE Key_name = 'inventory_categories_name_unique'");
                if (! empty($indexes)) {
                    Schema::table('inventory_categories', function (Blueprint $table) {
                        $table->dropUnique('inventory_categories_name_unique');
                    });
                }
            } catch (\Throwable $e) {
                // Ignore if index already removed
            }
        }

        // 2. Extend inventory_brands with product_type ('Consumable' vs 'Selling')
        if (Schema::hasTable('inventory_brands')) {
            Schema::table('inventory_brands', function (Blueprint $table) {
                if (! Schema::hasColumn('inventory_brands', 'product_type')) {
                    $table->string('product_type', 50)->default('Consumable')->after('id')->index();
                }
            });

            try {
                $indexes = DB::select("SHOW INDEX FROM inventory_brands WHERE Key_name = 'inventory_brands_name_unique'");
                if (! empty($indexes)) {
                    Schema::table('inventory_brands', function (Blueprint $table) {
                        $table->dropUnique('inventory_brands_name_unique');
                    });
                }
            } catch (\Throwable $e) {
                // Ignore if index already removed
            }
        }

        // 3. Extend inventory_products with sub_category_id, sku, description, selling_price
        if (Schema::hasTable('inventory_products')) {
            Schema::table('inventory_products', function (Blueprint $table) {
                if (! Schema::hasColumn('inventory_products', 'sub_category_id')) {
                    $table->foreignId('sub_category_id')
                        ->nullable()
                        ->after('category_id')
                        ->constrained('inventory_categories')
                        ->nullOnDelete();
                }
                if (! Schema::hasColumn('inventory_products', 'sku')) {
                    $table->string('sku', 100)->nullable()->after('product_name')->index();
                }
                if (! Schema::hasColumn('inventory_products', 'description')) {
                    $table->text('description')->nullable()->after('sku');
                }
                if (! Schema::hasColumn('inventory_products', 'selling_price')) {
                    $table->decimal('selling_price', 10, 2)->nullable()->after('mrp');
                }
            });
        }

        // 4. Create product_sales table (Patient-wise Selling Product Sales & Receipts)
        if (! Schema::hasTable('product_sales')) {
            Schema::create('product_sales', function (Blueprint $table) {
                $table->id();
                $table->string('sale_number', 50)->unique();
                $table->string('receipt_number', 50)->unique();
                $table->foreignId('clinic_id')->nullable()->constrained('clinics')->nullOnDelete();
                $table->foreignId('customer_id')->constrained('customers')->restrictOnDelete();
                $table->foreignId('admin_id')->nullable()->constrained('admins')->nullOnDelete();
                $table->foreignId('sales_member_id')->nullable()->constrained('sales_members')->nullOnDelete();
                $table->date('sale_date')->index();
                $table->decimal('subtotal', 12, 2)->default(0);
                $table->decimal('discount_amount', 12, 2)->default(0);
                $table->decimal('tax_amount', 12, 2)->default(0);
                $table->decimal('total_amount', 12, 2)->default(0);
                $table->decimal('paid_amount', 12, 2)->default(0);
                $table->string('payment_mode', 50)->default('cash');
                $table->string('payment_status', 20)->default('paid')->index();
                $table->string('receipt_status', 20)->default('ready')->index();
                $table->text('notes')->nullable();
                $table->timestamps();
                $table->softDeletes();
            });
        }

        // 5. Create product_sale_items table (Line items sold in each patient receipt)
        if (! Schema::hasTable('product_sale_items')) {
            Schema::create('product_sale_items', function (Blueprint $table) {
                $table->id();
                $table->foreignId('product_sale_id')->constrained('product_sales')->cascadeOnDelete();
                $table->foreignId('product_id')->constrained('inventory_products')->restrictOnDelete();
                $table->string('product_name');
                $table->string('business_unit', 50)->nullable();
                $table->unsignedInteger('quantity');
                $table->decimal('unit_price', 10, 2)->default(0);
                $table->decimal('discount', 10, 2)->default(0);
                $table->decimal('total_price', 12, 2)->default(0);
                $table->timestamps();
            });
        }

        // 6. Link inventory_stock_logs to product_sale_id and customer_id for audit trail
        if (Schema::hasTable('inventory_stock_logs')) {
            Schema::table('inventory_stock_logs', function (Blueprint $table) {
                if (! Schema::hasColumn('inventory_stock_logs', 'product_sale_id')) {
                    $table->foreignId('product_sale_id')
                        ->nullable()
                        ->after('admin_id')
                        ->constrained('product_sales')
                        ->nullOnDelete();
                }
                if (! Schema::hasColumn('inventory_stock_logs', 'customer_id')) {
                    $table->foreignId('customer_id')
                        ->nullable()
                        ->after('product_sale_id')
                        ->constrained('customers')
                        ->nullOnDelete();
                }
            });
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        if (Schema::hasTable('inventory_stock_logs')) {
            Schema::table('inventory_stock_logs', function (Blueprint $table) {
                if (Schema::hasColumn('inventory_stock_logs', 'customer_id')) {
                    $table->dropForeign(['customer_id']);
                    $table->dropColumn('customer_id');
                }
                if (Schema::hasColumn('inventory_stock_logs', 'product_sale_id')) {
                    $table->dropForeign(['product_sale_id']);
                    $table->dropColumn('product_sale_id');
                }
            });
        }

        Schema::dropIfExists('product_sale_items');
        Schema::dropIfExists('product_sales');

        if (Schema::hasTable('inventory_products')) {
            Schema::table('inventory_products', function (Blueprint $table) {
                if (Schema::hasColumn('inventory_products', 'sub_category_id')) {
                    $table->dropForeign(['sub_category_id']);
                    $table->dropColumn('sub_category_id');
                }
                foreach (['sku', 'description', 'selling_price'] as $col) {
                    if (Schema::hasColumn('inventory_products', $col)) {
                        $table->dropColumn($col);
                    }
                }
            });
        }

        if (Schema::hasTable('inventory_brands')) {
            Schema::table('inventory_brands', function (Blueprint $table) {
                if (Schema::hasColumn('inventory_brands', 'product_type')) {
                    $table->dropColumn('product_type');
                }
            });
        }

        if (Schema::hasTable('inventory_categories')) {
            Schema::table('inventory_categories', function (Blueprint $table) {
                if (Schema::hasColumn('inventory_categories', 'parent_id')) {
                    $table->dropForeign(['parent_id']);
                    $table->dropColumn('parent_id');
                }
                if (Schema::hasColumn('inventory_categories', 'product_type')) {
                    $table->dropColumn('product_type');
                }
            });
        }
    }
};
