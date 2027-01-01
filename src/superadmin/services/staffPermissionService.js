import { superAdminApi } from '../../services/apiClient';

const staffPermissionService = {
  async getCatalog() {
    const response = await superAdminApi.get('/superadmin/permissions/catalog');
    return response.data;
  },

  async listStaffPermissions(params = {}) {
    const response = await superAdminApi.get('/superadmin/permissions', { params });
    return response.data;
  },

  async getStaffPermissions(staffId) {
    const response = await superAdminApi.get(`/superadmin/permissions/${staffId}`);
    return response.data;
  },

  async updateStaffPermissions(staffId, permissions) {
    const response = await superAdminApi.put(`/superadmin/permissions/${staffId}`, {
      permissions,
    });
    return response.data;
  },

  async bulkApplyPermissions(staffIds, permissions) {
    const response = await superAdminApi.post('/superadmin/permissions/bulk-apply', {
      staff_ids: staffIds,
      permissions,
    });
    return response.data;
  },
};

export default staffPermissionService;
