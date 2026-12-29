<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('staff_commissions')) {
            Schema::create('staff_commissions', function (Blueprint $table) {
                $table->id();
                $table->unsignedBigInteger('clinic_id')->nullable()->index();
                $table->foreignId('master_appointment_id')
                    ->constrained('master_appointments')
                    ->cascadeOnDelete();
                $table->foreignId('appointment_session_id')
                    ->constrained('appointment_sessions')
                    ->cascadeOnDelete();
                $table->foreignId('service_id')
                    ->nullable()
                    ->constrained('services')
                    ->nullOnDelete();
                $table->foreignId('staff_id')
                    ->constrained('staff')
                    ->cascadeOnDelete();
                $table->unsignedBigInteger('added_by_admin_id')->nullable();
                $table->unsignedInteger('quantity_used')->default(1);
                $table->decimal('base_commission', 10, 2)->default(0);
                $table->decimal('total_commission', 10, 2)->default(0);
                $table->decimal('share_percentage', 6, 2)->default(100);
                $table->decimal('commission_amount', 10, 2)->default(0);
                $table->string('status', 30)->default('pending');
                $table->timestamps();

                $table->unique(['appointment_session_id', 'staff_id'], 'staff_commissions_session_staff_unique');
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('staff_commissions');
    }
};
