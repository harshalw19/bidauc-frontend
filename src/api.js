import axios from 'axios';
import { auth } from './firebase';

const API_URL = process.env.REACT_APP_BACKEND_URL;

// Bearer tokens, not cookies: no withCredentials, no CSRF surface.
const api = axios.create({
  baseURL: API_URL,
  headers: {
    'Content-Type': 'application/json'
  }
});

// ─── Attach the Firebase ID token ────────────────────────
// getIdToken() returns the cached token and transparently refreshes it when
// it is within 5 minutes of its 1-hour expiry, so this costs nothing per call.
api.interceptors.request.use(async (config) => {
  const user = auth.currentUser;
  if (user) {
    const token = await user.getIdToken();
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// ─── Retry once with a force-refreshed token ─────────────
// 401                         → token expired/revoked between refresh windows
// 403 registration_incomplete → custom claims were just set server-side but
//                               this token predates them
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const { response, config } = error;
    const status = response?.status;
    const code = response?.data?.code;
    const retriable = status === 401 || (status === 403 && code === 'registration_incomplete');

    if (retriable && auth.currentUser && config && !config._retried) {
      config._retried = true;
      const token = await auth.currentUser.getIdToken(true);
      config.headers.Authorization = `Bearer ${token}`;
      return api(config);
    }

    if (status === 401) {
      // eslint-disable-next-line no-console
      console.warn('API 401 Unauthorized for', config?.url);
    }
    return Promise.reject(error);
  }
);

export default api;
