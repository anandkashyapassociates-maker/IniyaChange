import { adminApi } from './apiClient';

export const staffKycService = {
  async getMyKyc() {
    const response = await adminApi.get('/admin/my-kyc');
    return response.data;
  },

  async submitMyKyc(payload) {
    const formData = payload instanceof FormData ? payload : new FormData();
    if (!(payload instanceof FormData)) {
      Object.entries(payload).forEach(([key, val]) => {
        if (val !== undefined && val !== null && val !== '') {
          formData.append(key, val);
        }
      });
    }
    const response = await adminApi.post('/admin/my-kyc', formData);
    return response.data;
  },
};

export default staffKycService;
