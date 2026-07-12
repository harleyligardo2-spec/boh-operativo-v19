const PROXY_URL = '/api/proxy.php';

let _authToken: string | null = null;
let _onError: ((msg: string) => void) | null = null;

export function setAuthToken(token: string | null): void {
  _authToken = token;
}

export function getAuthToken(): string | null {
  return _authToken;
}

export function setErrorHandler(handler: ((msg: string) => void) | null): void {
  _onError = handler;
}

export interface QueryResult<T = any> {
  data: T[] | T | null;
  error: string | null;
}

async function proxyRequest(body: any): Promise<QueryResult> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (_authToken) headers['Authorization'] = `Bearer ${_authToken}`;

  try {
    const res = await fetch(PROXY_URL, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });

    if (res.status === 401) {
      _authToken = null;
      localStorage.removeItem('boh_token');
      window.currentUser = null;
      const appView = document.getElementById('app-view');
      const loginView = document.getElementById('login-view');
      if (appView) appView.classList.add('hidden-view');
      if (loginView) loginView.classList.remove('hidden-view');
      if (window.showToast) window.showToast('Sesión expirada. Inicie sesión nuevamente.', 'warn');
      return { data: null, error: 'Sesión expirada' };
    }

    const json = await res.json();
    return json;
  } catch (err: any) {
    return { data: null, error: err.message ?? 'Error de conexión' };
  }
}

export interface QueryChain {
  _table: string;
  _query: any;
  select(fields: string): QueryChain;
  eq(col: string, val: any): QueryChain;
  neq(col: string, val: any): QueryChain;
  gte(col: string, val: any): QueryChain;
  lte(col: string, val: any): QueryChain;
  in(col: string, valArr: any[]): QueryChain;
  order(col: string, opts?: { ascending?: boolean }): QueryChain;
  limit(val: number): QueryChain;
  single(): QueryChain;
  insert(data: any): QueryChain;
  update(data: any): QueryChain;
  delete(): QueryChain;
  upsert(data: any): QueryChain;
  then(resolve: (value: QueryResult) => any, reject?: (reason: any) => void): Promise<any>;
}

function createChain(table: string): QueryChain {
  const q: any = {
    table,
    action: 'select',
    conditions: [],
    orders: [],
    limitVal: null,
    data: null,
    select: '*',
    isSingle: false,
  };

  const chain: any = {
    _table: table,
    _query: q,

    select(fields: string) { q.select = fields; return chain; },
    eq(col: string, val: any) { q.conditions.push({ type: 'eq', col, val }); return chain; },
    neq(col: string, val: any) { q.conditions.push({ type: 'neq', col, val }); return chain; },
    gte(col: string, val: any) { q.conditions.push({ type: 'gte', col, val }); return chain; },
    lte(col: string, val: any) { q.conditions.push({ type: 'lte', col, val }); return chain; },
    in(col: string, valArr: any[]) { q.conditions.push({ type: 'in', col, valArr }); return chain; },
    order(col: string, opts?: any) { q.orders.push({ col, opts: opts || {} }); return chain; },
    limit(val: number) { q.limitVal = val; return chain; },
    single() { q.limitVal = 1; q.isSingle = true; return chain; },
    insert(data: any) { q.action = 'insert'; q.data = data; return chain; },
    update(data: any) { q.action = 'update'; q.data = data; return chain; },
    delete() { q.action = 'delete'; return chain; },
    upsert(data: any) { q.action = 'upsert'; q.data = data; return chain; },

    then(resolve: (value: QueryResult) => any, reject?: (reason: any) => void) {
      // Permission check for write operations
      if (['insert', 'update', 'delete', 'upsert'].includes(q.action) && q.table !== 'bitacora') {
        const cu = (window as any).currentUser;
        if (cu && cu.perfil === 'LECTURA') {
          if (window.showToast) {
            window.showToast(
              'Acción denegada: Su perfil es de SOLO LECTURA.',
              'error'
            );
          }
          resolve({
            data: null,
            error:
              'Su perfil es de SOLO LECTURA. No tiene permisos para modificar datos.',
          });
          return;
        }
      }

      return proxyRequest(q).then((result) => {
        let resData = result.data;
        if (q.isSingle && Array.isArray(resData)) {
          resData = resData.length > 0 ? resData[0] : null;
        }
        resolve({ data: resData, error: result.error || null });
      }, reject);
    },
  };

  return chain;
}

export const _sb = {
  from(table: string): QueryChain {
    return createChain(table);
  },
};

// Non-chain helpers
export async function rawSelect(table: string, conditions?: any[], orders?: any[], limitVal?: number): Promise<QueryResult> {
  return proxyRequest({ table, action: 'select', conditions: conditions || [], orders: orders || [], limitVal: limitVal || null });
}

export async function rawInsert(table: string, data: any): Promise<QueryResult> {
  return proxyRequest({ table, action: 'insert', data });
}

export async function rawUpdate(table: string, data: any, conditions?: any[]): Promise<QueryResult> {
  return proxyRequest({ table, action: 'update', data, conditions: conditions || [] });
}

export async function rawDelete(table: string, conditions?: any[]): Promise<QueryResult> {
  return proxyRequest({ table, action: 'delete', conditions: conditions || [] });
}

export async function rawUpsert(table: string, data: any): Promise<QueryResult> {
  return proxyRequest({ table, action: 'upsert', data });
}
