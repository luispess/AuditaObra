import { Request, Response } from 'express';
import crypto from 'crypto';
import { execute, queryAll, queryOne, withTransaction } from '../config/database.ts';
import { deleteObjectFromStorage, saveAvatarDataUrl, toBrowserAvatarUrl } from '../config/storage.ts';
import {
  hashPassword,
  issueSessionToken,
  revokeSessionToken,
  verifyPassword,
} from '../services/authService.ts';
import { appendAuditTrailLog } from '../services/gamificationService.ts';
import { getNicheById, NICHES_CATALOG } from '../../shared/niches.ts';

const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
const OTP_MAX_ATTEMPTS = 5;
const LOGIN_MAX_FAILURES = 6;
const LOGIN_LOCK_MS = 5 * 60 * 1000;

const failedLoginAttempts = new Map<string, { count: number; lockUntil: number }>();

interface UserRow {
  id: string;
  uid?: string | null;
  name: string;
  email: string;
  role: string;
  phone: string;
  pix_key: string;
  pix_type?: string;
  professional_doc?: string;
  report_signature?: string;
  avatar_url?: string;
  org_name: string;
  niche_id?: string;
  document_number?: string;
  birth_date?: string;
  password_hash?: string | null;
}

interface OtpChallengeRow {
  id: string;
  channel: 'whatsapp' | 'email';
  contact_normalized: string;
  contact_display: string;
  code_hash: string;
  attempts: number;
  expires_at: string;
  consumed_at: string | null;
}

const USER_SELECT_COLS = `id, uid, name, email, role, phone, pix_key, pix_type,
  professional_doc, report_signature, avatar_url, org_name,
  niche_id, document_number, birth_date, password_hash`;

function sanitizeUserResponse(u: UserRow) {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    phone: u.phone,
    pix_key: u.pix_key,
    pix_type: u.pix_type || 'CPF/CNPJ',
    professional_doc: u.professional_doc || '',
    report_signature: u.report_signature || '',
    avatar_url: toBrowserAvatarUrl(u.avatar_url),
    org_name: u.org_name,
    niche_id: u.niche_id || 'obras_imoveis',
    document_number: u.document_number || '',
    birth_date: u.birth_date || '',
    has_password: Boolean(u.password_hash),
  };
}

function normalizePhoneDigits(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if ((digits.length === 12 || digits.length === 13) && digits.startsWith('55')) {
    return digits.slice(2);
  }
  return digits;
}

function formatPhoneDisplay(digits: string): string {
  return digits.length === 11
    ? `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`
    : `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
}

function isValidCpf(digits: string): boolean {
  if (digits.length !== 11 || /^(\d)\1{10}$/.test(digits)) return false;
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += Number(digits[i]) * (10 - i);
  let rem = (sum * 10) % 11;
  if (rem === 10) rem = 0;
  if (rem !== Number(digits[9])) return false;

  sum = 0;
  for (let i = 0; i < 10; i++) sum += Number(digits[i]) * (11 - i);
  rem = (sum * 10) % 11;
  if (rem === 10) rem = 0;
  return rem === Number(digits[10]);
}

function isValidCnpj(digits: string): boolean {
  if (digits.length !== 14 || /^(\d)\1{13}$/.test(digits)) return false;
  const calc = (len: number) => {
    const weights =
      len === 12
        ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
        : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    let s = 0;
    for (let i = 0; i < len; i++) s += Number(digits[i]) * weights[i];
    const r = s % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return calc(12) === Number(digits[12]) && calc(13) === Number(digits[13]);
}

function formatCpfOrCnpj(digits: string): string {
  if (digits.length === 11) {
    return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
  }
  return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12)}`;
}

function hashOtpCode(challengeId: string, code: string): string {
  return crypto.createHash('sha256').update(`${challengeId}:${code}`).digest('hex');
}

