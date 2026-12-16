import React, { useCallback } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { superAdminApiClient } from '../auth/superAdminAuthService';
import { StaffBizCommissionView } from '../../pages/admin/clinic/AdminStaffBizCommissionPage';
import { StaffBizVolumeDetailView } from '../../pages/admin/staff/StaffMyBizCommissionPage';

export function SuperAdminStaffBizVolumeDetailPage() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const clinicId = searchParams.get('clinic_id') || '';

  const fetchDetails = useCallback(
    async (params = {}) => {
      const response = await superAdminApiClient.get(`/superadmin/staff/biz-commission/${id}`, {
        params: {
          ...params,
          clinic_id: clinicId && clinicId !== 'all' ? clinicId : undefined,
        },
      });
      return response.data;
    },
    [id, clinicId]
  );

  const fetchPackageReceipt = useCallback(
    async (masterId, paymentId = null) => {
      const response = await superAdminApiClient.get(`/superadmin/reports/packages/${masterId}/receipt`, {
        params: paymentId ? { payment_id: paymentId } : undefined,
      });
      return response.data;
    },
    []
  );

  return (
    <StaffBizVolumeDetailView
      fetchDetails={fetchDetails}
      fetchPackageReceipt={fetchPackageReceipt}
      isSelfView={false}
      backTo="/superadmin/reports/staff-biz-volume"
      initialType={searchParams.get('type') || 'all'}
      initialPreset={searchParams.get('preset') || 'this_month'}
      initialFromDate={searchParams.get('from_date') || ''}
      initialToDate={searchParams.get('to_date') || ''}
    />
  );
}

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
      detailBasePath="/superadmin/reports/staff-biz-volume"
    />
  );
}
