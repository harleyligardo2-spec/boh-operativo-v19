import type { Request } from 'express';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { getDB } from '../config/database.js';

export interface SessionUser {
  id_usuario: number;
  nombre_completo: string;
  usuario_login: string;
  rol: string;
  perfil: string;
  area: string | null;
  turno_cocinero: string | null;
}

export function extractToken(req: Request): string | null {
  const auth = req.headers['authorization'];
  if (!auth) return null;
  const authStr = Array.isArray(auth) ? auth[0] : auth;
  return authStr.startsWith('Bearer ') ? authStr.substring(7) : authStr;
}

export function validateSession(token: string): SessionUser | null {
  if (!token) return null;
  const db = getDB();
  try {
    const session = db.prepare(
      `SELECT s.expires_at, u.*
       FROM sessions s
       JOIN usuarios u ON s.user_id = u.id_usuario
       WHERE s.token = ?
       LIMIT 1`
    ).get(token) as any;

    if (!session) return null;

    const expiry = new Date(session.expires_at.replace(' ', 'T'));
    if (expiry <= new Date()) {
      db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
      return null;
    }

    const nextExpiry = new Date(Date.now() + 24 * 60 * 60 * 1000)
      .toISOString()
      .replace('T', ' ')
      .substring(0, 19);
    db.prepare('UPDATE sessions SET expires_at = ? WHERE token = ?').run(nextExpiry, token);

    delete session.pass;
    delete session.pwd;
    delete session.expires_at;
    return session;
  } catch (err: any) {
    console.error('Token validation error:', err.message);
    return null;
  }
}

export function createSession(userId: number): { token: string; expires: string } {
  const db = getDB();
  const token = crypto.randomBytes(32).toString('hex');
  const expires = new Date(Date.now() + 24 * 60 * 60 * 1000)
    .toISOString()
    .replace('T', ' ')
    .substring(0, 19);
  db.prepare('INSERT INTO sessions (user_id, token, expires_at) VALUES (?, ?, ?)').run(
    userId,
    token,
    expires
  );
  return { token, expires };
}

export function destroySession(token: string): void {
  const db = getDB();
  try {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
  } catch {}
}

export function authenticateUser(
  login: string,
  password: string
): { user: SessionUser; token: string } | null {
  const db = getDB();
  try {
    const user = db
      .prepare('SELECT * FROM usuarios WHERE usuario_login = ? LIMIT 1')
      .get(login) as any;

    if (!user || user.activo !== 1) return null;

    const storedHash = user.pass || '';
    let isValid = false;

    if (storedHash.startsWith('$2')) {
      isValid = bcrypt.compareSync(password, storedHash);
    } else {
      isValid = storedHash === password || (user.pwd || '') === password;
      if (isValid) {
        const hash = bcrypt.hashSync(password, 10);
        db.prepare('UPDATE usuarios SET pass = ?, pwd = ? WHERE id_usuario = ?').run(
          hash,
          hash,
          user.id_usuario
        );
      }
    }

    if (!isValid) return null;

    const { token } = createSession(user.id_usuario);
    delete user.pass;
    delete user.pwd;

    return { user, token };
  } catch (err: any) {
    console.error('Authentication error:', err.message);
    return null;
  }
}