async function createNewUserWorkspace(params: {
  userId?: string;
  uid?: string | null;
  name: string;
  email: string;
  phone: string;
  orgName?: string;
  nicheId?: string;
  documentNumber?: string;
  birthDate?: string;
  officialDoc?: string;
  avatarUrl?: string;
  passwordHash?: string | null;
}): Promise<UserRow> {
  const userId = params.userId || crypto.randomUUID();
  const now = new Date().toISOString();
  const niche = getNicheById(params.nicheId);
  const cleanName = params.name.trim() || 'Gestor(a)';
  const cleanOrg = params.orgName?.trim() || `${cleanName.split(' ')[0]} Gestão`;
  const cleanEmail = params.email.trim().toLowerCase();
  const cleanPhone = params.phone.trim();
  const cleanDocNum = params.documentNumber?.trim() || '';
  const cleanBirthDate = params.birthDate?.trim() || '';
  const cleanOfficialDoc = params.officialDoc?.trim() || '';
  const cleanAvatar = params.avatarUrl?.trim() || '';
  const cleanPasswordHash = params.passwordHash || null;
  const cleanUid = params.uid?.trim() || null;
  const referralCode = `${cleanName.split(' ')[0].toUpperCase().replace(/[^A-Z0-9]/g, '') || 'AUDITA'}-VIP`;
  const reportSig = `Atenciosamente, ${cleanName} • ${cleanOrg}`;

  const badges = [
    { id: 'b1', title: 'Primeiro Acesso', desc: 'Conta cadastrada e verificada', icon: 'fa-trophy', color: 'gold', unlocked: true, statusLabel: 'Concluído ✓' },
    { id: 'b2', title: 'Olho Clínico', desc: 'Pegou 1º PIX Agendado', icon: 'fa-lock', color: 'gray', unlocked: false, statusLabel: 'Bloqueado' },
    { id: 'b3', title: 'Sempre em Dia', desc: '4 semanas sem atrasos', icon: 'fa-lock', color: 'gray', unlocked: false, statusLabel: 'Bloqueado' },
    { id: 'b4', title: 'Mestre do Zap', desc: '50 relatórios via WhatsApp', icon: 'fa-lock', color: 'gray', unlocked: false, statusLabel: 'Bloqueado' },
    { id: 'b5', title: 'Auditor Sênior', desc: 'Evitar R$ 5k em fraudes', icon: 'fa-lock', color: 'gray', unlocked: false, statusLabel: 'Bloqueado' },
    { id: 'b6', title: 'Multitarefa', desc: '10 projetos simultâneos', icon: 'fa-lock', color: 'gray', unlocked: false, statusLabel: 'Bloqueado' },
  ];

  const challenges = [
    { id: 'c1', emoji: '🕵️', title: 'Caçador de Fraudes', desc: 'Detecte ou revise 3 inconsistências da IA', rewardText: '0% • +150 XP', current: 0, target: 3, completed: false, barColor: 'blue' },
    { id: 'c2', emoji: '📄', title: 'Scanner Turbo', desc: 'Digitalize 15 notas/PIX na mesma semana', rewardText: '0% • +100 XP', current: 0, target: 15, completed: false, barColor: 'blue' },
    { id: 'c3', emoji: '✍️', title: 'Comunicador de Elite', desc: 'Envie 5 prestações de contas aprovadas', rewardText: '0% • +120 XP', current: 0, target: 5, completed: false, barColor: 'blue' },
  ];

  const rewards = [
    { id: 'r1', theme: 'r1', icon: 'fa-ticket-alt', title: '15% OFF no Plano Anual', desc: 'Desbloqueado por Streak de 30 dias', status: 'Em progresso', unlocked: false },
    { id: 'r2', theme: 'r2', icon: 'fa-user-tie', title: '1h de Mentoria Contábil Grátis', desc: 'Desbloqueie no Nível 5', progress: 10, unlocked: false },
    { id: 'r3', theme: 'r3', icon: 'fa-certificate', title: 'Selo Digital "Operação Auditada IA"', desc: 'Insira no seu site/WhatsApp', downloadable: true, unlocked: true },
  ];

  await withTransaction(async (tx) => {
    await tx.execute(
      `INSERT INTO organizations_users (
        id, uid, name, email, role, phone, pix_key, org_name,
        professional_doc, pix_type, report_signature, avatar_url,
        niche_id, document_number, birth_date, password_hash,
        xp_total, level, level_xp, next_level_xp, streak_days,
        saved_month, saved_total, hours_saved, notes_organized, referral_code, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, 150, 1, 150, 500, 1, 0, 0, 0, 0, $17, $18)`,
      [
        userId,
        cleanUid,
        cleanName,
        cleanEmail,
        niche.defaultRole,
        cleanPhone,
        cleanDocNum || cleanEmail,
        cleanOrg,
        cleanOfficialDoc,
        cleanDocNum ? 'CPF/CNPJ' : 'E-mail',
        reportSig,
        cleanAvatar,
        niche.id,
        cleanDocNum,
        cleanBirthDate,
        cleanPasswordHash,
        referralCode,
        now,
      ]
    );

    await tx.execute(
      `INSERT INTO org_rules_and_badges (
        id, user_id, block_scheduled_pix, check_cnpj_cnae, alert_overprice_above_10,
        overprice_threshold_pct, detect_personal_items, detect_duplicate_notes,
        badges_json, challenges_json, rewards_json, updated_at
      ) VALUES ($1, $2, 1, 1, 1, 10, 1, 1, $3, $4, $5, $6)`,
      [
        crypto.randomUUID(),
        userId,
        JSON.stringify(badges),
        JSON.stringify(challenges),
        JSON.stringify(rewards),
        now,
      ]
    );

    const projId = crypto.randomUUID();
    const recId = crypto.randomUUID();

    await tx.execute(
      `INSERT INTO projects (
        id, user_id, name, client_name, category, budget_total, audited_total,
        audit_pct, pending_count, status, team_count, updated_label, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, 1240, 1, 1, 'ATIVO', 1, 'agora', $7)`,
      [
        projId,
        userId,
        niche.sampleProjectName,
        niche.sampleClientName,
        niche.sampleProjectCategory || niche.title,
        niche.sampleBudget,
        now,
      ]
    );

    await tx.execute(
      `INSERT INTO receipts (
        id, short_code, user_id, project_id, issuer_name, issuer_cnpj, cnpj_status, cnae_valid,
        receipt_datetime, payment_method, is_scheduled, scheduled_date, category,
        total_amount, discount_amount, status, doc_summary, file_hash, semantic_hash, created_at
      ) VALUES ($1, '#1001', $2, $3, $4, '12.345.678/0001-90', 'Ativo ✓', 1,
        '10/12/2026 às 10:00', 'PIX (Chave CNPJ)', 1, '15/12/2026', $5,
        1240.00, 0, 'PENDENTE', $6, $7, $8, $9)`,
      [
        recId,
        userId,
        projId,
        niche.sampleSupplier,
        niche.sampleCategory,
        `Comprovante Inicial • ${niche.title}`,
        `seed-${userId}-hash`,
        `seed-${userId}-sem`,
        now,
      ]
    );

    await tx.execute(
      `INSERT INTO receipt_items (
        id, receipt_id, description, simple_description, quantity, unit_price, total_price,
        has_overprice, overprice_pct, benchmark_price
      ) VALUES ($1, $2, $3, $4, 1, 1240, 1240, 0, 0, 1240)`,
      [crypto.randomUUID(), recId, niche.sampleItemDesc, niche.sampleItemSimple]
    );

    await tx.execute(
      `INSERT INTO audit_alerts (
        id, user_id, receipt_id, project_id, alert_type, severity, title, subtitle,
        forensic_message, amount_at_risk, deviation_pct, status, created_at
      ) VALUES ($1, $2, $3, $4, 'PIX_AGENDADO', 'danger',
        'PIX Agendado (Não Liquidado) • R$ 1.240,00',
        $5,
        'Alerta Forense: Comprovante de agendamento futuro detectado pelo motor antifraude.',
        1240.00, 0, 'ABERTO', $6)`,
      [
        crypto.randomUUID(),
        userId,
        recId,
        projId,
        `${niche.sampleSupplier} • ${niche.sampleProjectName} • Agendado`,
        now,
      ]
    );
  });

  const created = await queryOne<UserRow>(
    `SELECT ${USER_SELECT_COLS} FROM organizations_users WHERE id = $1`,
    [userId]
  );
  if (!created) {
    throw new Error('Falha ao recuperar usuário recém-criado.');
  }
  return created;
}

