import { getBootstrapApiBase } from '../../services/endpointBootstrap';

export const urlSwitchService = {
  /**
   * Always query Server 1's bootstrap endpoint (/api/active-endpoint)
   * so we get the authoritative lock state regardless of which server handles regular APIs.
   */
  async getStatus() {
    const bootstrapApi = getBootstrapApiBase();
    const response = await fetch(`${bootstrapApi}/active-endpoint`, {
      method: 'GET',
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        'Cache-Control': 'no-cache',
      },
    });
    if (!response.ok) {
      throw new Error(`Status check failed (${response.status})`);
    }
    return response.json();
  },

  /**
   * Trigger permanent one-way switch on Server 1 (creates main_server.lock).
   */
  async activate(payload = {}) {
    const bootstrapApi = getBootstrapApiBase();
    const token = typeof localStorage !== 'undefined' ? localStorage.getItem('superadmin_token') : null;
    const headers = {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const response = await fetch(`${bootstrapApi}/superadmin/url-switch/activate`, {
      method: 'POST',
      cache: 'no-store',
      headers,
      body: JSON.stringify(payload),
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(data?.message || `Switch failed (${response.status})`);
      error.status = response.status;
      error.data = data;
      throw error;
    }
    return data;
  },

  /**
   * Attempt to turn off (always rejected with 403 by backend).
   */
  async deactivate() {
    const bootstrapApi = getBootstrapApiBase();
    const token = typeof localStorage !== 'undefined' ? localStorage.getItem('superadmin_token') : null;
    const response = await fetch(`${bootstrapApi}/superadmin/url-switch/deactivate`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });
    return response.json();
  },
};

export default urlSwitchService;
