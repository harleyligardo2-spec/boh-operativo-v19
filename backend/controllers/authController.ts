import type { Request, Response } from 'express';
import { extractToken, validateSession, destroySession, authenticateUser } from '../services/authService.js';

export function login(req: Request, res: Response): void {
  const usuario_login = req.body.usuario_login;
  const pwd = req.body.pwd || req.body.pass;

  if (!usuario_login || !pwd) {
    res.status(400).json({ status: 'error', message: 'Datos incompletos.' });
    return;
  }

  try {
    const result = authenticateUser(usuario_login, pwd);
    if (result) {
      res.json({
        status: 'success',
        data: result.user,
        token: result.token,
      });
    } else {
      res.status(401).json({
        status: 'error',
        message: 'Credenciales incorrectas o usuario inactivo.',
      });
    }
  } catch (err: any) {
    res.status(500).json({ status: 'error', message: err.message });
  }
}

export function logout(req: Request, res: Response): void {
  const token = extractToken(req);
  if (token) destroySession(token);
  res.json({ status: 'success', message: 'Sesión cerrada.' });
}

export function session(req: Request, res: Response): void {
  const token = extractToken(req);
  if (!token) {
    res.status(401).json({ status: 'error', message: 'No autorizado' });
    return;
  }

  const user = validateSession(token);
  if (user) {
    res.json({ status: 'success', data: user });
  } else {
    res.status(401).json({ status: 'error', message: 'No autorizado' });
  }
}
