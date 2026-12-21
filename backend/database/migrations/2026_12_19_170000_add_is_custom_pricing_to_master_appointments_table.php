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
        Schema::table('master_appointments', function (Blueprint $table) {
            $table->boolean('is_custom_pricing')->default(false)->after('gst_amount');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('master_appointments', function (Blueprint $table) {
            $table->dropColumn('is_custom_pricing');
        });
    }
};
