const LOGIN_URL = '/api/login.php';
const LOGOUT_URL = '/api/logout.php';
const SESSION_URL = '/api/session.php';

let _currentUser: any = null;
let _authToken: string | null = null;

export function getCurrentUser(): any {
  return _currentUser;
}

export function getAuthToken(): string | null {
  return _authToken;
}

export function isLoggedIn(): boolean {
  return !!_currentUser;
}

export function hasRole(role: string): boolean {
  return _currentUser?.rol === role;
}

export function hasPermission(perfil: string): boolean {
  return _currentUser?.perfil === perfil;
}

export async function doLogin(login: string, password: string): Promise<{ success: boolean; message?: string }> {
  try {
    const res = await fetch(LOGIN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ usuario_login: login, pwd: password }),
    });
    const result = await res.json();

    if (result.status === 'success' && result.data) {
      _currentUser = result.data;
      _authToken = result.token;
      localStorage.setItem('sessionToken', result.token);
      localStorage.setItem('currentUser', JSON.stringify(result.data));
      return { success: true };
    }

    return { success: false, message: result.message || 'Credenciales incorrectas.' };
  } catch {
    return { success: false, message: 'Error de conexión. No fue posible autenticar.' };
  }
}

export async function doLogout(): Promise<void> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (_authToken) headers['Authorization'] = `Bearer ${_authToken}`;

  try {
    await fetch(LOGOUT_URL, { method: 'POST', headers });
  } catch {}

  _currentUser = null;
  _authToken = null;
  localStorage.removeItem('sessionToken');
  localStorage.removeItem('currentUser');
}

export async function checkSession(): Promise<boolean> {
  const token = localStorage.getItem('sessionToken');
  if (!token) return false;

  try {
    const res = await fetch(SESSION_URL, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const result = await res.json();

    if (result.status === 'success' && result.data) {
      _currentUser = result.data;
      _authToken = token;
      return true;
    }
  } catch {}

  _currentUser = null;
  _authToken = null;
  localStorage.removeItem('sessionToken');
  localStorage.removeItem('currentUser');
  return false;
}

export function restoreSession(): boolean {
  const saved = localStorage.getItem('currentUser');
  const token = localStorage.getItem('sessionToken');
  if (saved && token) {
    try {
      _currentUser = JSON.parse(saved);
      _authToken = token;
      return true;
    } catch {}
  }
  return false;
}
