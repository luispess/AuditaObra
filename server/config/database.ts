import { createRequire } from 'module';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { Pool, PoolClient, QueryResultRow } from 'pg';
import { hashPassword } from '../services/authService.ts';

export interface DbClient {
  query<T extends QueryResultRow = Record<string, unknown>>(
    sql: string,
    params?: unknown[]
  ): Promise<{ rows: T[]; rowCount: number }>;
  queryOne<T extends QueryResultRow = Record<string, unknown>>(
    sql: string,
    params?: unknown[]
  ): Promise<T | undefined>;
  queryAll<T extends QueryResultRow = Record<string, unknown>>(
    sql: string,
    params?: unknown[]
  ): Promise<T[]>;
  execute(sql: string, params?: unknown[]): Promise<{ rowCount: number }>;
}

const connectionString = (
  process.env.DATABASE_URL ||
  process.env.POSTGRES_URL ||
  process.env.NEON_DATABASE_URL ||
  process.env.PG_CONNECTION_STRING ||
  ''
).trim();

function shouldEnableSsl(connStr: string): boolean {
  if (!connStr) return false;
  if (/sslmode=disable/i.test(connStr)) return false;
  if (/localhost|127\.0\.0\.1/i.test(connStr) && !/sslmode=require/i.test(connStr)) return false;
  return true;
}

export const pool: Pool | null = connectionString
  ? new Pool({
      connectionString,
      ssl: shouldEnableSsl(connectionString) ? { rejectUnauthorized: false } : false,
      max: process.env.VERCEL ? 5 : 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 20_000,
    })
  : null;

if (pool) {
  pool.on('error', (err) => {
    console.error('[DB Pool] Erro inesperado no cliente PostgreSQL:', err.message);
  });
}

export function isPostgresActive(): boolean {
  return Boolean(pool);
}

export function getPool(): Pool | null {
  return pool;
}

// ============================================================================
// Fallback local SQLite (apenas quando DATABASE_URL não está configurada)
// ============================================================================
interface SqliteStmtLike {
  all: (...params: unknown[]) => unknown[];
  get: (...params: unknown[]) => unknown;
  run: (...params: unknown[]) => { changes: number };
}

interface SqliteDbLike {
  pragma: (sql: string) => unknown;
  exec: (sql: string) => void;
  prepare: (sql: string) => SqliteStmtLike;
  transaction: <T>(fn: () => T) => () => T;
}

let sqliteInstance: SqliteDbLike | null = null;

function resolveLocalDataDirectory(): string {
  if (process.env.SQLITE_DB_DIR) {
    const custom = path.resolve(process.env.SQLITE_DB_DIR);
    try {
      if (!fs.existsSync(custom)) fs.mkdirSync(custom, { recursive: true });
      fs.accessSync(custom, fs.constants.W_OK);
      return custom;
    } catch {
      // fallback to workspace or tmp
    }
  }

  if (!process.env.VERCEL) {
    try {
      const workspaceDataDir = path.resolve(process.cwd(), 'data');
      if (!fs.existsSync(workspaceDataDir)) fs.mkdirSync(workspaceDataDir, { recursive: true });
      fs.accessSync(workspaceDataDir, fs.constants.W_OK);
      return workspaceDataDir;
    } catch {
      // fallback to OS temp directory
    }
  }

  const tmpDataDir = path.resolve(os.tmpdir(), 'copiloto_data');
  try {
    if (!fs.existsSync(tmpDataDir)) fs.mkdirSync(tmpDataDir, { recursive: true });
    const seedDbPath = path.resolve(process.cwd(), 'data', 'copiloto.db');
    const targetDbPath = path.join(tmpDataDir, 'copiloto.db');
    if (fs.existsSync(seedDbPath) && !fs.existsSync(targetDbPath)) {
      try {
        fs.copyFileSync(seedDbPath, targetDbPath);
      } catch {
        // ignore copy error
      }
    }
    return tmpDataDir;
  } catch {
    return os.tmpdir();
  }
}

function getSqliteFallback(): SqliteDbLike {
  if (sqliteInstance) return sqliteInstance;
  const req = createRequire(import.meta.url);
  const Database = req('better-sqlite3') as new (file: string) => SqliteDbLike;
  const dataDir = resolveLocalDataDirectory();
  const dbPath = path.join(dataDir, 'copiloto.db');
  const instance = new Database(dbPath);
  try {
    instance.pragma('journal_mode = WAL');
  } catch {
    instance.pragma('journal_mode = DELETE');
  }
  sqliteInstance = instance;
  return instance;
}

function convertPgSqlToSqlite(sql: string, params: unknown[]): { sql: string; params: unknown[] } {
  const mappedParams: unknown[] = [];
  let out = '';
  let inSingleQuote = false;

  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'") {
      if (inSingleQuote && sql[i + 1] === "'") {
        out += "''";
        i++;
        continue;
      }
      inSingleQuote = !inSingleQuote;
      out += ch;
      continue;
    }
    if (!inSingleQuote && ch === '$') {
      const match = /^\$(\d+)/.exec(sql.slice(i));
      if (match) {
        const idx = Number(match[1]) - 1;
        mappedParams.push(params[idx]);
        out += '?';
        i += match[0].length - 1;
        continue;
      }
    }
    out += ch;
  }

  return { sql: out, params: mappedParams };
}

function wrapPgClient(client: Pool | PoolClient): DbClient {
  return {
    async query<T extends QueryResultRow = Record<string, unknown>>(
      sql: string,
      params: unknown[] = []
    ): Promise<{ rows: T[]; rowCount: number }> {
      const result = await client.query<T>(sql, params);
      return {
        rows: result.rows,
        rowCount: result.rowCount ?? result.rows.length,
      };
    },
    async queryOne<T extends QueryResultRow = Record<string, unknown>>(
      sql: string,
      params: unknown[] = []
    ): Promise<T | undefined> {
      const result = await client.query<T>(sql, params);
      return result.rows[0];
    },
    async queryAll<T extends QueryResultRow = Record<string, unknown>>(
      sql: string,
      params: unknown[] = []
    ): Promise<T[]> {
      const result = await client.query<T>(sql, params);
      return result.rows;
    },
    async execute(sql: string, params: unknown[] = []): Promise<{ rowCount: number }> {
      const result = await client.query(sql, params);
      return { rowCount: result.rowCount ?? 0 };
    },
  };
}

function wrapSqliteClient(sqlite: SqliteDbLike): DbClient {
  return {
    async query<T extends QueryResultRow = Record<string, unknown>>(
      sql: string,
      params: unknown[] = []
    ): Promise<{ rows: T[]; rowCount: number }> {
      const converted = convertPgSqlToSqlite(sql, params);
      const trimmed = converted.sql.trim();
      const isReader = /^(SELECT|WITH|PRAGMA)\b/i.test(trimmed) || /\bRETURNING\b/i.test(trimmed);
      const stmt = sqlite.prepare(converted.sql);
      if (isReader) {
        const rows = stmt.all(...converted.params) as T[];
        return { rows, rowCount: rows.length };
      }
      const info = stmt.run(...converted.params);
      return { rows: [], rowCount: info.changes };
    },
    async queryOne<T extends QueryResultRow = Record<string, unknown>>(
      sql: string,
      params: unknown[] = []
    ): Promise<T | undefined> {
      const converted = convertPgSqlToSqlite(sql, params);
      return sqlite.prepare(converted.sql).get(...converted.params) as T | undefined;
    },
    async queryAll<T extends QueryResultRow = Record<string, unknown>>(
      sql: string,
      params: unknown[] = []
    ): Promise<T[]> {
      const converted = convertPgSqlToSqlite(sql, params);
      return sqlite.prepare(converted.sql).all(...converted.params) as T[];
    },
    async execute(sql: string, params: unknown[] = []): Promise<{ rowCount: number }> {
      const converted = convertPgSqlToSqlite(sql, params);
      const info = sqlite.prepare(converted.sql).run(...converted.params);
      return { rowCount: info.changes };
    },
  };
}

