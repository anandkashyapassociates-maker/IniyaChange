<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        if (Schema::hasTable('inventory_products') && ! Schema::hasColumn('inventory_products', 'gst_percentage')) {
            Schema::table('inventory_products', function (Blueprint $table) {
                $table->decimal('gst_percentage', 5, 2)->nullable()->after('selling_price');
            });
        }

        if (Schema::hasTable('product_sale_items') && ! Schema::hasColumn('product_sale_items', 'gst_percentage')) {
            Schema::table('product_sale_items', function (Blueprint $table) {
                $table->decimal('gst_percentage', 5, 2)->nullable()->after('unit_price');
            });
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        if (Schema::hasTable('inventory_products') && Schema::hasColumn('inventory_products', 'gst_percentage')) {
            Schema::table('inventory_products', function (Blueprint $table) {
                $table->dropColumn('gst_percentage');
            });
        }

        if (Schema::hasTable('product_sale_items') && Schema::hasColumn('product_sale_items', 'gst_percentage')) {
            Schema::table('product_sale_items', function (Blueprint $table) {
                $table->dropColumn('gst_percentage');
            });
        }
    }
};
