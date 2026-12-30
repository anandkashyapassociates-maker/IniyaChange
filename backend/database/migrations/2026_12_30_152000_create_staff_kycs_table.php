<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('staff_kycs', function (Blueprint $table) {
            $table->id();
            $table->foreignId('staff_id')->unique()->constrained('staff')->cascadeOnDelete();

            // Bank Details
            $table->string('bank_account_holder_name', 255);
            $table->string('bank_name', 255);
            $table->string('bank_account_number', 100);
            $table->string('ifsc_code', 30);
            $table->string('bank_branch', 255)->nullable();

            // Optional Identity Documents (Aadhaar Front & Back + PAN Card)
            $table->string('aadhaar_number', 25)->nullable();
            $table->string('aadhaar_front_path', 500)->nullable();
            $table->string('aadhaar_back_path', 500)->nullable();
            $table->string('pan_number', 25)->nullable();
            $table->string('pan_card_path', 500)->nullable();

            // Verification Lifecycle
            $table->enum('status', ['pending', 'verified', 'rejected'])->default('pending');
            $table->text('rejection_reason')->nullable();
            $table->timestamp('submitted_at')->nullable();
            $table->timestamp('verified_at')->nullable();
            $table->foreignId('verified_by_superadmin_id')->nullable()->constrained('super_admins')->nullOnDelete();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('staff_kycs');
    }
};
