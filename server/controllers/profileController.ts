import crypto from 'crypto';
import { Request, Response } from 'express';
import { execute, queryOne, withTransaction } from '../config/database.ts';
import {
  deleteObjectFromStorage,
  extractAvatarStorageKey,
  headObjectInStorage,
  isUserOwnedStorageKey,
  listUserObjectsInStorage,
  saveAvatarBuffer,
  saveAvatarDataUrl,
  toBrowserAvatarUrl,
} from '../config/storage.ts';
import { appendAuditTrailLog } from '../services/gamificationService.ts';
import { hashPassword, verifyPassword } from '../services/authService.ts';
import { NICHES_CATALOG } from '../../shared/niches.ts';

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
  niche_id: string | null;
  document_number: string | null;
  birth_date: string | null;
  has_password: number;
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

async function buildProfileResponse(userId: string) {
  const user = await queryOne<ProfileUserRow>(
    `SELECT id, name, email, role, phone, professional_doc, pix_type, pix_key,
            report_signature, avatar_url, org_name, niche_id, document_number, birth_date,
            CASE WHEN password_hash IS NOT NULL AND password_hash != '' THEN 1 ELSE 0 END AS has_password,
            xp_total, level
     FROM organizations_users WHERE id = $1`,
    [userId]
  );

  const rules = await queryOne<ProfileRulesRow>(
    `SELECT block_scheduled_pix, detect_duplicate_notes, check_cnpj_cnae,
            alert_overprice_above_10, overprice_threshold_pct, detect_personal_items
     FROM org_rules_and_badges WHERE user_id = $1`,
    [userId]
  );

  if (!user) return null;

  const avatarKey = extractAvatarStorageKey(user.avatar_url) || '';
  const [storage, avatarR2Meta] = await Promise.all([
    listUserObjectsInStorage(userId),
    headObjectInStorage(avatarKey),
  ]);

  return {
    user: {
      ...user,
      professional_doc: user.professional_doc || '',
      pix_type: user.pix_type || 'CPF/CNPJ',
      report_signature: user.report_signature || `Atenciosamente, ${user.name} • AuditaObra`,
      avatar_url: toBrowserAvatarUrl(user.avatar_url),
      niche_id: user.niche_id || 'obras_imoveis',
      document_number: user.document_number || '',
      birth_date: user.birth_date || '',
      has_password: Boolean(Number(user.has_password)),
    },
    rules: rules ?? {
      block_scheduled_pix: 1,
      detect_duplicate_notes: 1,
      check_cnpj_cnae: 1,
      alert_overprice_above_10: 1,
      overprice_threshold_pct: 10,
      detect_personal_items: 1,
    },
    storage,
    avatarR2Meta,
  };
}

export async function getUserProfile(req: Request, res: Response): Promise<void> {
  const userId = req.currentUser!.id;
  const payload = await buildProfileResponse(userId);
  if (!payload) {
    res.status(404).json({ error: 'Perfil do usuário não encontrado.' });
    return;
  }
  res.json(payload);
}

export async function uploadUserAvatar(req: Request, res: Response): Promise<void> {
  const userId = req.currentUser!.id;
  const current = await queryOne<{ name: string; avatar_url: string | null }>(
    'SELECT name, avatar_url FROM organizations_users WHERE id = $1',
    [userId]
  );

  if (!current) {
    res.status(404).json({ error: 'Usuário não encontrado.' });
    return;
  }

  let stored: { avatarUrl: string; storageKey: string };
  try {
    if (req.file && req.file.buffer && req.file.buffer.length > 0) {
      stored = await saveAvatarBuffer(
        userId,
        req.file.buffer,
        req.file.mimetype || 'image/jpeg'
      );
    } else if (typeof req.body?.avatarDataUrl === 'string' && req.body.avatarDataUrl.trim()) {
      stored = await saveAvatarDataUrl(userId, req.body.avatarDataUrl);
    } else {
      res.status(400).json({ error: 'Nenhuma imagem de perfil enviada.' });
      return;
    }
  } catch (err) {
    res.status(400).json({
      error:
        err instanceof Error
          ? err.message
          : 'Formato ou tamanho da foto de perfil inválido (PNG/JPG/WEBP até 5 MB).',
    });
    return;
  }

  try {
    await execute('UPDATE organizations_users SET avatar_url = $1 WHERE id = $2', [
      stored.avatarUrl,
      userId,
    ]);
  } catch (err) {
    await deleteObjectFromStorage(stored.storageKey);
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Erro ao salvar referência da foto no banco.',
    });
    return;
  }

  const oldKey = extractAvatarStorageKey(current.avatar_url);
  if (oldKey && oldKey !== stored.storageKey) {
    await deleteObjectFromStorage(oldKey);
  }

  await appendAuditTrailLog({
    userId,
    title: 'Foto de perfil enviada para o Cloudflare R2',
    detail: `Objeto armazenado: ${stored.storageKey}`,
    statusType: 'success',
    actor: current.name,
  });

  res.json(await buildProfileResponse(userId));
}

