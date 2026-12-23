<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('services')) {
            Schema::table('services', function (Blueprint $table) {
                if (! Schema::hasColumn('services', 'gst_rate')) {
                    $table->decimal('gst_rate', 5, 2)->nullable()->after('price');
                }
                if (! Schema::hasColumn('services', 'duration_minutes')) {
                    $table->unsignedInteger('duration_minutes')->nullable()->after('slots');
                }
            });
        }

        if (Schema::hasTable('master_appointment_services')) {
            Schema::table('master_appointment_services', function (Blueprint $table) {
                if (! Schema::hasColumn('master_appointment_services', 'gst_rate')) {
                    $table->decimal('gst_rate', 5, 2)->nullable()->after('discount');
                }
                if (! Schema::hasColumn('master_appointment_services', 'gst_amount')) {
                    $table->decimal('gst_amount', 12, 2)->nullable()->after('gst_rate');
                }
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('master_appointment_services')) {
            Schema::table('master_appointment_services', function (Blueprint $table) {
                $cols = [];
                if (Schema::hasColumn('master_appointment_services', 'gst_rate')) {
                    $cols[] = 'gst_rate';
                }
                if (Schema::hasColumn('master_appointment_services', 'gst_amount')) {
                    $cols[] = 'gst_amount';
                }
                if (! empty($cols)) {
                    $table->dropColumn($cols);
                }
            });
        }

        if (Schema::hasTable('services')) {
            Schema::table('services', function (Blueprint $table) {
                $cols = [];
                if (Schema::hasColumn('services', 'gst_rate')) {
                    $cols[] = 'gst_rate';
                }
                if (Schema::hasColumn('services', 'duration_minutes')) {
                    $cols[] = 'duration_minutes';
                }
                if (! empty($cols)) {
                    $table->dropColumn($cols);
                }
            });
        }
    }
};
