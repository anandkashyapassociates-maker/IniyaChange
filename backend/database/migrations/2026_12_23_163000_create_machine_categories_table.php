<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('machine_categories')) {
            Schema::create('machine_categories', function (Blueprint $table) {
                $table->id();
                $table->string('name', 150)->unique();
                $table->text('description')->nullable();
                $table->enum('status', ['active', 'inactive'])->default('active')->index();
                $table->timestamps();
            });
        }

        if (Schema::hasTable('machines') && ! Schema::hasColumn('machines', 'machine_category_id')) {
            Schema::table('machines', function (Blueprint $table) {
                $table->unsignedBigInteger('machine_category_id')->nullable()->after('id')->index();
                $table->foreign('machine_category_id')
                    ->references('id')
                    ->on('machine_categories')
                    ->nullOnDelete();
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('machines') && Schema::hasColumn('machines', 'machine_category_id')) {
            Schema::table('machines', function (Blueprint $table) {
                $table->dropForeign(['machine_category_id']);
                $table->dropColumn('machine_category_id');
            });
        }

        Schema::dropIfExists('machine_categories');
    }
};
