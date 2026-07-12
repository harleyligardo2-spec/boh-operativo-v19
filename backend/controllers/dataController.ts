import type { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { getDB } from '../config/database.js';
import { authenticateUser } from '../services/authService.js';
import { extractToken, validateSession } from '../services/authService.js';
import {
  querySelect,
  queryInsert,
  queryUpdate,
  queryDelete,
  getRelatedRecord,
} from '../services/queryBuilder.js';

function expandRelations(table: string, results: any[], select: string): void {
  const db = getDB();

  if (table === 'detalle_solicitud' && (select.includes('solicitudes!') || select.includes('insumos('))) {
    for (const row of results) {
      if (select.includes('insumos(') || select.includes('insumos')) {
        row.insumos = getRelatedRecord('insumos', 'id_insumo', row.id_insumo);
      }
      if (select.includes('solicitudes!')) {
        row.solicitudes = getRelatedRecord('solicitudes', 'id_solicitud', row.id_solicitud);
      }
    }
    return;
  }

  if (table === 'solicitudes' && select.includes('usuarios!')) {
    for (const row of results) {
      const cook = db
        .prepare('SELECT nombre_completo FROM usuarios WHERE id_usuario = ?')
        .get(row.id_cocinero) as any;
      row.solicitante = cook ?? null;
      row.usuarios = cook ?? null;

      if (row.id_ctrl_cocina) {
        const author = db
          .prepare('SELECT nombre_completo FROM usuarios WHERE id_usuario = ?')
          .get(row.id_ctrl_cocina) as any;
        row.autorizador = author ?? null;
      } else {
        row.autorizador = null;
      }

      if (select.includes('detalle_solicitud')) {
        const details = db
          .prepare(
            'SELECT d.*, i.nombre, i.unidad_medida FROM detalle_solicitud d LEFT JOIN insumos i ON d.id_insumo = i.id_insumo WHERE d.id_solicitud = ?'
          )
          .all(row.id_solicitud) as any[];
        for (const det of details) {
          det.insumos = { nombre: det.nombre, unidad_medida: det.unidad_medida };
        }
        row.detalle_solicitud = details;
      }
    }
    return;
  }

  if (table === 'solicitudes_compras' && select.includes('usuarios')) {
    for (const row of results) {
      const requester = db
        .prepare('SELECT nombre_completo FROM usuarios WHERE id_usuario = ?')
        .get(row.id_usuario) as any;
      row.solicitante = requester ?? null;
      row.usuarios = requester ?? null;

      if (select.includes('detalle_solicitud_compra')) {
        const details = db
          .prepare(
            'SELECT d.*, i.nombre, i.unidad_medida FROM detalle_solicitud_compra d LEFT JOIN insumos i ON d.id_insumo = i.id_insumo WHERE d.id_solicitud_compra = ?'
          )
          .all(row.id_solicitud_compra) as any[];
        for (const det of details) {
          det.insumos = { nombre: det.nombre, unidad_medida: det.unidad_medida };
        }
        row.detalle_solicitud_compra = details;
      }
    }
    return;
  }

  if (table === 'formularios_historial' && select.includes('usuarios(')) {
    for (const row of results) {
      row.usuarios = getRelatedRecord('usuarios', 'id_usuario', row.id_usuario);
    }
    return;
  }

  if (table === 'detalle_formularios' && select.includes('insumos(')) {
    for (const row of results) {
      row.insumos = getRelatedRecord('insumos', 'id_insumo', row.id_insumo);
    }
  }
}

function handleUpsert(req: Request, res: Response): void {
  const db = getDB();
  const data = req.body;
  const table = data.table;
  const payload = data.data;

  if (table === 'configuraciones') {
    const items = Array.isArray(payload) ? payload : [payload];
    for (const item of items) {
      db.prepare('INSERT OR REPLACE INTO configuraciones (clave, valor) VALUES (?, ?)').run(
        item.clave,
        item.valor
      );
    }
    res.json({ data: null, error: null });
    return;
  }

  if (table === 'usuarios') {
    const items = Array.isArray(payload) ? payload : [payload];
    for (const item of items) {
      const pass = item.pass || item.pwd || '';
      const hash = pass ? bcrypt.hashSync(pass, 10) : '';

      if (item.id_usuario) {
        if (hash) {
          db.prepare(
            'UPDATE usuarios SET nombre_completo=?, usuario_login=?, rol=?, area=?, turno_cocinero=?, pass=?, pwd=?, perfil=? WHERE id_usuario=?'
          ).run(
            item.nombre_completo,
            item.usuario_login,
            item.rol,
            item.area ?? null,
            item.turno_cocinero ?? item.turno ?? null,
            hash,
            hash,
            item.perfil || 'ESCRITURA',
            item.id_usuario
          );
        } else {
          db.prepare(
            'UPDATE usuarios SET nombre_completo=?, usuario_login=?, rol=?, area=?, turno_cocinero=?, perfil=? WHERE id_usuario=?'
          ).run(
            item.nombre_completo,
            item.usuario_login,
            item.rol,
            item.area ?? null,
            item.turno_cocinero ?? item.turno ?? null,
            item.perfil || 'ESCRITURA',
            item.id_usuario
          );
        }
      } else {
        db.prepare(
          'INSERT INTO usuarios (nombre_completo, usuario_login, pass, pwd, rol, area, turno_cocinero, activo, perfil) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
        ).run(
          item.nombre_completo,
          item.usuario_login,
          hash,
          hash,
          item.rol,
          item.area ?? null,
          item.turno_cocinero ?? item.turno ?? null,
          item.activo !== undefined ? item.activo : 1,
          item.perfil || 'ESCRITURA'
        );
      }
    }
    res.json({ data: null, error: null });
    return;
  }

  res.json({ data: null, error: null });
}

export function proxyHandler(req: Request, res: Response): void {
  const data = req.body;
  if (!data) {
    res.json({ data: null, error: 'Invalid query' });
    return;
  }

  const db = getDB();

  if (!data.table && data.action === 'login') {
    const result = authenticateUser(data.username || '', data.password || '');
    if (result) {
      res.json({ data: result.user, token: result.token, error: null });
    } else {
      res.status(401).json({ data: null, error: 'Credenciales incorrectas' });
    }
    return;
  }

  const token = extractToken(req);
  const currentUser = token ? validateSession(token) : null;

  const table = data.table;
  const action = data.action;
  const conditions = data.conditions || [];
  const orders = data.orders || [];
  const limit = data.limitVal || null;
  const payload = data.data || null;
  const select = data.select || '*';

  if (['insert', 'update', 'delete', 'upsert'].includes(action)) {
    if (!currentUser) {
      res.status(401).json({ data: null, error: 'No autorizado' });
      return;
    }
    if (currentUser.perfil === 'LECTURA') {
      res.json({
        data: null,
        error: 'Su perfil es de SOLO LECTURA. No tiene permisos para modificar datos.',
      });
      return;
    }
  }

  try {
    switch (action) {
      case 'select': {
        const results = querySelect(table, conditions, orders, limit);
        if (table === 'usuarios') {
          for (const row of results) {
            delete row.pass;
            delete row.pwd;
          }
        }
        expandRelations(table, results, select);
        res.json({ data: results, error: null });
        break;
      }
      case 'insert': {
        const results = queryInsert(table, payload);
        res.json({ data: results, error: null });
        break;
      }
      case 'update':
        queryUpdate(table, payload, conditions);
        res.json({ data: null, error: null });
        break;
      case 'delete':
        queryDelete(table, conditions);
        res.json({ data: null, error: null });
        break;
      case 'upsert':
        handleUpsert(req, res);
        break;
      default:
        res.json({ data: null, error: 'Action not supported' });
    }
  } catch (err: any) {
    console.error(`Error on proxy ${table}/${action}:`, err.message);
    res.json({ data: null, error: err.message });
  }
}
