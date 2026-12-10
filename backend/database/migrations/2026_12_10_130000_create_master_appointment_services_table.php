<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('master_appointment_services')) {
            Schema::create('master_appointment_services', function (Blueprint $table) {
                $table->id();
                $table->foreignId('master_appointment_id')
                    ->constrained('master_appointments')
                    ->cascadeOnDelete();
                $table->foreignId('service_id')
                    ->nullable()
                    ->constrained('services')
                    ->nullOnDelete();
                $table->foreignId('staff_id')
                    ->nullable()
                    ->constrained('staff')
                    ->nullOnDelete();
                $table->unsignedInteger('slots')->default(1);
                $table->decimal('service_fee', 10, 2)->default(0);
                $table->decimal('per_slot_fee', 10, 2)->nullable();
                $table->text('treatment_details')->nullable();
                $table->timestamps();
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('master_appointment_services');
    }
};
