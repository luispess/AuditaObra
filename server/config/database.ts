import Database from 'better-sqlite3';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { hashPassword } from '../services/authService.ts';

function resolveDataDirectory(): string {
  if (process.env.SQLITE_DB_DIR) {
    const custom = path.resolve(process.env.SQLITE_DB_DIR);
    try {
      if (!fs.existsSync(custom)) {
        fs.mkdirSync(custom, { recursive: true });
      }
      fs.accessSync(custom, fs.constants.W_OK);
      return custom;
    } catch {
      // fallback to local/tmp if custom SQLITE_DB_DIR is not writable (e.g. /data EACCES)
    }
  }

  // Try local data directory in current working directory (skipped on read-only serverless fs)
  if (!process.env.VERCEL) {
    try {
      const workspaceDataDir = path.resolve(process.cwd(), 'data');
      if (!fs.existsSync(workspaceDataDir)) {
        fs.mkdirSync(workspaceDataDir, { recursive: true });
      }
      fs.accessSync(workspaceDataDir, fs.constants.W_OK);
      return workspaceDataDir;
    } catch {
      // fall through to OS temp directory
    }
  }

  // Fallback to OS temp dir (/tmp/copiloto_data) which is writable in Cloud Run & Vercel
  const tmpDataDir = path.resolve(os.tmpdir(), 'copiloto_data');
  try {
    if (!fs.existsSync(tmpDataDir)) {
      fs.mkdirSync(tmpDataDir, { recursive: true });
    }
    const seedDbPath = path.resolve(process.cwd(), 'data', 'copiloto.db');
    const targetDbPath = path.join(tmpDataDir, 'copiloto.db');
    if (fs.existsSync(seedDbPath) && !fs.existsSync(targetDbPath)) {
      try {
        fs.copyFileSync(seedDbPath, targetDbPath);
      } catch {
        // ignore seed copy failure
      }
    }
    return tmpDataDir;
  } catch {
    return os.tmpdir();
  }
}

const dataDir = resolveDataDirectory();
const dbPath = path.join(dataDir, 'copiloto.db');
const sqlite = new Database(dbPath);
try {
  sqlite.pragma('journal_mode = WAL');
} catch {
  sqlite.pragma('journal_mode = DELETE');
}

export const db = sqlite;

