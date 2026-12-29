<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('services', function (Blueprint $table) {
            if (! Schema::hasColumn('services', 'execution_commission')) {
                $table->decimal('execution_commission', 10, 2)->default(0)->after('per_slot_price');
            }
            if (! Schema::hasColumn('services', 'execution_commission_staff')) {
                $table->json('execution_commission_staff')->nullable()->after('execution_commission');
            }
        });

        Schema::table('appointment_sessions', function (Blueprint $table) {
            if (! Schema::hasColumn('appointment_sessions', 'execution_commissions')) {
                $table->json('execution_commissions')->nullable()->after('staff_commission');
            }
        });
    }

    public function down(): void
    {
        Schema::table('services', function (Blueprint $table) {
            if (Schema::hasColumn('services', 'execution_commission_staff')) {
                $table->dropColumn('execution_commission_staff');
            }
            if (Schema::hasColumn('services', 'execution_commission')) {
                $table->dropColumn('execution_commission');
            }
        });

        Schema::table('appointment_sessions', function (Blueprint $table) {
            if (Schema::hasColumn('appointment_sessions', 'execution_commissions')) {
                $table->dropColumn('execution_commissions');
            }
        });
    }
};