export async function updateUserProfile(req: Request, res: Response): Promise<void> {
  const userId = req.currentUser!.id;
  const {
    name,
    orgName,
    nicheId,
    documentNumber,
    birthDate,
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
    orgName?: string;
    nicheId?: string;
    documentNumber?: string;
    birthDate?: string;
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

  const current = await queryOne<{
    name: string;
    org_name: string;
    niche_id: string | null;
    document_number: string | null;
    birth_date: string | null;
    role: string;
    phone: string;
    professional_doc: string | null;
    pix_type: string | null;
    pix_key: string;
    report_signature: string | null;
    avatar_url: string | null;
  }>(
    `SELECT name, org_name, niche_id, document_number, birth_date, role, phone,
            professional_doc, pix_type, pix_key, report_signature, avatar_url
     FROM organizations_users WHERE id = $1`,
    [userId]
  );

  if (!current) {
    res.status(404).json({ error: 'Usuário não encontrado.' });
    return;
  }

  const nextName = name !== undefined ? name.trim() : current.name;
  if (!nextName) {
    res.status(400).json({ error: 'Informe seu nome ou nome do escritório.' });
    return;
  }

  const nextOrgName =
    orgName !== undefined && orgName.trim() ? orgName.trim().slice(0, 120) : current.org_name;
  const nextNicheId =
    nicheId && NICHES_CATALOG.some((n) => n.id === nicheId)
      ? nicheId
      : current.niche_id || 'obras_imoveis';
  const nextDocNumber =
    documentNumber !== undefined
      ? documentNumber.trim().slice(0, 24)
      : current.document_number || '';
  const nextBirthDate =
    birthDate !== undefined ? birthDate.trim().slice(0, 12) : current.birth_date || '';

  const nextRole = role !== undefined ? role.trim() || current.role : current.role;
  const nextDoc =
    professionalDoc !== undefined
      ? professionalDoc.trim().slice(0, 60)
      : current.professional_doc || '';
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
  let uploadedNewAvatarKey: string | null = null;
  let shouldDeleteOldAvatar = false;

  if (avatarUrl !== undefined) {
    const cleanAvatar = typeof avatarUrl === 'string' ? avatarUrl.trim() : '';
    const candidateKey = extractAvatarStorageKey(cleanAvatar);

    if (cleanAvatar === '') {
      nextAvatar = '';
      shouldDeleteOldAvatar = true;
    } else if (
      cleanAvatar === (current.avatar_url || '') ||
      cleanAvatar === toBrowserAvatarUrl(current.avatar_url)
    ) {
      nextAvatar = toBrowserAvatarUrl(current.avatar_url);
    } else if (candidateKey && isUserOwnedStorageKey(userId, candidateKey)) {
      nextAvatar = toBrowserAvatarUrl(cleanAvatar);
    } else if (/^https?:\/\//i.test(cleanAvatar)) {
      nextAvatar = cleanAvatar.slice(0, 500);
    } else if (/^data:image\//i.test(cleanAvatar)) {
      try {
        const stored = await saveAvatarDataUrl(userId, cleanAvatar);
        nextAvatar = stored.avatarUrl;
        uploadedNewAvatarKey = stored.storageKey;
        shouldDeleteOldAvatar = true;
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Formato ou tamanho da foto de perfil inválido (PNG/JPG/WEBP até 5 MB).',
        });
        return;
      }
    } else {
      res.status(400).json({
        error: 'Formato ou tamanho da foto de perfil inválido (PNG/JPG/WEBP até 5 MB).',
      });
      return;
    }
  }

  const now = new Date().toISOString();

  try {
    await withTransaction(async (tx) => {
      await tx.execute(
        `UPDATE organizations_users
         SET name = $1, org_name = $2, niche_id = $3, document_number = $4, birth_date = $5,
             role = $6, professional_doc = $7, phone = $8, pix_type = $9, pix_key = $10,
             report_signature = $11, avatar_url = $12
         WHERE id = $13`,
        [
          nextName,
          nextOrgName,
          nextNicheId,
          nextDocNumber,
          nextBirthDate,
          nextRole,
          nextDoc,
          nextPhone,
          nextPixType,
          nextPixKey,
          nextSignature,
          nextAvatar,
          userId,
        ]
      );

      if (rules) {
        const currentRules = await tx.queryOne<{
          block_scheduled_pix: number;
          detect_duplicate_notes: number;
          check_cnpj_cnae: number;
        }>(
          'SELECT block_scheduled_pix, detect_duplicate_notes, check_cnpj_cnae FROM org_rules_and_badges WHERE user_id = $1',
          [userId]
        );

        if (currentRules) {
          await tx.execute(
            `UPDATE org_rules_and_badges
             SET block_scheduled_pix = $1, detect_duplicate_notes = $2, check_cnpj_cnae = $3, updated_at = $4
             WHERE user_id = $5`,
            [
              rules.block_scheduled_pix !== undefined
                ? rules.block_scheduled_pix
                  ? 1
                  : 0
                : currentRules.block_scheduled_pix,
              rules.detect_duplicate_notes !== undefined
                ? rules.detect_duplicate_notes
                  ? 1
                  : 0
                : currentRules.detect_duplicate_notes,
              rules.check_cnpj_cnae !== undefined
                ? rules.check_cnpj_cnae
                  ? 1
                  : 0
                : currentRules.check_cnpj_cnae,
              now,
              userId,
            ]
          );
        } else {
          await tx.execute(
            `INSERT INTO org_rules_and_badges (
               id, user_id, block_scheduled_pix, check_cnpj_cnae, alert_overprice_above_10,
               overprice_threshold_pct, detect_personal_items, detect_duplicate_notes,
               badges_json, challenges_json, rewards_json, updated_at
             ) VALUES ($1, $2, $3, $4, 1, 10, 1, $5, '[]', '[]', '[]', $6)`,
            [
              crypto.randomUUID(),
              userId,
              rules.block_scheduled_pix !== false ? 1 : 0,
              rules.check_cnpj_cnae !== false ? 1 : 0,
              rules.detect_duplicate_notes !== false ? 1 : 0,
              now,
            ]
          );
        }
      }
    });
  } catch (err) {
    if (uploadedNewAvatarKey) {
      await deleteObjectFromStorage(uploadedNewAvatarKey);
    }
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Erro ao atualizar perfil no banco.',
    });
    return;
  }

  if (shouldDeleteOldAvatar) {
    const oldKey = extractAvatarStorageKey(current.avatar_url);
    if (oldKey && oldKey !== uploadedNewAvatarKey) {
      await deleteObjectFromStorage(oldKey);
    }
  }

  await appendAuditTrailLog({
    userId,
    title: 'Perfil profissional e regras do Copiloto atualizados',
    detail: `${nextName} (${nextOrgName}) • Chave PIX (${nextPixType})`,
    statusType: 'success',
    actor: nextName,
  });

  res.json(await buildProfileResponse(userId));
}

