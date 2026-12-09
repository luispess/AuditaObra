import { db, pool } from '../../src/db/index.ts';
import { sql } from 'drizzle-orm';
import {
  users,
  projects,
  receipts,
  receiptItems,
  receiptComments,
  receiptDocuments,
  auditAlerts,
  auditTrailLogs,
  assistantMessages,
  orgRulesAndBadges,
  referrals,
  regionalPriceBenchmarks,
  otpChallenges,
} from '../../src/db/schema.ts';

export { db };

/**
 * Initializes PostgreSQL relational tables on Neon and seeds demo data if empty.
 */
export async function initDatabase(): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS organizations_users (
      id TEXT PRIMARY KEY,
      uid TEXT UNIQUE,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      role TEXT NOT NULL,
      phone TEXT NOT NULL,
      pix_key TEXT NOT NULL,
      org_name TEXT NOT NULL,
      xp_total INTEGER NOT NULL DEFAULT 3250,
      level INTEGER NOT NULL DEFAULT 4,
      level_xp INTEGER NOT NULL DEFAULT 820,
      next_level_xp INTEGER NOT NULL DEFAULT 1000,
      streak_days INTEGER NOT NULL DEFAULT 42,
      saved_month REAL NOT NULL DEFAULT 1150,
      saved_total REAL NOT NULL DEFAULT 3250,
      hours_saved INTEGER NOT NULL DEFAULT 28,
      notes_organized INTEGER NOT NULL DEFAULT 314,
      referral_code TEXT NOT NULL,
      password_hash TEXT,
      professional_doc TEXT DEFAULT '',
      pix_type TEXT NOT NULL DEFAULT 'CPF/CNPJ',
      report_signature TEXT DEFAULT '',
      avatar_url TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES organizations_users(id),
      name TEXT NOT NULL,
      client_name TEXT NOT NULL,
      category TEXT NOT NULL,
      budget_total REAL NOT NULL DEFAULT 0,
      audited_total REAL NOT NULL DEFAULT 0,
      audit_pct INTEGER NOT NULL DEFAULT 0,
      pending_count INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'ATIVO',
      team_count INTEGER NOT NULL DEFAULT 1,
      updated_label TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS receipts (
      id TEXT PRIMARY KEY,
      short_code TEXT NOT NULL,
      user_id TEXT NOT NULL REFERENCES organizations_users(id),
      project_id TEXT NOT NULL REFERENCES projects(id),
      issuer_name TEXT NOT NULL,
      issuer_cnpj TEXT NOT NULL,
      cnpj_status TEXT NOT NULL,
      cnae_valid INTEGER NOT NULL DEFAULT 1,
      receipt_datetime TEXT NOT NULL,
      payment_method TEXT NOT NULL,
      is_scheduled INTEGER NOT NULL DEFAULT 0,
      scheduled_date TEXT,
      category TEXT NOT NULL,
      total_amount REAL NOT NULL,
      discount_amount REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'PENDENTE',
      doc_summary TEXT NOT NULL,
      file_hash TEXT NOT NULL,
      semantic_hash TEXT NOT NULL,
      image_url TEXT,
      pix_image_url TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS receipt_items (
      id TEXT PRIMARY KEY,
      receipt_id TEXT NOT NULL REFERENCES receipts(id) ON DELETE CASCADE,
      description TEXT NOT NULL,
      simple_description TEXT NOT NULL,
      quantity REAL NOT NULL DEFAULT 1,
      unit_price REAL NOT NULL DEFAULT 0,
      total_price REAL NOT NULL,
      has_overprice INTEGER NOT NULL DEFAULT 0,
      overprice_pct REAL NOT NULL DEFAULT 0,
      benchmark_price REAL NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS receipt_comments (
      id TEXT PRIMARY KEY,
      receipt_id TEXT NOT NULL REFERENCES receipts(id) ON DELETE CASCADE,
      author_name TEXT NOT NULL,
      author_avatar TEXT NOT NULL,
      comment_text TEXT NOT NULL,
      attachment_name TEXT,
      created_label TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS receipt_documents (
      id TEXT PRIMARY KEY,
      receipt_id TEXT NOT NULL REFERENCES receipts(id) ON DELETE CASCADE,
      file_name TEXT NOT NULL,
      file_type TEXT NOT NULL,
      file_size_label TEXT NOT NULL,
      storage_key TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_alerts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES organizations_users(id),
      receipt_id TEXT NOT NULL REFERENCES receipts(id) ON DELETE CASCADE,
      project_id TEXT NOT NULL REFERENCES projects(id),
      alert_type TEXT NOT NULL,
      severity TEXT NOT NULL,
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL,
      forensic_message TEXT NOT NULL,
      amount_at_risk REAL NOT NULL DEFAULT 0,
      deviation_pct REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'ABERTO',
      resolution_action TEXT,
      created_at TEXT NOT NULL,
      resolved_at TEXT
    );

    CREATE TABLE IF NOT EXISTS audit_trail_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES organizations_users(id),
      receipt_id TEXT,
      project_id TEXT,
      time_label TEXT NOT NULL,
      title TEXT NOT NULL,
      detail TEXT NOT NULL,
      status_type TEXT NOT NULL,
      actor TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS assistant_messages (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES organizations_users(id),
      project_id TEXT NOT NULL,
      template_key TEXT NOT NULL,
      tone TEXT NOT NULL,
      channel TEXT NOT NULL,
      recipient_name TEXT NOT NULL,
      title TEXT NOT NULL,
      body_text TEXT NOT NULL,
      attached_receipt_ids TEXT NOT NULL,
      status TEXT NOT NULL,
      scheduled_for TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS org_rules_and_badges (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES organizations_users(id),
      block_scheduled_pix INTEGER NOT NULL DEFAULT 1,
      check_cnpj_cnae INTEGER NOT NULL DEFAULT 1,
      alert_overprice_above_10 INTEGER NOT NULL DEFAULT 1,
      overprice_threshold_pct REAL NOT NULL DEFAULT 10,
      detect_personal_items INTEGER NOT NULL DEFAULT 1,
      detect_duplicate_notes INTEGER NOT NULL DEFAULT 1,
      badges_json TEXT NOT NULL,
      challenges_json TEXT NOT NULL,
      rewards_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS referrals (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES organizations_users(id),
      colleague_name TEXT NOT NULL,
      colleague_contact TEXT NOT NULL,
      referral_code TEXT NOT NULL,
      xp_awarded INTEGER NOT NULL DEFAULT 200,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS regional_price_benchmarks (
      id TEXT PRIMARY KEY,
      keyword TEXT NOT NULL,
      reference_price REAL NOT NULL,
      unit_label TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS otp_challenges (
      id TEXT PRIMARY KEY,
      channel TEXT NOT NULL,
      contact_normalized TEXT NOT NULL,
      contact_display TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT NOT NULL,
      consumed_at TEXT,
      created_at TEXT NOT NULL
    );
  `);

  await seedInitialData();
}

async function seedInitialData(): Promise<void> {
  const existing = await db.select({ id: users.id }).from(users).limit(1);
  if (existing.length > 0) return;

  const now = new Date().toISOString();
  const userId = '550e8400-e29b-41d4-a716-446655440000';

  await db.insert(users).values({
    id: userId,
    name: 'Mariana Silva',
    email: 'mariana.silva@copilotoobra.com.br',
    role: 'Mestre dos Recibos',
    phone: '(11) 98765-4321',
    pixKey: 'mariana.silva@copilotoobra.com.br',
    orgName: 'MS Gestão de Obras & Imóveis',
    xpTotal: 3250,
    level: 4,
    levelXp: 820,
    nextLevelXp: 1000,
    streakDays: 42,
    savedMonth: 1150,
    savedTotal: 3250,
    hoursSaved: 28,
    notesOrganized: 314,
    referralCode: 'MARIANA-AUDITIA',
    createdAt: now,
  });

  const proj1 = '11111111-1111-4111-8111-111111111101';
  const proj2 = '11111111-1111-4111-8111-111111111102';
  const proj3 = '11111111-1111-4111-8111-111111111103';

  await db.insert(projects).values([
    { id: proj1, userId, name: 'Obra Apto 102', clientName: 'Sr. Cláudio', category: 'Hidráulica & Elétrica', budgetTotal: 15000, auditedTotal: 12450, auditPct: 82, pendingCount: 1, status: 'ATIVO', teamCount: 3, updatedLabel: 'hoje, 11:30', createdAt: now },
    { id: proj2, userId, name: 'Casa Jardins', clientName: 'Dra. Ana', category: 'Reforma Geral', budgetTotal: 20000, auditedTotal: 5970, auditPct: 100, pendingCount: 0, status: 'OK', teamCount: 2, updatedLabel: 'ontem, 17:15', createdAt: now },
    { id: proj3, userId, name: 'Reforma Studio', clientName: 'Carlos', category: 'Acabamento', budgetTotal: 8500, auditedTotal: 0, auditPct: 0, pendingCount: 0, status: 'AGUARDANDO', teamCount: 1, updatedLabel: 'há 2 dias', createdAt: now },
  ]);

  const rec8249 = '82490000-0000-4000-8000-000000008249';
  const rec8248 = '82480000-0000-4000-8000-000000008248';
  const rec8247 = '82470000-0000-4000-8000-000000008247';
  const rec8246 = '82460000-0000-4000-8000-000000008246';
  const rec8245 = '82450000-0000-4000-8000-000000008245';
  const rec8244 = '82440000-0000-4000-8000-000000008244';

  await db.insert(receipts).values([
    { id: rec8249, shortCode: '#8249', userId, projectId: proj1, issuerName: 'Depósito Central de Materiais Ltda', issuerCnpj: '12.345.678/0001-90', cnpjStatus: 'Ativo ✓', cnaeValid: 1, receiptDatetime: '05/12/2026 às 14:32', paymentMethod: 'PIX (Chave CNPJ)', isScheduled: 1, scheduledDate: '07/12/2026', category: 'Hidráulica & Elétrica 🛠️', totalAmount: 1240.00, discountAmount: 0, status: 'PENDENTE', docSummary: 'Cupom Fiscal + Comprovante PIX', fileHash: 'hash-8249', semanticHash: 'sem-8249', createdAt: now },
    { id: rec8248, shortCode: '#8248', userId, projectId: proj1, issuerName: 'Roberto Pintor', issuerCnpj: '44.123.890/0001-55', cnpjStatus: 'Ativo ✓', cnaeValid: 1, receiptDatetime: '04/12/2026 às 16:10', paymentMethod: 'PIX Liquidado', isScheduled: 0, scheduledDate: null, category: 'Pintura e Acabamento', totalAmount: 850.00, discountAmount: 0, status: 'APROVADO', docSummary: 'Comprovante PIX', fileHash: 'hash-8248', semanticHash: 'sem-8248', createdAt: now },
    { id: rec8247, shortCode: '#8247', userId, projectId: proj1, issuerName: 'Elétrica Silva', issuerCnpj: '33.987.654/0001-10', cnpjStatus: 'Ativo ✓', cnaeValid: 1, receiptDatetime: '04/12/2026 às 10:15', paymentMethod: 'PIX (Agendado)', isScheduled: 1, scheduledDate: '07/12/2026', category: 'Elétrica', totalAmount: 420.00, discountAmount: 0, status: 'PENDENTE', docSummary: 'Comprovante de Agendamento PIX', fileHash: 'hash-8247', semanticHash: 'sem-8247', createdAt: now },
    { id: rec8246, shortCode: '#8246', userId, projectId: proj1, issuerName: 'Depósito Central', issuerCnpj: '12.345.678/0001-90', cnpjStatus: 'Ativo ✓', cnaeValid: 1, receiptDatetime: '05/12/2026 às 09:20', paymentMethod: 'PIX Liquidado', isScheduled: 0, scheduledDate: null, category: 'Alvenaria', totalAmount: 185.00, discountAmount: 0, status: 'PENDENTE', docSummary: 'NF-e Duplicada (03/12 e 05/12)', fileHash: 'hash-8246', semanticHash: 'sem-cimento-185', createdAt: now },
    { id: rec8245, shortCode: '#8245', userId, projectId: proj1, issuerName: 'Souza Elétrica', issuerCnpj: '23.456.789/0001-12', cnpjStatus: 'Baixado na Receita Federal', cnaeValid: 0, receiptDatetime: '03/12/2026 às 15:40', paymentMethod: 'PIX Liquidado', isScheduled: 0, scheduledDate: null, category: 'Elétrica', totalAmount: 320.00, discountAmount: 0, status: 'PENDENTE', docSummary: 'Recibo de Serviço Elétrico', fileHash: 'hash-8245', semanticHash: 'sem-8245', createdAt: now },
    { id: rec8244, shortCode: '#8244', userId, projectId: proj2, issuerName: 'Casa das Tintas Ltda', issuerCnpj: '11.222.333/0001-44', cnpjStatus: 'Ativo ✓', cnaeValid: 1, receiptDatetime: '02/12/2026 às 11:00', paymentMethod: 'PIX Liquidado', isScheduled: 0, scheduledDate: null, category: 'Pintura', totalAmount: 5970.00, discountAmount: 0, status: 'APROVADO', docSummary: 'NF-e Material de Pintura', fileHash: 'hash-8244', semanticHash: 'sem-8244', createdAt: now },
  ]);

  await db.insert(receiptItems).values([
    { id: 'item-8249-1', receiptId: rec8249, description: '10 un - Tubo PVC Tigre 50mm', simpleDescription: '10 tubos hidráulicos Tigre 50mm (água e esgoto)', quantity: 10, unitPrice: 32, totalPrice: 320, hasOverprice: 0, overpricePct: 0, benchmarkPrice: 320 },
    { id: 'item-8249-2', receiptId: rec8249, description: '05 un - Cimento Votoran CP-II', simpleDescription: '5 sacos de cimento uso geral para alvenaria', quantity: 5, unitPrice: 39, totalPrice: 195, hasOverprice: 0, overpricePct: 0, benchmarkPrice: 190 },
    { id: 'item-8249-3', receiptId: rec8249, description: '02 un - Cabo Flexível 4mm', simpleDescription: '2 rolos de fio elétrico flexível 4mm (100m)', quantity: 2, unitPrice: 270, totalPrice: 540, hasOverprice: 1, overpricePct: 12.5, benchmarkPrice: 480 },
    { id: 'item-8249-4', receiptId: rec8249, description: '01 un - Caixa de Passagem', simpleDescription: '1 caixa de inspeção para fiação elétrica', quantity: 1, unitPrice: 185, totalPrice: 185, hasOverprice: 0, overpricePct: 0, benchmarkPrice: 185 },
    { id: 'item-8248-1', receiptId: rec8248, description: 'Pintura e Acabamento', simpleDescription: 'Mão de obra de pintura e acabamento interno', quantity: 1, unitPrice: 850, totalPrice: 850, hasOverprice: 0, overpricePct: 0, benchmarkPrice: 850 },
    { id: 'item-8247-1', receiptId: rec8247, description: 'Instalação Quadro Elétrico', simpleDescription: 'Revisão e instalação de disjuntores no quadro', quantity: 1, unitPrice: 420, totalPrice: 420, hasOverprice: 0, overpricePct: 0, benchmarkPrice: 420 },
    { id: 'item-8246-1', receiptId: rec8246, description: '05 un - Cimento CP-II 50kg', simpleDescription: '5 sacos de cimento CP-II', quantity: 5, unitPrice: 37, totalPrice: 185, hasOverprice: 0, overpricePct: 0, benchmarkPrice: 185 },
    { id: 'item-8245-1', receiptId: rec8245, description: 'Pontos de Tomada e Iluminação', simpleDescription: 'Instalação de pontos elétricos adicionais', quantity: 1, unitPrice: 320, totalPrice: 320, hasOverprice: 0, overpricePct: 0, benchmarkPrice: 320 },
    { id: 'item-8244-1', receiptId: rec8244, description: 'Tintas Acrílicas e Massa Corrida', simpleDescription: 'Kit completo de pintura residencial externa/interna', quantity: 1, unitPrice: 5970, totalPrice: 5970, hasOverprice: 0, overpricePct: 0, benchmarkPrice: 5970 },
  ]);

  await db.insert(receiptComments).values({
    id: 'cmt-1',
    receiptId: rec8249,
    authorName: 'Mariana Silva',
    authorAvatar: '👩🏻‍💼',
    commentText: 'Falar com Depósito Central antes de aprovar o cabo flexível',
    createdLabel: 'Há 5 min',
    createdAt: now,
  });

  await db.insert(receiptDocuments).values([
    { id: 'doc-8249-xml', receiptId: rec8249, fileName: 'XML_NFe_8249.xml', fileType: 'XML', fileSizeLabel: 'XML • 12 KB', storageKey: 'seed-xml-8249', createdAt: now },
    { id: 'doc-8249-pdf', receiptId: rec8249, fileName: 'Comprovante_PIX_Original.pdf', fileType: 'PDF', fileSizeLabel: 'PDF • 184 KB', storageKey: 'seed-pdf-8249', createdAt: now },
  ]);

  await db.insert(auditAlerts).values([
    { id: 'alt-1001-uuid', userId, receiptId: rec8247, projectId: proj1, alertType: 'PIX_AGENDADO', severity: 'danger', title: 'PIX Agendado (Não Liquidado) • R$ 420,00', subtitle: 'Prestador: Elétrica Silva • Obra Apto 102 • Agendado p/ 07/12', forensicMessage: 'Alerta Forense: Comprovante de agendamento, não foi pago de fato. Risco de cancelamento.', amountAtRisk: 420.00, deviationPct: 0, status: 'ABERTO', createdAt: now },
    { id: 'alt-1002-uuid', userId, receiptId: rec8246, projectId: proj1, alertType: 'DUPLICIDADE', severity: 'warning', title: 'Possível Duplicidade • R$ 185,00', subtitle: 'Depósito Central • Nota enviada 2x (03/12 e 05/12)', forensicMessage: '99% Idênticas: Mesmo valor, data e itens (Cimento CP-II)', amountAtRisk: 185.00, deviationPct: 0, status: 'ABERTO', createdAt: now },
    { id: 'alt-1003-uuid', userId, receiptId: rec8245, projectId: proj1, alertType: 'CNPJ_IRREGULAR', severity: 'warning', title: 'CNPJ Inapto & CNAE Divergente • R$ 320,00', subtitle: 'Souza Elétrica • CNPJ 23.456.789/0001-12 baixado na Receita Federal', forensicMessage: 'Irregular: CNPJ inativo/baixado. Prestador irregular fiscalmente.', amountAtRisk: 320.00, deviationPct: 0, status: 'ABERTO', createdAt: now },
    { id: 'alt-1004-uuid', userId, receiptId: rec8249, projectId: proj1, alertType: 'SOBREPRECO', severity: 'warning', title: 'Alerta de Sobrepreço • +12% (R$ 60,00)', subtitle: 'Depósito Central • Cabo Flexível 4mm 100m', forensicMessage: 'Auditoria Forense: Pago R$ 540,00 vs. Média Regional R$ 480,00', amountAtRisk: 60.00, deviationPct: 12.5, status: 'ABERTO', createdAt: now },
  ]);

  await db.insert(auditTrailLogs).values([
    { id: 'trl-1', userId, receiptId: rec8249, projectId: proj1, timeLabel: '14:32', title: 'Enviado via WhatsApp por Mariana Silva', detail: 'Enviado do número (11) 98765-4321', statusType: 'success', actor: 'Mariana Silva', createdAt: now },
    { id: 'trl-2', userId, receiptId: rec8249, projectId: proj1, timeLabel: '14:32', title: 'Leitura OCR & Validação Receita Federal concluída (3s)', detail: 'CNPJ 12.345.678/0001-90 ativo e regular', statusType: 'success', actor: 'Auditor Forense IA', createdAt: now },
    { id: 'trl-3', userId, receiptId: rec8249, projectId: proj1, timeLabel: '14:33', title: 'Alerta gerado: Comprovante PIX Agendado + Sobrepreço em Cabo Flexível', detail: 'Auditor Forense IA • Requer revisão manual antes de liquidar', statusType: 'warning', actor: 'Auditor Forense IA', createdAt: now },
  ]);

  await db.insert(assistantMessages).values([
    { id: 'msg-1', userId, projectId: proj1, templateKey: 'prestacao_contas', tone: 'Formal', channel: 'WhatsApp', recipientName: 'Sr. Cláudio', title: '05/12 • Prestação de Contas enviada p/ Sr. Cláudio', bodyText: 'Via WhatsApp • 8 recibos anexados', attachedReceiptIds: JSON.stringify([rec8249, rec8248]), status: 'Enviado ✓', createdAt: now },
    { id: 'msg-2', userId, projectId: proj1, templateKey: 'notificar_prestador', tone: 'Firme', channel: 'WhatsApp', recipientName: 'Souza Elétrica', title: '03/12 • Cobrança de NF-e enviada p/ Souza Elétrica', bodyText: 'Solicitação de nota válida', attachedReceiptIds: JSON.stringify([rec8245]), status: 'Aguardando ⏳', createdAt: now },
  ]);

  const badges = [
    { id: 'b1', title: 'Olho Clínico', desc: 'Pegou 1º PIX Agendado', icon: 'fa-trophy', color: 'gold', unlocked: true, statusLabel: 'Concluído ✓' },
    { id: 'b2', title: 'Nota 1000', desc: '100 notas sem erros', icon: 'fa-shield-alt', color: 'gold', unlocked: true, statusLabel: 'Concluído ✓' },
    { id: 'b3', title: 'Sempre em Dia', desc: '4 semanas sem atrasos', icon: 'fa-rocket', color: 'blue', unlocked: true, statusLabel: 'Concluído ✓' },
    { id: 'b4', title: 'Mestre do Zap', desc: '50 relatórios via WhatsApp', icon: 'fa-star', color: 'gold', unlocked: true, statusLabel: 'Concluído ✓' },
    { id: 'b5', title: 'Auditor Sênior', desc: 'Evitar R$ 5k em fraudes', icon: 'fa-lock', color: 'gray', unlocked: false, statusLabel: 'Bloqueado' },
    { id: 'b6', title: 'Multitarefa', desc: '10 projetos simultâneos', icon: 'fa-lock', color: 'gray', unlocked: false, statusLabel: 'Bloqueado' },
  ];

  const challenges = [
    { id: 'c1', emoji: '🕵️', title: 'Caçador de Fraudes', desc: 'Detecte ou revise 3 inconsistências da IA', rewardText: 'Completado! +150 XP 🎉', current: 3, target: 3, completed: true, barColor: 'green' },
    { id: 'c2', emoji: '📄', title: 'Scanner Turbo', desc: 'Digitalize 15 notas/PIX na mesma semana', rewardText: '80% • +100 XP', current: 12, target: 15, completed: false, barColor: 'blue' },
    { id: 'c3', emoji: '✍️', title: 'Comunicador de Elite', desc: 'Envie 5 prestações de contas aprovadas', rewardText: '80% • +120 XP', current: 4, target: 5, completed: false, barColor: 'blue' },
  ];

  const rewards = [
    { id: 'r1', theme: 'r1', icon: 'fa-ticket-alt', title: '15% OFF no Plano Anual', desc: 'Desbloqueado por Streak de 30 days', status: 'Resgatado ✓', unlocked: true },
    { id: 'r2', theme: 'r2', icon: 'fa-user-tie', title: '1h de Mentoria Contábil Grátis', desc: 'Desbloqueie no Nível 5 • Falta 180 XP', progress: 82, unlocked: false },
    { id: 'r3', theme: 'r3', icon: 'fa-certificate', title: 'Selo Digital "Operação Auditada IA"', desc: 'Insira no seu site/WhatsApp', downloadable: true, unlocked: true },
  ];

  await db.insert(orgRulesAndBadges).values({
    id: 'rules-default',
    userId,
    blockScheduledPix: 1,
    checkCnpjCnae: 1,
    alertOverpriceAbove10: 1,
    overpriceThresholdPct: 10,
    detectPersonalItems: 1,
    detectDuplicateNotes: 1,
    badgesJson: JSON.stringify(badges),
    challengesJson: JSON.stringify(challenges),
    rewardsJson: JSON.stringify(rewards),
    updatedAt: now,
  });

  await db.insert(regionalPriceBenchmarks).values([
    { id: 'bm-1', keyword: 'cabo flexivel 4mm', referencePrice: 480.00, unitLabel: '2 rolos 100m' },
    { id: 'bm-2', keyword: 'cimento', referencePrice: 37.00, unitLabel: 'saco 50kg' },
    { id: 'bm-3', keyword: 'tubo pvc', referencePrice: 32.00, unitLabel: 'barra 50mm' },
    { id: 'bm-4', keyword: 'tinta acrilica', referencePrice: 320.00, unitLabel: 'lata 18L' },
    { id: 'bm-5', keyword: 'disjuntor', referencePrice: 45.00, unitLabel: 'unidade' },
  ]);
}
