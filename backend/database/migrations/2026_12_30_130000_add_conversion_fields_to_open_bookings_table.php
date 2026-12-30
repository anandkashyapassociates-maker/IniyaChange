<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('open_bookings', function (Blueprint $table) {
            if (! Schema::hasColumn('open_bookings', 'converted_master_appointment_id')) {
                $table->unsignedBigInteger('converted_master_appointment_id')->nullable()->after('status')->index();
            }
            if (! Schema::hasColumn('open_bookings', 'converted_at')) {
                $table->timestamp('converted_at')->nullable()->after('converted_master_appointment_id');
            }
        });
    }

    public function down(): void
    {
        Schema::table('open_bookings', function (Blueprint $table) {
            if (Schema::hasColumn('open_bookings', 'converted_at')) {
                $table->dropColumn('converted_at');
            }
            if (Schema::hasColumn('open_bookings', 'converted_master_appointment_id')) {
                $table->dropColumn('converted_master_appointment_id');
            }
        });
    }
};