async function findUserByIdentifier(
  rawIdentifier: string
): Promise<{ user?: UserRow; type: 'email' | 'phone' | 'document' | 'unknown' }> {
  const trimmed = rawIdentifier.trim();
  if (!trimmed) return { type: 'unknown' };

  if (trimmed.includes('@')) {
    const cleanEmail = trimmed.toLowerCase();
    const user = await queryOne<UserRow>(
      `SELECT ${USER_SELECT_COLS} FROM organizations_users WHERE LOWER(email) = $1`,
      [cleanEmail]
    );
    return { user, type: 'email' };
  }

  const allDigits = trimmed.replace(/\D/g, '');
  if (!allDigits) return { type: 'unknown' };

  const allUsers = await queryAll<UserRow>(`SELECT ${USER_SELECT_COLS} FROM organizations_users`);

  if (allDigits.length === 11 || allDigits.length === 14) {
    const docMatch = allUsers.find(
      (u) => (u.document_number || '').replace(/\D/g, '') === allDigits
    );
    if (docMatch) {
      return { user: docMatch, type: 'document' };
    }
  }

  const phoneDigits = normalizePhoneDigits(trimmed);
  if (phoneDigits.length >= 10 && phoneDigits.length <= 11) {
    const phoneMatch = allUsers.find((u) => normalizePhoneDigits(u.phone) === phoneDigits);
    if (phoneMatch) {
      return { user: phoneMatch, type: 'phone' };
    }
    return { type: 'phone' };
  }

  return { type: allDigits.length === 14 ? 'document' : 'unknown' };
}

