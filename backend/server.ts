import express from 'express';
import path from 'path';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { createServer as createViteServer } from 'vite';
import { getDB } from './config/database.js';

// Query builders
function querySelect(table: string, conditions: any[], orders: any[], limit: number | null): any[] {
  const db = getDB();
  let sql = `SELECT ${table}.* FROM ${table}`;
  
  if (table === 'detalle_solicitud') {
    const hasSolicitudes = conditions?.some(c => c.col && c.col.startsWith('solicitudes.')) || orders?.some(o => o.col && o.col.startsWith('solicitudes.'));
    const hasInsumos = conditions?.some(c => c.col && c.col.startsWith('insumos.')) || orders?.some(o => o.col && o.col.startsWith('insumos.'));
    if (hasSolicitudes) {
      sql += ` JOIN solicitudes ON detalle_solicitud.id_solicitud = solicitudes.id_solicitud`;
    }
    if (hasInsumos) {
      sql += ` JOIN insumos ON detalle_solicitud.id_insumo = insumos.id_insumo`;
    }
  }

  const params: any[] = [];

  if (conditions && conditions.length > 0) {
    const whereClauses: string[] = [];
    for (const cond of conditions) {
      const col = cond.col.replace(/[^a-zA-Z0-9_.]/g, '');
      if (cond.type === 'eq') {
        whereClauses.push(`${col} = ?`);
        params.push(cond.val);
      } else if (cond.type === 'neq') {
        whereClauses.push(`${col} != ?`);
        params.push(cond.val);
      } else if (cond.type === 'gte') {
        whereClauses.push(`${col} >= ?`);
        params.push(cond.val);
      } else if (cond.type === 'lte') {
        whereClauses.push(`${col} <= ?`);
        params.push(cond.val);
      } else if (cond.type === 'in' && Array.isArray(cond.valArr)) {
        if (cond.valArr.length > 0) {
          const placeholders = cond.valArr.map(() => '?').join(',');
          whereClauses.push(`${col} IN (${placeholders})`);
          params.push(...cond.valArr);
        } else {
          whereClauses.push(`1 = 0`);
        }
      }
    }
    if (whereClauses.length > 0) {
      sql += ' WHERE ' + whereClauses.join(' AND ');
    }
  }

  if (orders && orders.length > 0) {
    const orderClauses = orders.map((o: any) => {
      const parts = o.col.split('.').map((p: string) => p.replace(/[^a-zA-Z0-9_]/g, '')).filter(Boolean);
      const col = parts.join('.');
      const dir = o.opts && o.opts.ascending === false ? 'DESC' : 'ASC';
      return `${col} ${dir}`;
    });
    sql += ' ORDER BY ' + orderClauses.join(', ');
  }

  if (limit) {
    sql += ` LIMIT ${parseInt(limit.toString())}`;
  }

  const stmt = db.prepare(sql);
  return stmt.all(...params);
}

