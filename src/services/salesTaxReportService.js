import { adminApi, superAdminApi } from './apiClient';

/**
 * Service for Sales & Tax Reports across Admin and SuperAdmin portals.
 */
const salesTaxReportService = {
  async getSalesReport(params = {}, role = 'admin') {
    const client = role === 'superadmin' ? superAdminApi : adminApi;
    const prefix = role === 'superadmin' ? '/superadmin' : '/admin';
    const response = await client.get(`${prefix}/reports/sales`, { params });
    return response.data;
  },

  async getTaxReport(params = {}, role = 'admin') {
    const client = role === 'superadmin' ? superAdminApi : adminApi;
    const prefix = role === 'superadmin' ? '/superadmin' : '/admin';
    const response = await client.get(`${prefix}/reports/tax`, { params });
    return response.data;
  },
};

export default salesTaxReportService;
