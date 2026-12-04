<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        if (! Schema::hasTable('appointment_products')) {
            Schema::create('appointment_products', function (Blueprint $table) {
                $table->id();
                $table->foreignId('master_appointment_id')
                    ->constrained('master_appointments')
                    ->cascadeOnDelete();
                $table->foreignId('inventory_product_id')
                    ->constrained('inventory_products')
                    ->restrictOnDelete();
                $table->string('product_name');
                $table->string('business_unit', 50)->nullable();
                $table->unsignedInteger('quantity')->default(1);
                $table->decimal('unit_price', 10, 2)->default(0);
                $table->decimal('total_price', 12, 2)->default(0);
                $table->decimal('paid_amount', 12, 2)->default(0);
                $table->foreignId('admin_id')
                    ->nullable()
                    ->constrained('admins')
                    ->nullOnDelete();
                $table->text('notes')->nullable();
                $table->timestamps();
            });
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('appointment_products');
    }
};
