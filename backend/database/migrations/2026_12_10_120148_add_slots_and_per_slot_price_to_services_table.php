<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('services', function (Blueprint $table) {
            if (! Schema::hasColumn('services', 'slots')) {
                $table->unsignedInteger('slots')->default(1)->after('price');
            }
            if (! Schema::hasColumn('services', 'per_slot_price')) {
                $table->decimal('per_slot_price', 10, 2)->nullable()->after('slots');
            }
        });
    }

    public function down(): void
    {
        Schema::table('services', function (Blueprint $table) {
            if (Schema::hasColumn('services', 'per_slot_price')) {
                $table->dropColumn('per_slot_price');
            }
            if (Schema::hasColumn('services', 'slots')) {
                $table->dropColumn('slots');
            }
        });
    }
};