export async function registerUser(req: Request, res: Response): Promise<void> {
  const {
    nicheId,
    name,
    orgName,
    documentNumber,
    birthDate,
    officialDoc,
    avatarUrl,
    phone,
    email,
    password,
    confirmPassword,
  } = (req.body || {}) as {
    nicheId?: string;
    name?: string;
    orgName?: string;
    documentNumber?: string;
    birthDate?: string;
    officialDoc?: string;
    avatarUrl?: string;
    phone?: string;
    email?: string;
    password?: string;
    confirmPassword?: string;
  };

  if (!nicheId || !NICHES_CATALOG.some((n) => n.id === nicheId)) {
    res.status(400).json({ error: 'Selecione exatamente um segmento de trabalho (nicho).' });
    return;
  }

  const niche = getNicheById(nicheId);

  if (!name?.trim() || name.trim().length < 3) {
    res.status(400).json({ error: 'Informe seu nome completo.' });
    return;
  }

  if (!orgName?.trim() || orgName.trim().length < 2) {
    res.status(400).json({ error: 'Informe o nome da sua empresa ou escritório.' });
    return;
  }

  const docDigits = (documentNumber || '').replace(/\D/g, '');
  if (docDigits.length === 11) {
    if (!isValidCpf(docDigits)) {
      res.status(400).json({ error: 'CPF inválido. Verifique os 11 dígitos informados.' });
      return;
    }
  } else if (docDigits.length === 14) {
    if (!isValidCnpj(docDigits)) {
      res.status(400).json({ error: 'CNPJ inválido. Verifique os 14 dígitos informados.' });
      return;
    }
  } else {
    res.status(400).json({ error: 'Informe um CPF (11 dígitos) ou CNPJ (14 dígitos) válido.' });
    return;
  }

  if (!birthDate || !/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) {
    res.status(400).json({ error: 'Informe uma data de nascimento válida.' });
    return;
  }
  const birthMs = new Date(`${birthDate}T00:00:00Z`).getTime();
  const ageYears = (Date.now() - birthMs) / (365.25 * 24 * 60 * 60 * 1000);
  if (Number.isNaN(birthMs) || ageYears < 14 || ageYears > 120) {
    res.status(400).json({ error: 'Data de nascimento inválida (idade mínima 14 anos).' });
    return;
  }

  if (niche.requiresOfficialDoc && (!officialDoc || officialDoc.trim().length < 3)) {
    res.status(400).json({
      error: `Para o segmento "${niche.title}", informe seu documento oficial (${niche.officialDocLabel}).`,
    });
    return;
  }

  const cleanAvatar = (avatarUrl || '').trim();
  if (!cleanAvatar) {
    res.status(400).json({ error: 'Envie uma foto sua ou da sua empresa para concluir o cadastro.' });
    return;
  }
  if (
    !/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(cleanAvatar) ||
    cleanAvatar.length > 2_800_000
  ) {
    res.status(400).json({
      error: 'Formato ou tamanho de foto inválido (envie PNG, JPG ou WEBP até 2 MB).',
    });
    return;
  }

  const phoneDigits = normalizePhoneDigits(phone || '');
  if (phoneDigits.length < 10 || phoneDigits.length > 11) {
    res.status(400).json({ error: 'Informe um número de WhatsApp válido com DDD.' });
    return;
  }

  const cleanEmail = (email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    res.status(400).json({ error: 'Informe um endereço de e-mail válido.' });
    return;
  }

  const rawPass = typeof password === 'string' ? password : '';
  const rawConfirm = typeof confirmPassword === 'string' ? confirmPassword : '';
  if (rawPass.length < 6 || rawPass.length > 128) {
    res.status(400).json({ error: 'Crie uma senha com pelo menos 6 caracteres.' });
    return;
  }
  if (rawPass !== rawConfirm) {
    res.status(400).json({ error: 'As senhas digitadas não conferem.' });
    return;
  }

  const existingByEmail = await queryOne<{ id: string }>(
    'SELECT id FROM organizations_users WHERE LOWER(email) = $1',
    [cleanEmail]
  );
  const allExisting = await queryAll<{
    id: string;
    phone: string;
    document_number: string | null;
  }>('SELECT id, phone, document_number FROM organizations_users');
  const existingByPhone = allExisting.find((u) => normalizePhoneDigits(u.phone) === phoneDigits);
  const existingByDoc = allExisting.find(
    (u) => (u.document_number || '').replace(/\D/g, '') === docDigits
  );

  if (existingByEmail || existingByPhone || existingByDoc) {
    res.status(409).json({
      error:
        'Já existe uma conta cadastrada com este E-mail, WhatsApp ou CPF/CNPJ. Volte para o Login para entrar.',
    });
    return;
  }

  const formattedDoc = formatCpfOrCnpj(docDigits);
  const formattedPhone = formatPhoneDisplay(phoneDigits);
  const passwordHash = hashPassword(rawPass);
  const newUserId = crypto.randomUUID();

  let storedAvatar: { avatarUrl: string; storageKey: string };
  try {
    storedAvatar = await saveAvatarDataUrl(newUserId, cleanAvatar);
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Não foi possível salvar a foto de perfil.',
    });
    return;
  }

  let createdUser: UserRow;
  try {
    createdUser = await createNewUserWorkspace({
      userId: newUserId,
      name,
      email: cleanEmail,
      phone: formattedPhone,
      orgName,
      nicheId: niche.id,
      documentNumber: formattedDoc,
      birthDate,
      officialDoc: officialDoc?.trim() || '',
      avatarUrl: storedAvatar.avatarUrl,
      passwordHash,
    });
  } catch (err) {
    await deleteObjectFromStorage(storedAvatar.storageKey);
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Erro ao criar conta no banco de dados.',
    });
    return;
  }

  const token = issueSessionToken(createdUser.id);
  await appendAuditTrailLog({
    userId: createdUser.id,
    title: `Cadastro concluído no segmento ${niche.title}`,
    detail: `${createdUser.name} • ${createdUser.org_name} (${formattedDoc})`,
    statusType: 'success',
    actor: createdUser.name,
  });

  res.status(201).json({
    token,
    user: sanitizeUserResponse(createdUser),
    contactDisplay: formattedPhone,
    channel: 'whatsapp',
    isNewUser: true,
  });
}

