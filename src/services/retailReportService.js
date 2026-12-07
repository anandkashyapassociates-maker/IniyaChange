import { adminApi, superAdminApi } from './apiClient';

/**
 * Service to handle Retail Product Reports for both Admin and SuperAdmin portals.
 */
export const retailReportService = {
  /**
   * Fetch Retail Product Sales Report with KPIs and pagination.
   */
  async getRetailReport(params = {}, role = 'admin') {
    const client = role === 'superadmin' ? superAdminApi : adminApi;
    const prefix = role === 'superadmin' ? '/superadmin' : '/admin';
    const response = await client.get(`${prefix}/reports/retail`, { params });
    return response.data;
  },

  /**
   * Fetch Dropdown filter options (Clinics, Staff, Retail Products, Customers).
   */
  async getFilterOptions(role = 'admin') {
    const client = role === 'superadmin' ? superAdminApi : adminApi;
    const prefix = role === 'superadmin' ? '/superadmin' : '/admin';
    const response = await client.get(`${prefix}/reports/retail/filter-options`);
    return response.data;
  },
};

export default retailReportService;
