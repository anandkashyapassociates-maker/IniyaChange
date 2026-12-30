<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('appointment_sessions', function (Blueprint $table) {
            if (! Schema::hasColumn('appointment_sessions', 'patient_rating')) {
                $table->unsignedTinyInteger('patient_rating')->nullable()->after('status');
            }
            if (! Schema::hasColumn('appointment_sessions', 'digital_signature')) {
                $table->string('digital_signature', 500)->nullable()->after('patient_rating');
            }
            if (! Schema::hasColumn('appointment_sessions', 'signed_by_name')) {
                $table->string('signed_by_name', 150)->nullable()->after('digital_signature');
            }
            if (! Schema::hasColumn('appointment_sessions', 'signed_at')) {
                $table->timestamp('signed_at')->nullable()->after('signed_by_name');
            }
        });
    }

    public function down(): void
    {
        Schema::table('appointment_sessions', function (Blueprint $table) {
            foreach (['signed_at', 'signed_by_name', 'digital_signature', 'patient_rating'] as $col) {
                if (Schema::hasColumn('appointment_sessions', $col)) {
                    $table->dropColumn($col);
                }
            }
        });
    }
};
