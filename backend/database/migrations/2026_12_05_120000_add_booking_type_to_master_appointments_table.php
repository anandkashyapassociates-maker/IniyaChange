<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('master_appointments') && ! Schema::hasColumn('master_appointments', 'booking_type')) {
            Schema::table('master_appointments', function (Blueprint $table) {
                $table->string('booking_type', 30)->default('appointment')->after('appointment_number')->index();
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('master_appointments') && Schema::hasColumn('master_appointments', 'booking_type')) {
            Schema::table('master_appointments', function (Blueprint $table) {
                $table->dropColumn('booking_type');
            });
        }
    }
};
