import { Request, Response } from 'express';
import crypto from 'crypto';
import JSZip from 'jszip';
import { execute, queryAll, queryOne } from '../config/database.ts';
import {
  extractAvatarStorageKey,
  headObjectInStorage,
  listUserObjectsInStorage,
  readStoredBuffer,
  saveExportArchive,
  toBrowserAvatarUrl,
} from '../config/storage.ts';
import { appendAuditTrailLog } from '../services/gamificationService.ts';

export async function getDashboardSummary(req: Request, res: Response): Promise<void> {
  const userId = req.currentUser!.id;

  const user = await queryOne<Record<string, unknown>>(
    `SELECT id, name, email, role, phone, pix_key, pix_type, professional_doc,
            report_signature, avatar_url, org_name, niche_id, document_number, birth_date,
            xp_total, level, level_xp, next_level_xp, streak_days,
            saved_month, saved_total, notes_organized
     FROM organizations_users WHERE id = $1`,
    [userId]
  );

  if (!user) {
    res.status(404).json({ error: 'Usuário não encontrado.' });
    return;
  }

  const rawAvatarUrl = (user.avatar_url as string | null) || '';
  user.avatar_url = toBrowserAvatarUrl(rawAvatarUrl);

  const avatarKey = extractAvatarStorageKey(rawAvatarUrl) || '';
  const [storage, avatarHead, projects, receiptStats, openAlerts, rulesRow] = await Promise.all([
    listUserObjectsInStorage(userId),
    headObjectInStorage(avatarKey),
    queryAll<Record<string, unknown>>(
      'SELECT * FROM projects WHERE user_id = $1 ORDER BY created_at ASC',
      [userId]
    ),
    queryOne<{ total_count: number | string; total_sum: number | string; approved_count: number | string }>(
      `SELECT COUNT(*) AS total_count,
              COALESCE(SUM(CASE WHEN status != 'REJEITADO' THEN total_amount ELSE 0 END), 0) AS total_sum,
              COALESCE(SUM(CASE WHEN status = 'APROVADO' THEN 1 ELSE 0 END), 0) AS approved_count
       FROM receipts WHERE user_id = $1`,
      [userId]
    ),
    queryOne<{ cnt: number | string }>(
      "SELECT COUNT(*) AS cnt FROM audit_alerts WHERE user_id = $1 AND status = 'ABERTO'",
      [userId]
    ),
    queryOne<{ challenges_json: string }>(
      'SELECT challenges_json FROM org_rules_and_badges WHERE user_id = $1',
      [userId]
    ),
  ]);

  const totalCount = Number(receiptStats?.total_count || 0);
  const totalSum = Number(receiptStats?.total_sum || 0);
  const approvedCount = Number(receiptStats?.approved_count || 0);
  const openAlertsCount = Number(openAlerts?.cnt || 0);

  const challenges = rulesRow ? JSON.parse(rulesRow.challenges_json) : [];
  const activeChallenge = challenges[2] || challenges[0] || null;

  const isDemoUser = userId === '550e8400-e29b-41d4-a716-446655440000';
  const processedMonth = isDemoUser ? Math.max(18420, totalSum + 9415) : totalSum;
  const receiptCount = isDemoUser ? Math.max(124, 118 + totalCount) : totalCount;
  const closingCount = isDemoUser ? Math.max(82, 80 + approvedCount) : approvedCount;

  const r2StatusLabel = !storage.r2Active
    ? 'Modo Local'
    : storage.bucketVerified
    ? 'Conectado'
    : 'Verificar R2';

  const r2Detail = !storage.r2Active
    ? 'Configure R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY e R2_BUCKET_NAME para envio ao R2.'
    : storage.bucketVerified
    ? `Bucket "${storage.bucketName}" ativo • ${storage.totalObjects} objeto(s) verificados na Cloudflare R2.`
    : `Falha ao validar bucket "${storage.bucketName}": ${storage.error || 'verifique permissões.'}`;

  res.json({
    user,
    kpis: {
      processedMonth,
      receiptCount,
      savedMonth: Number(user.saved_month),
      openAlertsCount,
    },
    projects,
    closing: {
      monthLabel: 'Dezembro',
      auditedCount: closingCount,
      tags: [
        'XMLs gerados',
        openAlertsCount === 0 ? 'Sem inconsistências' : `${openAlertsCount} pendência(s) isolada(s)`,
        'Organizado por Categoria',
      ],
    },
    gamification: {
      level: user.level,
      levelXp: user.level_xp,
      nextLevelXp: user.next_level_xp,
      savedMonth: user.saved_month,
      activeChallenge,
    },
    insights: [
      {
        icon: '💡',
        title: 'Dica de Preço:',
        text: 'Materiais elétricos estão 8% mais baratos no Depósito Central nesta semana.',
      },
      {
        icon: '⏰',
        title: 'Lembrete:',
        text: `${Math.max(1, openAlertsCount)} pendência(s) ou prestadores ainda aguardam regularização fiscal.`,
      },
    ],
    integrations: [
      { id: 'whatsapp', name: 'Bot WhatsApp', status: 'Conectado', detail: 'O bot está online e pronto para receber comprovantes e áudios.' },
      { id: 'cnpj', name: 'Validador CNPJ', status: 'Ativo', detail: 'Validação determinística de dígitos e status cadastral ativa.' },
      {
        id: 'r2',
        name: 'Cloudflare R2',
        status: r2StatusLabel,
        detail: r2Detail,
      },
      { id: 'pix', name: 'Banco / PIX', status: 'Conectado', detail: 'Detector antifraude de PIX Agendado ativo.' },
    ],
    storage: {
      ...storage,
      avatarVerified: avatarHead.exists,
      avatarSizeBytes: avatarHead.sizeBytes,
    },
  });
}

