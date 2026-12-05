import { adminApi } from './apiClient';

export const sellingProductService = {
  // ================= DROPDOWN OPTIONS & QUICK CREATE =================
  async getOptions() {
    const response = await adminApi.get('/admin/selling-products/options');
    return response.data;
  },

  async createCategory(data) {
    const response = await adminApi.post('/admin/selling-products/categories', data);
    return response.data;
  },

  async createSubCategory(data) {
    const response = await adminApi.post('/admin/selling-products/sub-categories', data);
    return response.data;
  },

  async createBrand(data) {
    const response = await adminApi.post('/admin/selling-products/brands', data);
    return response.data;
  },

  // ================= SELLING PRODUCTS CRUD =================
  async getProducts(params = {}) {
    const response = await adminApi.get('/admin/selling-products', { params });
    return response.data;
  },

  async getProduct(id) {
    const response = await adminApi.get(`/admin/selling-products/${id}`);
    return response.data;
  },

  async createProduct(data) {
    const response = await adminApi.post('/admin/selling-products', data);
    return response.data;
  },

  async updateProduct(id, data) {
    const response = await adminApi.post(`/admin/selling-products/${id}`, data);
    return response.data;
  },

  async deleteProduct(id) {
    const response = await adminApi.delete(`/admin/selling-products/${id}`);
    return response.data;
  },

  // ================= SELLING STOCK LEDGER =================
  async getStocks(params = {}) {
    const response = await adminApi.get('/admin/selling-products/stocks', { params });
    return response.data;
  },

  async addStock(id, data) {
    const response = await adminApi.post(`/admin/selling-products/stocks/${id}/add`, data);
    return response.data;
  },

  async getStockLogs(id) {
    const response = await adminApi.get(`/admin/selling-products/stocks/${id}/logs`);
    return response.data;
  },

  // ================= PATIENT PRODUCT SELL & RECEIPTS =================
  async getSaleOptions() {
    const response = await adminApi.get('/admin/selling-products/sales/options');
    return response.data;
  },

  async getSales(params = {}) {
    const response = await adminApi.get('/admin/selling-products/sales', { params });
    return response.data;
  },

  async createSale(data) {
    const response = await adminApi.post('/admin/selling-products/sales', data);
    return response.data;
  },

  async getSale(id) {
    const response = await adminApi.get(`/admin/selling-products/sales/${id}`);
    return response.data;
  },

  async collectSalePayment(id, data) {
    const response = await adminApi.post(`/admin/selling-products/sales/${id}/payments`, data);
    return response.data;
  },
};

export function mapSalePartnerOptions(res, { staffOnly = false } = {}) {
  const salesList = staffOnly
    ? []
    : (res?.sales_members || []).map((m) => ({
        uid: `sales_team:${m.id}`,
        partner_type: 'sales_team',
        partner_id: m.id,
        name: m.name || 'Unnamed',
        code: m.sales_code || '',
        phone: m.mobile || '',
        badge: 'Sales Team',
      }));
  const staffList = (res?.staff || []).map((s) => ({
    uid: `staff:${s.id}`,
    partner_type: 'staff',
    partner_id: s.id,
    name: s.name || 'Unnamed',
    code: s.staff_code || '',
    phone: s.mobile || '',
    badge: 'Staff',
  }));
  return [...salesList, ...staffList];
}

export default sellingProductService;
