import { Request, Response } from 'express';
import crypto from 'crypto';
import { execute, queryAll, queryOne } from '../config/database.ts';
import { saveExportArchive } from '../config/storage.ts';
import {
  generateAssistantDraft,
  transcribeAudioCommand,
} from '../services/aiExtractionService.ts';
import {
  appendAuditTrailLog,
  awardUserXpAndChallenge,
} from '../services/gamificationService.ts';

export async function generateAssistantDocument(req: Request, res: Response): Promise<void> {
  const userId = req.currentUser!.id;
  const {
    projectId,
    templateKey = 'prestacao_contas',
    tone = 'Formal',
    receiptIds,
    omitPendingAlerts = true,
    translateTechnical = true,
    includeSignature = true,
    customPrompt,
  } = req.body as {
    projectId?: string;
    templateKey?: string;
    tone?: 'Formal' | 'Amigável' | 'Firme';
    receiptIds?: string[];
    omitPendingAlerts?: boolean;
    translateTechnical?: boolean;
    includeSignature?: boolean;
    customPrompt?: string;
  };

  const project = projectId
    ? await queryOne<{ id: string; name: string; client_name: string }>(
        'SELECT id, name, client_name FROM projects WHERE id = $1 AND user_id = $2',
        [projectId, userId]
      )
    : await queryOne<{ id: string; name: string; client_name: string }>(
        'SELECT id, name, client_name FROM projects WHERE user_id = $1 ORDER BY created_at ASC LIMIT 1',
        [userId]
      );

  if (!project) {
    res.status(404).json({ error: 'Projeto não encontrado.' });
    return;
  }

  let projectReceipts = await queryAll<{
    id: string;
    short_code: string;
    issuer_name: string;
    total_amount: number;
    category: string;
    status: string;
  }>(
    "SELECT id, short_code, issuer_name, total_amount, category, status FROM receipts WHERE project_id = $1 AND user_id = $2 AND status != 'REJEITADO'",
    [project.id, userId]
  );

  if (Array.isArray(receiptIds) && receiptIds.length > 0) {
    const idSet = new Set(receiptIds);
    projectReceipts = projectReceipts.filter((r) => idSet.has(r.id));
  }

  if (omitPendingAlerts) {
    const openRows = await queryAll<{ receipt_id: string }>(
      "SELECT DISTINCT receipt_id FROM audit_alerts WHERE project_id = $1 AND status = 'ABERTO'",
      [project.id]
    );
    const openAlertReceiptIds = new Set(openRows.map((x) => x.receipt_id));
    const filtered = projectReceipts.filter(
      (r) => !openAlertReceiptIds.has(r.id) || r.status === 'APROVADO'
    );
    if (filtered.length > 0 || (Array.isArray(receiptIds) && receiptIds.length > 0)) {
      projectReceipts = filtered;
    }
  }

  const enrichedReceipts = await Promise.all(
    projectReceipts.map(async (r) => {
      const items = await queryAll<{
        description: string;
        simple_description: string;
        total_price: number;
      }>('SELECT description, simple_description, total_price FROM receipt_items WHERE receipt_id = $1', [
        r.id,
      ]);
      return { ...r, items };
    })
  );

  try {
    const draft = await generateAssistantDraft({
      projectName: project.name,
      clientName: project.client_name,
      templateKey,
      tone,
      receipts: enrichedReceipts,
      customPrompt,
      translateTechnical: Boolean(translateTechnical),
      includeSignature: Boolean(includeSignature),
      userName: req.currentUser!.report_signature || req.currentUser!.name,
      userPixKey: req.currentUser!.pix_key,
    });

    const attachments = enrichedReceipts.map((r) => ({
      receiptId: r.id,
      label: `${r.short_code}_${r.issuer_name.replace(/\s+/g, '').slice(0, 18)}.pdf`,
    }));

    res.json({
      recipientName: draft.recipientName,
      bodyText: draft.bodyText,
      attachments,
      updatedLabel: 'Atualizado agora ✨',
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Falha ao gerar texto com Gemini IA.';
    const status = message.includes('Limite temporário') || message.includes('alta demanda') ? 429 : 500;
    res.status(status).json({ error: message });
  }
}

export async function transcribeAssistantAudio(req: Request, res: Response): Promise<void> {
  const file = req.file;
  if (!file) {
    res.status(400).json({ error: 'Áudio não enviado.' });
    return;
  }
  try {
    const transcript = await transcribeAudioCommand(file.buffer, file.mimetype || 'audio/webm');
    res.json({ transcript });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro na transcrição de áudio.';
    const status = message.includes('Limite temporário') || message.includes('alta demanda') ? 429 : 500;
    res.status(status).json({ error: message });
  }
}

export async function sendAssistantMessage(req: Request, res: Response): Promise<void> {
  const userId = req.currentUser!.id;
  const {
    projectId,
    templateKey = 'prestacao_contas',
    tone = 'Formal',
    channel = 'WhatsApp',
    recipientName,
    bodyText,
    attachedReceiptIds = [],
    isDraft = false,
    scheduledFor,
  } = req.body as {
    projectId?: string;
    templateKey?: string;
    tone?: string;
    channel?: string;
    recipientName?: string;
    bodyText?: string;
    attachedReceiptIds?: string[];
    isDraft?: boolean;
    scheduledFor?: string;
  };

  if (!bodyText?.trim()) {
    res.status(400).json({ error: 'O conteúdo da mensagem não pode ficar vazio.' });
    return;
  }

  const project = projectId
    ? await queryOne<{ id: string; name: string; client_name: string }>(
        'SELECT id, name, client_name FROM projects WHERE id = $1 AND user_id = $2',
        [projectId, userId]
      )
    : await queryOne<{ id: string; name: string; client_name: string }>(
        'SELECT id, name, client_name FROM projects WHERE user_id = $1 ORDER BY created_at ASC LIMIT 1',
        [userId]
      );

  if (!project) {
    res.status(404).json({ error: 'Projeto não encontrado.' });
    return;
  }

  const now = new Date();
  const dateLabel = `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}`;
  const targetRecipient = recipientName?.trim() || project.client_name;

  const templateTitleMap: Record<string, string> = {
    prestacao_contas: 'Prestação de Contas',
    cobranca_reembolso: 'Cobrança de Reembolso',
    notificar_prestador: 'Cobrança de NF-e / PIX',
    relatorio_semanal: 'Relatório Semanal',
  };

  const titlePrefix = templateTitleMap[templateKey] || 'Comunicação';
  const statusLabel = isDraft
    ? 'Rascunho 📝'
    : scheduledFor
    ? 'Agendado ⏰'
    : 'Enviado ✓';

  const title = `${dateLabel} • ${titlePrefix} ${isDraft ? 'salva' : scheduledFor ? 'agendada' : 'enviada'} p/ ${targetRecipient}`;
  const id = crypto.randomUUID();

  await execute(
    `INSERT INTO assistant_messages (
      id, user_id, project_id, template_key, tone, channel, recipient_name, title,
      body_text, attached_receipt_ids, status, scheduled_for, created_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
    [
      id,
      userId,
      project.id,
      templateKey,
      tone,
      channel,
      targetRecipient,
      title,
      bodyText.trim(),
      JSON.stringify(attachedReceiptIds),
      statusLabel,
      scheduledFor || null,
      now.toISOString(),
    ]
  );

  await appendAuditTrailLog({
    userId,
    projectId: project.id,
    title,
    detail: `Canal: ${channel} • Tom: ${tone} • ${attachedReceiptIds.length} recibo(s) anexado(s)`,
    statusType: 'success',
    actor: req.currentUser!.name,
  });

  if (!isDraft) {
    await awardUserXpAndChallenge(userId, 30, 'c3');
  }

  const saved = await queryOne('SELECT * FROM assistant_messages WHERE id = $1', [id]);
  res.status(201).json({ message: saved });
}

export async function getAssistantHistory(req: Request, res: Response): Promise<void> {
  const userId = req.currentUser!.id;
  const projectId = req.query.projectId as string | undefined;

  const [projects, history] = await Promise.all([
    queryAll<{
      id: string;
      name: string;
      client_name: string;
      audited_total: number;
      budget_total: number;
    }>(
      'SELECT id, name, client_name, audited_total, budget_total FROM projects WHERE user_id = $1 ORDER BY created_at ASC',
      [userId]
    ),
    queryAll('SELECT * FROM assistant_messages WHERE user_id = $1 ORDER BY created_at DESC LIMIT 20', [
      userId,
    ]),
  ]);

  const activeProject =
    (projectId && projects.find((p) => p.id === projectId)) || projects[0] || null;

  const receipts = activeProject
    ? await queryAll<Record<string, unknown>>(
        `SELECT r.id, r.short_code, r.issuer_name, r.total_amount, r.status, r.cnpj_status, r.is_scheduled,
                CAST((SELECT COUNT(*) FROM audit_alerts a WHERE a.receipt_id = r.id AND a.status = 'ABERTO') AS INTEGER) AS open_alerts_count
         FROM receipts r
         WHERE r.project_id = $1 AND r.user_id = $2 AND r.status != 'REJEITADO'
         ORDER BY r.created_at DESC`,
        [activeProject.id, userId]
      )
    : [];

  res.json({
    projects,
    activeProject,
    receipts,
    history,
  });
}

export async function exportAssistantDocument(req: Request, res: Response): Promise<void> {
  const { projectName = 'Obra', recipientName = 'Cliente', bodyText = '' } = req.body as {
    projectName?: string;
    recipientName?: string;
    bodyText?: string;
  };

  const escapedBody = String(bodyText)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\n/g, '<br/>');

  const html = `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>Prestação de Contas - ${projectName}</title>
  <style>
    body { font-family: Arial, sans-serif; padding: 36px; color: #2D3436; max-width: 720px; margin: 0 auto; }
    .head { border-bottom: 2px solid #6C5CE7; padding-bottom: 12px; margin-bottom: 20px; }
    .head h1 { margin: 0; font-size: 20px; color: #6C5CE7; }
    .meta { font-size: 12px; color: #636E72; margin-top: 6px; }
    .content { background: #F8F9FA; border: 1px solid #E2E8F0; border-radius: 10px; padding: 20px; line-height: 1.6; font-size: 14px; }
    .foot { margin-top: 24px; font-size: 11px; color: #636E72; }
  </style>
</head>
<body>
  <div class="head">
    <h1>Copiloto de Obra &amp; Imóvel • Documento Auditado</h1>
    <div class="meta">Projeto: ${projectName} | Destinatário: ${recipientName} | Emitido em ${new Date().toLocaleDateString('pt-BR')}</div>
  </div>
  <div class="content">${escapedBody}</div>
  <div class="foot">Gerado por ${req.currentUser!.name} • Operação Auditada IA</div>
</body>
</html>`;

  await saveExportArchive(
    req.currentUser!.id,
    'documento_copiloto_ia.html',
    Buffer.from(html, 'utf-8'),
    'text/html; charset=utf-8'
  );

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="documento_copiloto_ia.html"');
  res.send(html);
}
