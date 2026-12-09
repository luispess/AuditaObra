import { Request, Response } from 'express';
import { db } from '../config/database.ts';
import { appendAuditTrailLog } from '../services/gamificationService.ts';

interface ProfileUserRow {
  id: string;
  name: string;
  email: string;
  role: string;
  phone: string;
  professional_doc: string | null;
  pix_type: string | null;
  pix_key: string;
  report_signature: string | null;
  avatar_url: string | null;
  org_name: string;
  xp_total: number;
  level: number;
}

interface ProfileRulesRow {
  block_scheduled_pix: number;
  detect_duplicate_notes: number;
  check_cnpj_cnae: number;
  alert_overprice_above_10: number;
  overprice_threshold_pct: number;
  detect_personal_items: number;
}

function buildProfileResponse(userId: string) {
  const user = db
    .prepare(
      `SELECT id, name, email, role, phone, professional_doc, pix_type, pix_key,
              report_signature, avatar_url, org_name, xp_total, level
       FROM organizations_users WHERE id = ?`
    )
    .get(userId) as ProfileUserRow | undefined;

  const rules = db
    .prepare(
      `SELECT block_scheduled_pix, detect_duplicate_notes, check_cnpj_cnae,
              alert_overprice_above_10, overprice_threshold_pct, detect_personal_items
       FROM org_rules_and_badges WHERE user_id = ?`
    )
    .get(userId) as ProfileRulesRow | undefined;

  if (!user) return null;

  return {
    user: {
      ...user,
      professional_doc: user.professional_doc || '',
      pix_type: user.pix_type || 'CPF/CNPJ',
      report_signature: user.report_signature || `Atenciosamente, ${user.name} • AuditaObra`,
      avatar_url: user.avatar_url || '',
    },
    rules: rules ?? {
      block_scheduled_pix: 1,
      detect_duplicate_notes: 1,
      check_cnpj_cnae: 1,
      alert_overprice_above_10: 1,
      overprice_threshold_pct: 10,
      detect_personal_items: 1,
    },
  };
}

export function getUserProfile(req: Request, res: Response): void {
  const userId = req.currentUser!.id;
  const payload = buildProfileResponse(userId);
  if (!payload) {
    res.status(404).json({ error: 'Perfil do usuário não encontrado.' });
    return;
  }
  res.json(payload);
}

export function updateUserProfile(req: Request, res: Response): void {
  const userId = req.currentUser!.id;
  const {
    name,
    role,
    professionalDoc,
    phone,
    pixType,
    pixKey,
    reportSignature,
    avatarUrl,
    rules,
  } = (req.body || {}) as {
    name?: string;
    role?: string;
    professionalDoc?: string;
    phone?: string;
    pixType?: string;
    pixKey?: string;
    reportSignature?: string;
    avatarUrl?: string;
    rules?: {
      block_scheduled_pix?: boolean;
      detect_duplicate_notes?: boolean;
      check_cnpj_cnae?: boolean;
    };
  };

  const current = db
    .prepare(
      `SELECT name, role, phone, professional_doc, pix_type, pix_key, report_signature, avatar_url
       FROM organizations_users WHERE id = ?`
    )
    .get(userId) as
    | {
        name: string;
        role: string;
        phone: string;
        professional_doc: string | null;
        pix_type: string | null;
        pix_key: string;
        report_signature: string | null;
        avatar_url: string | null;
      }
    | undefined;

  if (!current) {
    res.status(404).json({ error: 'Usuário não encontrado.' });
    return;
  }

  const nextName = name !== undefined ? name.trim() : current.name;
  if (!nextName) {
    res.status(400).json({ error: 'Informe seu nome ou nome do escritório.' });
    return;
  }

  const nextRole = role !== undefined ? role.trim() || current.role : current.role;
  const nextDoc = professionalDoc !== undefined ? professionalDoc.trim().slice(0, 40) : current.professional_doc || '';
  const nextPhone = phone !== undefined ? phone.trim().slice(0, 30) : current.phone;
  const allowedPixTypes = new Set(['CPF/CNPJ', 'Celular', 'E-mail', 'Aleatória']);
  const nextPixType =
    pixType && allowedPixTypes.has(pixType) ? pixType : current.pix_type || 'CPF/CNPJ';
  const nextPixKey = pixKey !== undefined ? pixKey.trim().slice(0, 120) : current.pix_key;
  const nextSignature =
    reportSignature !== undefined
      ? reportSignature.trim().slice(0, 200)
      : current.report_signature || `Atenciosamente, ${nextName} • AuditaObra`;

  let nextAvatar = current.avatar_url || '';
  if (avatarUrl !== undefined) {
    const cleanAvatar = avatarUrl.trim();
    if (cleanAvatar === '') {
      nextAvatar = '';
    } else if (
      /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(cleanAvatar) &&
      cleanAvatar.length <= 600_000
    ) {
      nextAvatar = cleanAvatar;
    } else {
      res.status(400).json({ error: 'Formato ou tamanho da foto de perfil inválido (máx. 400 KB em PNG/JPG/WEBP).' });
      return;
    }
  }

  const now = new Date().toISOString();

  const tx = db.transaction(() => {
    db.prepare(
      `UPDATE organizations_users
       SET name = ?, role = ?, professional_doc = ?, phone = ?,
           pix_type = ?, pix_key = ?, report_signature = ?, avatar_url = ?
       WHERE id = ?`
    ).run(nextName, nextRole, nextDoc, nextPhone, nextPixType, nextPixKey, nextSignature, nextAvatar, userId);

    if (rules) {
      const currentRules = db
        .prepare('SELECT block_scheduled_pix, detect_duplicate_notes, check_cnpj_cnae FROM org_rules_and_badges WHERE user_id = ?')
        .get(userId) as
        | { block_scheduled_pix: number; detect_duplicate_notes: number; check_cnpj_cnae: number }
        | undefined;

      if (currentRules) {
        db.prepare(
          `UPDATE org_rules_and_badges
           SET block_scheduled_pix = ?, detect_duplicate_notes = ?, check_cnpj_cnae = ?, updated_at = ?
           WHERE user_id = ?`
        ).run(
          rules.block_scheduled_pix !== undefined ? (rules.block_scheduled_pix ? 1 : 0) : currentRules.block_scheduled_pix,
          rules.detect_duplicate_notes !== undefined
            ? rules.detect_duplicate_notes
              ? 1
              : 0
            : currentRules.detect_duplicate_notes,
          rules.check_cnpj_cnae !== undefined ? (rules.check_cnpj_cnae ? 1 : 0) : currentRules.check_cnpj_cnae,
          now,
          userId
        );
      }
    }
  });

  tx();

  appendAuditTrailLog({
    userId,
    title: 'Perfil profissional e regras do Copiloto atualizados',
    detail: `${nextName} (${nextRole}) • Chave PIX (${nextPixType})`,
    statusType: 'success',
    actor: nextName,
  });

  res.json(buildProfileResponse(userId));
}