export async function loginWithPassword(req: Request, res: Response): Promise<void> {
  const { identifier, password } = (req.body || {}) as {
    identifier?: string;
    password?: string;
  };

  const cleanIdentifier = (identifier || '').trim();
  const rawPass = typeof password === 'string' ? password : '';

  if (!cleanIdentifier || !rawPass) {
    res.status(400).json({ error: 'Informe seu E-mail, WhatsApp ou CPF/CNPJ e sua senha.' });
    return;
  }

  const lockKey = cleanIdentifier.toLowerCase();
  const lockEntry = failedLoginAttempts.get(lockKey);
  if (lockEntry && lockEntry.lockUntil > Date.now()) {
    const secs = Math.ceil((lockEntry.lockUntil - Date.now()) / 1000);
    res.status(429).json({
      error: `Muitas tentativas inválidas. Aguarde ${secs}s ou entre usando o Código Rápido (OTP).`,
    });
    return;
  }

  const resolved = await findUserByIdentifier(cleanIdentifier);
  const user = resolved.user;

  if (!user) {
    const nextCount = (lockEntry?.count || 0) + 1;
    failedLoginAttempts.set(lockKey, {
      count: nextCount,
      lockUntil: nextCount >= LOGIN_MAX_FAILURES ? Date.now() + LOGIN_LOCK_MS : 0,
    });
    res.status(401).json({
      error: 'Credenciais inválidas. Confira o E-mail, WhatsApp ou CPF/CNPJ e a senha informada.',
    });
    return;
  }

  if (!user.password_hash) {
    res.status(401).json({
      error:
        'Esta conta ainda não tem senha configurada. Entre com Código Rápido (OTP) e cadastre uma senha no Perfil.',
    });
    return;
  }

  if (!verifyPassword(rawPass, user.password_hash)) {
    const nextCount = (lockEntry?.count || 0) + 1;
    failedLoginAttempts.set(lockKey, {
      count: nextCount,
      lockUntil: nextCount >= LOGIN_MAX_FAILURES ? Date.now() + LOGIN_LOCK_MS : 0,
    });
    res.status(401).json({
      error: 'Credenciais inválidas. Confira o E-mail, WhatsApp ou CPF/CNPJ e a senha informada.',
    });
    return;
  }

  failedLoginAttempts.delete(lockKey);
  const token = issueSessionToken(user.id);

  await appendAuditTrailLog({
    userId: user.id,
    title: 'Login validado com senha',
    detail: `Identificador: ${resolved.type.toUpperCase()} (${cleanIdentifier})`,
    statusType: 'success',
    actor: user.name,
  });

  res.json({
    token,
    user: sanitizeUserResponse(user),
    contactDisplay: cleanIdentifier,
    isNewUser: false,
  });
}

