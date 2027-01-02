<?php

namespace App\Support;

use App\Models\Staff;
use Illuminate\Support\Facades\DB;

class StaffScope
{
    public static function staffIdFor(mixed $user): ?int
    {
        return ($user instanceof Staff && ! empty($user->id)) ? (int) $user->id : null;
    }

    public static function decodeJson(mixed $raw): array
    {
        if (is_array($raw)) {
            return $raw;
        }
        if (is_string($raw) && $raw !== '') {
            $decoded = json_decode($raw, true);

            return is_array($decoded) ? $decoded : [];
        }

        return [];
    }

    public static function jsonHasStaff(mixed $raw, int $staffId): bool
    {
        foreach (self::decodeJson($raw) as $entry) {
            if (! is_array($entry)) {
                continue;
            }
            if (($entry['partner_type'] ?? 'staff') === 'staff' && (int) ($entry['partner_id'] ?? 0) === $staffId) {
                return true;
            }
        }

        return false;
    }

    public static function jsonHasCounselor(mixed $raw, int $staffId): bool
    {
        foreach (self::decodeJson($raw) as $entry) {
            if (! is_array($entry)) {
                continue;
            }
            if ((int) ($entry['id'] ?? $entry['staff_id'] ?? 0) === $staffId) {
                return true;
            }
        }

        return false;
    }

    public static function jsonHasReversedStaff(mixed $raw, int $staffId): bool
    {
        foreach (self::decodeJson($raw) as $entry) {
            if (! is_array($entry)) {
                continue;
            }
            if ((int) ($entry['staff_id'] ?? 0) === $staffId) {
                return true;
            }
        }

        return false;
    }

    /**
     * Resolve all AppointmentSession IDs belonging to or worked on by a staff member.
     *
     * @return array<int, int>
     */
    public static function matchingSessionIds(int $staffId, ?int $clinicId = null): array
    {
        $ids = [];

        $directQuery = DB::table('appointment_sessions as s')
            ->join('master_appointments as ma', 'ma.id', '=', 's.master_appointment_id')
            ->where(function ($q) use ($staffId) {
                $q->where('s.executed_by_staff_id', $staffId)
                    ->orWhere(function ($sq) use ($staffId) {
                        $sq->where('s.staff_id', $staffId)
                            ->whereNull('s.executed_by_staff_id');
                    });
            });
        if ($clinicId) {
            $directQuery->where('ma.clinic_id', $clinicId);
        }
        foreach ($directQuery->pluck('s.id') as $sid) {
            $ids[(int) $sid] = true;
        }

        $commQuery = DB::table('staff_commissions')
            ->where('staff_id', $staffId);
        if ($clinicId) {
            $commQuery->where('clinic_id', $clinicId);
        }
        foreach ($commQuery->pluck('appointment_session_id') as $sid) {
            if ($sid) {
                $ids[(int) $sid] = true;
            }
        }

        $execQuery = DB::table('service_executions')
            ->where('executed_by_staff_id', $staffId);
        if ($clinicId) {
            $execQuery->where('clinic_id', $clinicId);
        }
        foreach ($execQuery->pluck('appointment_session_id') as $sid) {
            if ($sid) {
                $ids[(int) $sid] = true;
            }
        }

        $counselorQuery = DB::table('appointment_sessions as s')
            ->join('master_appointments as ma', 'ma.id', '=', 's.master_appointment_id')
            ->whereNotNull('s.counselors');
        if ($clinicId) {
            $counselorQuery->where('ma.clinic_id', $clinicId);
        }
        foreach ($counselorQuery->get(['s.id', 's.counselors']) as $row) {
            if (self::jsonHasCounselor($row->counselors, $staffId)) {
                $ids[(int) $row->id] = true;
            }
        }

        $partnersQuery = DB::table('master_appointments')
            ->whereNotNull('sales_partners');
        if ($clinicId) {
            $partnersQuery->where('clinic_id', $clinicId);
        }
        $pkgWideMasterIds = [];
        foreach ($partnersQuery->get(['id', 'sales_partners']) as $ma) {
            foreach (self::decodeJson($ma->sales_partners) as $sp) {
                if (! is_array($sp) || ($sp['partner_type'] ?? 'staff') !== 'staff') {
                    continue;
                }
                if ((int) ($sp['partner_id'] ?? 0) !== $staffId) {
                    continue;
                }
                if (! empty($sp['session_id'])) {
                    $ids[(int) $sp['session_id']] = true;
                } else {
                    $pkgWideMasterIds[] = (int) $ma->id;
                }
            }
        }

        if (! empty($pkgWideMasterIds)) {
            foreach (DB::table('appointment_sessions')
                ->whereIn('master_appointment_id', array_values(array_unique($pkgWideMasterIds)))
                ->pluck('id') as $sid) {
                $ids[(int) $sid] = true;
            }
        }

        return array_keys($ids);
    }

