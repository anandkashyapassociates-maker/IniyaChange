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
            $table->json('sales_partners')->nullable()->after('sales_commission');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('master_appointments', function (Blueprint $table) {
            $table->dropColumn('sales_partners');
        });
    }
};
