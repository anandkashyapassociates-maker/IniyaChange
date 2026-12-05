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
        if (! Schema::hasTable('product_sale_payments')) {
            Schema::create('product_sale_payments', function (Blueprint $table) {
                $table->id();
                $table->string('receipt_number', 50)->unique();
                $table->foreignId('product_sale_id')->constrained('product_sales')->cascadeOnDelete();
                $table->foreignId('admin_id')->nullable()->constrained('admins')->nullOnDelete();
                $table->decimal('amount', 12, 2)->default(0);
                $table->decimal('discount_amount', 12, 2)->default(0);
                $table->date('payment_date')->index();
                $table->string('payment_mode', 50)->default('cash');
                $table->text('payment_notes')->nullable();
                $table->decimal('total_bill_amount', 12, 2)->default(0);
                $table->decimal('previous_paid_amount', 12, 2)->default(0);
                $table->decimal('current_paid_amount', 12, 2)->default(0);
                $table->decimal('balance_remaining', 12, 2)->default(0);
                $table->json('sales_partner_commissions')->nullable();
                $table->timestamps();
            });
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('product_sale_payments');
    }
};
