<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('service_executions')) {
            Schema::create('service_executions', function (Blueprint $table) {
                $table->id();
                $table->unsignedBigInteger('clinic_id')->nullable()->index();
                $table->foreignId('customer_id')
                    ->nullable()
                    ->constrained('customers')
                    ->nullOnDelete();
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
                $table->unsignedInteger('execution_number')->default(1);
                $table->date('execution_date')->nullable();
                $table->unsignedBigInteger('executed_by_staff_id')->nullable();
                $table->unsignedInteger('quantity_used')->default(1);
                $table->unsignedInteger('slots_used')->default(1);
                $table->text('in_result')->nullable();
                $table->string('total_in_measurement', 255)->nullable();
                $table->json('in_treaty')->nullable();
                $table->text('out_result')->nullable();
                $table->string('total_out_measurement', 255)->nullable();
                $table->json('out_treaty')->nullable();
                $table->json('counselors')->nullable();
                $table->unsignedTinyInteger('patient_rating')->nullable();
                $table->text('patient_feedback')->nullable();
                $table->string('digital_signature', 500)->nullable();
                $table->string('signed_by_name', 150)->nullable();
                $table->timestamp('signed_at')->nullable();
                $table->string('payment_notes', 1000)->nullable();
                $table->string('status', 30)->default('pending');
                $table->unsignedBigInteger('created_by_admin_id')->nullable();
                $table->unsignedBigInteger('created_by_staff_id')->nullable();
                $table->timestamps();

                $table->index(['appointment_session_id', 'execution_number'], 'service_executions_session_num_idx');
            });
        }

        if (Schema::hasTable('staff_commissions')) {
            Schema::table('staff_commissions', function (Blueprint $table) {
                if (! Schema::hasColumn('staff_commissions', 'service_execution_id')) {
                    $table->foreignId('service_execution_id')
                        ->nullable()
                        ->after('appointment_session_id')
                        ->constrained('service_executions')
                        ->cascadeOnDelete();
                }
            });

            // Ensure separate non-unique FK indexes exist before dropping the old session+staff unique index
            $existingIndexes = collect(DB::select('SHOW INDEX FROM staff_commissions'))
                ->pluck('Key_name')
                ->unique()
                ->all();

            Schema::table('staff_commissions', function (Blueprint $table) use ($existingIndexes) {
                if (! in_array('staff_commissions_session_idx', $existingIndexes, true)) {
                    $table->index('appointment_session_id', 'staff_commissions_session_idx');
                }
                if (! in_array('staff_commissions_staff_idx', $existingIndexes, true)) {
                    $table->index('staff_id', 'staff_commissions_staff_idx');
                }
            });

            if (in_array('staff_commissions_session_staff_unique', $existingIndexes, true)) {
                Schema::table('staff_commissions', function (Blueprint $table) {
                    $table->dropUnique('staff_commissions_session_staff_unique');
                });
            }

            if (! in_array('staff_commissions_execution_staff_unique', $existingIndexes, true)) {
                Schema::table('staff_commissions', function (Blueprint $table) {
                    $table->unique(['service_execution_id', 'staff_id'], 'staff_commissions_execution_staff_unique');
                });
            }
        }

        // Backfill existing executed/in-progress/rated sessions into Execution #1 cleanly
        $sessionIdsWithComm = Schema::hasTable('staff_commissions')
            ? DB::table('staff_commissions')->distinct()->pluck('appointment_session_id')->all()
            : [];

        $legacySessions = DB::table('appointment_sessions as s')
            ->join('master_appointments as ma', 'ma.id', '=', 's.master_appointment_id')
            ->leftJoin('service_executions as se', 'se.appointment_session_id', '=', 's.id')
            ->whereNull('se.id')
            ->where(function ($q) use ($sessionIdsWithComm) {
                $q->whereIn('s.status', ['in_progress', 'completed'])
                    ->orWhereNotNull('s.in_result')
                    ->orWhereNotNull('s.total_in_measurement')
                    ->orWhereNotNull('s.in_treaty')
                    ->orWhereNotNull('s.out_result')
                    ->orWhereNotNull('s.total_out_measurement')
                    ->orWhereNotNull('s.out_treaty')
                    ->orWhereNotNull('s.counselors')
                    ->orWhereNotNull('s.patient_rating')
                    ->orWhereNotNull('s.patient_feedback')
                    ->orWhereNotNull('s.digital_signature');

                if (! empty($sessionIdsWithComm)) {
                    $q->orWhereIn('s.id', $sessionIdsWithComm);
                }
            })
            ->select([
                's.*',
                'ma.clinic_id as ma_clinic_id',
                'ma.customer_id as ma_customer_id',
            ])
            ->get();

        foreach ($legacySessions as $row) {
            $execId = DB::table('service_executions')->insertGetId([
                'clinic_id' => $row->ma_clinic_id,
                'customer_id' => $row->ma_customer_id,
                'master_appointment_id' => $row->master_appointment_id,
                'appointment_session_id' => $row->id,
                'service_id' => $row->service_id,
                'execution_number' => 1,
                'execution_date' => $row->session_date,
                'executed_by_staff_id' => $row->executed_by_staff_id,
                'quantity_used' => max(1, (int) ($row->quantity_used ?? 1)),
                'slots_used' => max(1, (int) ($row->slots_used ?? 1)),
                'in_result' => $row->in_result,
                'total_in_measurement' => $row->total_in_measurement,
                'in_treaty' => $row->in_treaty,
                'out_result' => $row->out_result,
                'total_out_measurement' => $row->total_out_measurement,
                'out_treaty' => $row->out_treaty,
                'counselors' => $row->counselors,
                'patient_rating' => $row->patient_rating,
                'patient_feedback' => $row->patient_feedback,
                'digital_signature' => $row->digital_signature,
                'signed_by_name' => $row->signed_by_name,
                'signed_at' => $row->signed_at,
                'payment_notes' => $row->payment_notes,
                'status' => $row->status ?: 'pending',
                'created_at' => $row->created_at ?? now(),
                'updated_at' => $row->updated_at ?? now(),
            ]);

            DB::table('staff_commissions')
                ->where('appointment_session_id', $row->id)
                ->whereNull('service_execution_id')
                ->update(['service_execution_id' => $execId]);
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('staff_commissions') && Schema::hasColumn('staff_commissions', 'service_execution_id')) {
            $existingIndexes = collect(DB::select('SHOW INDEX FROM staff_commissions'))
                ->pluck('Key_name')
                ->unique()
                ->all();

            Schema::table('staff_commissions', function (Blueprint $table) use ($existingIndexes) {
                if (in_array('staff_commissions_execution_staff_unique', $existingIndexes, true)) {
                    $table->dropUnique('staff_commissions_execution_staff_unique');
                }
                $table->dropConstrainedForeignId('service_execution_id');
            });
        }

        Schema::dropIfExists('service_executions');
    }
};