function queryInsert(table: string, payload: any): any[] {
  const db = getDB();
  const items = Array.isArray(payload) ? payload : [payload];
  const insertedRows: any[] = [];

  const pkMap: Record<string, string> = {
    usuarios: 'id_usuario',
    insumos: 'id_insumo',
    recetas: 'id_receta',
    solicitudes: 'id_solicitud',
    detalle_solicitud: 'id_detalle',
    menu_programado: 'id_menu',
    menu_plantilla: 'id_plantilla',
    formularios_historial: 'id_form',
    detalle_formularios: 'id_det',
    bitacora: 'id_novedad',
    proveedores: 'id_proveedor',
    compras_ordenes: 'id_orden',
    compras_detalle: 'id_detalle',
    compras_entradas: 'id_entrada',
    caja_menor_movimientos: 'id_movimiento',
    ventas_cotizaciones: 'id_cotizacion',
    ventas_detalle: 'id_detalle',
    ventas_perdidas: 'id_perdida',
    kardex_movimientos: 'id_kardex',
    cierres_mensuales: 'id_cierre',
    fayb06_recibidos: 'id_recibido',
    solicitudes_compras: 'id_solicitud_compra',
    detalle_solicitud_compra: 'id_detalle_compra',
    activos_fb: 'id_activo',
    activos_intervenciones: 'id_intervencion'
  };

  const pk = pkMap[table] || `id_${table.replace(/s$/, '')}`;

  for (const item of items) {
    const copy = { ...item };
    if (table === 'usuarios') {
      const pwd = copy.pass || copy.pwd;
      if (pwd) {
        const hash = bcrypt.hashSync(pwd, 10);
        copy.pass = hash;
        copy.pwd = hash;
      }
    }

    const cols = Object.keys(copy);
    const safeCols = cols.map(c => c.replace(/[^a-zA-Z0-9_]/g, ''));
    const placeholders = cols.map(() => '?').join(', ');

    const sql = `INSERT INTO ${table} (${safeCols.join(', ')}) VALUES (${placeholders})`;
    const stmt = db.prepare(sql);

    const vals = cols.map(c => {
      if (typeof copy[c] === 'object' && copy[c] !== null) {
        return JSON.stringify(copy[c]);
      }
      return copy[c];
    });
    stmt.run(...vals);

    const lastIdRow = db.prepare(`SELECT last_insert_rowid() as id`).get() as any;
    const lastId = lastIdRow ? lastIdRow.id : null;

    if (lastId) {
      try {
        const r = db.prepare(`SELECT * FROM ${table} WHERE ${pk} = ?`).get(lastId);
        if (r) {
          insertedRows.push(r);
        } else {
          insertedRows.push({ [pk]: lastId, ...copy });
        }
      } catch {
        insertedRows.push({ [pk]: lastId, ...copy });
      }
    } else {
      insertedRows.push(copy);
    }
  }
  return insertedRows;
}

function queryUpdate(table: string, payload: any, conditions: any[]): void {
  const db = getDB();
  const copy = { ...payload };

  if (table === 'usuarios') {
    const pwd = copy.pass || copy.pwd;
    if (pwd) {
      const hash = bcrypt.hashSync(pwd, 10);
      copy.pass = hash;
      copy.pwd = hash;
    }
  }

  const cols = Object.keys(copy);
  const safeCols = cols.map(c => c.replace(/[^a-zA-Z0-9_]/g, ''));
  const setClauses = safeCols.map(c => `${c} = ?`);
  const params: any[] = cols.map(c => {
    if (typeof copy[c] === 'object' && copy[c] !== null) {
      return JSON.stringify(copy[c]);
    }
    return copy[c];
  });

  let sql = `UPDATE ${table} SET ${setClauses.join(', ')}`;

  if (conditions && conditions.length > 0) {
    const whereClauses: string[] = [];
    for (const cond of conditions) {
      const col = cond.col.replace(/[^a-zA-Z0-9_.]/g, '');
      if (cond.type === 'eq') {
        whereClauses.push(`${col} = ?`);
        params.push(cond.val);
      }
    }
    if (whereClauses.length > 0) {
      sql += ' WHERE ' + whereClauses.join(' AND ');
    }
  }

  const stmt = db.prepare(sql);
  stmt.run(...params);
}

function queryDelete(table: string, conditions: any[]): void {
  const db = getDB();
  let sql = `DELETE FROM ${table}`;
  const params: any[] = [];

  if (conditions && conditions.length > 0) {
    const whereClauses: string[] = [];
    for (const cond of conditions) {
      const col = cond.col.replace(/[^a-zA-Z0-9_.]/g, '');
      if (cond.type === 'eq') {
        whereClauses.push(`${col} = ?`);
        params.push(cond.val);
      }
    }
    if (whereClauses.length > 0) {
      sql += ' WHERE ' + whereClauses.join(' AND ');
    }
  }

  const stmt = db.prepare(sql);
  stmt.run(...params);
}

// Token and Session Managers
function extractToken(req: express.Request): string | null {
  const auth = req.headers['authorization'];
  if (!auth) return null;
  const authStr = Array.isArray(auth) ? auth[0] : auth;
  if (authStr.startsWith('Bearer ')) {
    return authStr.substring(7);
  }
  return authStr;
}