export async function requestOtp(req: Request, res: Response): Promise<void> {
  const { channel, contact } = req.body as {
    channel?: 'whatsapp' | 'email' | 'document';
    contact?: string;
  };

  if (channel !== 'whatsapp' && channel !== 'email' && channel !== 'document') {
    res.status(400).json({ error: 'Canal de envio inválido. Escolha WhatsApp, E-mail ou CPF/CNPJ.' });
    return;
  }

  let effectiveChannel: 'whatsapp' | 'email' = channel === 'email' ? 'email' : 'whatsapp';
  let contactNormalized = '';
  let contactDisplay = '';

  if (channel === 'whatsapp') {
    const digits = normalizePhoneDigits(contact || '');
    if (digits.length < 10 || digits.length > 11) {
      res.status(400).json({ error: 'Digite um número de WhatsApp válido com DDD.' });
      return;
    }
    contactNormalized = digits;
    contactDisplay = formatPhoneDisplay(digits);
  } else if (channel === 'email') {
    const cleanEmail = (contact || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      res.status(400).json({ error: 'Digite um endereço de e-mail válido.' });
      return;
    }
    contactNormalized = cleanEmail;
    contactDisplay = cleanEmail;
  } else {
    const docDigits = (contact || '').replace(/\D/g, '');
    if (docDigits.length !== 11 && docDigits.length !== 14) {
      res.status(400).json({ error: 'Digite um CPF (11 dígitos) ou CNPJ (14 dígitos) válido.' });
      return;
    }
    const allUsers = await queryAll<UserRow>(
      `SELECT ${USER_SELECT_COLS} FROM organizations_users`
    );
    const matched = allUsers.find((u) => (u.document_number || '').replace(/\D/g, '') === docDigits);
    if (!matched) {
      res.status(404).json({
        error: 'Nenhuma conta encontrada com este CPF/CNPJ. Crie uma conta na tela de Cadastro.',
      });
      return;
    }
    const phoneDigits = normalizePhoneDigits(matched.phone || '');
    if (phoneDigits.length >= 10 && phoneDigits.length <= 11) {
      effectiveChannel = 'whatsapp';
      contactNormalized = phoneDigits;
      contactDisplay = formatPhoneDisplay(phoneDigits);
    } else {
      effectiveChannel = 'email';
      contactNormalized = matched.email.trim().toLowerCase();
      contactDisplay = contactNormalized;
    }
  }

  const challengeId = crypto.randomUUID();
  const otpCode = String(crypto.randomInt(100000, 1000000));
  const codeHash = hashOtpCode(challengeId, otpCode);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + OTP_TTL_MS).toISOString();

  await execute(
    'UPDATE otp_challenges SET consumed_at = $1 WHERE channel = $2 AND contact_normalized = $3 AND consumed_at IS NULL',
    [now.toISOString(), effectiveChannel, contactNormalized]
  );

  await execute(
    `INSERT INTO otp_challenges (
      id, channel, contact_normalized, contact_display, code_hash, attempts, expires_at, created_at
    ) VALUES ($1, $2, $3, $4, $5, 0, $6, $7)`,
    [
      challengeId,
      effectiveChannel,
      contactNormalized,
      contactDisplay,
      codeHash,
      expiresAt,
      now.toISOString(),
    ]
  );

  const hasExternalGateway = Boolean(process.env.WHATSAPP_API_TOKEN || process.env.SMTP_HOST);

  res.json({
    challengeId,
    channel: effectiveChannel,
    contactDisplay,
    expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
    previewOtpCode: hasExternalGateway ? undefined : otpCode,
  });
}

