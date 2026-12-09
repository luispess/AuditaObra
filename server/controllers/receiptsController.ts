import { Request, Response } from 'express';
import crypto from 'crypto';
import { db } from '../config/database.ts';
import { readStoredBuffer, saveUploadedBuffer } from '../config/storage.ts';
import { extractReceiptWithGemini } from '../services/aiExtractionService.ts';
import {
  AuditRuleSet,
  computeFileSha256,
  computeSemanticHash,
  runFullForensicAudit,
} from '../services/forensicAuditService.ts';
import {
  appendAuditTrailLog,
  awardUserXpAndChallenge,
  recalculateProjectMetrics,
} from '../services/gamificationService.ts';

export function listReceipts(req: Request, res: Response): void {
  const userId = req.currentUser!.id;
  const projectId = req.query.projectId as string | undefined;

  const rows = projectId
    ? db
        .prepare(
          `SELECT r.*, p.name as project_name, p.client_name
           FROM receipts r JOIN projects p ON p.id = r.project_id
           WHERE r.user_id = ? AND r.project_id = ? ORDER BY r.created_at DESC`
        )
        .all(userId, projectId)
    : db
        .prepare(
          `SELECT r.*, p.name as project_name, p.client_name
           FROM receipts r JOIN projects p ON p.id = r.project_id
           WHERE r.user_id = ? ORDER BY r.created_at DESC`
        )
        .all(userId);

  res.json({ receipts: rows });
}

export function getReceiptByUuid(req: Request, res: Response): void {
  const userId = req.currentUser!.id;
  const uuid = req.params.uuid;

  const receipt = db
    .prepare(
      `SELECT r.*, p.name as project_name, p.client_name, p.budget_total, p.audited_total
       FROM receipts r
       JOIN projects p ON p.id = r.project_id
       WHERE r.id = ? AND r.user_id = ?`
    )
    .get(uuid, userId) as Record<string, unknown> | undefined;

  if (!receipt) {
    res.status(404).json({ error: 'Recibo não encontrado.' });
    return;
  }

  const items = db.prepare('SELECT * FROM receipt_items WHERE receipt_id = ?').all(uuid);
  const comments = db.prepare('SELECT * FROM receipt_comments WHERE receipt_id = ? ORDER BY created_at ASC').all(uuid);
  const documents = db.prepare('SELECT * FROM receipt_documents WHERE receipt_id = ?').all(uuid);
  const alerts = db.prepare('SELECT * FROM audit_alerts WHERE receipt_id = ? ORDER BY created_at DESC').all(uuid);
  const trailLogs = db
    .prepare('SELECT * FROM audit_trail_logs WHERE receipt_id = ? ORDER BY created_at ASC')
    .all(uuid);

  res.json({
    receipt,
    items,
    comments,
    documents,
    alerts,
    trailLogs,
  });
}

