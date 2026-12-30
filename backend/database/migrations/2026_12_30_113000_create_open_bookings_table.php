<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('open_bookings')) {
            Schema::create('open_bookings', function (Blueprint $table) {
                $table->id();
                $table->string('open_booking_number', 60)->unique();
                $table->string('receipt_number', 60)->unique();
                $table->unsignedBigInteger('clinic_id')->nullable()->index();
                $table->foreignId('customer_id')
                    ->constrained('customers')
                    ->cascadeOnDelete();
                $table->unsignedBigInteger('admin_id')->nullable();
                $table->string('package_name', 255);
                $table->date('booking_date')->index();

                // Financials (with GST)
                $table->decimal('package_amount', 12, 2)->default(0);
                $table->decimal('subtotal_amount', 12, 2)->default(0);
                $table->decimal('gst_percentage', 5, 2)->default(0);
                $table->decimal('gst_amount', 12, 2)->default(0);
                $table->decimal('paid_amount', 12, 2)->default(0);
                $table->decimal('balance_amount', 12, 2)->default(0);

                $table->string('payment_mode', 50)->default('cash');
                $table->json('sales_partners')->nullable();
                $table->decimal('staff_commission_total', 12, 2)->default(0);
                $table->text('notes')->nullable();

                // Status: 'active' (counts in Sales Report only) or 'refunded' (counts nowhere)
                $table->string('status', 30)->default('active')->index();
                $table->timestamp('refunded_at')->nullable();
                $table->text('refund_note')->nullable();
                $table->unsignedBigInteger('refunded_by_admin_id')->nullable();

                $table->timestamps();
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('open_bookings');
    }
};
