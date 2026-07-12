import type { Request, Response, NextFunction } from 'express';
import { extractToken, validateSession } from '../services/authService.js';

declare global {
  namespace Express {
    interface Request {
      currentUser?: any;
    }
  }
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const token = extractToken(req);
  if (!token) {
    res.status(401).json({ data: null, error: 'No autorizado' });
    return;
  }

  const user = validateSession(token);
  if (!user) {
    res.status(401).json({ data: null, error: 'Sesión expirada o inválida' });
    return;
  }

  req.currentUser = user;
  next();
}

export function requireWritePermission(req: Request, res: Response, next: NextFunction): void {
  if (!req.currentUser) {
    res.status(401).json({ data: null, error: 'No autorizado' });
    return;
  }
  if (req.currentUser.perfil === 'LECTURA') {
    res.json({ data: null, error: 'Su perfil es de SOLO LECTURA. No tiene permisos para modificar datos.' });
    return;
  }
  next();
}

export function optionalAuth(req: Request, _res: Response, next: NextFunction): void {
  const token = extractToken(req);
  req.currentUser = token ? validateSession(token) : null;
  next();
}
