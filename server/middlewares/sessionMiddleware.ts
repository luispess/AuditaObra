import { Request, Response, NextFunction } from 'express';
import { db } from '../config/database.ts';
import { verifySessionToken } from '../services/authService.ts';

export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  role: string;
  phone: string;
  pix_key: string;
  pix_type: string;
  professional_doc: string;
  report_signature: string;
  avatar_url: string;
  org_name: string;
}

declare global {
  namespace Express {
    interface Request {
      currentUser?: AuthenticatedUser;
    }
  }
}

export function sessionMiddleware(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Autenticação necessária. Faça login para acessar.' });
    return;
  }

  const token = authHeader.slice(7).trim();
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Sessão expirada ou inválida. Faça login novamente.' });
    return;
  }

  const user = db
    .prepare(
      `SELECT id, name, email, role, phone, pix_key, pix_type,
              professional_doc, report_signature, avatar_url, org_name
       FROM organizations_users WHERE id = ?`
    )
    .get(payload.sub) as AuthenticatedUser | undefined;

  if (!user) {
    res.status(401).json({ error: 'Usuário ou organização não encontrados.' });
    return;
  }

  req.currentUser = user;
  next();
}
