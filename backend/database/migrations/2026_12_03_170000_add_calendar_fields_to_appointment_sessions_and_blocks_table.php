<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('appointment_sessions', function (Blueprint $table) {
            if (! Schema::hasColumn('appointment_sessions', 'duration_minutes')) {
                $table->unsignedSmallInteger('duration_minutes')->nullable()->default(60)->after('session_time');
            }
            if (! Schema::hasColumn('appointment_sessions', 'room')) {
                $table->string('room', 100)->nullable()->after('duration_minutes');
            }
            if (! Schema::hasColumn('appointment_sessions', 'request_preference')) {
                $table->string('request_preference', 50)->nullable()->default('Any')->after('room');
            }
            if (! Schema::hasColumn('appointment_sessions', 'session_notes')) {
                $table->text('session_notes')->nullable()->after('request_preference');
            }
        });

        if (! Schema::hasTable('staff_time_blocks')) {
            Schema::create('staff_time_blocks', function (Blueprint $table) {
                $table->id();
                $table->unsignedBigInteger('clinic_id')->nullable()->index();
                $table->foreignId('staff_id')->constrained('staff')->cascadeOnDelete();
                $table->date('block_date')->index();
                $table->string('start_time', 20);
                $table->unsignedSmallInteger('duration_minutes')->default(30);
                $table->string('reason', 255)->nullable();
                $table->unsignedBigInteger('created_by')->nullable();
                $table->timestamps();
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('staff_time_blocks');

        Schema::table('appointment_sessions', function (Blueprint $table) {
            $cols = [];
            foreach (['duration_minutes', 'room', 'request_preference', 'session_notes'] as $col) {
                if (Schema::hasColumn('appointment_sessions', $col)) {
                    $cols[] = $col;
                }
            }
            if (! empty($cols)) {
                $table->dropColumn($cols);
            }
        });
    }
};
