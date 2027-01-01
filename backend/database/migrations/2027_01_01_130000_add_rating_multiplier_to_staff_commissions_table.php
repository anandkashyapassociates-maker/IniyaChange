<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('staff_commissions', function (Blueprint $table) {
            if (! Schema::hasColumn('staff_commissions', 'rating_multiplier')) {
                $table->unsignedTinyInteger('rating_multiplier')->default(1)->after('quantity_used');
            }
        });
    }

    public function down(): void
    {
        Schema::table('staff_commissions', function (Blueprint $table) {
            if (Schema::hasColumn('staff_commissions', 'rating_multiplier')) {
                $table->dropColumn('rating_multiplier');
            }
        });
    }
};
