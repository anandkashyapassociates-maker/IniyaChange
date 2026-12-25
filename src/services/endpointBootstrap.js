/**
 * Dual-Server One-Way Switch Runtime Endpoint Bootstrap.
 * Resolves the active Laravel API endpoint from Server 1 (/api/active-endpoint)
 * before React renders, so a single production build runs seamlessly across
 * Server 2 (initial active backend) and Server 1 (permanent main VPS).
 */

const registeredClients = new Set();

export function getBootstrapApiBase() {
  if (typeof window !== 'undefined' && window.location) {
    const host = String(window.location.hostname || '').toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1') {
      return (import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000/api').replace(/\/+$/, '');
    }
    return `${window.location.origin.replace(/\/+$/, '')}/api`;
  }
  return (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/+$/, '');
}

const initialBase = getBootstrapApiBase();

const endpointState = {
  activeApiUrl: initialBase,
  mainApiUrl: initialBase,
  secondaryApiUrl: initialBase,
  isLockedToMain: false,
  lockMeta: null,
  initialized: false,
};

export function registerApiClient(client) {
  if (!client || !client.defaults) return;
  registeredClients.add(client);
  client.defaults.baseURL = endpointState.activeApiUrl;
}

export function applyRuntimeApiBaseUrl(nextUrl) {
  const clean = String(nextUrl || '').trim().replace(/\/+$/, '');
  if (!clean) return;
  endpointState.activeApiUrl = clean;
  registeredClients.forEach((client) => {
    if (client?.defaults) {
      client.defaults.baseURL = clean;
    }
  });
}

export function getActiveApiBase() {
  return endpointState.activeApiUrl;
}

export function getEndpointState() {
  return { ...endpointState };
}

export function getRuntimeBackendOrigin() {
  const apiBase = endpointState.activeApiUrl || getBootstrapApiBase() || '';
  if (typeof apiBase === 'string' && (apiBase.startsWith('http://') || apiBase.startsWith('https://'))) {
    try {
      return new URL(apiBase).origin;
    } catch {
      return apiBase.replace(/\/api\/?$/, '');
    }
  }
  return typeof window !== 'undefined' && window.location ? window.location.origin : '';
}

export async function refreshActiveEndpoint() {
  const bootstrapApi = getBootstrapApiBase();
  try {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 4500) : null;

    const response = await fetch(`${bootstrapApi}/active-endpoint`, {
      method: 'GET',
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        'Cache-Control': 'no-cache',
      },
      signal: controller ? controller.signal : undefined,
    });

    if (timer) clearTimeout(timer);

    if (response.ok) {
      const data = await response.json();
      if (data && data.active_api_url) {
        endpointState.mainApiUrl = (data.main_api_url || bootstrapApi).replace(/\/+$/, '');
        endpointState.secondaryApiUrl = (data.secondary_api_url || data.active_api_url).replace(/\/+$/, '');
        endpointState.isLockedToMain = Boolean(data.is_locked_to_main);
        endpointState.lockMeta = data.lock_meta || null;
        applyRuntimeApiBaseUrl(data.active_api_url);
      }
    }
  } catch (err) {
    console.warn('Active endpoint bootstrap fallback in use:', err?.message || err);
  } finally {
    endpointState.initialized = true;
  }

  return getEndpointState();
}

export function clearAllAuthSessions() {
  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem('superadmin_token');
    localStorage.removeItem('superadmin_user');
    localStorage.removeItem('admin_token');
    localStorage.removeItem('admin_user');
    localStorage.removeItem('staff_token');
    localStorage.removeItem('staff_user');
  }
  if (typeof sessionStorage !== 'undefined') {
    sessionStorage.removeItem('clinic_tab_token');
    sessionStorage.removeItem('clinic_tab_user');
    sessionStorage.removeItem('clinic_tab_role');
  }
}
