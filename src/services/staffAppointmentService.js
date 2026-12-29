import { adminApi } from './apiClient';

export const staffAppointmentService = {
  /**
   * Get all appointment sessions assigned to the logged-in staff member.
   */
  async getMyAppointments(params = {}) {
    const response = await adminApi.get('/admin/my-appointments', { params });
    return response.data;
  },

  /**
   * Get single appointment session details for staff with all information and images.
   */
  async getAppointmentDetails(id) {
    const response = await adminApi.get(`/admin/my-appointments/${id}`);
    return response.data;
  },

  /**
   * Fetch package / appointment invoice payload for an assigned/attributed Staff or Admin.
   */
  async getReceipt(id, paymentId = null) {
    const response = await adminApi.get(`/admin/my-appointments/${id}/receipt`, {
      params: paymentId ? { payment_id: paymentId } : undefined,
    });
    return response.data;
  },

  /**
   * Update session status & optional patient payment (pending, in_progress, completed, cancelled).
   */
  async updateSessionStatus(id, payload) {
    const body = typeof payload === 'string' ? { status: payload } : payload;
    const response = await adminApi.patch(`/admin/my-appointments/${id}/status`, body);
    return response.data;
  },

  /**
   * Sync execution staff members & quantity-adjusted commission into staff_commissions table.
   */
  async syncExecutionStaff(id, payload) {
    const response = await adminApi.post(`/admin/my-appointments/${id}/execution-staff`, payload);
    return response.data;
  },

  /**
   * Upload or update clinical session image.
   */
  async uploadSessionImage(id, formDataOrPayload) {
    const response = await adminApi.post(`/admin/my-appointments/${id}/image`, formDataOrPayload);
    return response.data;
  },

  async getConsumableProducts() {
    const response = await adminApi.get('/admin/my-appointments/consumable-products');
    return response.data;
  },

  async addUsedProduct(id, payload) {
    const response = await adminApi.post(`/admin/my-appointments/${id}/used-products`, payload);
    return response.data;
  },

  async removeUsedProduct(id, index) {
    const response = await adminApi.delete(`/admin/my-appointments/${id}/used-products/${index}`);
    return response.data;
  },
};

export default staffAppointmentService;