export async function updateUserPassword(req: Request, res: Response): Promise<void> {
  const userId = req.currentUser!.id;
  const { currentPassword, newPassword, confirmPassword } = (req.body || {}) as {
    currentPassword?: string;
    newPassword?: string;
    confirmPassword?: string;
  };

  const user = await queryOne<{ id: string; name: string; password_hash: string | null }>(
    'SELECT id, name, password_hash FROM organizations_users WHERE id = $1',
    [userId]
  );

  if (!user) {
    res.status(404).json({ error: 'Usuário não encontrado.' });
    return;
  }

  const rawCurrent = typeof currentPassword === 'string' ? currentPassword : '';
  const rawNew = typeof newPassword === 'string' ? newPassword : '';
  const rawConfirm = typeof confirmPassword === 'string' ? confirmPassword : '';

  if (user.password_hash) {
    if (!rawCurrent) {
      res.status(400).json({ error: 'Informe sua senha atual para alterá-la.' });
      return;
    }
    if (!verifyPassword(rawCurrent, user.password_hash)) {
      res.status(401).json({ error: 'Senha atual incorreta.' });
      return;
    }
  }

  if (rawNew.length < 6 || rawNew.length > 128) {
    res.status(400).json({ error: 'A nova senha deve ter pelo menos 6 caracteres.' });
    return;
  }

  if (rawNew !== rawConfirm) {
    res.status(400).json({ error: 'As senhas digitadas não conferem.' });
    return;
  }

  const nextHash = hashPassword(rawNew);
  await execute('UPDATE organizations_users SET password_hash = $1 WHERE id = $2', [
    nextHash,
    userId,
  ]);

  await appendAuditTrailLog({
    userId,
    title: user.password_hash ? 'Senha de acesso alterada' : 'Senha de acesso configurada',
    detail: 'Credencial atualizada com hash criptográfico seguro no banco.',
    statusType: 'success',
    actor: user.name,
  });

  res.json({ ok: true, has_password: true });
}