function getRootClient(): DbClient {
  if (pool) {
    return wrapPgClient(pool);
  }
  return wrapSqliteClient(getSqliteFallback());
}

// ============================================================================
// Helpers async públicos para Controllers e Services
// ============================================================================
export async function query<T extends QueryResultRow = Record<string, unknown>>(
  sql: string,
  params: unknown[] = []
): Promise<{ rows: T[]; rowCount: number }> {
  return getRootClient().query<T>(sql, params);
}

export async function queryOne<T extends QueryResultRow = Record<string, unknown>>(
  sql: string,
  params: unknown[] = []
): Promise<T | undefined> {
  return getRootClient().queryOne<T>(sql, params);
}

export async function queryAll<T extends QueryResultRow = Record<string, unknown>>(
  sql: string,
  params: unknown[] = []
): Promise<T[]> {
  return getRootClient().queryAll<T>(sql, params);
}

export async function execute(sql: string, params: unknown[] = []): Promise<{ rowCount: number }> {
  return getRootClient().execute(sql, params);
}

export async function withTransaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T> {
  if (pool) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(wrapPgClient(client));
      await client.query('COMMIT');
      return result;
    } catch (err) {
      try {
        await client.query('ROLLBACK');
      } catch {
        // ignore rollback error
      }
      throw err;
    } finally {
      client.release();
    }
  }

  const sqlite = getSqliteFallback();
  const txClient = wrapSqliteClient(sqlite);
  sqlite.exec('BEGIN IMMEDIATE');
  try {
    const result = await fn(txClient);
    sqlite.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      sqlite.exec('ROLLBACK');
    } catch {
      // ignore rollback error
    }
    throw err;
  }
}

export const db = {
  pool,
  isPostgresActive,
  query,
  queryOne,
  queryAll,
  execute,
  withTransaction,
};

// ============================================================================
// Schema DDL (PostgreSQL / Neon compatível) & Inicialização
// ============================================================================
interface SchemaTypeMap {
  orgUserIdType: 'TEXT' | 'UUID';
  projectIdType: 'TEXT' | 'UUID';
  receiptIdType: 'TEXT' | 'UUID';
  itemIdType: 'TEXT' | 'UUID';
  commentIdType: 'TEXT' | 'UUID';
  docIdType: 'TEXT' | 'UUID';
  alertIdType: 'TEXT' | 'UUID';
  trailIdType: 'TEXT' | 'UUID';
  msgIdType: 'TEXT' | 'UUID';
  rulesIdType: 'TEXT' | 'UUID';
  referralIdType: 'TEXT' | 'UUID';
  benchmarkIdType: 'TEXT' | 'UUID';
  otpIdType: 'TEXT' | 'UUID';
}