export async function verifyOtp(req: Request, res: Response): Promise<void> {
  const { challengeId, code, name } = req.body as {
    challengeId?: string;
    code?: string;
    name?: string;
  };

  const cleanCode = (code || '').replace(/\D/g, '');
  if (!challengeId || cleanCode.length !== 6) {
    res.status(400).json({ error: 'Digite os 6 números do código para continuar.' });
    return;
  }

  const challenge = await queryOne<OtpChallengeRow>(
    'SELECT * FROM otp_challenges WHERE id = $1',
    [challengeId]
  );

  if (!challenge) {
    res.status(404).json({ error: 'Solicitação de código não encontrada. Peça um novo código.' });
    return;
  }

  if (challenge.consumed_at) {
    res.status(410).json({ error: 'Este código já foi utilizado. Solicite um novo código.' });
    return;
  }

  if (new Date(challenge.expires_at).getTime() <= Date.now()) {
    res.status(410).json({ error: 'Código expirado. Clique em "Reenviar código" para gerar outro.' });
    return;
  }

  if (Number(challenge.attempts) >= OTP_MAX_ATTEMPTS) {
    res.status(429).json({ error: 'Limite de tentativas excedido. Solicite um novo código.' });
    return;
  }

  const expectedHash = Buffer.from(challenge.code_hash, 'hex');
  const providedHash = Buffer.from(hashOtpCode(challenge.id, cleanCode), 'hex');
  const isMatch =
    expectedHash.length === providedHash.length &&
    crypto.timingSafeEqual(expectedHash, providedHash);

  if (!isMatch) {
    const nextAttempts = Number(challenge.attempts) + 1;
    await execute('UPDATE otp_challenges SET attempts = $1 WHERE id = $2', [
      nextAttempts,
      challenge.id,
    ]);
    const remaining = Math.max(0, OTP_MAX_ATTEMPTS - nextAttempts);
    res.status(401).json({
      error:
        remaining > 0
          ? `Código incorreto. Restam ${remaining} tentativa(s).`
          : 'Código bloqueado por excesso de tentativas. Solicite um novo código.',
    });
    return;
  }

  const nowIso = new Date().toISOString();
  const consumeResult = await execute(
    'UPDATE otp_challenges SET consumed_at = $1 WHERE id = $2 AND consumed_at IS NULL',
    [nowIso, challenge.id]
  );

  if (consumeResult.rowCount === 0) {
    res.status(410).json({ error: 'Este código já foi utilizado.' });
    return;
  }

  let user: UserRow | undefined;
  if (challenge.channel === 'email') {
    user = await queryOne<UserRow>(
      `SELECT ${USER_SELECT_COLS} FROM organizations_users WHERE LOWER(email) = $1`,
      [challenge.contact_normalized]
    );
  } else {
    const allUsers = await queryAll<UserRow>(`SELECT ${USER_SELECT_COLS} FROM organizations_users`);
    user = allUsers.find((u) => normalizePhoneDigits(u.phone) === challenge.contact_normalized);
  }

  let isNewUser = false;
  if (!user) {
    isNewUser = true;
    const cleanEmail =
      challenge.channel === 'email'
        ? challenge.contact_normalized
        : `${challenge.contact_normalized}@whatsapp.auditaobra.app`;
    const cleanPhone =
      challenge.channel === 'whatsapp' ? challenge.contact_display : '(11) 99999-0000';
    user = await createNewUserWorkspace({
      name:
        name?.trim() ||
        (challenge.channel === 'whatsapp'
          ? 'Gestor(a) AuditaObra'
          : challenge.contact_display.split('@')[0]),
      email: cleanEmail,
      phone: cleanPhone,
    });
  } else if (name?.trim() && user.id !== '550e8400-e29b-41d4-a716-446655440000') {
    await execute('UPDATE organizations_users SET name = $1 WHERE id = $2', [
      name.trim(),
      user.id,
    ]);
    user = { ...user, name: name.trim() };
  }

  const token = issueSessionToken(user.id);
  await appendAuditTrailLog({
    userId: user.id,
    title: isNewUser ? 'Conta criada via verificação OTP' : 'Login validado via código OTP',
    detail: `Canal: ${challenge.channel === 'whatsapp' ? 'WhatsApp' : 'E-mail'} (${challenge.contact_display})`,
    statusType: 'success',
    actor: user.name,
  });

  res.json({
    token,
    user: sanitizeUserResponse(user),
    contactDisplay: challenge.contact_display,
    channel: challenge.channel,
    isNewUser,
  });
}

