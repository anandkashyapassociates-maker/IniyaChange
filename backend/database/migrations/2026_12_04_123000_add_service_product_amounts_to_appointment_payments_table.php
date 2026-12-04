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
        if (Schema::hasTable('appointment_payments')) {
            Schema::table('appointment_payments', function (Blueprint $table) {
                if (! Schema::hasColumn('appointment_payments', 'service_amount')) {
                    $table->decimal('service_amount', 12, 2)->default(0)->after('amount');
                }
                if (! Schema::hasColumn('appointment_payments', 'product_amount')) {
                    $table->decimal('product_amount', 12, 2)->default(0)->after('service_amount');
                }
                if (! Schema::hasColumn('appointment_payments', 'service_discount')) {
                    $table->decimal('service_discount', 12, 2)->default(0)->after('product_amount');
                }
                if (! Schema::hasColumn('appointment_payments', 'product_discount')) {
                    $table->decimal('product_discount', 12, 2)->default(0)->after('service_discount');
                }
            });
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        if (Schema::hasTable('appointment_payments')) {
            Schema::table('appointment_payments', function (Blueprint $table) {
                foreach (['product_discount', 'service_discount', 'product_amount', 'service_amount'] as $col) {
                    if (Schema::hasColumn('appointment_payments', $col)) {
                        $table->dropColumn($col);
                    }
                }
            });
        }
    }
};
