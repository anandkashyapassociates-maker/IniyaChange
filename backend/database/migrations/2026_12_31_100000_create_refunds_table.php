<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('refunds')) {
            Schema::create('refunds', function (Blueprint $table) {
                $table->id();
                $table->string('refund_number', 50)->unique();
                $table->string('refund_type', 30)->index(); // package | counselling | retail_product | open_booking
                $table->unsignedBigInteger('master_appointment_id')->nullable()->index();
                $table->unsignedBigInteger('product_sale_id')->nullable()->index();
                $table->foreignId('clinic_id')->nullable()->constrained('clinics')->nullOnDelete();
                $table->foreignId('customer_id')->nullable()->constrained('customers')->nullOnDelete();
                $table->foreignId('admin_id')->nullable()->constrained('admins')->nullOnDelete();
                $table->decimal('refund_amount', 12, 2)->default(0);
                $table->string('refund_mode', 50)->default('Cash');
                $table->date('refund_date')->index();
                $table->text('reason');
                $table->text('notes')->nullable();
                $table->json('returned_items')->nullable();
                $table->json('reversed_staff_biz')->nullable();
                $table->boolean('restock_inventory')->default(false);
                $table->boolean('cancel_pending_sessions')->default(false);
                $table->string('status', 30)->default('processed');
                $table->timestamps();
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('refunds');
    }
};