function validateSession(token: string): any | null {
  if (!token) return null;
  const db = getDB();
  try {
    const session = db.prepare(`
      SELECT s.expires_at, u.* 
      FROM sessions s
      JOIN usuarios u ON s.user_id = u.id_usuario
      WHERE s.token = ?
      LIMIT 1
    `).get(token) as any;

    if (session) {
      const expiry = new Date(session.expires_at.replace(' ', 'T'));
      if (expiry > new Date()) {
        const nextExpiry = new Date(Date.now() + 24 * 60 * 60 * 1000)
          .toISOString()
          .replace('T', ' ')
          .substring(0, 19);
        db.prepare('UPDATE sessions SET expires_at = ? WHERE token = ?').run(nextExpiry, token);

        delete session.pass;
        delete session.pwd;
        delete session.expires_at;
        return session;
      } else {
        db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
      }
    }
  } catch (err: any) {
    console.error("Token validation error:", err.message);
  }
  return null;
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  // Initialize DB immediately
  getDB();

  // JSON Body Parser with limit for large payloads/images
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));

  // CORS Headers
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    const allowedOrigins = ['http://localhost:3000', 'http://127.0.0.1:3000', 'http://localhost:5173'];
    if (origin && allowedOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
    } else {
      res.setHeader('Access-Control-Allow-Origin', 'http://localhost:3000');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS, PUT, DELETE');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
    if (req.method === 'OPTIONS') {
      return res.sendStatus(200);
    }
    next();
  });

  // Endpoints corresponding to standard PHP scripts
  app.post('/api/login.php', (req, res) => {
    const login = req.body.usuario_login;
    const pwd = req.body.pwd || req.body.pass;

    if (!login || !pwd) {
      return res.status(400).json({ status: 'error', message: 'Datos incompletos.' });
    }

    const db = getDB();
    try {
      const user = db.prepare('SELECT * FROM usuarios WHERE usuario_login = ? LIMIT 1').get(login) as any;
      if (user && user.activo === 1) {
        const storedHash = user.pass || '';
        let isValid = false;

        if (storedHash.startsWith('$2')) {
          isValid = bcrypt.compareSync(pwd, storedHash);
        } else {
          const fallback = user.pwd || '';
          isValid = (storedHash === pwd || fallback === pwd);
          if (isValid) {
            const hash = bcrypt.hashSync(pwd, 10);
            db.prepare('UPDATE usuarios SET pass = ?, pwd = ? WHERE id_usuario = ?').run(hash, hash, user.id_usuario);
          }
        }

        if (isValid) {
          const token = crypto.randomBytes(32).toString('hex');
          const expires = new Date(Date.now() + 24 * 60 * 60 * 1000)
            .toISOString()
            .replace('T', ' ')
            .substring(0, 19);

          db.prepare('INSERT INTO sessions (user_id, token, expires_at) VALUES (?, ?, ?)').run(user.id_usuario, token, expires);

          delete user.pass;
          delete user.pwd;

          return res.json({
            status: 'success',
            data: user,
            token: token
          });
        }
      }
      return res.status(401).json({ status: 'error', message: 'Credenciales incorrectas o usuario inactivo.' });
    } catch (err: any) {
      return res.status(500).json({ status: 'error', message: err.message });
    }
  });

  app.post('/api/logout.php', (req, res) => {
    const token = extractToken(req);
    if (token) {
      const db = getDB();
      try {
        db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
      } catch {}
    }
    return res.json({ status: 'success', message: 'Sesion cerrada.' });
  });

  app.all('/api/session.php', (req, res) => {
    const token = extractToken(req);
    if (!token) {
      return res.status(401).json({ status: 'error', message: 'No autorizado' });
    }

    const user = validateSession(token);
    if (user) {
      return res.json({ status: 'success', data: user });
    } else {
      return res.status(401).json({ status: 'error', message: 'No autorizado' });
    }
  });

  app.post('/api/proxy.php', (req, res) => {
    const data = req.body;
    if (!data) {
      return res.json({ data: null, error: 'Invalid query' });
    }

    const db = getDB();

    // Internal proxy login logic
    if (!data.table && data.action === 'login') {
      const username = data.username || '';
      const password = data.password || '';
      try {
        const user = db.prepare('SELECT * FROM usuarios WHERE usuario_login = ? LIMIT 1').get(username) as any;
        if (user && user.activo === 1) {
          const storedHash = user.pass || '';
          let isValid = false;
          if (storedHash.startsWith('$2')) {
            isValid = bcrypt.compareSync(password, storedHash);
          } else {
            isValid = (storedHash === password || (user.pwd || '') === password);
          }

          if (isValid) {
            const token = crypto.randomBytes(32).toString('hex');
            const expires = new Date(Date.now() + 24 * 60 * 60 * 1000)
              .toISOString()
              .replace('T', ' ')
              .substring(0, 19);
            db.prepare('INSERT INTO sessions (user_id, token, expires_at) VALUES (?, ?, ?)').run(user.id_usuario, token, expires);

            delete user.pass;
            delete user.pwd;
            return res.json({ data: user, token: token, error: null });
          }
        }
        return res.status(401).json({ data: null, error: 'Credenciales incorrectas' });
      } catch (err: any) {
        return res.json({ data: null, error: err.message });
      }
    }

    // Verify token for general proxy requests
    const token = extractToken(req);
    const currentUser = token ? validateSession(token) : null;

    const table = data.table;
    const action = data.action;
    const conditions = data.conditions || [];
    const orders = data.orders || [];
    const limit = data.limitVal || null;
    const payload = data.data || null;
    const select = data.select || '*';

    // Permission check: LECTURA users cannot write
    if (['insert', 'update', 'delete', 'upsert'].includes(action)) {
      if (!currentUser) {
        return res.status(401).json({ data: null, error: 'No autorizado' });
      }
      if (currentUser.perfil === 'LECTURA') {
        return res.json({ data: null, error: 'Su perfil es de SOLO LECTURA. No tiene permisos para modificar datos.' });
      }
    }

    try {
      if (action === 'select') {
        const results = querySelect(table, conditions, orders, limit);

        if (table === 'usuarios') {
          for (const row of results) {
            delete row.pass;
            delete row.pwd;
          }
        }

        // Special relational expansions
        if (table === 'detalle_solicitud' && (select.includes('solicitudes!') || select.includes('insumos('))) {
          for (const row of results) {
            if (select.includes('insumos(') || select.includes('insumos')) {
              row.insumos = db.prepare('SELECT * FROM insumos WHERE id_insumo = ?').get(row.id_insumo) as any;
            }
            if (select.includes('solicitudes!')) {
              row.solicitudes = db.prepare('SELECT * FROM solicitudes WHERE id_solicitud = ?').get(row.id_solicitud) as any;
            }
          }
        } else if (table === 'solicitudes' && select.includes('usuarios!')) {
          for (const row of results) {
            const cook = db.prepare('SELECT nombre_completo FROM usuarios WHERE id_usuario = ?').get(row.id_cocinero) as any;
            row.solicitante = cook || null;
            row.usuarios = cook || null;

            if (row.id_ctrl_cocina) {
              const author = db.prepare('SELECT nombre_completo FROM usuarios WHERE id_usuario = ?').get(row.id_ctrl_cocina) as any;
              row.autorizador = author || null;
            } else {
              row.autorizador = null;
            }

            if (select.includes('detalle_solicitud')) {
              const details = db.prepare('SELECT d.*, i.nombre, i.unidad_medida FROM detalle_solicitud d LEFT JOIN insumos i ON d.id_insumo = i.id_insumo WHERE d.id_solicitud = ?').all(row.id_solicitud) as any[];
              for (const det of details) {
                det.insumos = { nombre: det.nombre, unidad_medida: det.unidad_medida };
              }
              row.detalle_solicitud = details;
            }
          }
        } else if (table === 'solicitudes_compras' && select.includes('usuarios')) {
          for (const row of results) {
            const requester = db.prepare('SELECT nombre_completo FROM usuarios WHERE id_usuario = ?').get(row.id_usuario) as any;
            row.solicitante = requester || null;
            row.usuarios = requester || null;

            if (select.includes('detalle_solicitud_compra')) {
              const details = db.prepare('SELECT d.*, i.nombre, i.unidad_medida FROM detalle_solicitud_compra d LEFT JOIN insumos i ON d.id_insumo = i.id_insumo WHERE d.id_solicitud_compra = ?').all(row.id_solicitud_compra) as any[];
              for (const det of details) {
                det.insumos = { nombre: det.nombre, unidad_medida: det.unidad_medida };
              }
              row.detalle_solicitud_compra = details;
            }
          }
        } else if (table === 'formularios_historial' && select.includes('usuarios(')) {
          for (const row of results) {
            const creator = db.prepare('SELECT nombre_completo FROM usuarios WHERE id_usuario = ?').get(row.id_usuario) as any;
            row.usuarios = creator || null;
          }
        } else if (table === 'detalle_formularios' && select.includes('insumos(')) {
          for (const row of results) {
            row.insumos = db.prepare('SELECT * FROM insumos WHERE id_insumo = ?').get(row.id_insumo) as any;
          }
        }

        return res.json({ data: results, error: null });
      }

      else if (action === 'insert') {
        const results = queryInsert(table, payload);
        return res.json({ data: results, error: null });
      }

      else if (action === 'update') {
        queryUpdate(table, payload, conditions);
        return res.json({ data: null, error: null });
      }

      else if (action === 'delete') {
        queryDelete(table, conditions);
        return res.json({ data: null, error: null });
      }

      else if (action === 'upsert') {
        if (table === 'configuraciones') {
          const items = Array.isArray(payload) ? payload : [payload];
          for (const item of items) {
            db.prepare('INSERT OR REPLACE INTO configuraciones (clave, valor) VALUES (?, ?)')
              .run(item.clave, item.valor);
          }
        } else if (table === 'usuarios') {
          const items = Array.isArray(payload) ? payload : [payload];
          for (const item of items) {
            const pass = item.pass || item.pwd || '';
            const hash = pass ? bcrypt.hashSync(pass, 10) : '';

            if (item.id_usuario) {
              if (hash) {
                db.prepare('UPDATE usuarios SET nombre_completo=?, usuario_login=?, rol=?, area=?, turno_cocinero=?, pass=?, pwd=?, perfil=? WHERE id_usuario=?')
                  .run(item.nombre_completo, item.usuario_login, item.rol, item.area || null, item.turno_cocinero || item.turno || null, hash, hash, item.perfil || 'ESCRITURA', item.id_usuario);
              } else {
                db.prepare('UPDATE usuarios SET nombre_completo=?, usuario_login=?, rol=?, area=?, turno_cocinero=?, perfil=? WHERE id_usuario=?')
                  .run(item.nombre_completo, item.usuario_login, item.rol, item.area || null, item.turno_cocinero || item.turno || null, item.perfil || 'ESCRITURA', item.id_usuario);
              }
            } else {
              db.prepare('INSERT INTO usuarios (nombre_completo, usuario_login, pass, pwd, rol, area, turno_cocinero, activo, perfil) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
                .run(item.nombre_completo, item.usuario_login, hash, hash, item.rol, item.area || null, item.turno_cocinero || item.turno || null, item.activo !== undefined ? item.activo : 1, item.perfil || 'ESCRITURA');
            }
          }
        }
        return res.json({ data: null, error: null });
      }

      return res.json({ data: null, error: 'Action not supported' });
    } catch (err: any) {
      console.error(`Error on proxy ${table}/${action}:`, err.message);
      return res.json({ data: null, error: err.message });
    }
  });

  // Vite development middleware vs Static Production bundle
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      root: path.join(process.cwd(), 'frontend'),
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running at http://0.0.0.0:${PORT}`);
  });
}

startServer();
