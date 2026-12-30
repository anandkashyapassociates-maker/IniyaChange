import { adminApi } from './apiClient';

export const openBookingService = {
  getOptions() {
    return adminApi.get('/admin/open-bookings/options').then((r) => r.data);
  },

  list(params = {}) {
    return adminApi.get('/admin/open-bookings', { params }).then((r) => r.data);
  },

  create(data) {
    return adminApi.post('/admin/open-bookings', data).then((r) => r.data);
  },

  get(id) {
    return adminApi.get(`/admin/open-bookings/${id}`).then((r) => r.data);
  },

  getReceipt(id) {
    return adminApi.get(`/admin/open-bookings/${id}/receipt`).then((r) => r.data);
  },

  refund(id, data = {}) {
    return adminApi.post(`/admin/open-bookings/${id}/refund`, data).then((r) => r.data);
  },

  delete(id) {
    return adminApi.delete(`/admin/open-bookings/${id}`).then((r) => r.data);
  },
};

export default openBookingService;
