import { Request, Response } from 'express';
import crypto from 'crypto';
import { db } from '../config/database.ts';
import { issueSessionToken, revokeSessionToken } from '../services/authService.ts';
import { appendAuditTrailLog } from '../services/gamificationService.ts';

const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
const OTP_MAX_ATTEMPTS = 5;

interface UserRow {
  id: string;
  name: string;
  email: string;
  role: string;
  phone: string;
  pix_key: string;
  org_name: string;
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

function sanitizeUserResponse(u: UserRow) {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    phone: u.phone,
    pix_key: u.pix_key,
    org_name: u.org_name,
  };
}

function normalizePhoneDigits(phone: string): string {
  return phone.replace(/\D/g, '');
}

function hashOtpCode(challengeId: string, code: string): string {
  return crypto.createHash('sha256').update(`${challengeId}:${code}`).digest('hex');
}

function createNewUserWorkspace(params: {
  name: string;
  channel: 'whatsapp' | 'email';
  contactNormalized: string;
  contactDisplay: string;
}): UserRow {
  const userId = crypto.randomUUID();
  const now = new Date().toISOString();
  const cleanName = params.name.trim() || (params.channel === 'whatsapp' ? 'Gestor(a) de Obra' : params.contactDisplay.split('@')[0]);
  const cleanEmail =
    params.channel === 'email'
      ? params.contactNormalized
      : `${params.contactNormalized}@whatsapp.auditaobra.app`;
  const cleanPhone = params.channel === 'whatsapp' ? params.contactDisplay : '(11) 99999-0000';
  const referralCode = `${cleanName.split(' ')[0].toUpperCase().replace(/[^A-Z0-9]/g, '') || 'OBRA'}-AUDITIA`;

  const badges = [
    { id: 'b1', title: 'Primeiro Acesso', desc: 'Conta vinculada via OTP', icon: 'fa-trophy', color: 'gold', unlocked: true, statusLabel: 'Concluído ✓' },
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

  const tx = db.transaction(() => {
    db.prepare(`
      INSERT INTO organizations_users (
        id, name, email, role, phone, pix_key, org_name,
        xp_total, level, level_xp, next_level_xp, streak_days,
        saved_month, saved_total, hours_saved, notes_organized, referral_code, created_at
      ) VALUES (?, ?, ?, 'Gestor(a) de Obras', ?, ?, 'AuditaObra Gestão', 100, 1, 100, 500, 1, 0, 0, 0, 0, ?, ?)
    `).run(userId, cleanName, cleanEmail, cleanPhone, cleanEmail, referralCode, now);

    db.prepare(`
      INSERT INTO org_rules_and_badges (
        id, user_id, block_scheduled_pix, check_cnpj_cnae, alert_overprice_above_10,
        overprice_threshold_pct, detect_personal_items, badges_json, challenges_json, rewards_json, updated_at
      ) VALUES (?, ?, 1, 1, 1, 10, 1, ?, ?, ?, ?)
    `).run(crypto.randomUUID(), userId, JSON.stringify(badges), JSON.stringify(challenges), JSON.stringify(rewards), now);

    const projId = crypto.randomUUID();
    const recId = crypto.randomUUID();

    db.prepare(`
      INSERT INTO projects (
        id, user_id, name, client_name, category, budget_total, audited_total,
        audit_pct, pending_count, status, team_count, updated_label, created_at
      ) VALUES (?, ?, 'Obra Modelo 01', 'Cliente Exemplo', 'Hidráulica & Elétrica', 15000, 1240, 0, 1, 'ATIVO', 1, 'agora', ?)
    `).run(projId, userId, now);

    db.prepare(`
      INSERT INTO receipts (
        id, short_code, user_id, project_id, issuer_name, issuer_cnpj, cnpj_status, cnae_valid,
        receipt_datetime, payment_method, is_scheduled, scheduled_date, category,
        total_amount, discount_amount, status, doc_summary, file_hash, semantic_hash, created_at
      ) VALUES (?, '#1001', ?, ?, 'Depósito Central de Materiais Ltda', '12.345.678/0001-90', 'Ativo ✓', 1,
        '09/12/2026 às 10:00', 'PIX (Chave CNPJ)', 1, '12/12/2026', 'Hidráulica & Elétrica 🛠️',
        1240.00, 0, 'PENDENTE', 'Comprovante Inicial de Exemplo', ?, ?, ?)
    `).run(recId, userId, projId, `seed-${userId}-hash`, `seed-${userId}-sem`, now);

    db.prepare(`
      INSERT INTO receipt_items (
        id, receipt_id, description, simple_description, quantity, unit_price, total_price,
        has_overprice, overprice_pct, benchmark_price
      ) VALUES (?, ?, '02 un - Cabo Flexível 4mm', '2 rolos de fio elétrico 4mm', 2, 270, 540, 1, 12.5, 480)
    `).run(crypto.randomUUID(), recId);

    db.prepare(`
      INSERT INTO receipt_items (
        id, receipt_id, description, simple_description, quantity, unit_price, total_price,
        has_overprice, overprice_pct, benchmark_price
      ) VALUES (?, ?, '10 un - Tubo PVC Tigre 50mm', '10 tubos hidráulicos Tigre 50mm', 10, 70, 700, 0, 0, 700)
    `).run(crypto.randomUUID(), recId);

    db.prepare(`
      INSERT INTO audit_alerts (
        id, user_id, receipt_id, project_id, alert_type, severity, title, subtitle,
        forensic_message, amount_at_risk, deviation_pct, status, created_at
      ) VALUES (?, ?, ?, ?, 'PIX_AGENDADO', 'danger',
        'PIX Agendado (Não Liquidado) • R$ 1.240,00',
        'Depósito Central • Obra Modelo 01 • Agendado p/ 12/12',
        'Alerta Forense: Comprovante de agendamento, não liquidado.', 1240.00, 0, 'ABERTO', ?)
    `).run(crypto.randomUUID(), userId, recId, projId, now);
  });

  tx();
  return db.prepare('SELECT id, name, email, role, phone, pix_key, org_name FROM organizations_users WHERE id = ?').get(userId) as UserRow;
}

export function requestOtp(req: Request, res: Response): void {
  const { channel, contact } = req.body as {
    channel?: 'whatsapp' | 'email';
    contact?: string;
  };

  if (channel !== 'whatsapp' && channel !== 'email') {
    res.status(400).json({ error: 'Canal de envio inválido. Escolha WhatsApp ou E-mail.' });
    return;
  }

  let contactNormalized = '';
  let contactDisplay = '';

  if (channel === 'whatsapp') {
    const digits = normalizePhoneDigits(contact || '');
    if (digits.length < 10 || digits.length > 11) {
      res.status(400).json({ error: 'Digite um número de WhatsApp válido com DDD.' });
      return;
    }
    contactNormalized = digits;
    contactDisplay =
      digits.length === 11
        ? `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`
        : `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  } else {
    const cleanEmail = (contact || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      res.status(400).json({ error: 'Digite um endereço de e-mail válido.' });
      return;
    }
    contactNormalized = cleanEmail;
    contactDisplay = cleanEmail;
  }

  const challengeId = crypto.randomUUID();
  const otpCode = String(crypto.randomInt(100000, 1000000));
  const codeHash = hashOtpCode(challengeId, otpCode);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + OTP_TTL_MS).toISOString();

  // Invalidate any older unconsumed challenges for this contact
  db.prepare(
    'UPDATE otp_challenges SET consumed_at = ? WHERE channel = ? AND contact_normalized = ? AND consumed_at IS NULL'
  ).run(now.toISOString(), channel, contactNormalized);

  db.prepare(`
    INSERT INTO otp_challenges (
      id, channel, contact_normalized, contact_display, code_hash, attempts, expires_at, created_at
    ) VALUES (?, ?, ?, ?, ?, 0, ?, ?)
  `).run(challengeId, channel, contactNormalized, contactDisplay, codeHash, expiresAt, now.toISOString());

  const hasExternalGateway = Boolean(process.env.WHATSAPP_API_TOKEN || process.env.SMTP_HOST);

  res.json({
    challengeId,
    channel,
    contactDisplay,
    expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
    previewOtpCode: hasExternalGateway ? undefined : otpCode,
  });
}

export function verifyOtp(req: Request, res: Response): void {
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

  const challenge = db
    .prepare('SELECT * FROM otp_challenges WHERE id = ?')
    .get(challengeId) as OtpChallengeRow | undefined;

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

  if (challenge.attempts >= OTP_MAX_ATTEMPTS) {
    res.status(429).json({ error: 'Limite de tentativas excedido. Solicite um novo código.' });
    return;
  }

  const expectedHash = Buffer.from(challenge.code_hash, 'hex');
  const providedHash = Buffer.from(hashOtpCode(challenge.id, cleanCode), 'hex');
  const isMatch = expectedHash.length === providedHash.length && crypto.timingSafeEqual(expectedHash, providedHash);

  if (!isMatch) {
    const nextAttempts = challenge.attempts + 1;
    db.prepare('UPDATE otp_challenges SET attempts = ? WHERE id = ?').run(nextAttempts, challenge.id);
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
  const consumeResult = db
    .prepare('UPDATE otp_challenges SET consumed_at = ? WHERE id = ? AND consumed_at IS NULL')
    .run(nowIso, challenge.id);

  if (consumeResult.changes === 0) {
    res.status(410).json({ error: 'Este código já foi utilizado.' });
    return;
  }

  let user: UserRow | undefined;
  if (challenge.channel === 'email') {
    user = db
      .prepare('SELECT id, name, email, role, phone, pix_key, org_name FROM organizations_users WHERE LOWER(email) = ?')
      .get(challenge.contact_normalized) as UserRow | undefined;
  } else {
    const allUsers = db
      .prepare('SELECT id, name, email, role, phone, pix_key, org_name FROM organizations_users')
      .all() as UserRow[];
    user = allUsers.find((u) => normalizePhoneDigits(u.phone) === challenge.contact_normalized);
  }

  let isNewUser = false;
  if (!user) {
    isNewUser = true;
    user = createNewUserWorkspace({
      name: name || '',
      channel: challenge.channel,
      contactNormalized: challenge.contact_normalized,
      contactDisplay: challenge.contact_display,
    });
  } else if (name?.trim() && user.id !== '550e8400-e29b-41d4-a716-446655440000') {
    db.prepare('UPDATE organizations_users SET name = ? WHERE id = ?').run(name.trim(), user.id);
    user = { ...user, name: name.trim() };
  }

  const token = issueSessionToken(user.id);
  appendAuditTrailLog({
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

export function logoutUser(req: Request, res: Response): void {
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    revokeSessionToken(authHeader.slice(7).trim());
  }
  res.json({ ok: true });
}
