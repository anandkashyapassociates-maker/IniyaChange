<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        foreach (['appointment_sessions', 'service_executions'] as $table) {
            if (Schema::hasTable($table)) {
                if (Schema::hasColumn($table, 'total_in_measurement')) {
                    DB::statement("ALTER TABLE `{$table}` MODIFY `total_in_measurement` TEXT NULL");
                }
                if (Schema::hasColumn($table, 'total_out_measurement')) {
                    DB::statement("ALTER TABLE `{$table}` MODIFY `total_out_measurement` TEXT NULL");
                }
            }
        }
    }

    public function down(): void
    {
        foreach (['appointment_sessions', 'service_executions'] as $table) {
            if (Schema::hasTable($table)) {
                if (Schema::hasColumn($table, 'total_in_measurement')) {
                    DB::statement("ALTER TABLE `{$table}` MODIFY `total_in_measurement` VARCHAR(255) NULL");
                }
                if (Schema::hasColumn($table, 'total_out_measurement')) {
                    DB::statement("ALTER TABLE `{$table}` MODIFY `total_out_measurement` VARCHAR(255) NULL");
                }
            }
        }
    }
};
