<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('appointment_sessions', function (Blueprint $table) {
            if (! Schema::hasColumn('appointment_sessions', 'in_result')) {
                $table->text('in_result')->nullable()->after('patient_feedback');
            }
            if (! Schema::hasColumn('appointment_sessions', 'total_in_measurement')) {
                $table->string('total_in_measurement', 255)->nullable()->after('in_result');
            }
            if (! Schema::hasColumn('appointment_sessions', 'in_treaty')) {
                $table->json('in_treaty')->nullable()->after('total_in_measurement');
            }
            if (! Schema::hasColumn('appointment_sessions', 'out_result')) {
                $table->text('out_result')->nullable()->after('in_treaty');
            }
            if (! Schema::hasColumn('appointment_sessions', 'total_out_measurement')) {
                $table->string('total_out_measurement', 255)->nullable()->after('out_result');
            }
            if (! Schema::hasColumn('appointment_sessions', 'out_treaty')) {
                $table->json('out_treaty')->nullable()->after('total_out_measurement');
            }
        });
    }

    public function down(): void
    {
        Schema::table('appointment_sessions', function (Blueprint $table) {
            foreach (['out_treaty', 'total_out_measurement', 'out_result', 'in_treaty', 'total_in_measurement', 'in_result'] as $col) {
                if (Schema::hasColumn('appointment_sessions', $col)) {
                    $table->dropColumn($col);
                }
            }
        });
    }
};