function buildSchemaStatements(types: SchemaTypeMap): string[] {
  return [
    `CREATE TABLE IF NOT EXISTS organizations_users (
      id ${types.orgUserIdType} PRIMARY KEY,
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
      saved_month DOUBLE PRECISION NOT NULL DEFAULT 1150,
      saved_total DOUBLE PRECISION NOT NULL DEFAULT 3250,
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
    )`,

    `CREATE TABLE IF NOT EXISTS projects (
      id ${types.projectIdType} PRIMARY KEY,
      user_id ${types.orgUserIdType} NOT NULL REFERENCES organizations_users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      client_name TEXT NOT NULL,
      category TEXT NOT NULL,
      budget_total DOUBLE PRECISION NOT NULL DEFAULT 0,
      audited_total DOUBLE PRECISION NOT NULL DEFAULT 0,
      audit_pct INTEGER NOT NULL DEFAULT 0,
      pending_count INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'ATIVO',
      team_count INTEGER NOT NULL DEFAULT 1,
      updated_label TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`,

    `CREATE TABLE IF NOT EXISTS receipts (
      id ${types.receiptIdType} PRIMARY KEY,
      short_code TEXT NOT NULL,
      user_id ${types.orgUserIdType} NOT NULL REFERENCES organizations_users(id) ON DELETE CASCADE,
      project_id ${types.projectIdType} NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      issuer_name TEXT NOT NULL,
      issuer_cnpj TEXT NOT NULL,
      cnpj_status TEXT NOT NULL,
      cnae_valid INTEGER NOT NULL DEFAULT 1,
      receipt_datetime TEXT NOT NULL,
      payment_method TEXT NOT NULL,
      is_scheduled INTEGER NOT NULL DEFAULT 0,
      scheduled_date TEXT,
      category TEXT NOT NULL,
      total_amount DOUBLE PRECISION NOT NULL,
      discount_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'PENDENTE',
      doc_summary TEXT NOT NULL,
      file_hash TEXT NOT NULL,
      semantic_hash TEXT NOT NULL,
      image_url TEXT,
      pix_image_url TEXT,
      forensic_report_json TEXT,
      created_at TEXT NOT NULL
    )`,

    `CREATE TABLE IF NOT EXISTS receipt_items (
      id ${types.itemIdType} PRIMARY KEY,
      receipt_id ${types.receiptIdType} NOT NULL REFERENCES receipts(id) ON DELETE CASCADE,
      description TEXT NOT NULL,
      simple_description TEXT NOT NULL,
      quantity DOUBLE PRECISION NOT NULL DEFAULT 1,
      unit_price DOUBLE PRECISION NOT NULL DEFAULT 0,
      total_price DOUBLE PRECISION NOT NULL,
      has_overprice INTEGER NOT NULL DEFAULT 0,
      overprice_pct DOUBLE PRECISION NOT NULL DEFAULT 0,
      benchmark_price DOUBLE PRECISION NOT NULL DEFAULT 0
    )`,

    `CREATE TABLE IF NOT EXISTS receipt_comments (
      id ${types.commentIdType} PRIMARY KEY,
      receipt_id ${types.receiptIdType} NOT NULL REFERENCES receipts(id) ON DELETE CASCADE,
      author_name TEXT NOT NULL,
      author_avatar TEXT NOT NULL,
      comment_text TEXT NOT NULL,
      attachment_name TEXT,
      created_label TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`,

    `CREATE TABLE IF NOT EXISTS receipt_documents (
      id ${types.docIdType} PRIMARY KEY,
      receipt_id ${types.receiptIdType} NOT NULL REFERENCES receipts(id) ON DELETE CASCADE,
      file_name TEXT NOT NULL,
      file_type TEXT NOT NULL,
      file_size_label TEXT NOT NULL,
      storage_key TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`,

    `CREATE TABLE IF NOT EXISTS audit_alerts (
      id ${types.alertIdType} PRIMARY KEY,
      user_id ${types.orgUserIdType} NOT NULL REFERENCES organizations_users(id) ON DELETE CASCADE,
      receipt_id ${types.receiptIdType} NOT NULL REFERENCES receipts(id) ON DELETE CASCADE,
      project_id ${types.projectIdType} NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      alert_type TEXT NOT NULL,
      severity TEXT NOT NULL,
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL,
      forensic_message TEXT NOT NULL,
      amount_at_risk DOUBLE PRECISION NOT NULL DEFAULT 0,
      deviation_pct DOUBLE PRECISION NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'ABERTO',
      resolution_action TEXT,
      created_at TEXT NOT NULL,
      resolved_at TEXT
    )`,

    `CREATE TABLE IF NOT EXISTS audit_trail_logs (
      id ${types.trailIdType} PRIMARY KEY,
      user_id ${types.orgUserIdType} NOT NULL REFERENCES organizations_users(id) ON DELETE CASCADE,
      receipt_id ${types.receiptIdType},
      project_id ${types.projectIdType},
      time_label TEXT NOT NULL,
      title TEXT NOT NULL,
      detail TEXT NOT NULL,
      status_type TEXT NOT NULL,
      actor TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`,

    `CREATE TABLE IF NOT EXISTS assistant_messages (
      id ${types.msgIdType} PRIMARY KEY,
      user_id ${types.orgUserIdType} NOT NULL REFERENCES organizations_users(id) ON DELETE CASCADE,
      project_id ${types.projectIdType} NOT NULL,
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
    )`,

    `CREATE TABLE IF NOT EXISTS org_rules_and_badges (
      id ${types.rulesIdType} PRIMARY KEY,
      user_id ${types.orgUserIdType} NOT NULL REFERENCES organizations_users(id) ON DELETE CASCADE,
      block_scheduled_pix INTEGER NOT NULL DEFAULT 1,
      check_cnpj_cnae INTEGER NOT NULL DEFAULT 1,
      alert_overprice_above_10 INTEGER NOT NULL DEFAULT 1,
      overprice_threshold_pct DOUBLE PRECISION NOT NULL DEFAULT 10,
      detect_personal_items INTEGER NOT NULL DEFAULT 1,
      detect_duplicate_notes INTEGER NOT NULL DEFAULT 1,
      badges_json TEXT NOT NULL,
      challenges_json TEXT NOT NULL,
      rewards_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,

    `CREATE TABLE IF NOT EXISTS referrals (
      id ${types.referralIdType} PRIMARY KEY,
      user_id ${types.orgUserIdType} NOT NULL REFERENCES organizations_users(id) ON DELETE CASCADE,
      colleague_name TEXT NOT NULL,
      colleague_contact TEXT NOT NULL,
      referral_code TEXT NOT NULL,
      xp_awarded INTEGER NOT NULL DEFAULT 200,
      created_at TEXT NOT NULL
    )`,

    `CREATE TABLE IF NOT EXISTS regional_price_benchmarks (
      id ${types.benchmarkIdType} PRIMARY KEY,
      keyword TEXT NOT NULL,
      reference_price DOUBLE PRECISION NOT NULL,
      unit_label TEXT NOT NULL
    )`,

    `CREATE TABLE IF NOT EXISTS otp_challenges (
      id ${types.otpIdType} PRIMARY KEY,
      channel TEXT NOT NULL,
      contact_normalized TEXT NOT NULL,
      contact_display TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT NOT NULL,
      consumed_at TEXT,
      created_at TEXT NOT NULL
    )`,

    `CREATE TABLE IF NOT EXISTS revoked_tokens (
      jti TEXT PRIMARY KEY,
      expires_at BIGINT NOT NULL
    )`,
  ];
}

const INDEX_STATEMENTS: string[] = [
  `CREATE INDEX IF NOT EXISTS idx_projects_user_id ON projects(user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_receipts_user_id ON receipts(user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_receipts_project_id ON receipts(project_id)`,
  `CREATE INDEX IF NOT EXISTS idx_audit_alerts_user_status ON audit_alerts(user_id, status)`,
  `CREATE INDEX IF NOT EXISTS idx_audit_trail_user_id ON audit_trail_logs(user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_otp_lookup ON otp_challenges(channel, contact_normalized)`,
  `CREATE INDEX IF NOT EXISTS idx_revoked_tokens_exp ON revoked_tokens(expires_at)`,
];

const DEFAULT_TEXT_SCHEMA_TYPES: SchemaTypeMap = {
  orgUserIdType: 'TEXT',
  projectIdType: 'TEXT',
  receiptIdType: 'TEXT',
  itemIdType: 'TEXT',
  commentIdType: 'TEXT',
  docIdType: 'TEXT',
  alertIdType: 'TEXT',
  trailIdType: 'TEXT',
  msgIdType: 'TEXT',
  rulesIdType: 'TEXT',
  referralIdType: 'TEXT',
  benchmarkIdType: 'TEXT',
  otpIdType: 'TEXT',
};

async function applySchemaMigrations(): Promise<void> {
  if (pool) {
    const colMeta = await pool.query<{
      table_name: string;
      column_name: string;
      data_type: string;
      is_nullable: string;
      column_default: string | null;
    }>(
      `SELECT table_name, column_name, data_type, is_nullable, column_default
       FROM information_schema.columns
       WHERE table_schema = 'public'`
    );

    const existingCols = new Map<string, string>();
    const existingColMeta: Array<{
      table_name: string;
      column_name: string;
      data_type: string;
      is_nullable: string;
      column_default: string | null;
    }> = [];
    for (const row of colMeta.rows) {
      const dt = String(row.data_type).toLowerCase();
      existingCols.set(`${row.table_name}.${row.column_name}`, dt);
      existingColMeta.push({ ...row, data_type: dt });
    }

    const resolveIdType = (table: string, fallback: 'TEXT' | 'UUID'): 'TEXT' | 'UUID' => {
      const dt = existingCols.get(`${table}.id`);
      if (dt === 'uuid') return 'UUID';
      if (dt) return 'TEXT';
      return fallback;
    };

    const orgUserIdType = resolveIdType('organizations_users', 'TEXT');
    const projectIdType = resolveIdType('projects', orgUserIdType);
    const receiptIdType = resolveIdType('receipts', orgUserIdType);

    const schemaStatements = buildSchemaStatements({
      orgUserIdType,
      projectIdType,
      receiptIdType,
      itemIdType: resolveIdType('receipt_items', receiptIdType),
      commentIdType: resolveIdType('receipt_comments', receiptIdType),
      docIdType: resolveIdType('receipt_documents', receiptIdType),
      alertIdType: resolveIdType('audit_alerts', orgUserIdType),
      trailIdType: resolveIdType('audit_trail_logs', orgUserIdType),
      msgIdType: resolveIdType('assistant_messages', orgUserIdType),
      rulesIdType: resolveIdType('org_rules_and_badges', orgUserIdType),
      referralIdType: resolveIdType('referrals', orgUserIdType),
      benchmarkIdType: resolveIdType('regional_price_benchmarks', orgUserIdType),
      otpIdType: resolveIdType('otp_challenges', orgUserIdType),
    });

    for (const stmt of schemaStatements) {
      await pool.query(stmt);
    }

    const pgMigrations = [
      // organizations_users
      `ALTER TABLE organizations_users ADD COLUMN IF NOT EXISTS uid TEXT`,
      `ALTER TABLE organizations_users ADD COLUMN IF NOT EXISTS name TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE organizations_users ADD COLUMN IF NOT EXISTS email TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE organizations_users ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'Gestor'`,
      `ALTER TABLE organizations_users ADD COLUMN IF NOT EXISTS phone TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE organizations_users ADD COLUMN IF NOT EXISTS pix_key TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE organizations_users ADD COLUMN IF NOT EXISTS org_name TEXT NOT NULL DEFAULT 'Copiloto'`,
      `ALTER TABLE organizations_users ADD COLUMN IF NOT EXISTS xp_total INTEGER NOT NULL DEFAULT 3250`,
      `ALTER TABLE organizations_users ADD COLUMN IF NOT EXISTS level INTEGER NOT NULL DEFAULT 4`,
      `ALTER TABLE organizations_users ADD COLUMN IF NOT EXISTS level_xp INTEGER NOT NULL DEFAULT 820`,
      `ALTER TABLE organizations_users ADD COLUMN IF NOT EXISTS next_level_xp INTEGER NOT NULL DEFAULT 1000`,
      `ALTER TABLE organizations_users ADD COLUMN IF NOT EXISTS streak_days INTEGER NOT NULL DEFAULT 42`,
      `ALTER TABLE organizations_users ADD COLUMN IF NOT EXISTS saved_month DOUBLE PRECISION NOT NULL DEFAULT 1150`,
      `ALTER TABLE organizations_users ADD COLUMN IF NOT EXISTS saved_total DOUBLE PRECISION NOT NULL DEFAULT 3250`,
      `ALTER TABLE organizations_users ADD COLUMN IF NOT EXISTS hours_saved INTEGER NOT NULL DEFAULT 28`,
      `ALTER TABLE organizations_users ADD COLUMN IF NOT EXISTS notes_organized INTEGER NOT NULL DEFAULT 314`,
      `ALTER TABLE organizations_users ADD COLUMN IF NOT EXISTS referral_code TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE organizations_users ADD COLUMN IF NOT EXISTS password_hash TEXT`,
      `ALTER TABLE organizations_users ADD COLUMN IF NOT EXISTS professional_doc TEXT DEFAULT ''`,
      `ALTER TABLE organizations_users ADD COLUMN IF NOT EXISTS pix_type TEXT NOT NULL DEFAULT 'CPF/CNPJ'`,
      `ALTER TABLE organizations_users ADD COLUMN IF NOT EXISTS report_signature TEXT DEFAULT ''`,
      `ALTER TABLE organizations_users ADD COLUMN IF NOT EXISTS avatar_url TEXT DEFAULT ''`,
      `ALTER TABLE organizations_users ADD COLUMN IF NOT EXISTS niche_id TEXT NOT NULL DEFAULT 'obras_imoveis'`,
      `ALTER TABLE organizations_users ADD COLUMN IF NOT EXISTS document_number TEXT DEFAULT ''`,
      `ALTER TABLE organizations_users ADD COLUMN IF NOT EXISTS birth_date TEXT DEFAULT ''`,
      `ALTER TABLE organizations_users ADD COLUMN IF NOT EXISTS created_at TEXT NOT NULL DEFAULT ''`,

      // projects
      `ALTER TABLE projects ADD COLUMN IF NOT EXISTS user_id ${orgUserIdType}`,
      `ALTER TABLE projects ADD COLUMN IF NOT EXISTS name TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE projects ADD COLUMN IF NOT EXISTS client_name TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE projects ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE projects ADD COLUMN IF NOT EXISTS budget_total DOUBLE PRECISION NOT NULL DEFAULT 0`,
      `ALTER TABLE projects ADD COLUMN IF NOT EXISTS audited_total DOUBLE PRECISION NOT NULL DEFAULT 0`,
      `ALTER TABLE projects ADD COLUMN IF NOT EXISTS audit_pct INTEGER NOT NULL DEFAULT 0`,
      `ALTER TABLE projects ADD COLUMN IF NOT EXISTS pending_count INTEGER NOT NULL DEFAULT 0`,
      `ALTER TABLE projects ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'ATIVO'`,
      `ALTER TABLE projects ADD COLUMN IF NOT EXISTS team_count INTEGER NOT NULL DEFAULT 1`,
      `ALTER TABLE projects ADD COLUMN IF NOT EXISTS updated_label TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE projects ADD COLUMN IF NOT EXISTS created_at TEXT NOT NULL DEFAULT ''`,

      // receipts
      `ALTER TABLE receipts ADD COLUMN IF NOT EXISTS short_code TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE receipts ADD COLUMN IF NOT EXISTS user_id ${orgUserIdType}`,
      `ALTER TABLE receipts ADD COLUMN IF NOT EXISTS project_id ${projectIdType}`,
      `ALTER TABLE receipts ADD COLUMN IF NOT EXISTS issuer_name TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE receipts ADD COLUMN IF NOT EXISTS issuer_cnpj TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE receipts ADD COLUMN IF NOT EXISTS cnpj_status TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE receipts ADD COLUMN IF NOT EXISTS cnae_valid INTEGER NOT NULL DEFAULT 1`,
      `ALTER TABLE receipts ADD COLUMN IF NOT EXISTS receipt_datetime TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE receipts ADD COLUMN IF NOT EXISTS payment_method TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE receipts ADD COLUMN IF NOT EXISTS is_scheduled INTEGER NOT NULL DEFAULT 0`,
      `ALTER TABLE receipts ADD COLUMN IF NOT EXISTS scheduled_date TEXT`,
      `ALTER TABLE receipts ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE receipts ADD COLUMN IF NOT EXISTS total_amount DOUBLE PRECISION NOT NULL DEFAULT 0`,
      `ALTER TABLE receipts ADD COLUMN IF NOT EXISTS discount_amount DOUBLE PRECISION NOT NULL DEFAULT 0`,
      `ALTER TABLE receipts ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'PENDENTE'`,
      `ALTER TABLE receipts ADD COLUMN IF NOT EXISTS doc_summary TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE receipts ADD COLUMN IF NOT EXISTS file_hash TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE receipts ADD COLUMN IF NOT EXISTS semantic_hash TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE receipts ADD COLUMN IF NOT EXISTS image_url TEXT`,
      `ALTER TABLE receipts ADD COLUMN IF NOT EXISTS pix_image_url TEXT`,
      `ALTER TABLE receipts ADD COLUMN IF NOT EXISTS forensic_report_json TEXT`,
      `ALTER TABLE receipts ADD COLUMN IF NOT EXISTS created_at TEXT NOT NULL DEFAULT ''`,

      // receipt_items
      `ALTER TABLE receipt_items ADD COLUMN IF NOT EXISTS receipt_id ${receiptIdType}`,
      `ALTER TABLE receipt_items ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE receipt_items ADD COLUMN IF NOT EXISTS simple_description TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE receipt_items ADD COLUMN IF NOT EXISTS quantity DOUBLE PRECISION NOT NULL DEFAULT 1`,
      `ALTER TABLE receipt_items ADD COLUMN IF NOT EXISTS unit_price DOUBLE PRECISION NOT NULL DEFAULT 0`,
      `ALTER TABLE receipt_items ADD COLUMN IF NOT EXISTS total_price DOUBLE PRECISION NOT NULL DEFAULT 0`,
      `ALTER TABLE receipt_items ADD COLUMN IF NOT EXISTS has_overprice INTEGER NOT NULL DEFAULT 0`,
      `ALTER TABLE receipt_items ADD COLUMN IF NOT EXISTS overprice_pct DOUBLE PRECISION NOT NULL DEFAULT 0`,
      `ALTER TABLE receipt_items ADD COLUMN IF NOT EXISTS benchmark_price DOUBLE PRECISION NOT NULL DEFAULT 0`,

      // receipt_comments
      `ALTER TABLE receipt_comments ADD COLUMN IF NOT EXISTS receipt_id ${receiptIdType}`,
      `ALTER TABLE receipt_comments ADD COLUMN IF NOT EXISTS author_name TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE receipt_comments ADD COLUMN IF NOT EXISTS author_avatar TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE receipt_comments ADD COLUMN IF NOT EXISTS comment_text TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE receipt_comments ADD COLUMN IF NOT EXISTS attachment_name TEXT`,
      `ALTER TABLE receipt_comments ADD COLUMN IF NOT EXISTS created_label TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE receipt_comments ADD COLUMN IF NOT EXISTS created_at TEXT NOT NULL DEFAULT ''`,

      // receipt_documents
      `ALTER TABLE receipt_documents ADD COLUMN IF NOT EXISTS receipt_id ${receiptIdType}`,
      `ALTER TABLE receipt_documents ADD COLUMN IF NOT EXISTS file_name TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE receipt_documents ADD COLUMN IF NOT EXISTS file_type TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE receipt_documents ADD COLUMN IF NOT EXISTS file_size_label TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE receipt_documents ADD COLUMN IF NOT EXISTS storage_key TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE receipt_documents ADD COLUMN IF NOT EXISTS created_at TEXT NOT NULL DEFAULT ''`,

      // audit_alerts
      `ALTER TABLE audit_alerts ADD COLUMN IF NOT EXISTS user_id ${orgUserIdType}`,
      `ALTER TABLE audit_alerts ADD COLUMN IF NOT EXISTS receipt_id ${receiptIdType}`,
      `ALTER TABLE audit_alerts ADD COLUMN IF NOT EXISTS project_id ${projectIdType}`,
      `ALTER TABLE audit_alerts ADD COLUMN IF NOT EXISTS alert_type TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE audit_alerts ADD COLUMN IF NOT EXISTS severity TEXT NOT NULL DEFAULT 'warning'`,
      `ALTER TABLE audit_alerts ADD COLUMN IF NOT EXISTS title TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE audit_alerts ADD COLUMN IF NOT EXISTS subtitle TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE audit_alerts ADD COLUMN IF NOT EXISTS forensic_message TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE audit_alerts ADD COLUMN IF NOT EXISTS amount_at_risk DOUBLE PRECISION NOT NULL DEFAULT 0`,
      `ALTER TABLE audit_alerts ADD COLUMN IF NOT EXISTS deviation_pct DOUBLE PRECISION NOT NULL DEFAULT 0`,
      `ALTER TABLE audit_alerts ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'ABERTO'`,
      `ALTER TABLE audit_alerts ADD COLUMN IF NOT EXISTS resolution_action TEXT`,
      `ALTER TABLE audit_alerts ADD COLUMN IF NOT EXISTS created_at TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE audit_alerts ADD COLUMN IF NOT EXISTS resolved_at TEXT`,

      // audit_trail_logs
      `ALTER TABLE audit_trail_logs ADD COLUMN IF NOT EXISTS user_id ${orgUserIdType}`,
      `ALTER TABLE audit_trail_logs ADD COLUMN IF NOT EXISTS receipt_id ${receiptIdType}`,
      `ALTER TABLE audit_trail_logs ADD COLUMN IF NOT EXISTS project_id ${projectIdType}`,
      `ALTER TABLE audit_trail_logs ADD COLUMN IF NOT EXISTS time_label TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE audit_trail_logs ADD COLUMN IF NOT EXISTS title TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE audit_trail_logs ADD COLUMN IF NOT EXISTS detail TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE audit_trail_logs ADD COLUMN IF NOT EXISTS status_type TEXT NOT NULL DEFAULT 'info'`,
      `ALTER TABLE audit_trail_logs ADD COLUMN IF NOT EXISTS actor TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE audit_trail_logs ADD COLUMN IF NOT EXISTS created_at TEXT NOT NULL DEFAULT ''`,

      // assistant_messages
      `ALTER TABLE assistant_messages ADD COLUMN IF NOT EXISTS user_id ${orgUserIdType}`,
      `ALTER TABLE assistant_messages ADD COLUMN IF NOT EXISTS project_id ${projectIdType}`,
      `ALTER TABLE assistant_messages ADD COLUMN IF NOT EXISTS template_key TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE assistant_messages ADD COLUMN IF NOT EXISTS tone TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE assistant_messages ADD COLUMN IF NOT EXISTS channel TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE assistant_messages ADD COLUMN IF NOT EXISTS recipient_name TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE assistant_messages ADD COLUMN IF NOT EXISTS title TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE assistant_messages ADD COLUMN IF NOT EXISTS body_text TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE assistant_messages ADD COLUMN IF NOT EXISTS attached_receipt_ids TEXT NOT NULL DEFAULT '[]'`,
      `ALTER TABLE assistant_messages ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE assistant_messages ADD COLUMN IF NOT EXISTS scheduled_for TEXT`,
      `ALTER TABLE assistant_messages ADD COLUMN IF NOT EXISTS created_at TEXT NOT NULL DEFAULT ''`,

      // org_rules_and_badges
      `ALTER TABLE org_rules_and_badges ADD COLUMN IF NOT EXISTS user_id ${orgUserIdType}`,
      `ALTER TABLE org_rules_and_badges ADD COLUMN IF NOT EXISTS block_scheduled_pix INTEGER NOT NULL DEFAULT 1`,
      `ALTER TABLE org_rules_and_badges ADD COLUMN IF NOT EXISTS check_cnpj_cnae INTEGER NOT NULL DEFAULT 1`,
      `ALTER TABLE org_rules_and_badges ADD COLUMN IF NOT EXISTS alert_overprice_above_10 INTEGER NOT NULL DEFAULT 1`,
      `ALTER TABLE org_rules_and_badges ADD COLUMN IF NOT EXISTS overprice_threshold_pct DOUBLE PRECISION NOT NULL DEFAULT 10`,
      `ALTER TABLE org_rules_and_badges ADD COLUMN IF NOT EXISTS detect_personal_items INTEGER NOT NULL DEFAULT 1`,
      `ALTER TABLE org_rules_and_badges ADD COLUMN IF NOT EXISTS detect_duplicate_notes INTEGER NOT NULL DEFAULT 1`,
      `ALTER TABLE org_rules_and_badges ADD COLUMN IF NOT EXISTS badges_json TEXT NOT NULL DEFAULT '[]'`,
      `ALTER TABLE org_rules_and_badges ADD COLUMN IF NOT EXISTS challenges_json TEXT NOT NULL DEFAULT '[]'`,
      `ALTER TABLE org_rules_and_badges ADD COLUMN IF NOT EXISTS rewards_json TEXT NOT NULL DEFAULT '[]'`,
      `ALTER TABLE org_rules_and_badges ADD COLUMN IF NOT EXISTS updated_at TEXT NOT NULL DEFAULT ''`,

      // referrals
      `ALTER TABLE referrals ADD COLUMN IF NOT EXISTS user_id ${orgUserIdType}`,
      `ALTER TABLE referrals ADD COLUMN IF NOT EXISTS colleague_name TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE referrals ADD COLUMN IF NOT EXISTS colleague_contact TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE referrals ADD COLUMN IF NOT EXISTS referral_code TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE referrals ADD COLUMN IF NOT EXISTS xp_awarded INTEGER NOT NULL DEFAULT 200`,
      `ALTER TABLE referrals ADD COLUMN IF NOT EXISTS created_at TEXT NOT NULL DEFAULT ''`,

      // regional_price_benchmarks
      `ALTER TABLE regional_price_benchmarks ADD COLUMN IF NOT EXISTS keyword TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE regional_price_benchmarks ADD COLUMN IF NOT EXISTS reference_price DOUBLE PRECISION NOT NULL DEFAULT 0`,
      `ALTER TABLE regional_price_benchmarks ADD COLUMN IF NOT EXISTS unit_label TEXT NOT NULL DEFAULT ''`,

      // otp_challenges
      `ALTER TABLE otp_challenges ADD COLUMN IF NOT EXISTS channel TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE otp_challenges ADD COLUMN IF NOT EXISTS contact_normalized TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE otp_challenges ADD COLUMN IF NOT EXISTS contact_display TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE otp_challenges ADD COLUMN IF NOT EXISTS code_hash TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE otp_challenges ADD COLUMN IF NOT EXISTS attempts INTEGER NOT NULL DEFAULT 0`,
      `ALTER TABLE otp_challenges ADD COLUMN IF NOT EXISTS expires_at TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE otp_challenges ADD COLUMN IF NOT EXISTS consumed_at TEXT`,
      `ALTER TABLE otp_challenges ADD COLUMN IF NOT EXISTS created_at TEXT NOT NULL DEFAULT ''`,

      // revoked_tokens
      `ALTER TABLE revoked_tokens ADD COLUMN IF NOT EXISTS expires_at BIGINT NOT NULL DEFAULT 0`,
    ];

    for (const migration of pgMigrations) {
      await pool.query(migration);
    }

    // Relax any legacy NOT NULL columns (without defaults) left over from an older schema
    const expectedColsByTable: Record<string, Set<string>> = {
      organizations_users: new Set(['id', 'uid', 'name', 'email', 'role', 'phone', 'pix_key', 'org_name', 'xp_total', 'level', 'level_xp', 'next_level_xp', 'streak_days', 'saved_month', 'saved_total', 'hours_saved', 'notes_organized', 'referral_code', 'password_hash', 'professional_doc', 'pix_type', 'report_signature', 'avatar_url', 'niche_id', 'document_number', 'birth_date', 'created_at']),
      projects: new Set(['id', 'user_id', 'name', 'client_name', 'category', 'budget_total', 'audited_total', 'audit_pct', 'pending_count', 'status', 'team_count', 'updated_label', 'created_at']),
      receipts: new Set(['id', 'short_code', 'user_id', 'project_id', 'issuer_name', 'issuer_cnpj', 'cnpj_status', 'cnae_valid', 'receipt_datetime', 'payment_method', 'is_scheduled', 'scheduled_date', 'category', 'total_amount', 'discount_amount', 'status', 'doc_summary', 'file_hash', 'semantic_hash', 'image_url', 'pix_image_url', 'forensic_report_json', 'created_at']),
      receipt_items: new Set(['id', 'receipt_id', 'description', 'simple_description', 'quantity', 'unit_price', 'total_price', 'has_overprice', 'overprice_pct', 'benchmark_price']),
      receipt_comments: new Set(['id', 'receipt_id', 'author_name', 'author_avatar', 'comment_text', 'attachment_name', 'created_label', 'created_at']),
      receipt_documents: new Set(['id', 'receipt_id', 'file_name', 'file_type', 'file_size_label', 'storage_key', 'created_at']),
      audit_alerts: new Set(['id', 'user_id', 'receipt_id', 'project_id', 'alert_type', 'severity', 'title', 'subtitle', 'forensic_message', 'amount_at_risk', 'deviation_pct', 'status', 'resolution_action', 'created_at', 'resolved_at']),
      audit_trail_logs: new Set(['id', 'user_id', 'receipt_id', 'project_id', 'time_label', 'title', 'detail', 'status_type', 'actor', 'created_at']),
      assistant_messages: new Set(['id', 'user_id', 'project_id', 'template_key', 'tone', 'channel', 'recipient_name', 'title', 'body_text', 'attached_receipt_ids', 'status', 'scheduled_for', 'created_at']),
      org_rules_and_badges: new Set(['id', 'user_id', 'block_scheduled_pix', 'check_cnpj_cnae', 'alert_overprice_above_10', 'overprice_threshold_pct', 'detect_personal_items', 'detect_duplicate_notes', 'badges_json', 'challenges_json', 'rewards_json', 'updated_at']),
      referrals: new Set(['id', 'user_id', 'colleague_name', 'colleague_contact', 'referral_code', 'xp_awarded', 'created_at']),
      regional_price_benchmarks: new Set(['id', 'keyword', 'reference_price', 'unit_label']),
      otp_challenges: new Set(['id', 'channel', 'contact_normalized', 'contact_display', 'code_hash', 'attempts', 'expires_at', 'consumed_at', 'created_at']),
      revoked_tokens: new Set(['jti', 'expires_at']),
    };

    const boolFlagDefaults: Record<string, number> = {
      'receipts.cnae_valid': 1,
      'receipts.is_scheduled': 0,
      'receipt_items.has_overprice': 0,
      'org_rules_and_badges.block_scheduled_pix': 1,
      'org_rules_and_badges.check_cnpj_cnae': 1,
      'org_rules_and_badges.alert_overprice_above_10': 1,
      'org_rules_and_badges.detect_personal_items': 1,
      'org_rules_and_badges.detect_duplicate_notes': 1,
    };

    for (const col of existingColMeta) {
      const expectedSet = expectedColsByTable[col.table_name];
      if (!expectedSet) continue;

      if (!expectedSet.has(col.column_name) && col.is_nullable === 'NO' && col.column_default === null) {
        await pool.query(
          `ALTER TABLE "${col.table_name}" ALTER COLUMN "${col.column_name}" DROP NOT NULL`
        );
      }

      const flagKey = `${col.table_name}.${col.column_name}`;
      if (col.data_type === 'boolean' && flagKey in boolFlagDefaults) {
        const defVal = boolFlagDefaults[flagKey];
        await pool.query(
          `ALTER TABLE "${col.table_name}" ALTER COLUMN "${col.column_name}" DROP DEFAULT, ALTER COLUMN "${col.column_name}" TYPE INTEGER USING (CASE WHEN "${col.column_name}" THEN 1 ELSE 0 END), ALTER COLUMN "${col.column_name}" SET DEFAULT ${defVal}`
        );
      }
    }

    const expectedFkTargets: Record<string, Set<string>> = {
      projects: new Set(['organizations_users.id']),
      receipts: new Set(['organizations_users.id', 'projects.id']),
      receipt_items: new Set(['receipts.id']),
      receipt_comments: new Set(['receipts.id']),
      receipt_documents: new Set(['receipts.id']),
      audit_alerts: new Set(['organizations_users.id', 'receipts.id', 'projects.id']),
      audit_trail_logs: new Set(['organizations_users.id', 'receipts.id', 'projects.id']),
      assistant_messages: new Set(['organizations_users.id', 'projects.id']),
      org_rules_and_badges: new Set(['organizations_users.id']),
      referrals: new Set(['organizations_users.id']),
    };

    const fkRows = await pool.query<{
      conname: string;
      table_name: string;
      ref_table: string;
      ref_col: string;
    }>(
      `SELECT con.conname,
              rel.relname AS table_name,
              ref.relname AS ref_table,
              att.attname AS ref_col
       FROM pg_constraint con
       JOIN pg_class rel ON rel.oid = con.conrelid
       JOIN pg_class ref ON ref.oid = con.confrelid
       JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
       JOIN pg_attribute att ON att.attrelid = ref.oid AND att.attnum = con.confkey[1]
       WHERE nsp.nspname = 'public' AND con.contype = 'f'`
    );

    for (const fk of fkRows.rows) {
      const allowed = expectedFkTargets[fk.table_name];
      if (!allowed) continue;
      if (!allowed.has(`${fk.ref_table}.${fk.ref_col}`)) {
        await pool.query(
          `ALTER TABLE "${fk.table_name}" DROP CONSTRAINT IF EXISTS "${fk.conname}"`
        );
      }
    }

    await pool.query(`UPDATE organizations_users SET uid = NULL WHERE uid = ''`);
    await pool.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS idx_org_users_uid ON organizations_users(uid) WHERE uid IS NOT NULL`
    );

    for (const idxStmt of INDEX_STATEMENTS) {
      await pool.query(idxStmt);
    }
    return;
  }

  const sqlite = getSqliteFallback();
  for (const stmt of buildSchemaStatements(DEFAULT_TEXT_SCHEMA_TYPES)) {
    sqlite.exec(stmt);
  }
  for (const idxStmt of INDEX_STATEMENTS) {
    sqlite.exec(idxStmt);
  }

  const userCols = sqlite.prepare("PRAGMA table_info('organizations_users')").all() as Array<{ name: string }>;
  if (!userCols.some((c) => c.name === 'uid')) {
    sqlite.exec('ALTER TABLE organizations_users ADD COLUMN uid TEXT');
  }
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
}

export async function initDatabase(): Promise<void> {
  await applySchemaMigrations();

  // Normaliza URLs diretas privadas do R2 S3 API para nossa rota proxy autenticada
  const usersWithR2Urls = await queryAll<{ id: string; avatar_url: string }>(
    "SELECT id, avatar_url FROM organizations_users WHERE avatar_url LIKE 'http%/avatars/%'"
  );

  for (const row of usersWithR2Urls) {
    const match = /(avatars\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(?:png|jpg|jpeg|webp))$/i.exec(
      (row.avatar_url || '').trim()
    );
    if (match) {
      await execute('UPDATE organizations_users SET avatar_url = $1 WHERE id = $2', [
        `/api/media/${match[1]}`,
        row.id,
      ]);
    }
  }

  await seedInitialData();

  // Garante que a conta demo tenha CNPJ válido e senha inicial sem sobrescrever alterações do usuário
  const demoUser = await queryOne<{
    id: string;
    password_hash: string | null;
    document_number: string | null;
  }>('SELECT id, password_hash, document_number FROM organizations_users WHERE id = $1', [
    '550e8400-e29b-41d4-a716-446655440000',
  ]);

  if (demoUser) {
    if (!demoUser.password_hash) {
      await execute('UPDATE organizations_users SET password_hash = $1 WHERE id = $2', [
        hashPassword('Audita@123'),
        demoUser.id,
      ]);
    }
    if (!demoUser.document_number) {
      await execute('UPDATE organizations_users SET document_number = $1 WHERE id = $2', [
        '04.252.011/0001-10',
        demoUser.id,
      ]);
    }
  }
}

export async function seedInitialData(): Promise<void> {
  const benchmarkCountRow = await queryOne<{ cnt: number | string }>(
    'SELECT COUNT(*) AS cnt FROM regional_price_benchmarks'
  );
  if (Number(benchmarkCountRow?.cnt || 0) === 0) {
    const insertBenchmarkSql = `
      INSERT INTO regional_price_benchmarks (id, keyword, reference_price, unit_label)
      VALUES ($1, $2, $3, $4)
      ON CONFLICT (id) DO NOTHING
    `;
    await execute(insertBenchmarkSql, ['90000000-0000-4000-8000-000000000001', 'cabo flexivel 4mm', 480.0, '2 rolos 100m']);
    await execute(insertBenchmarkSql, ['90000000-0000-4000-8000-000000000002', 'cimento', 37.0, 'saco 50kg']);
    await execute(insertBenchmarkSql, ['90000000-0000-4000-8000-000000000003', 'tubo pvc', 32.0, 'barra 50mm']);
    await execute(insertBenchmarkSql, ['90000000-0000-4000-8000-000000000004', 'tinta acrilica', 320.0, 'lata 18L']);
    await execute(insertBenchmarkSql, ['90000000-0000-4000-8000-000000000005', 'disjuntor', 45.0, 'unidade']);
  }

  const countRow = await queryOne<{ cnt: number | string }>(
    'SELECT COUNT(*) AS cnt FROM organizations_users'
  );
  if (Number(countRow?.cnt || 0) > 0) return;

  const now = new Date().toISOString();
  const userId = '550e8400-e29b-41d4-a716-446655440000';
  const proj1 = '11111111-1111-4111-8111-111111111101';
  const proj2 = '11111111-1111-4111-8111-111111111102';
  const proj3 = '11111111-1111-4111-8111-111111111103';

  const rec8249 = '82490000-0000-4000-8000-000000008249';
  const rec8248 = '82480000-0000-4000-8000-000000008248';
  const rec8247 = '82470000-0000-4000-8000-000000008247';
  const rec8246 = '82460000-0000-4000-8000-000000008246';
  const rec8245 = '82450000-0000-4000-8000-000000008245';
  const rec8244 = '82440000-0000-4000-8000-000000008244';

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
    { id: 'r1', theme: 'r1', icon: 'fa-ticket-alt', title: '15% OFF no Plano Anual', desc: 'Desbloqueado por Streak de 30 dias', status: 'Resgatado ✓', unlocked: true },
    { id: 'r2', theme: 'r2', icon: 'fa-user-tie', title: '1h de Mentoria Contábil Grátis', desc: 'Desbloqueie no Nível 5 • Falta 180 XP', progress: 82, unlocked: false },
    { id: 'r3', theme: 'r3', icon: 'fa-certificate', title: 'Selo Digital "Operação Auditada IA"', desc: 'Insira no seu site/WhatsApp', downloadable: true, unlocked: true },
  ];

  await withTransaction(async (tx) => {
    await tx.execute(
      `INSERT INTO organizations_users (
        id, name, email, role, phone, pix_key, org_name,
        xp_total, level, level_xp, next_level_xp, streak_days,
        saved_month, saved_total, hours_saved, notes_organized,
        referral_code, password_hash, document_number, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, 3250, 4, 820, 1000, 42, 1150, 3250, 28, 314, 'MARIANA-AUDITIA', $8, $9, $10)
      ON CONFLICT (id) DO NOTHING`,
      [
        userId,
        'Mariana Silva',
        'mariana.silva@copilotoobra.com.br',
        'Mestre dos Recibos',
        '(11) 98765-4321',
        'mariana.silva@copilotoobra.com.br',
        'MS Gestão de Obras & Imóveis',
        hashPassword('Audita@123'),
        '04.252.011/0001-10',
        now,
      ]
    );

    const insertProjSql = `
      INSERT INTO projects (
        id, user_id, name, client_name, category, budget_total, audited_total,
        audit_pct, pending_count, status, team_count, updated_label, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
      ON CONFLICT (id) DO NOTHING
    `;
    await tx.execute(insertProjSql, [proj1, userId, 'Obra Apto 102', 'Sr. Cláudio', 'Hidráulica & Elétrica', 15000, 12450, 82, 1, 'ATIVO', 3, 'hoje, 11:30', now]);
    await tx.execute(insertProjSql, [proj2, userId, 'Casa Jardins', 'Dra. Ana', 'Reforma Geral', 20000, 5970, 100, 0, 'OK', 2, 'ontem, 17:15', now]);
    await tx.execute(insertProjSql, [proj3, userId, 'Reforma Studio', 'Carlos', 'Acabamento', 8500, 0, 0, 0, 'AGUARDANDO', 1, 'há 2 dias', now]);

    const insertReceiptSql = `
      INSERT INTO receipts (
        id, short_code, user_id, project_id, issuer_name, issuer_cnpj, cnpj_status, cnae_valid,
        receipt_datetime, payment_method, is_scheduled, scheduled_date, category, total_amount,
        discount_amount, status, doc_summary, file_hash, semantic_hash, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20)
      ON CONFLICT (id) DO NOTHING
    `;
    await tx.execute(insertReceiptSql, [rec8249, '#8249', userId, proj1, 'Depósito Central de Materiais Ltda', '12.345.678/0001-90', 'Ativo ✓', 1, '05/12/2026 às 14:32', 'PIX (Chave CNPJ)', 1, '07/12/2026', 'Hidráulica & Elétrica 🛠️', 1240.00, 0, 'PENDENTE', 'Cupom Fiscal + Comprovante PIX', 'hash-8249', 'sem-8249', now]);
    await tx.execute(insertReceiptSql, [rec8248, '#8248', userId, proj1, 'Roberto Pintor', '44.123.890/0001-55', 'Ativo ✓', 1, '04/12/2026 às 16:10', 'PIX Liquidado', 0, null, 'Pintura e Acabamento', 850.00, 0, 'APROVADO', 'Comprovante PIX', 'hash-8248', 'sem-8248', now]);
    await tx.execute(insertReceiptSql, [rec8247, '#8247', userId, proj1, 'Elétrica Silva', '33.987.654/0001-10', 'Ativo ✓', 1, '04/12/2026 às 10:15', 'PIX (Agendado)', 1, '07/12/2026', 'Elétrica', 420.00, 0, 'PENDENTE', 'Comprovante de Agendamento PIX', 'hash-8247', 'sem-8247', now]);
    await tx.execute(insertReceiptSql, [rec8246, '#8246', userId, proj1, 'Depósito Central', '12.345.678/0001-90', 'Ativo ✓', 1, '05/12/2026 às 09:20', 'PIX Liquidado', 0, null, 'Alvenaria', 185.00, 0, 'PENDENTE', 'NF-e Duplicada (03/12 e 05/12)', 'hash-8246', 'sem-cimento-185', now]);
    await tx.execute(insertReceiptSql, [rec8245, '#8245', userId, proj1, 'Souza Elétrica', '23.456.789/0001-12', 'Baixado na Receita Federal', 0, '03/12/2026 às 15:40', 'PIX Liquidado', 0, null, 'Elétrica', 320.00, 0, 'PENDENTE', 'Recibo de Serviço Elétrico', 'hash-8245', 'sem-8245', now]);
    await tx.execute(insertReceiptSql, [rec8244, '#8244', userId, proj2, 'Casa das Tintas Ltda', '11.222.333/0001-44', 'Ativo ✓', 1, '02/12/2026 às 11:00', 'PIX Liquidado', 0, null, 'Pintura', 5970.00, 0, 'APROVADO', 'NF-e Material de Pintura', 'hash-8244', 'sem-8244', now]);

    const insertItemSql = `
      INSERT INTO receipt_items (
        id, receipt_id, description, simple_description, quantity, unit_price,
        total_price, has_overprice, overprice_pct, benchmark_price
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      ON CONFLICT (id) DO NOTHING
    `;
    await tx.execute(insertItemSql, ['20000000-0000-4000-8000-000000008241', rec8249, '10 un - Tubo PVC Tigre 50mm', '10 tubos hidráulicos Tigre 50mm (água e esgoto)', 10, 32, 320, 0, 0, 320]);
    await tx.execute(insertItemSql, ['20000000-0000-4000-8000-000000008242', rec8249, '05 un - Cimento Votoran CP-II', '5 sacos de cimento uso geral para alvenaria', 5, 39, 195, 0, 0, 190]);
    await tx.execute(insertItemSql, ['20000000-0000-4000-8000-000000008243', rec8249, '02 un - Cabo Flexível 4mm', '2 rolos de fio elétrico flexível 4mm (100m)', 2, 270, 540, 1, 12.5, 480]);
    await tx.execute(insertItemSql, ['20000000-0000-4000-8000-000000008244', rec8249, '01 un - Caixa de Passagem', '1 caixa de inspeção para fiação elétrica', 1, 185, 185, 0, 0, 185]);
    await tx.execute(insertItemSql, ['20000000-0000-4000-8000-000000008245', rec8248, 'Pintura e Acabamento', 'Mão de obra de pintura e acabamento interno', 1, 850, 850, 0, 0, 850]);
    await tx.execute(insertItemSql, ['20000000-0000-4000-8000-000000008246', rec8247, 'Instalação Quadro Elétrico', 'Revisão e instalação de disjuntores no quadro', 1, 420, 420, 0, 0, 420]);
    await tx.execute(insertItemSql, ['20000000-0000-4000-8000-000000008247', rec8246, '05 un - Cimento CP-II 50kg', '5 sacos de cimento CP-II', 5, 37, 185, 0, 0, 185]);
    await tx.execute(insertItemSql, ['20000000-0000-4000-8000-000000008248', rec8245, 'Pontos de Tomada e Iluminação', 'Instalação de pontos elétricos adicionais', 1, 320, 320, 0, 0, 320]);
    await tx.execute(insertItemSql, ['20000000-0000-4000-8000-000000008249', rec8244, 'Tintas Acrílicas e Massa Corrida', 'Kit completo de pintura residencial externa/interna', 1, 5970, 5970, 0, 0, 5970]);

    await tx.execute(
      `INSERT INTO receipt_comments (id, receipt_id, author_name, author_avatar, comment_text, created_label, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (id) DO NOTHING`,
      ['30000000-0000-4000-8000-000000000001', rec8249, 'Mariana Silva', '👩🏻‍💼', 'Falar com Depósito Central antes de aprovar o cabo flexível', 'Há 5 min', now]
    );

    const insertDocSql = `
      INSERT INTO receipt_documents (id, receipt_id, file_name, file_type, file_size_label, storage_key, created_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      ON CONFLICT (id) DO NOTHING
    `;
    await tx.execute(insertDocSql, ['40000000-0000-4000-8000-000000000001', rec8249, 'XML_NFe_8249.xml', 'XML', 'XML • 12 KB', 'seed-xml-8249', now]);
    await tx.execute(insertDocSql, ['40000000-0000-4000-8000-000000000002', rec8249, 'Comprovante_PIX_Original.pdf', 'PDF', 'PDF • 184 KB', 'seed-pdf-8249', now]);

    const insertAlertSql = `
      INSERT INTO audit_alerts (
        id, user_id, receipt_id, project_id, alert_type, severity, title, subtitle,
        forensic_message, amount_at_risk, deviation_pct, status, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
      ON CONFLICT (id) DO NOTHING
    `;
    await tx.execute(insertAlertSql, ['50000000-0000-4000-8000-000000000001', userId, rec8247, proj1, 'PIX_AGENDADO', 'danger', 'PIX Agendado (Não Liquidado) • R$ 420,00', 'Prestador: Elétrica Silva • Obra Apto 102 • Agendado p/ 07/12', 'Alerta Forense: Comprovante de agendamento, não foi pago de fato. Risco de cancelamento.', 420.00, 0, 'ABERTO', now]);
    await tx.execute(insertAlertSql, ['50000000-0000-4000-8000-000000000002', userId, rec8246, proj1, 'DUPLICIDADE', 'warning', 'Possível Duplicidade • R$ 185,00', 'Depósito Central • Nota enviada 2x (03/12 e 05/12)', '99% Idênticas: Mesmo valor, data e itens (Cimento CP-II)', 185.00, 0, 'ABERTO', now]);
    await tx.execute(insertAlertSql, ['50000000-0000-4000-8000-000000000003', userId, rec8245, proj1, 'CNPJ_IRREGULAR', 'warning', 'CNPJ Inapto & CNAE Divergente • R$ 320,00', 'Souza Elétrica • CNPJ 23.456.789/0001-12 baixado na Receita Federal', 'Irregular: CNPJ inativo/baixado. Prestador irregular fiscalmente.', 320.00, 0, 'ABERTO', now]);
    await tx.execute(insertAlertSql, ['50000000-0000-4000-8000-000000000004', userId, rec8249, proj1, 'SOBREPRECO', 'warning', 'Alerta de Sobrepreço • +12% (R$ 60,00)', 'Depósito Central • Cabo Flexível 4mm 100m', 'Auditoria Forense: Pago R$ 540,00 vs. Média Regional R$ 480,00', 60.00, 12.5, 'ABERTO', now]);

    const insertLogSql = `
      INSERT INTO audit_trail_logs (
        id, user_id, receipt_id, project_id, time_label, title, detail, status_type, actor, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      ON CONFLICT (id) DO NOTHING
    `;
    await tx.execute(insertLogSql, ['60000000-0000-4000-8000-000000000001', userId, rec8249, proj1, '14:32', 'Enviado via WhatsApp por Mariana Silva', 'Enviado do número (11) 98765-4321', 'success', 'Mariana Silva', now]);
    await tx.execute(insertLogSql, ['60000000-0000-4000-8000-000000000002', userId, rec8249, proj1, '14:32', 'Leitura OCR & Validação Receita Federal concluída (3s)', 'CNPJ 12.345.678/0001-90 ativo e regular', 'success', 'Auditor Forense IA', now]);
    await tx.execute(insertLogSql, ['60000000-0000-4000-8000-000000000003', userId, rec8249, proj1, '14:33', 'Alerta gerado: Comprovante PIX Agendado + Sobrepreço em Cabo Flexível', 'Auditor Forense IA • Requer revisão manual antes de liquidar', 'warning', 'Auditor Forense IA', now]);

    const insertMsgSql = `
      INSERT INTO assistant_messages (
        id, user_id, project_id, template_key, tone, channel, recipient_name, title,
        body_text, attached_receipt_ids, status, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
      ON CONFLICT (id) DO NOTHING
    `;
    await tx.execute(insertMsgSql, ['70000000-0000-4000-8000-000000000001', userId, proj1, 'prestacao_contas', 'Formal', 'WhatsApp', 'Sr. Cláudio', '05/12 • Prestação de Contas enviada p/ Sr. Cláudio', 'Via WhatsApp • 8 recibos anexados', JSON.stringify([rec8249, rec8248]), 'Enviado ✓', now]);
    await tx.execute(insertMsgSql, ['70000000-0000-4000-8000-000000000002', userId, proj1, 'notificar_prestador', 'Firme', 'WhatsApp', 'Souza Elétrica', '03/12 • Cobrança de NF-e enviada p/ Souza Elétrica', 'Solicitação de nota válida', JSON.stringify([rec8245]), 'Aguardando ⏳', now]);

    await tx.execute(
      `INSERT INTO org_rules_and_badges (
        id, user_id, block_scheduled_pix, check_cnpj_cnae, alert_overprice_above_10,
        overprice_threshold_pct, detect_personal_items, detect_duplicate_notes,
        badges_json, challenges_json, rewards_json, updated_at
      ) VALUES ($1, $2, 1, 1, 1, 10, 1, 1, $3, $4, $5, $6)
      ON CONFLICT (id) DO NOTHING`,
      ['80000000-0000-4000-8000-000000000001', userId, JSON.stringify(badges), JSON.stringify(challenges), JSON.stringify(rewards), now]
    );
  });
}