export function initDatabase(): void {
  sqlite.exec(`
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
      niche_id TEXT NOT NULL DEFAULT 'obras_imoveis',
      document_number TEXT DEFAULT '',
      birth_date TEXT DEFAULT '',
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
      forensic_report_json TEXT,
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

  const userCols = sqlite.prepare("PRAGMA table_info('organizations_users')").all() as Array<{ name: string }>;
  if (!userCols.some((c) => c.name === 'niche_id')) {
    sqlite.exec("ALTER TABLE organizations_users ADD COLUMN niche_id TEXT NOT NULL DEFAULT 'obras_imoveis'");
  }
  if (!userCols.some((c) => c.name === 'document_number')) {
    sqlite.exec("ALTER TABLE organizations_users ADD COLUMN document_number TEXT DEFAULT ''");
  }
  if (!userCols.some((c) => c.name === 'birth_date')) {
    sqlite.exec("ALTER TABLE organizations_users ADD COLUMN birth_date TEXT DEFAULT ''");
  }

  const receiptCols = sqlite.prepare("PRAGMA table_info('receipts')").all() as Array<{ name: string }>;
  if (!receiptCols.some((c) => c.name === 'forensic_report_json')) {
    sqlite.exec('ALTER TABLE receipts ADD COLUMN forensic_report_json TEXT');
  }

  // Normalize any direct private R2 S3 API avatar URLs to our authenticated R2 media proxy route
  const usersWithR2Urls = sqlite
    .prepare("SELECT id, avatar_url FROM organizations_users WHERE avatar_url LIKE 'http%/avatars/%'")
    .all() as Array<{ id: string; avatar_url: string }>;
  const updateAvatarStmt = sqlite.prepare('UPDATE organizations_users SET avatar_url = ? WHERE id = ?');
  for (const row of usersWithR2Urls) {
    const m = /(avatars\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(?:png|jpg|jpeg|webp))$/i.exec(
      (row.avatar_url || '').trim()
    );
    if (m) {
      updateAvatarStmt.run(`/api/media/${m[1]}`, row.id);
    }
  }

  seedInitialData();

  // Ensure demo account has a valid CNPJ and initial password hash (without overwriting user changes)
  const demoUser = sqlite
    .prepare('SELECT id, password_hash, document_number FROM organizations_users WHERE id = ?')
    .get('550e8400-e29b-41d4-a716-446655440000') as
    | { id: string; password_hash: string | null; document_number: string | null }
    | undefined;
  if (demoUser) {
    if (!demoUser.password_hash) {
      sqlite
        .prepare('UPDATE organizations_users SET password_hash = ? WHERE id = ?')
        .run(hashPassword('Audita@123'), demoUser.id);
    }
    if (!demoUser.document_number) {
      sqlite
        .prepare('UPDATE organizations_users SET document_number = ? WHERE id = ?')
        .run('04.252.011/0001-10', demoUser.id);
    }
  }
}

function seedInitialData(): void {
  const countRow = sqlite.prepare('SELECT COUNT(*) as cnt FROM organizations_users').get() as { cnt: number };
  if (countRow.cnt > 0) return;

  const now = new Date().toISOString();
  const userId = '550e8400-e29b-41d4-a716-446655440000';

  sqlite.prepare(`
    INSERT INTO organizations_users (
      id, name, email, role, phone, pix_key, org_name,
      xp_total, level, level_xp, next_level_xp, streak_days,
      saved_month, saved_total, hours_saved, notes_organized,
      referral_code, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 3250, 4, 820, 1000, 42, 1150, 3250, 28, 314, 'MARIANA-AUDITIA', ?)
  `).run(
    userId,
    'Mariana Silva',
    'mariana.silva@copilotoobra.com.br',
    'Mestre dos Recibos',
    '(11) 98765-4321',
    'mariana.silva@copilotoobra.com.br',
    'MS Gestão de Obras & Imóveis',
    now
  );

  const proj1 = '11111111-1111-4111-8111-111111111101';
  const proj2 = '11111111-1111-4111-8111-111111111102';
  const proj3 = '11111111-1111-4111-8111-111111111103';

  const insertProj = sqlite.prepare(`
    INSERT INTO projects (id, user_id, name, client_name, category, budget_total, audited_total, audit_pct, pending_count, status, team_count, updated_label, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertProj.run(proj1, userId, 'Obra Apto 102', 'Sr. Cláudio', 'Hidráulica & Elétrica', 15000, 12450, 82, 1, 'ATIVO', 3, 'hoje, 11:30', now);
  insertProj.run(proj2, userId, 'Casa Jardins', 'Dra. Ana', 'Reforma Geral', 20000, 5970, 100, 0, 'OK', 2, 'ontem, 17:15', now);
  insertProj.run(proj3, userId, 'Reforma Studio', 'Carlos', 'Acabamento', 8500, 0, 0, 0, 'AGUARDANDO', 1, 'há 2 dias', now);

  const rec8249 = '82490000-0000-4000-8000-000000008249';
  const rec8248 = '82480000-0000-4000-8000-000000008248';
  const rec8247 = '82470000-0000-4000-8000-000000008247';
  const rec8246 = '82460000-0000-4000-8000-000000008246';
  const rec8245 = '82450000-0000-4000-8000-000000008245';
  const rec8244 = '82440000-0000-4000-8000-000000008244';

  const insertReceipt = sqlite.prepare(`
    INSERT INTO receipts (id, short_code, user_id, project_id, issuer_name, issuer_cnpj, cnpj_status, cnae_valid, receipt_datetime, payment_method, is_scheduled, scheduled_date, category, total_amount, discount_amount, status, doc_summary, file_hash, semantic_hash, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertReceipt.run(rec8249, '#8249', userId, proj1, 'Depósito Central de Materiais Ltda', '12.345.678/0001-90', 'Ativo ✓', 1, '05/12/2026 às 14:32', 'PIX (Chave CNPJ)', 1, '07/12/2026', 'Hidráulica & Elétrica 🛠️', 1240.00, 0, 'PENDENTE', 'Cupom Fiscal + Comprovante PIX', 'hash-8249', 'sem-8249', now);
  insertReceipt.run(rec8248, '#8248', userId, proj1, 'Roberto Pintor', '44.123.890/0001-55', 'Ativo ✓', 1, '04/12/2026 às 16:10', 'PIX Liquidado', 0, null, 'Pintura e Acabamento', 850.00, 0, 'APROVADO', 'Comprovante PIX', 'hash-8248', 'sem-8248', now);
  insertReceipt.run(rec8247, '#8247', userId, proj1, 'Elétrica Silva', '33.987.654/0001-10', 'Ativo ✓', 1, '04/12/2026 às 10:15', 'PIX (Agendado)', 1, '07/12/2026', 'Elétrica', 420.00, 0, 'PENDENTE', 'Comprovante de Agendamento PIX', 'hash-8247', 'sem-8247', now);
  insertReceipt.run(rec8246, '#8246', userId, proj1, 'Depósito Central', '12.345.678/0001-90', 'Ativo ✓', 1, '05/12/2026 às 09:20', 'PIX Liquidado', 0, null, 'Alvenaria', 185.00, 0, 'PENDENTE', 'NF-e Duplicada (03/12 e 05/12)', 'hash-8246', 'sem-cimento-185', now);
  insertReceipt.run(rec8245, '#8245', userId, proj1, 'Souza Elétrica', '23.456.789/0001-12', 'Baixado na Receita Federal', 0, '03/12/2026 às 15:40', 'PIX Liquidado', 0, null, 'Elétrica', 320.00, 0, 'PENDENTE', 'Recibo de Serviço Elétrico', 'hash-8245', 'sem-8245', now);
  insertReceipt.run(rec8244, '#8244', userId, proj2, 'Casa das Tintas Ltda', '11.222.333/0001-44', 'Ativo ✓', 1, '02/12/2026 às 11:00', 'PIX Liquidado', 0, null, 'Pintura', 5970.00, 0, 'APROVADO', 'NF-e Material de Pintura', 'hash-8244', 'sem-8244', now);

  const insertItem = sqlite.prepare(`
    INSERT INTO receipt_items (id, receipt_id, description, simple_description, quantity, unit_price, total_price, has_overprice, overprice_pct, benchmark_price)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertItem.run('item-8249-1', rec8249, '10 un - Tubo PVC Tigre 50mm', '10 tubos hidráulicos Tigre 50mm (água e esgoto)', 10, 32, 320, 0, 0, 320);
  insertItem.run('item-8249-2', rec8249, '05 un - Cimento Votoran CP-II', '5 sacos de cimento uso geral para alvenaria', 5, 39, 195, 0, 0, 190);
  insertItem.run('item-8249-3', rec8249, '02 un - Cabo Flexível 4mm', '2 rolos de fio elétrico flexível 4mm (100m)', 2, 270, 540, 1, 12.5, 480);
  insertItem.run('item-8249-4', rec8249, '01 un - Caixa de Passagem', '1 caixa de inspeção para fiação elétrica', 1, 185, 185, 0, 0, 185);
  insertItem.run('item-8248-1', rec8248, 'Pintura e Acabamento', 'Mão de obra de pintura e acabamento interno', 1, 850, 850, 0, 0, 850);
  insertItem.run('item-8247-1', rec8247, 'Instalação Quadro Elétrico', 'Revisão e instalação de disjuntores no quadro', 1, 420, 420, 0, 0, 420);
  insertItem.run('item-8246-1', rec8246, '05 un - Cimento CP-II 50kg', '5 sacos de cimento CP-II', 5, 37, 185, 0, 0, 185);
  insertItem.run('item-8245-1', rec8245, 'Pontos de Tomada e Iluminação', 'Instalação de pontos elétricos adicionais', 1, 320, 320, 0, 0, 320);
  insertItem.run('item-8244-1', rec8244, 'Tintas Acrílicas e Massa Corrida', 'Kit completo de pintura residencial externa/interna', 1, 5970, 5970, 0, 0, 5970);

  sqlite.prepare(`
    INSERT INTO receipt_comments (id, receipt_id, author_name, author_avatar, comment_text, created_label, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run('cmt-1', rec8249, 'Mariana Silva', '👩🏻‍💼', 'Falar com Depósito Central antes de aprovar o cabo flexível', 'Há 5 min', now);

  const insertDoc = sqlite.prepare(`
    INSERT INTO receipt_documents (id, receipt_id, file_name, file_type, file_size_label, storage_key, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  insertDoc.run('doc-8249-xml', rec8249, 'XML_NFe_8249.xml', 'XML', 'XML • 12 KB', 'seed-xml-8249', now);
  insertDoc.run('doc-8249-pdf', rec8249, 'Comprovante_PIX_Original.pdf', 'PDF', 'PDF • 184 KB', 'seed-pdf-8249', now);

  const insertAlert = sqlite.prepare(`
    INSERT INTO audit_alerts (id, user_id, receipt_id, project_id, alert_type, severity, title, subtitle, forensic_message, amount_at_risk, deviation_pct, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertAlert.run('alt-1001-uuid', userId, rec8247, proj1, 'PIX_AGENDADO', 'danger', 'PIX Agendado (Não Liquidado) • R$ 420,00', 'Prestador: Elétrica Silva • Obra Apto 102 • Agendado p/ 07/12', 'Alerta Forense: Comprovante de agendamento, não foi pago de fato. Risco de cancelamento.', 420.00, 0, 'ABERTO', now);
  insertAlert.run('alt-1002-uuid', userId, rec8246, proj1, 'DUPLICIDADE', 'warning', 'Possível Duplicidade • R$ 185,00', 'Depósito Central • Nota enviada 2x (03/12 e 05/12)', '99% Idênticas: Mesmo valor, data e itens (Cimento CP-II)', 185.00, 0, 'ABERTO', now);
  insertAlert.run('alt-1003-uuid', userId, rec8245, proj1, 'CNPJ_IRREGULAR', 'warning', 'CNPJ Inapto & CNAE Divergente • R$ 320,00', 'Souza Elétrica • CNPJ 23.456.789/0001-12 baixado na Receita Federal', 'Irregular: CNPJ inativo/baixado. Prestador irregular fiscalmente.', 320.00, 0, 'ABERTO', now);
  insertAlert.run('alt-1004-uuid', userId, rec8249, proj1, 'SOBREPRECO', 'warning', 'Alerta de Sobrepreço • +12% (R$ 60,00)', 'Depósito Central • Cabo Flexível 4mm 100m', 'Auditoria Forense: Pago R$ 540,00 vs. Média Regional R$ 480,00', 60.00, 12.5, 'ABERTO', now);

  const insertLog = sqlite.prepare(`
    INSERT INTO audit_trail_logs (id, user_id, receipt_id, project_id, time_label, title, detail, status_type, actor, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertLog.run('trl-1', userId, rec8249, proj1, '14:32', 'Enviado via WhatsApp por Mariana Silva', 'Enviado do número (11) 98765-4321', 'success', 'Mariana Silva', now);
  insertLog.run('trl-2', userId, rec8249, proj1, '14:32', 'Leitura OCR & Validação Receita Federal concluída (3s)', 'CNPJ 12.345.678/0001-90 ativo e regular', 'success', 'Auditor Forense IA', now);
  insertLog.run('trl-3', userId, rec8249, proj1, '14:33', 'Alerta gerado: Comprovante PIX Agendado + Sobrepreço em Cabo Flexível', 'Auditor Forense IA • Requer revisão manual antes de liquidar', 'warning', 'Auditor Forense IA', now);

  const insertMsg = sqlite.prepare(`
    INSERT INTO assistant_messages (id, user_id, project_id, template_key, tone, channel, recipient_name, title, body_text, attached_receipt_ids, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertMsg.run('msg-1', userId, proj1, 'prestacao_contas', 'Formal', 'WhatsApp', 'Sr. Cláudio', '05/12 • Prestação de Contas enviada p/ Sr. Cláudio', 'Via WhatsApp • 8 recibos anexados', JSON.stringify([rec8249, rec8248]), 'Enviado ✓', now);
  insertMsg.run('msg-2', userId, proj1, 'notificar_prestador', 'Firme', 'WhatsApp', 'Souza Elétrica', '03/12 • Cobrança de NF-e enviada p/ Souza Elétrica', 'Solicitação de nota válida', JSON.stringify([rec8245]), 'Aguardando ⏳', now);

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

  sqlite.prepare(`
    INSERT INTO org_rules_and_badges (id, user_id, block_scheduled_pix, check_cnpj_cnae, alert_overprice_above_10, overprice_threshold_pct, detect_personal_items, detect_duplicate_notes, badges_json, challenges_json, rewards_json, updated_at)
    VALUES (?, ?, 1, 1, 1, 10, 1, 1, ?, ?, ?, ?)
  `).run('rules-default', userId, JSON.stringify(badges), JSON.stringify(challenges), JSON.stringify(rewards), now);

  const insertBenchmark = sqlite.prepare(`
    INSERT INTO regional_price_benchmarks (id, keyword, reference_price, unit_label)
    VALUES (?, ?, ?, ?)
  `);
  insertBenchmark.run('bm-1', 'cabo flexivel 4mm', 480.00, '2 rolos 100m');
  insertBenchmark.run('bm-2', 'cimento', 37.00, 'saco 50kg');
  insertBenchmark.run('bm-3', 'tubo pvc', 32.00, 'barra 50mm');
  insertBenchmark.run('bm-4', 'tinta acrilica', 320.00, 'lata 18L');
  insertBenchmark.run('bm-5', 'disjuntor', 45.00, 'unidade');
}
