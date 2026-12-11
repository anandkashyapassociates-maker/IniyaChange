import React, { useCallback } from 'react';
import { superAdminApiClient } from '../auth/superAdminAuthService';
import { StaffBizCommissionView } from '../../pages/admin/clinic/AdminStaffBizCommissionPage';

export default function SuperAdminStaffBizCommissionPage() {
  const fetchSuperAdminBizCommission = useCallback(async (params = {}) => {
    const response = await superAdminApiClient.get('/superadmin/staff/biz-commission', { params });
    return response.data;
  }, []);

  return (
    <StaffBizCommissionView
      fetchBizCommission={fetchSuperAdminBizCommission}
      clinicInfo={null}
      isSuperAdmin
    />
  );
}
