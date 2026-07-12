/**
 * Bootstrap module — sets up window.* infrastructure for the inline SPA.
 * Loaded as <script type="module"> in index.html.
 *
 * The inline code at the bottom of index.html defines its own copies of
 * setLoader, showToast, etc. This module provides the canonical
 * implementations in separate files for future migration.
 */
import { _sb, setAuthToken, setErrorHandler } from './services/api.js';
import { setLoader, showToast, cerrarModal, toggleSidebar, toggleDarkMode, initDarkMode } from './utils/dom.js';
import { doLogin, doLogout, checkSession, restoreSession, getCurrentUser, getAuthToken } from './utils/auth.js';

window.SUPABASE_URL = '/api';
window.SUPABASE_ANON_KEY = 'dummy';
window.API_PROXY_URL = '/api/proxy.php';
window.LOGIN_URL = '/api/login.php';
window.LOGOUT_URL = '/api/logout.php';
window.SESSION_URL = '/api/session.php';

window.authToken = localStorage.getItem('boh_token') || null;

window.isTrueVal = function(val: any): boolean {
  return !(val === false || val === 0 || val === '0' || val === 'false' || val === null || val === undefined);
};
window.escapeHtml = function(str: any): string {
  return String(str ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
};

// Sync authToken to localStorage on login/logout
const origDoLogin = doLogin;
window.doLogin = async (login: string, pass: string) => {
  const result = await origDoLogin(login, pass);
  if (result.success) {
    const token = getAuthToken();
    if (token) {
      window.authToken = token;
      localStorage.setItem('boh_token', token);
    }
    window.currentUser = getCurrentUser();
  }
  return result;
};

const origDoLogout = doLogout;
window.doLogout = async () => {
  await origDoLogout();
  window.authToken = null;
  window.currentUser = null;
};

// Expose API client — used by inline functions
window._sb = _sb;
window.getAuthToken = getAuthToken;

// Expose auth helpers
window.checkSession = checkSession;
window.restoreSession = restoreSession;

// Expose DOM utilities
window.setLoader = setLoader;
window.showToast = showToast;
window.cerrarModal = cerrarModal;
window.toggleSidebar = toggleSidebar;
window.toggleDarkMode = toggleDarkMode;
window.initDarkMode = initDarkMode;

// Check existing session on load
(async () => {
  if (window.authToken) {
    try {
      const res = await fetch(window.SESSION_URL, {
        headers: { Authorization: 'Bearer ' + window.authToken },
      });
      const result = await res.json();
      if (result.status === 'success' && result.data) {
        window.currentUser = result.data;
        const loginView = document.getElementById('login-view');
        const appView = document.getElementById('app-view');
        if (loginView) loginView.classList.add('hidden-view');
        if (appView) appView.classList.remove('hidden-view');
        if (typeof (window as any).iniciarSesionUI === 'function') {
          (window as any).iniciarSesionUI();
        }
        return;
      }
    } catch {}
    window.authToken = null;
    localStorage.removeItem('boh_token');
  }
})();
