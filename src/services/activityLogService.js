import { adminApi, superAdminApi } from './apiClient';

const getClient = (role = 'admin') => (role === 'superadmin' ? superAdminApi : adminApi);
const getPrefix = (role = 'admin') =>
  role === 'superadmin' ? '/superadmin/activity-logs' : '/admin/activity-logs';

export const activityLogService = {
  async getLogs(params = {}, role = 'admin') {
    const res = await getClient(role).get(getPrefix(role), { params });
    return res.data;
  },

  async updateRetention(retentionDays) {
    const res = await superAdminApi.post('/superadmin/activity-logs/retention', {
      retention_days: retentionDays,
    });
    return res.data;
  },

  async cleanupLogs(olderThanDays) {
    const res = await superAdminApi.post('/superadmin/activity-logs/cleanup', {
      older_than_days: olderThanDays,
    });
    return res.data;
  },

  async downloadLogFile(filename, role = 'admin') {
    const res = await getClient(role).get(
      `${getPrefix(role)}/files/${encodeURIComponent(filename)}/download`,
      { responseType: 'blob' }
    );
    return res.data;
  },
};

export default activityLogService;
