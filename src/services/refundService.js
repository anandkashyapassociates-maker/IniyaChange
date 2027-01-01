import { adminApi, superAdminApi } from './apiClient';

export const refundService = {
  getRefunds(params = {}, role = 'admin') {
    const client = role === 'superadmin' ? superAdminApi : adminApi;
    const prefix = role === 'superadmin' ? '/superadmin' : '/admin';
    return client.get(`${prefix}/reports/refunds`, { params }).then((r) => r.data);
  },

  getRefund(id, role = 'admin') {
    const client = role === 'superadmin' ? superAdminApi : adminApi;
    const prefix = role === 'superadmin' ? '/superadmin' : '/admin';
    return client.get(`${prefix}/reports/refunds/${id}`).then((r) => r.data);
  },

  issueAppointmentRefund(masterAppointmentId, data) {
    return adminApi
      .post(`/admin/master-appointments/${masterAppointmentId}/refunds`, data)
      .then((r) => r.data);
  },

  issueProductSaleRefund(productSaleId, data) {
    return adminApi
      .post(`/admin/selling-products/sales/${productSaleId}/refunds`, data)
      .then((r) => r.data);
  },
};

export default refundService;
