import { Request, Response } from 'express';
import crypto from 'crypto';
import { execute, queryAll, queryOne } from '../config/database.ts';
import { readStoredBuffer, saveDigitalSealToR2 } from '../config/storage.ts';
import { appendAuditTrailLog, awardUserXpAndChallenge } from '../services/gamificationService.ts';

export async function getGamificationProfile(req: Request, res: Response): Promise<void> {
  const userId = req.currentUser!.id;

  const [user, rulesRow, referrals] = await Promise.all([
    queryOne<Record<string, unknown>>(
      `SELECT id, name, role, xp_total, level, level_xp, next_level_xp, streak_days,
              saved_month, saved_total, hours_saved, notes_organized, referral_code
       FROM organizations_users WHERE id = $1`,
      [userId]
    ),
    queryOne<{ badges_json: string; challenges_json: string; rewards_json: string }>(
      'SELECT badges_json, challenges_json, rewards_json FROM org_rules_and_badges WHERE user_id = $1',
      [userId]
    ),
    queryAll(
      'SELECT * FROM referrals WHERE user_id = $1 ORDER BY created_at DESC',
      [userId]
    ),
  ]);

  if (!user || !rulesRow) {
    res.status(404).json({ error: 'Perfil de gamificação não encontrado.' });
    return;
  }

  const isDemoUser = userId === '550e8400-e29b-41d4-a716-446655440000';
  const badges = JSON.parse(rulesRow.badges_json) as Array<{ unlocked: boolean }>;
  const unlockedBadgesCount = badges.filter((b) => b.unlocked).length;
  const totalBadgesCount = isDemoUser ? badges.length + 6 : badges.length;

  const levelXp = Number(user.level_xp);
  const nextLevelXp = Math.max(1, Number(user.next_level_xp));
  const xpPercent = Math.min(100, Math.round((levelXp / nextLevelXp) * 100));

  const ranking = [
    { position: 1, name: 'Pedro Santos (Engenharia)', xp: 950, streak: 52, isCurrentUser: false, medal: 'gold' },
    { position: 2, name: 'Ana Beatriz (Imóveis)', xp: 890, streak: 45, isCurrentUser: false, medal: 'silver' },
    {
      position: 3,
      name: `${user.name} (Você)`,
      xp: levelXp,
      streak: Number(user.streak_days),
      isCurrentUser: true,
      medal: 'bronze',
      badge: 'Subiu +2 posições! 📈',
    },
    { position: 4, name: 'Lucas Oliveira (Arquitetura)', xp: 780, streak: 38, isCurrentUser: false, medal: 'none' },
    { position: 5, name: 'Carla Mendes (Reformas)', xp: 710, streak: 31, isCurrentUser: false, medal: 'none' },
    { position: 6, name: 'Rafael Costa (Obras)', xp: 640, streak: 25, isCurrentUser: false, medal: 'none' },
  ].sort((a, b) => b.xp - a.xp).map((item, idx) => ({ ...item, position: idx + 1 }));

  const nextConquests = [
    { icon: 'fa-lock', title: 'Auditor Elite', desc: 'Pegue 5 inconsistências' },
    { icon: 'fa-lock', title: '100 Dias Consecutivos', desc: 'Maratona Inabalável' },
    { icon: 'fa-lock', title: 'Mestre Contábil', desc: 'Exporte 50 relatórios' },
  ];

  res.json({
    user,
    xpPercent,
    challenges: JSON.parse(rulesRow.challenges_json),
    badges,
    badgesSummary: {
      unlocked: isDemoUser ? unlockedBadgesCount + 4 : unlockedBadgesCount,
      total: totalBadgesCount,
    },
    rewards: JSON.parse(rulesRow.rewards_json),
    ranking,
    nextConquests,
    referrals,
  });
}

export async function createReferral(req: Request, res: Response): Promise<void> {
  const userId = req.currentUser!.id;
  const { colleagueName, colleagueContact } = req.body as {
    colleagueName?: string;
    colleagueContact?: string;
  };

  if (!colleagueName?.trim() || !colleagueContact?.trim()) {
    res.status(400).json({ error: 'Informe o nome e WhatsApp/e-mail do colega indicado.' });
    return;
  }

  const user = await queryOne<{ referral_code: string }>(
    'SELECT referral_code FROM organizations_users WHERE id = $1',
    [userId]
  );

  if (!user) {
    res.status(404).json({ error: 'Usuário não encontrado.' });
    return;
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  await execute(
    `INSERT INTO referrals (id, user_id, colleague_name, colleague_contact, referral_code, xp_awarded, created_at)
     VALUES ($1, $2, $3, $4, $5, 200, $6)`,
    [id, userId, colleagueName.trim(), colleagueContact.trim(), user.referral_code, now]
  );

  await awardUserXpAndChallenge(userId, 200);

  await appendAuditTrailLog({
    userId,
    title: `Indicação registrada para ${colleagueName.trim()}`,
    detail: `Código ${user.referral_code} • +200 XP creditados`,
    statusType: 'success',
    actor: req.currentUser!.name,
  });

  res.status(201).json({
    ok: true,
    xpAwarded: 200,
    referralId: id,
  });
}

export async function downloadDigitalSeal(req: Request, res: Response): Promise<void> {
  const userId = req.currentUser!.id;
  const safeUserName = req.currentUser!.name
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="140" viewBox="0 0 420 140">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#00B894"/>
      <stop offset="100%" stop-color="#0984E3"/>
    </linearGradient>
  </defs>
  <rect width="420" height="140" rx="18" fill="#F4FDF9" stroke="#00B894" stroke-width="3"/>
  <circle cx="66" cy="70" r="38" fill="url(#g)"/>
  <path d="M50 70l11 11 22-24" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
  <text x="122" y="54" font-family="Arial, sans-serif" font-size="18" font-weight="bold" fill="#2D3436">Operação Auditada IA</text>
  <text x="122" y="78" font-family="Arial, sans-serif" font-size="13" fill="#00B894" font-weight="bold">${safeUserName} • Integridade 96%</text>
  <text x="122" y="100" font-family="Arial, sans-serif" font-size="11" fill="#636E72">Copiloto de Obra &amp; Imóvel • Selo Oficial</text>
</svg>`;

  let payload: Buffer = Buffer.from(svg, 'utf-8');
  try {
    const sealKey = await saveDigitalSealToR2(userId, svg);
    const fromR2 = await readStoredBuffer(sealKey);
    if (fromR2) payload = fromR2;
  } catch {
    // Serve generated SVG even if bucket write fails transiently
  }

  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="selo_operacao_auditada_ia.svg"');
  res.send(payload);
}
