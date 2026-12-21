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
        Schema::table('appointment_sessions', function (Blueprint $table) {
            $table->unsignedInteger('quantity_used')->nullable()->after('slot_number');
            $table->unsignedInteger('slots_used')->nullable()->after('quantity_used');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('appointment_sessions', function (Blueprint $table) {
            $table->dropColumn(['quantity_used', 'slots_used']);
        });
    }
};