export async function createProject(req: Request, res: Response): Promise<void> {
  const userId = req.currentUser!.id;
  const { name, clientName, category, budgetTotal } = req.body as {
    name?: string;
    clientName?: string;
    category?: string;
    budgetTotal?: number;
  };

  if (!name?.trim() || !clientName?.trim()) {
    res.status(400).json({ error: 'Nome da obra e nome do cliente são obrigatórios.' });
    return;
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const budget = Math.max(0, Number(budgetTotal) || 10000);

  await execute(
    `INSERT INTO projects (
      id, user_id, name, client_name, category, budget_total, audited_total,
      audit_pct, pending_count, status, team_count, updated_label, created_at
    ) VALUES ($1, $2, $3, $4, $5, $6, 0, 0, 0, 'AGUARDANDO', 1, 'agora', $7)`,
    [id, userId, name.trim(), clientName.trim(), (category || 'Reforma Geral').trim(), budget, now]
  );

  await appendAuditTrailLog({
    userId,
    projectId: id,
    title: `Novo projeto criado: ${name.trim()}`,
    detail: `Cliente: ${clientName.trim()} • Orçamento: R$ ${budget.toFixed(2)}`,
    statusType: 'success',
    actor: req.currentUser!.name,
  });

  const project = await queryOne('SELECT * FROM projects WHERE id = $1', [id]);
  res.status(201).json({ project });
}

export async function exportClosingPackage(req: Request, res: Response): Promise<void> {
  const userId = req.currentUser!.id;
  const format = ((req.body?.format as string) || 'zip').toLowerCase();

  const receipts = await queryAll<Record<string, unknown>>(
    `SELECT r.*, p.name AS project_name, p.client_name
     FROM receipts r
     JOIN projects p ON p.id = r.project_id
     WHERE r.user_id = $1
     ORDER BY r.created_at DESC`,
    [userId]
  );

  const csvHeader = 'Codigo,Projeto,Cliente,Emitente,CNPJ,StatusCNPJ,DataHora,Pagamento,Agendado,Categoria,ValorTotal,Status\n';
  const csvRows = receipts
    .map((r) =>
      [
        r.short_code,
        `"${String(r.project_name).replace(/"/g, '""')}"`,
        `"${String(r.client_name).replace(/"/g, '""')}"`,
        `"${String(r.issuer_name).replace(/"/g, '""')}"`,
        r.issuer_cnpj,
        `"${r.cnpj_status}"`,
        `"${r.receipt_datetime}"`,
        `"${r.payment_method}"`,
        Number(r.is_scheduled) ? 'SIM' : 'NAO',
        `"${r.category}"`,
        Number(r.total_amount).toFixed(2),
        r.status,
      ].join(',')
    )
    .join('\n');

  await appendAuditTrailLog({
    userId,
    title: 'Fechamento Contábil Exportado',
    detail: `Pacote (${format.toUpperCase()}) com ${receipts.length} recibos gerado para o contador.`,
    statusType: 'success',
    actor: req.currentUser!.name,
  });

  if (format === 'csv') {
    const csvBuffer = Buffer.from('\uFEFF' + csvHeader + csvRows, 'utf-8');
    await saveExportArchive(userId, 'fechamento_contabil_dezembro.csv', csvBuffer, 'text/csv; charset=utf-8');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="fechamento_contabil_dezembro.csv"');
    res.send(csvBuffer);
    return;
  }

  const zip = new JSZip();
  zip.file('relatorio_contabil_dezembro.csv', '\uFEFF' + csvHeader + csvRows);
  zip.file(
    'resumo_auditoria.json',
    JSON.stringify(
      {
        geradoEm: new Date().toISOString(),
        responsavel: req.currentUser!.name,
        totalRecibos: receipts.length,
        recibos: receipts,
      },
      null,
      2
    )
  );

  const docs = await queryAll<{ file_name: string; storage_key: string }>(
    `SELECT d.file_name, d.storage_key FROM receipt_documents d
     JOIN receipts r ON r.id = d.receipt_id WHERE r.user_id = $1`,
    [userId]
  );

  for (const doc of docs) {
    const buf = await readStoredBuffer(doc.storage_key);
    if (buf) {
      zip.file(`documentos/${doc.file_name}`, buf);
    }
  }

  const zipBuffer = await zip.generateAsync({ type: 'nodebuffer' });
  await saveExportArchive(userId, 'fechamento_contabil_copiloto.zip', zipBuffer, 'application/zip');
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', 'attachment; filename="fechamento_contabil_copiloto.zip"');
  res.send(zipBuffer);
}
