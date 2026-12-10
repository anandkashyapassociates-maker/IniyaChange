<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('appointment_sessions', function (Blueprint $table) {
            if (! Schema::hasColumn('appointment_sessions', 'master_appointment_service_id')) {
                $table->foreignId('master_appointment_service_id')
                    ->nullable()
                    ->after('master_appointment_id')
                    ->constrained('master_appointment_services')
                    ->nullOnDelete();
            }
            if (! Schema::hasColumn('appointment_sessions', 'slot_number')) {
                $table->unsignedInteger('slot_number')->nullable()->after('session_number');
            }
        });
    }

    public function down(): void
    {
        Schema::table('appointment_sessions', function (Blueprint $table) {
            if (Schema::hasColumn('appointment_sessions', 'master_appointment_service_id')) {
                $table->dropConstrainedForeignId('master_appointment_service_id');
            }
            if (Schema::hasColumn('appointment_sessions', 'slot_number')) {
                $table->dropColumn('slot_number');
            }
        });
    }
};