export function getMe(req: Request, res: Response): void {
  res.json({ user: req.currentUser });
}

export async function logoutUser(req: Request, res: Response): Promise<void> {
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    const payload = revokeSessionToken(token);
    if (payload?.jti) {
      const nowSec = Math.floor(Date.now() / 1000);
      await execute(
        `INSERT INTO revoked_tokens (jti, expires_at) VALUES ($1, $2)
         ON CONFLICT (jti) DO NOTHING`,
        [payload.jti, payload.exp]
      );
      await execute('DELETE FROM revoked_tokens WHERE expires_at <= $1', [nowSec]);
    }
  }
  res.json({ ok: true });
}

export async function loginWithGoogleBackend(req: Request, res: Response): Promise<void> {
  const { email, name, avatarUrl, uid } = (req.body || {}) as {
    email?: string;
    name?: string;
    avatarUrl?: string;
    uid?: string;
  };

  const cleanEmail = (email || '').trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    res.status(400).json({ error: 'E-mail do Google inválido.' });
    return;
  }

  const cleanName = (name || cleanEmail.split('@')[0]).trim();
  const cleanUid = (uid || crypto.randomUUID()).trim();
  const cleanAvatar = (avatarUrl || '').trim();

  let user = await queryOne<UserRow>(
    `SELECT ${USER_SELECT_COLS} FROM organizations_users WHERE LOWER(email) = $1 OR uid = $2`,
    [cleanEmail, cleanUid]
  );

  let isNewUser = false;
  if (!user) {
    isNewUser = true;
    user = await createNewUserWorkspace({
      uid: cleanUid,
      name: cleanName,
      email: cleanEmail,
      phone: '(11) 99999-8888',
      orgName: `${cleanName.split(' ')[0]} Entidade`,
      nicheId: 'obras_imoveis',
      avatarUrl: cleanAvatar,
    });
  } else {
    if (!user.uid && cleanUid) {
      await execute('UPDATE organizations_users SET uid = $1 WHERE id = $2', [cleanUid, user.id]);
      user.uid = cleanUid;
    }
    if (!user.avatar_url && cleanAvatar) {
      await execute('UPDATE organizations_users SET avatar_url = $1 WHERE id = $2', [
        cleanAvatar,
        user.id,
      ]);
      user.avatar_url = cleanAvatar;
    }
  }

  const token = issueSessionToken(user.id);
  await appendAuditTrailLog({
    userId: user.id,
    title: isNewUser ? 'Conta criada via Google Auth' : 'Login validado via Google Auth',
    detail: `Google Account: ${cleanEmail}`,
    statusType: 'success',
    actor: user.name,
  });

  res.json({
    token,
    user: sanitizeUserResponse(user),
    contactDisplay: cleanEmail,
    channel: 'email',
    isNewUser,
  });
}
