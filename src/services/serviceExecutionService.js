import { adminApi, superAdminApi } from './apiClient';

const getClient = (role = 'admin') => (role === 'superadmin' ? superAdminApi : adminApi);
const getPrefix = (role = 'admin') =>
  role === 'superadmin' ? '/superadmin/service-execution' : '/admin/service-execution';

export const serviceExecutionService = {
  async getCustomers(params = {}, role = 'admin') {
    const response = await getClient(role).get(`${getPrefix(role)}/customers`, { params });
    return response.data;
  },

  async getAllExecutions(params = {}, role = 'admin') {
    const response = await getClient(role).get(`${getPrefix(role)}/executions`, { params });
    return response.data;
  },

  async getPatientServices(customerId, params = {}, role = 'admin') {
    const response = await getClient(role).get(`${getPrefix(role)}/patient/${customerId}/services`, { params });
    return response.data;
  },

  async prepareSession(payload) {
    const response = await adminApi.post('/admin/service-execution/prepare-session', payload);
    return response.data;
  },

  async getSessionExecutions(sessionId, role = 'admin') {
    const response = await getClient(role).get(`${getPrefix(role)}/sessions/${sessionId}/executions`);
    return response.data;
  },

  async getExecution(sessionId, executionId = 'new', role = 'admin') {
    const response = await getClient(role).get(
      `${getPrefix(role)}/sessions/${sessionId}/executions/${executionId}`
    );
    return response.data;
  },

  async syncExecutionStaffForRun(sessionId, executionId, payload) {
    const response = await adminApi.post(
      `/admin/service-execution/sessions/${sessionId}/executions/${executionId}/execution-staff`,
      payload
    );
    return response.data;
  },

  async syncCounselorsForRun(sessionId, executionId, payload) {
    const response = await adminApi.post(
      `/admin/service-execution/sessions/${sessionId}/executions/${executionId}/counselors`,
      payload
    );
    return response.data;
  },

  async saveInOutResultsForRun(sessionId, executionId, payload) {
    const response = await adminApi.patch(
      `/admin/service-execution/sessions/${sessionId}/executions/${executionId}/in-out-results`,
      payload
    );
    return response.data;
  },

  async updateExecutionStatus(sessionId, executionId, payload) {
    const response = await adminApi.patch(
      `/admin/service-execution/sessions/${sessionId}/executions/${executionId}/status`,
      payload
    );
    return response.data;
  },

  // Legacy single-session helpers retained for compatibility
  async getSession(id) {
    const response = await adminApi.get(`/admin/service-execution/sessions/${id}`);
    return response.data;
  },

  async syncExecutionStaff(id, payload) {
    const response = await adminApi.post(`/admin/service-execution/sessions/${id}/execution-staff`, payload);
    return response.data;
  },

  async syncCounselors(id, payload) {
    const response = await adminApi.post(`/admin/service-execution/sessions/${id}/counselors`, payload);
    return response.data;
  },

  async saveInOutResults(id, payload) {
    const response = await adminApi.patch(`/admin/service-execution/sessions/${id}/in-out-results`, payload);
    return response.data;
  },

  async updateStatus(id, payload) {
    const response = await adminApi.patch(`/admin/service-execution/sessions/${id}/status`, payload);
    return response.data;
  },
};

export default serviceExecutionService;
