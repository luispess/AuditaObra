import { Request, Response, NextFunction } from 'express';
import { queryOne } from '../config/database.ts';
import { toBrowserAvatarUrl } from '../config/storage.ts';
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
  niche_id: string;
  document_number: string;
  birth_date: string;
  has_password?: boolean;
}

declare global {
  namespace Express {
    interface Request {
      currentUser?: AuthenticatedUser;
    }
  }
}

export async function sessionMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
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

    const revoked = await queryOne<{ jti: string }>(
      'SELECT jti FROM revoked_tokens WHERE jti = $1 AND expires_at > $2',
      [payload.jti, Math.floor(Date.now() / 1000)]
    );
    if (revoked) {
      res.status(401).json({ error: 'Sessão encerrada. Faça login novamente.' });
      return;
    }

    const user = await queryOne<AuthenticatedUser & { has_password_int?: number }>(
      `SELECT id, name, email, role, phone, pix_key, pix_type,
              professional_doc, report_signature, avatar_url, org_name,
              niche_id, document_number, birth_date,
              CASE WHEN password_hash IS NOT NULL AND password_hash != '' THEN 1 ELSE 0 END AS has_password_int
       FROM organizations_users WHERE id = $1`,
      [payload.sub]
    );

    if (!user) {
      res.status(401).json({ error: 'Usuário ou organização não encontrados.' });
      return;
    }

    const { has_password_int, ...rest } = user;
    req.currentUser = {
      ...rest,
      avatar_url: toBrowserAvatarUrl(user.avatar_url),
      has_password: Boolean(Number(has_password_int)),
    };
    next();
  } catch (err) {
    next(err);
  }
}
