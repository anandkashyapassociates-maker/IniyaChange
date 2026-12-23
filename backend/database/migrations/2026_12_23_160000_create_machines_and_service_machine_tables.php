<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('machines')) {
            Schema::create('machines', function (Blueprint $table) {
                $table->id();
                $table->string('category', 150)->index();
                $table->string('name', 150)->index();
                $table->text('description')->nullable();
                $table->enum('status', ['active', 'inactive'])->default('active')->index();
                $table->timestamps();
            });
        }

        if (! Schema::hasTable('service_machine')) {
            Schema::create('service_machine', function (Blueprint $table) {
                $table->id();
                $table->unsignedBigInteger('service_id')->index();
                $table->unsignedBigInteger('machine_id')->index();
                $table->timestamps();

                $table->unique(['service_id', 'machine_id']);
                $table->foreign('service_id')->references('id')->on('services')->cascadeOnDelete();
                $table->foreign('machine_id')->references('id')->on('machines')->cascadeOnDelete();
            });
        }

        if (! Schema::hasTable('master_appointment_service_machines')) {
            Schema::create('master_appointment_service_machines', function (Blueprint $table) {
                $table->id();
                $table->unsignedBigInteger('master_appointment_service_id')->index('masm_mas_id_idx');
                $table->unsignedBigInteger('machine_id')->index('masm_machine_id_idx');
                $table->timestamps();

                $table->unique(['master_appointment_service_id', 'machine_id'], 'masm_unique');
                $table->foreign('master_appointment_service_id', 'masm_mas_fk')
                    ->references('id')
                    ->on('master_appointment_services')
                    ->cascadeOnDelete();
                $table->foreign('machine_id', 'masm_machine_fk')
                    ->references('id')
                    ->on('machines')
                    ->cascadeOnDelete();
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('master_appointment_service_machines');
        Schema::dropIfExists('service_machine');
        Schema::dropIfExists('machines');
    }
};
