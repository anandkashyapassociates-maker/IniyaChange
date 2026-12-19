<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('system_settings')) {
            Schema::create('system_settings', function (Blueprint $table) {
                $table->id();
                $table->string('key')->unique();
                $table->text('value')->nullable();
                $table->timestamps();
            });
        }

        if (! DB::table('system_settings')->where('key', 'service_gst_percentage')->exists()) {
            DB::table('system_settings')->insert([
                'key' => 'service_gst_percentage',
                'value' => '18.00',
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }

        Schema::table('master_appointments', function (Blueprint $table) {
            if (! Schema::hasColumn('master_appointments', 'subtotal_amount')) {
                $table->decimal('subtotal_amount', 12, 2)->nullable()->after('appointment_fees');
            }
            if (! Schema::hasColumn('master_appointments', 'gst_percentage')) {
                $table->decimal('gst_percentage', 5, 2)->default(0)->after('subtotal_amount');
            }
            if (! Schema::hasColumn('master_appointments', 'gst_amount')) {
                $table->decimal('gst_amount', 12, 2)->default(0)->after('gst_percentage');
            }
        });
    }

    public function down(): void
    {
        Schema::table('master_appointments', function (Blueprint $table) {
            foreach (['gst_amount', 'gst_percentage', 'subtotal_amount'] as $col) {
                if (Schema::hasColumn('master_appointments', $col)) {
                    $table->dropColumn($col);
                }
            }
        });

        Schema::dropIfExists('system_settings');
    }
};
