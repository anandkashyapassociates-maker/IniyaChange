<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('appointment_sessions', function (Blueprint $table) {
            if (! Schema::hasColumn('appointment_sessions', 'patient_feedback')) {
                $table->text('patient_feedback')->nullable()->after('patient_rating');
            }
        });
    }

    public function down(): void
    {
        Schema::table('appointment_sessions', function (Blueprint $table) {
            if (Schema::hasColumn('appointment_sessions', 'patient_feedback')) {
                $table->dropColumn('patient_feedback');
            }
        });
    }
};
