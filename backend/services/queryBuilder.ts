import { getDB } from '../config/database.js';
import bcrypt from 'bcryptjs';

const PK_MAP: Record<string, string> = {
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

function sanitizeCol(col: string): string {
  return col.replace(/[^a-zA-Z0-9_.]/g, '');
}

export function querySelect(
  table: string,
  conditions: any[],
  orders: any[],
  limit: number | null
): any[] {
  const db = getDB();
  let sql = `SELECT ${table}.* FROM ${table}`;

  if (table === 'detalle_solicitud') {
    const hasSolicitudes =
      conditions?.some((c: any) => c.col?.startsWith('solicitudes.')) ||
      orders?.some((o: any) => o.col?.startsWith('solicitudes.'));
    const hasInsumos =
      conditions?.some((c: any) => c.col?.startsWith('insumos.')) ||
      orders?.some((o: any) => o.col?.startsWith('insumos.'));
    if (hasSolicitudes) sql += ' JOIN solicitudes ON detalle_solicitud.id_solicitud = solicitudes.id_solicitud';
    if (hasInsumos) sql += ' JOIN insumos ON detalle_solicitud.id_insumo = insumos.id_insumo';
  }

  const params: any[] = [];

  if (conditions?.length > 0) {
    const clauses: string[] = [];
    for (const cond of conditions) {
      const col = sanitizeCol(cond.col);
      switch (cond.type) {
        case 'eq':
          clauses.push(`${col} = ?`);
          params.push(cond.val);
          break;
        case 'neq':
          clauses.push(`${col} != ?`);
          params.push(cond.val);
          break;
        case 'gte':
          clauses.push(`${col} >= ?`);
          params.push(cond.val);
          break;
        case 'lte':
          clauses.push(`${col} <= ?`);
          params.push(cond.val);
          break;
        case 'in':
          if (Array.isArray(cond.valArr) && cond.valArr.length > 0) {
            const ph = cond.valArr.map(() => '?').join(',');
            clauses.push(`${col} IN (${ph})`);
            params.push(...cond.valArr);
          } else {
            clauses.push('1 = 0');
          }
          break;
      }
    }
    if (clauses.length > 0) sql += ' WHERE ' + clauses.join(' AND ');
  }

  if (orders?.length > 0) {
    const orderClauses = orders.map((o: any) => {
      const parts = o.col.split('.').map((p: string) => sanitizeCol(p)).filter(Boolean);
      const dir = o.opts?.ascending === false ? 'DESC' : 'ASC';
      return `${parts.join('.')} ${dir}`;
    });
    sql += ' ORDER BY ' + orderClauses.join(', ');
  }

  if (limit) sql += ` LIMIT ${parseInt(limit.toString())}`;

  const stmt = db.prepare(sql);
  return stmt.all(...params);
}

export function queryInsert(table: string, payload: any): any[] {
  const db = getDB();
  const items = Array.isArray(payload) ? payload : [payload];
  const insertedRows: any[] = [];
  const pk = PK_MAP[table] || `id_${table.replace(/s$/, '')}`;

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
    const safeCols = cols.map((c) => sanitizeCol(c));
    const placeholders = cols.map(() => '?').join(', ');
    const sql = `INSERT INTO ${table} (${safeCols.join(', ')}) VALUES (${placeholders})`;
    const stmt = db.prepare(sql);
    const vals = cols.map((c) => {
      if (typeof copy[c] === 'object' && copy[c] !== null) return JSON.stringify(copy[c]);
      return copy[c];
    });
    stmt.run(...vals);

    const lastIdRow = db.prepare('SELECT last_insert_rowid() as id').get() as any;
    const lastId = lastIdRow?.id ?? null;

    if (lastId) {
      try {
        const r = db.prepare(`SELECT * FROM ${table} WHERE ${pk} = ?`).get(lastId);
        insertedRows.push(r ?? { [pk]: lastId, ...copy });
      } catch {
        insertedRows.push({ [pk]: lastId, ...copy });
      }
    } else {
      insertedRows.push(copy);
    }
  }

  return insertedRows;
}

export function queryUpdate(table: string, payload: any, conditions: any[]): void {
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
  const safeCols = cols.map((c) => sanitizeCol(c));
  const setClauses = safeCols.map((c) => `${c} = ?`);
  const params: any[] = cols.map((c) => {
    if (typeof copy[c] === 'object' && copy[c] !== null) return JSON.stringify(copy[c]);
    return copy[c];
  });

  let sql = `UPDATE ${table} SET ${setClauses.join(', ')}`;

  if (conditions?.length > 0) {
    const clauses: string[] = [];
    for (const cond of conditions) {
      const col = sanitizeCol(cond.col);
      if (cond.type === 'eq') {
        clauses.push(`${col} = ?`);
        params.push(cond.val);
      }
    }
    if (clauses.length > 0) sql += ' WHERE ' + clauses.join(' AND ');
  }

  const stmt = db.prepare(sql);
  stmt.run(...params);
}

export function queryDelete(table: string, conditions: any[]): void {
  const db = getDB();
  let sql = `DELETE FROM ${table}`;
  const params: any[] = [];

  if (conditions?.length > 0) {
    const clauses: string[] = [];
    for (const cond of conditions) {
      const col = sanitizeCol(cond.col);
      if (cond.type === 'eq') {
        clauses.push(`${col} = ?`);
        params.push(cond.val);
      }
    }
    if (clauses.length > 0) sql += ' WHERE ' + clauses.join(' AND ');
  }

  const stmt = db.prepare(sql);
  stmt.run(...params);
}

export function getRelatedRecord(
  table: string,
  idColumn: string,
  id: number | null
): any | null {
  if (!id) return null;
  const db = getDB();
  try {
    return db.prepare(`SELECT * FROM ${table} WHERE ${idColumn} = ?`).get(id);
  } catch {
    return null;
  }
}

export function getRelatedName(
  table: string,
  idColumn: string,
  nameColumn: string,
  id: number | null
): string | null {
  if (!id) return null;
  const db = getDB();
  try {
    const row = db.prepare(`SELECT ${nameColumn} FROM ${table} WHERE ${idColumn} = ?`).get(id) as any;
    return row?.[nameColumn] ?? null;
  } catch {
    return null;
  }
}