    /**
     * Resolve all MasterAppointment IDs belonging to or worked on by a staff member.
     *
     * @return array<int, int>
     */
    public static function matchingMasterAppointmentIds(int $staffId, ?int $clinicId = null): array
    {
        $ids = [];

        $sessionIds = self::matchingSessionIds($staffId, $clinicId);
        if (! empty($sessionIds)) {
            foreach (DB::table('appointment_sessions')
                ->whereIn('id', $sessionIds)
                ->pluck('master_appointment_id') as $mid) {
                if ($mid) {
                    $ids[(int) $mid] = true;
                }
            }
        }

        $pkgSvcQuery = DB::table('master_appointment_services as mas')
            ->join('master_appointments as ma', 'ma.id', '=', 'mas.master_appointment_id')
            ->where('mas.staff_id', $staffId);
        if ($clinicId) {
            $pkgSvcQuery->where('ma.clinic_id', $clinicId);
        }
        foreach ($pkgSvcQuery->pluck('mas.master_appointment_id') as $mid) {
            if ($mid) {
                $ids[(int) $mid] = true;
            }
        }

        $commQuery = DB::table('staff_commissions')
            ->where('staff_id', $staffId);
        if ($clinicId) {
            $commQuery->where('clinic_id', $clinicId);
        }
        foreach ($commQuery->pluck('master_appointment_id') as $mid) {
            if ($mid) {
                $ids[(int) $mid] = true;
            }
        }

        $execQuery = DB::table('service_executions')
            ->where('executed_by_staff_id', $staffId);
        if ($clinicId) {
            $execQuery->where('clinic_id', $clinicId);
        }
        foreach ($execQuery->pluck('master_appointment_id') as $mid) {
            if ($mid) {
                $ids[(int) $mid] = true;
            }
        }

        $partnersQuery = DB::table('master_appointments')
            ->whereNotNull('sales_partners');
        if ($clinicId) {
            $partnersQuery->where('clinic_id', $clinicId);
        }
        foreach ($partnersQuery->get(['id', 'sales_partners']) as $ma) {
            if (self::jsonHasStaff($ma->sales_partners, $staffId)) {
                $ids[(int) $ma->id] = true;
            }
        }

        return array_keys($ids);
    }

    /**
     * Resolve all ProductSale IDs where a staff member earned/participated in retail commission.
     *
     * @return array<int, int>
     */
    public static function matchingProductSaleIds(int $staffId, ?int $clinicId = null): array
    {
        $query = DB::table('product_sales')
            ->whereNull('deleted_at')
            ->whereNotNull('sales_partner_commissions');
        if ($clinicId) {
            $query->where('clinic_id', $clinicId);
        }

        $ids = [];
        foreach ($query->get(['id', 'sales_partner_commissions']) as $row) {
            if (self::jsonHasStaff($row->sales_partner_commissions, $staffId)) {
                $ids[] = (int) $row->id;
            }
        }

        return $ids;
    }

    /**
     * Resolve all OpenBooking IDs where a staff member is assigned as a sales/staff partner.
     *
     * @return array<int, int>
     */
    public static function matchingOpenBookingIds(int $staffId, ?int $clinicId = null): array
    {
        $query = DB::table('open_bookings')
            ->whereNotNull('sales_partners');
        if ($clinicId) {
            $query->where('clinic_id', $clinicId);
        }

        $ids = [];
        foreach ($query->get(['id', 'sales_partners']) as $row) {
            if (self::jsonHasStaff($row->sales_partners, $staffId)) {
                $ids[] = (int) $row->id;
            }
        }

        return $ids;
    }

    /**
     * Resolve all Refund IDs linked to a staff member's appointments, retail sales, or reversed commission.
     *
     * @return array<int, int>
     */
    public static function matchingRefundIds(int $staffId, ?int $clinicId = null): array
    {
        $masterIds = self::matchingMasterAppointmentIds($staffId, $clinicId);
        $saleIds = self::matchingProductSaleIds($staffId, $clinicId);
        $openBookingIds = self::matchingOpenBookingIds($staffId, $clinicId);
        $hasObCol = \Illuminate\Support\Facades\Schema::hasColumn('refunds', 'open_booking_id');

        $query = DB::table('refunds');
        if ($clinicId) {
            $query->where('clinic_id', $clinicId);
        }

        $ids = [];
        $selectCols = ['id', 'master_appointment_id', 'product_sale_id', 'reversed_staff_biz'];
        if ($hasObCol) {
            $selectCols[] = 'open_booking_id';
        }
        foreach ($query->get($selectCols) as $rf) {
            if ($rf->master_appointment_id && in_array((int) $rf->master_appointment_id, $masterIds, true)) {
                $ids[] = (int) $rf->id;
                continue;
            }
            if ($rf->product_sale_id && in_array((int) $rf->product_sale_id, $saleIds, true)) {
                $ids[] = (int) $rf->id;
                continue;
            }
            if ($hasObCol && ! empty($rf->open_booking_id) && in_array((int) $rf->open_booking_id, $openBookingIds, true)) {
                $ids[] = (int) $rf->id;
                continue;
            }
            if ($rf->reversed_staff_biz && self::jsonHasReversedStaff($rf->reversed_staff_biz, $staffId)) {
                $ids[] = (int) $rf->id;
            }
        }

        return $ids;
    }
}
