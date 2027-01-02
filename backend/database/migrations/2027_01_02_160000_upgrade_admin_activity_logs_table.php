<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('admin_activity_logs')) {
            Schema::table('admin_activity_logs', function (Blueprint $table) {
                if (! Schema::hasColumn('admin_activity_logs', 'clinic_id')) {
                    $table->unsignedBigInteger('clinic_id')->nullable()->after('actor_id')->index();
                }
                if (! Schema::hasColumn('admin_activity_logs', 'actor_name')) {
                    $table->string('actor_name', 150)->nullable()->after('actor_type');
                }
                if (! Schema::hasColumn('admin_activity_logs', 'actor_email')) {
                    $table->string('actor_email', 150)->nullable()->after('actor_name');
                }
                if (! Schema::hasColumn('admin_activity_logs', 'method')) {
                    $table->string('method', 12)->nullable()->after('action');
                }
                if (! Schema::hasColumn('admin_activity_logs', 'route_path')) {
                    $table->string('route_path', 255)->nullable()->after('method');
                }
            });

            // Backfill actor_name, actor_email, clinic_id for existing rows cleanly
            $logs = DB::table('admin_activity_logs')
                ->whereNull('actor_name')
                ->get(['id', 'actor_type', 'actor_id']);

            if ($logs->isNotEmpty()) {
                $admins = DB::table('admins')->get(['id', 'name', 'email', 'clinic_id'])->keyBy('id');
                $staff = DB::table('staff')->get(['id', 'name', 'email', 'clinic_id'])->keyBy('id');
                $supers = DB::table('super_admins')->get(['id', 'name', 'email'])->keyBy('id');

                foreach ($logs as $row) {
                    $type = strtolower((string) $row->actor_type);
                    $actor = null;
                    $clinicId = null;
                    if ($type === 'admin') {
                        $actor = $admins->get($row->actor_id);
                        $clinicId = $actor->clinic_id ?? null;
                    } elseif ($type === 'staff') {
                        $actor = $staff->get($row->actor_id);
                        $clinicId = $actor->clinic_id ?? null;
                    } elseif (in_array($type, ['super_admin', 'superadmin'], true)) {
                        $actor = $supers->get($row->actor_id);
                    }

                    if ($actor) {
                        DB::table('admin_activity_logs')
                            ->where('id', $row->id)
                            ->update([
                                'actor_name' => $actor->name ?? null,
                                'actor_email' => $actor->email ?? null,
                                'clinic_id' => $clinicId,
                            ]);
                    }
                }
            }
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('admin_activity_logs')) {
            Schema::table('admin_activity_logs', function (Blueprint $table) {
                foreach (['clinic_id', 'actor_name', 'actor_email', 'method', 'route_path'] as $col) {
                    if (Schema::hasColumn('admin_activity_logs', $col)) {
                        if ($col === 'clinic_id') {
                            $table->dropIndex(['clinic_id']);
                        }
                        $table->dropColumn($col);
                    }
                }
            });
        }
    }
};
