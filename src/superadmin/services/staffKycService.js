import { superAdminApi } from '../../services/apiClient';

export const staffKycManagementService = {
  async getStats() {
    const response = await superAdminApi.get('/superadmin/staff-kyc/stats');
    return response.data;
  },

  async getKycList(params = {}) {
    const response = await superAdminApi.get('/superadmin/staff-kyc', { params });
    return response.data;
  },

  async getKycDetail(id) {
    const response = await superAdminApi.get(`/superadmin/staff-kyc/${id}`);
    return response.data;
  },

  async verifyKyc(id) {
    const response = await superAdminApi.patch(`/superadmin/staff-kyc/${id}/verify`);
    return response.data;
  },

  async rejectKyc(id, rejectionReason) {
    const response = await superAdminApi.patch(`/superadmin/staff-kyc/${id}/reject`, {
      rejection_reason: rejectionReason,
    });
    return response.data;
  },
};

export default staffKycManagementService;
