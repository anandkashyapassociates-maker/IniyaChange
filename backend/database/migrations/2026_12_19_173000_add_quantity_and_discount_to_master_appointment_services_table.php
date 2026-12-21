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
        Schema::table('master_appointment_services', function (Blueprint $table) {
            $table->unsignedInteger('quantity')->nullable()->after('staff_id');
            $table->decimal('unit_price', 12, 2)->nullable()->after('slots');
            $table->decimal('discount', 12, 2)->default(0)->after('unit_price');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('master_appointment_services', function (Blueprint $table) {
            $table->dropColumn(['quantity', 'unit_price', 'discount']);
        });
    }
};
