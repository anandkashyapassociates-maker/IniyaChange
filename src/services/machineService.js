import { adminApi, superAdminApi } from './apiClient';

const getClient = () => {
  if (typeof window !== 'undefined' && window.location.pathname.startsWith('/superadmin')) {
    return { client: superAdminApi, prefix: '/superadmin' };
  }
  return { client: adminApi, prefix: '/admin' };
};

export const machineService = {
  getCategories: async (params = {}) => {
    const { client, prefix } = getClient();
    const res = await client.get(`${prefix}/machine-categories`, { params });
    return res.data;
  },

  createCategory: async (data) => {
    const { client, prefix } = getClient();
    const res = await client.post(`${prefix}/machine-categories`, data);
    return res.data;
  },

  updateCategory: async (id, data) => {
    const { client, prefix } = getClient();
    const res = await client.put(`${prefix}/machine-categories/${id}`, data);
    return res.data;
  },

  deleteCategory: async (id) => {
    const { client, prefix } = getClient();
    const res = await client.delete(`${prefix}/machine-categories/${id}`);
    return res.data;
  },

  getMachines: async (params = {}) => {
    const { client, prefix } = getClient();
    const res = await client.get(`${prefix}/machines`, { params });
    return res.data;
  },

  getOptions: async () => {
    const { client, prefix } = getClient();
    const res = await client.get(`${prefix}/machines/options`);
    return res.data;
  },

  createMachine: async (data) => {
    const { client, prefix } = getClient();
    const res = await client.post(`${prefix}/machines`, data);
    return res.data;
  },

  updateMachine: async (id, data) => {
    const { client, prefix } = getClient();
    const res = await client.put(`${prefix}/machines/${id}`, data);
    return res.data;
  },

  deleteMachine: async (id) => {
    const { client, prefix } = getClient();
    const res = await client.delete(`${prefix}/machines/${id}`);
    return res.data;
  },

  getReport: async (params = {}) => {
    const { client, prefix } = getClient();
    const res = await client.get(`${prefix}/reports/machines`, { params });
    return res.data;
  },
};

export default machineService;