export async function uploadReceipt(req: Request, res: Response): Promise<void> {
  try {
    const userId = req.currentUser!.id;
    const file = req.file;
    const { projectId, manualHint } = (req.body || {}) as { projectId?: string; manualHint?: string };

    if (!file && !manualHint?.trim()) {
      res.status(400).json({ error: 'Envie uma imagem, PDF, XML ou descrição do comprovante.' });
      return;
    }

    const targetProject = (
      projectId
        ? db.prepare('SELECT * FROM projects WHERE id = ? AND user_id = ?').get(projectId, userId)
        : db.prepare('SELECT * FROM projects WHERE user_id = ? ORDER BY created_at ASC LIMIT 1').get(userId)
    ) as { id: string; name: string; client_name: string } | undefined;

    if (!targetProject) {
      res.status(404).json({ error: 'Projeto não encontrado.' });
      return;
    }

    const parsedXml = (req as Request & { parsedXml?: Record<string, unknown> }).parsedXml;
    const parsedXmlText = parsedXml ? JSON.stringify(parsedXml) : undefined;

    const extracted = await extractReceiptWithGemini({
      fileBuffer: file?.buffer,
      mimeType: file?.mimetype,
      filename: file?.originalname,
      parsedXmlText,
      manualHint,
    });

    const receiptId = crypto.randomUUID();
    const shortCode = `#${Math.floor(8250 + Math.random() * 1700)}`;
    const now = new Date().toISOString();

    const fileHash = file
      ? computeFileSha256(file.buffer)
      : computeFileSha256(Buffer.from(`${extracted.issuerCnpj}|${extracted.totalAmount}|${manualHint || now}`));

    const mappedItems = extracted.items.map((it) => ({
      description: it.description,
      simple_description: it.simpleDescription,
      quantity: it.quantity,
      unit_price: it.unitPrice,
      total_price: it.totalPrice,
    }));

    const semanticHash = computeSemanticHash(
      extracted.issuerCnpj,
      extracted.totalAmount,
      extracted.receiptDatetime,
      mappedItems
    );

    const rulesRow = db
      .prepare(
        `SELECT block_scheduled_pix, check_cnpj_cnae, alert_overprice_above_10,
                overprice_threshold_pct, detect_personal_items, detect_duplicate_notes
         FROM org_rules_and_badges WHERE user_id = ?`
      )
      .get(userId) as AuditRuleSet | undefined;

    const rules: AuditRuleSet = rulesRow ?? {
      block_scheduled_pix: 1,
      check_cnpj_cnae: 1,
      alert_overprice_above_10: 1,
      overprice_threshold_pct: 10,
      detect_personal_items: 1,
      detect_duplicate_notes: 1,
    };

    const auditResult = runFullForensicAudit({
      userId,
      receiptId,
      projectName: targetProject.name,
      issuerName: extracted.issuerName,
      issuerCnpj: extracted.issuerCnpj,
      category: extracted.category,
      paymentMethod: extracted.paymentMethod,
      rawText: extracted.rawDetectedText,
      isScheduledFlag: extracted.isScheduled,
      scheduledDate: extracted.scheduledDate,
      totalAmount: extracted.totalAmount,
      discountAmount: extracted.discountAmount,
      fileHash,
      semanticHash,
      items: mappedItems,
      rules,
    });

    const initialStatus = auditResult.alerts.length > 0 ? 'PENDENTE' : 'APROVADO';

    const saveTx = db.transaction(() => {
      db.prepare(`
        INSERT INTO receipts (
          id, short_code, user_id, project_id, issuer_name, issuer_cnpj, cnpj_status, cnae_valid,
          receipt_datetime, payment_method, is_scheduled, scheduled_date, category,
          total_amount, discount_amount, status, doc_summary, file_hash, semantic_hash, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        receiptId,
        shortCode,
        userId,
        targetProject.id,
        extracted.issuerName,
        extracted.issuerCnpj,
        auditResult.cnpjStatus,
        auditResult.cnaeValid,
        extracted.receiptDatetime,
        extracted.paymentMethod,
        auditResult.isScheduled,
        extracted.scheduledDate,
        extracted.category,
        extracted.totalAmount,
        extracted.discountAmount,
        initialStatus,
        extracted.docSummary,
        fileHash,
        semanticHash,
        now
      );

      const insItem = db.prepare(`
        INSERT INTO receipt_items (
          id, receipt_id, description, simple_description, quantity, unit_price, total_price,
          has_overprice, overprice_pct, benchmark_price
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      for (const item of auditResult.auditedItems) {
        insItem.run(
          crypto.randomUUID(),
          receiptId,
          item.description,
          item.simple_description,
          item.quantity,
          item.unit_price,
          item.total_price,
          item.has_overprice,
          item.overprice_pct,
          item.benchmark_price
        );
      }

      if (file) {
        const stored = saveUploadedBuffer(file.buffer, file.originalname);
        const extLabel = file.originalname.split('.').pop()?.toUpperCase() || 'DOC';
        db.prepare(`
          INSERT INTO receipt_documents (id, receipt_id, file_name, file_type, file_size_label, storage_key, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `).run(crypto.randomUUID(), receiptId, file.originalname, extLabel, stored.sizeLabel, stored.storageKey, now);
      }

      const insAlert = db.prepare(`
        INSERT INTO audit_alerts (
          id, user_id, receipt_id, project_id, alert_type, severity, title, subtitle,
          forensic_message, amount_at_risk, deviation_pct, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ABERTO', ?)
      `);

      for (const al of auditResult.alerts) {
        insAlert.run(
          crypto.randomUUID(),
          userId,
          receiptId,
          targetProject.id,
          al.alert_type,
          al.severity,
          al.title,
          al.subtitle,
          al.forensic_message,
          al.amount_at_risk,
          al.deviation_pct,
          now
        );
      }
    });

    saveTx();

    appendAuditTrailLog({
      userId,
      receiptId,
      projectId: targetProject.id,
      title: `Recibo ${shortCode} digitalizado e extraído via Gemini IA`,
      detail: `${extracted.issuerName} • R$ ${extracted.totalAmount.toFixed(2)}`,
      statusType: 'success',
      actor: req.currentUser!.name,
    });

    appendAuditTrailLog({
      userId,
      receiptId,
      projectId: targetProject.id,
      title:
        auditResult.alerts.length > 0
          ? `Auditoria Forense detectou ${auditResult.alerts.length} alerta(s)`
          : 'Auditoria Forense aprovada sem ressalvas',
      detail:
        auditResult.alerts.length > 0
          ? auditResult.alerts.map((a) => a.title).join(' | ')
          : `CNPJ ${extracted.issuerCnpj} (${auditResult.cnpjStatus}) • Soma conferida`,
      statusType: auditResult.alerts.length > 0 ? 'warning' : 'success',
      actor: 'Auditor Forense IA',
    });

    recalculateProjectMetrics(targetProject.id);
    awardUserXpAndChallenge(userId, 50, 'c2', 0, 1);

    res.status(201).json({
      receiptId,
      shortCode,
      alertsCount: auditResult.alerts.length,
      status: initialStatus,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao processar comprovante.';
    const status = message.includes('Limite temporário') || message.includes('alta demanda')
      ? 429
      : message.includes('Não foi possível ler')
      ? 422
      : 500;
    res.status(status).json({ error: message });
  }
}

export function updateReceiptData(req: Request, res: Response): void {
  const userId = req.currentUser!.id;
  const uuid = req.params.uuid;
  const { issuerName, category, projectId, totalAmount } = req.body as {
    issuerName?: string;
    category?: string;
    projectId?: string;
    totalAmount?: number;
  };

  const existing = db
    .prepare('SELECT * FROM receipts WHERE id = ? AND user_id = ?')
    .get(uuid, userId) as { id: string; project_id: string; short_code: string } | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Recibo não encontrado.' });
    return;
  }

  const nextProjectId = projectId || existing.project_id;
  db.prepare(`
    UPDATE receipts
    SET issuer_name = COALESCE(?, issuer_name),
        category = COALESCE(?, category),
        project_id = ?,
        total_amount = COALESCE(?, total_amount)
    WHERE id = ? AND user_id = ?
  `).run(
    issuerName?.trim() || null,
    category?.trim() || null,
    nextProjectId,
    typeof totalAmount === 'number' && !Number.isNaN(totalAmount) ? totalAmount : null,
    uuid,
    userId
  );

  if (projectId && projectId !== existing.project_id) {
    db.prepare('UPDATE audit_alerts SET project_id = ? WHERE receipt_id = ?').run(projectId, uuid);
    recalculateProjectMetrics(existing.project_id);
  }
  recalculateProjectMetrics(nextProjectId);

  appendAuditTrailLog({
    userId,
    receiptId: uuid,
    projectId: nextProjectId,
    title: `Dados do recibo ${existing.short_code} atualizados`,
    detail: `Editado por ${req.currentUser!.name}`,
    statusType: 'success',
    actor: req.currentUser!.name,
  });

  res.json({ ok: true });
}

export function updateReceiptStatus(req: Request, res: Response): void {
  const userId = req.currentUser!.id;
  const uuid = req.params.uuid;
  const { status, note } = req.body as { status?: string; note?: string };

  const allowed = new Set(['APROVADO', 'PENDENTE', 'REPORTADO', 'REJEITADO', 'ENVIADO_CONTADOR']);
  if (!status || !allowed.has(status)) {
    res.status(400).json({ error: 'Status inválido.' });
    return;
  }

  const receipt = db
    .prepare('SELECT * FROM receipts WHERE id = ? AND user_id = ?')
    .get(uuid, userId) as { id: string; project_id: string; short_code: string; total_amount: number } | undefined;

  if (!receipt) {
    res.status(404).json({ error: 'Recibo não encontrado.' });
    return;
  }

  const dbStatus = status === 'ENVIADO_CONTADOR' ? 'APROVADO' : status;
  db.prepare('UPDATE receipts SET status = ? WHERE id = ? AND user_id = ?').run(dbStatus, uuid, userId);

  if (dbStatus === 'APROVADO') {
    db.prepare(
      "UPDATE audit_alerts SET status = 'RESOLVIDO', resolution_action = 'APROVACAO_MANUAL', resolved_at = ? WHERE receipt_id = ? AND status = 'ABERTO'"
    ).run(new Date().toISOString(), uuid);
  }

  appendAuditTrailLog({
    userId,
    receiptId: uuid,
    projectId: receipt.project_id,
    title:
      status === 'ENVIADO_CONTADOR'
        ? `Recibo ${receipt.short_code} enviado para contabilidade`
        : `Status alterado para ${status}`,
    detail: note || `Ação executada por ${req.currentUser!.name} • Valor R$ ${Number(receipt.total_amount).toFixed(2)}`,
    statusType: status === 'REPORTADO' || status === 'REJEITADO' ? 'warning' : 'success',
    actor: req.currentUser!.name,
  });

  recalculateProjectMetrics(receipt.project_id);
  if (dbStatus === 'APROVADO') {
    awardUserXpAndChallenge(userId, 25);
  }

  res.json({ ok: true, status: dbStatus });
}

export function addReceiptComment(req: Request, res: Response): void {
  const userId = req.currentUser!.id;
  const uuid = req.params.uuid;
  const { commentText, attachmentName } = req.body as { commentText?: string; attachmentName?: string };

  if (!commentText?.trim()) {
    res.status(400).json({ error: 'O texto do comentário é obrigatório.' });
    return;
  }

  const receipt = db
    .prepare('SELECT id, project_id FROM receipts WHERE id = ? AND user_id = ?')
    .get(uuid, userId) as { id: string; project_id: string } | undefined;

  if (!receipt) {
    res.status(404).json({ error: 'Recibo não encontrado.' });
    return;
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO receipt_comments (id, receipt_id, author_name, author_avatar, comment_text, attachment_name, created_label, created_at)
    VALUES (?, ?, ?, '👩🏻‍💼', ?, ?, 'Agora', ?)
  `).run(id, uuid, req.currentUser!.name, commentText.trim(), attachmentName || null, now);

  const comment = db.prepare('SELECT * FROM receipt_comments WHERE id = ?').get(id);
  res.status(201).json({ comment });
}

export function downloadReceiptDocument(req: Request, res: Response): void {
  const userId = req.currentUser!.id;
  const { uuid, docId } = req.params;

  const doc = db
    .prepare(
      `SELECT d.* FROM receipt_documents d
       JOIN receipts r ON r.id = d.receipt_id
       WHERE d.id = ? AND d.receipt_id = ? AND r.user_id = ?`
    )
    .get(docId, uuid, userId) as
    | { file_name: string; file_type: string; storage_key: string }
    | undefined;

  if (!doc) {
    res.status(404).json({ error: 'Documento vinculado não encontrado.' });
    return;
  }

  const buffer = readStoredBuffer(doc.storage_key);
  if (!buffer) {
    res.status(404).json({ error: 'Arquivo não encontrado no armazenamento.' });
    return;
  }

  const mimeMap: Record<string, string> = {
    XML: 'application/xml; charset=utf-8',
    PDF: 'application/pdf',
    PNG: 'image/png',
    JPG: 'image/jpeg',
    JPEG: 'image/jpeg',
    WEBP: 'image/webp',
  };

  res.setHeader('Content-Type', mimeMap[doc.file_type.toUpperCase()] || 'application/octet-stream');
  res.setHeader('Content-Disposition', `attachment; filename="${doc.file_name.replace(/"/g, '')}"`);
  res.send(buffer);
}
