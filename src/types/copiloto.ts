export type TabId = 'dashboard' | 'recibo' | 'auditar' | 'assistente' | 'conquistas' | 'perfil';

export interface AuthUser {
  id: string;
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
  has_password?: boolean;
}

export interface OtpRequestResponse {
  challengeId: string;
  channel: 'whatsapp' | 'email';
  contactDisplay: string;
  expiresInSeconds: number;
  previewOtpCode?: string;
}

export interface AuthSessionResponse {
  token: string;
  user: AuthUser;
  channel?: 'whatsapp' | 'email';
  contactDisplay?: string;
  isNewUser?: boolean;
}

export interface ProjectItem {
  id: string;
  user_id: string;
  name: string;
  client_name: string;
  category: string;
  budget_total: number;
  audited_total: number;
  audit_pct: number;
  pending_count: number;
  status: 'ATIVO' | 'OK' | 'AGUARDANDO';
  team_count: number;
  updated_label: string;
}

export type StorageCategory = 'avatar' | 'receipt' | 'report' | 'export' | 'seal' | 'other';

export interface StoredObjectHead {
  exists: boolean;
  key: string;
  sizeBytes: number;
  etag?: string;
  contentType?: string;
  lastModified?: string;
  provider: 'cloudflare_r2' | 'local_mirror' | 'seed';
}

export interface StoredObjectListItem {
  key: string;
  fileName: string;
  sizeBytes: number;
  etag?: string;
  lastModified?: string;
  category: StorageCategory;
}

export interface R2StorageOverview {
  provider: 'cloudflare_r2' | 'local_mirror';
  r2Active: boolean;
  bucketVerified: boolean;
  bucketName: string;
  totalObjects: number;
  totalBytes: number;
  counts: {
    avatars: number;
    receipts: number;
    reports: number;
    exports: number;
    seals: number;
  };
  recentExports: StoredObjectListItem[];
  items: StoredObjectListItem[];
  error?: string;
  avatarVerified?: boolean;
  avatarSizeBytes?: number;
}

export interface DashboardSummary {
  user: {
    id: string;
    name: string;
    email?: string;
    role: string;
    phone?: string;
    pix_key?: string;
    pix_type?: string;
    professional_doc?: string;
    report_signature?: string;
    avatar_url?: string;
    org_name?: string;
    niche_id?: string;
    document_number?: string;
    birth_date?: string;
    xp_total: number;
    level: number;
    level_xp: number;
    next_level_xp: number;
    streak_days: number;
    saved_month: number;
    saved_total: number;
    notes_organized: number;
  };
  kpis: {
    processedMonth: number;
    receiptCount: number;
    savedMonth: number;
    openAlertsCount: number;
  };
  projects: ProjectItem[];
  closing: {
    monthLabel: string;
    auditedCount: number;
    tags: string[];
  };
  gamification: {
    level: number;
    levelXp: number;
    nextLevelXp: number;
    savedMonth: number;
    activeChallenge: {
      title: string;
      desc: string;
      current: number;
      target: number;
      rewardText: string;
    } | null;
  };
  insights: Array<{ icon: string; title: string; text: string }>;
  integrations: Array<{ id: string; name: string; status: string; detail: string }>;
  storage?: R2StorageOverview;
}

export interface PixForensicReport {
  verdict: 'AUTENTICO' | 'SUSPEITO' | 'AGENDADO_NAO_LIQUIDADO' | 'FALSO_OU_ADULTERADO';
  authenticityScore: number;
  isAuthentic: boolean;
  isScheduledPix: boolean;
  isEditedOrTampered: boolean;
  documentPersonType: 'CNPJ' | 'CPF' | 'MISTO' | 'NAO_IDENTIFICADO';
  personTypeDetail: string;
  pixDetails: {
    title: string;
    senderName: string;
    receiverName: string;
    pixKey: string;
    pixKeyType: string;
    transactionId: string;
    dateTime: string;
    amount: number;
    bankName: string;
    documentNumber: string;
  };
  tamperingFindings: string[];
  checks: Array<{
    label: string;
    status: 'OK' | 'ALERTA' | 'FALHA';
    detail: string;
  }>;
  executiveSummary: string;
  fileSha256: string;
}

export interface ReceiptRecord {
  id: string;
  short_code: string;
  project_id: string;
  project_name: string;
  client_name: string;
  budget_total?: number;
  audited_total?: number;
  issuer_name: string;
  issuer_cnpj: string;
  cnpj_status: string;
  cnae_valid: number;
  receipt_datetime: string;
  payment_method: string;
  is_scheduled: number;
  scheduled_date: string | null;
  category: string;
  total_amount: number;
  discount_amount: number;
  status: 'PENDENTE' | 'APROVADO' | 'REPORTADO' | 'REJEITADO';
  doc_summary: string;
  file_hash?: string;
  semantic_hash?: string;
  forensicReport?: PixForensicReport | null;
}

export interface ReceiptUploadResponse {
  receiptId: string;
  shortCode: string;
  alertsCount: number;
  status: string;
  forensicReport: PixForensicReport;
  processedFilesCount?: number;
  batchResults?: Array<{
    receiptId: string;
    shortCode: string;
    alertsCount: number;
    status: string;
    forensicReport: PixForensicReport;
    filename: string;
  }>;
}

export interface ReceiptItemRow {
  id: string;
  receipt_id: string;
  description: string;
  simple_description: string;
  quantity: number;
  unit_price: number;
  total_price: number;
  has_overprice: number;
  overprice_pct: number;
  benchmark_price: number;
}

export interface ReceiptCommentRow {
  id: string;
  receipt_id: string;
  author_name: string;
  author_avatar: string;
  comment_text: string;
  attachment_name: string | null;
  created_label: string;
}

export interface ReceiptDocumentRow {
  id: string;
  receipt_id: string;
  file_name: string;
  file_type: string;
  file_size_label: string;
  storage_key?: string;
  r2Verified?: boolean;
  r2SizeBytes?: number;
  r2Etag?: string;
  r2LastModified?: string;
  r2Key?: string;
  storageProvider?: 'cloudflare_r2' | 'local_mirror' | 'seed';
}

export interface AuditTrailLogRow {
  id: string;
  time_label: string;
  title: string;
  detail: string;
  status_type: 'success' | 'warning';
  actor: string;
}

export interface AuditAlertRow {
  id: string;
  receipt_id: string;
  project_id: string;
  alert_type:
    | 'PIX_AGENDADO'
    | 'DUPLICIDADE'
    | 'CNPJ_IRREGULAR'
    | 'SOBREPRECO'
    | 'SOMA_DIVERGENTE'
    | 'ITEM_PESSOAL'
    | 'ADULTERACAO';
  severity: 'danger' | 'warning';
  title: string;
  subtitle: string;
  forensic_message: string;
  amount_at_risk: number;
  deviation_pct: number;
  status: 'ABERTO' | 'RESOLVIDO' | 'DESCARTADO';
}

export interface ReceiptDetailResponse {
  receipt: ReceiptRecord;
  items: ReceiptItemRow[];
  comments: ReceiptCommentRow[];
  documents: ReceiptDocumentRow[];
  alerts: AuditAlertRow[];
  trailLogs: AuditTrailLogRow[];
  forensicReport: PixForensicReport;
  r2Summary?: {
    provider: 'cloudflare_r2' | 'local_mirror';
    bucketVerified: boolean;
    reportKey: string;
    reportExists: boolean;
    reportSizeBytes: number;
    reportEtag: string;
    documentsCount: number;
    verifiedDocumentsCount: number;
  };
}

export interface AuditRules {
  block_scheduled_pix: number;
  check_cnpj_cnae: number;
  alert_overprice_above_10: number;
  overprice_threshold_pct: number;
  detect_personal_items: number;
  detect_duplicate_notes?: number;
}

export interface ProfileResponse {
  user: {
    id: string;
    name: string;
    email: string;
    role: string;
    phone: string;
    professional_doc: string;
    pix_type: string;
    pix_key: string;
    report_signature: string;
    avatar_url: string;
    org_name: string;
    niche_id: string;
    document_number: string;
    birth_date: string;
    has_password?: boolean;
    xp_total: number;
    level: number;
  };
  rules: AuditRules;
  storage?: R2StorageOverview;
  avatarR2Meta?: StoredObjectHead;
}

export interface AuditAlertsResponse {
  kpis: {
    riskTotal: number;
    activeCount: number;
    totalAlertsCount: number;
    savedMonth: number;
    integrityScore: number;
  };
  alerts: AuditAlertRow[];
  rules: AuditRules;
  summary: {
    approvedReceiptsCount: number;
    lastScanLabel: string;
    savedMonth: number;
  };
}

export interface AssistantHistoryResponse {
  projects: Array<{ id: string; name: string; client_name: string; audited_total: number; budget_total: number }>;
  activeProject: { id: string; name: string; client_name: string; audited_total: number; budget_total: number } | null;
  receipts: Array<{
    id: string;
    short_code: string;
    issuer_name: string;
    total_amount: number;
    status: string;
    cnpj_status: string;
    is_scheduled: number;
    open_alerts_count: number;
  }>;
  history: Array<{
    id: string;
    title: string;
    body_text: string;
    channel: string;
    status: string;
    created_at: string;
  }>;
}

export interface GamificationProfileResponse {
  user: {
    id: string;
    name: string;
    role: string;
    xp_total: number;
    level: number;
    level_xp: number;
    next_level_xp: number;
    streak_days: number;
    saved_month: number;
    saved_total: number;
    hours_saved: number;
    notes_organized: number;
    referral_code: string;
  };
  xpPercent: number;
  challenges: Array<{
    id: string;
    emoji: string;
    title: string;
    desc: string;
    rewardText: string;
    current: number;
    target: number;
    completed: boolean;
    barColor: string;
  }>;
  badges: Array<{
    id: string;
    title: string;
    desc: string;
    icon: string;
    color: 'gold' | 'blue' | 'gray';
    unlocked: boolean;
    statusLabel: string;
  }>;
  badgesSummary: { unlocked: number; total: number };
  rewards: Array<{
    id: string;
    theme: 'r1' | 'r2' | 'r3';
    icon: string;
    title: string;
    desc: string;
    status?: string;
    progress?: number;
    downloadable?: boolean;
    unlocked: boolean;
  }>;
  ranking: Array<{
    position: number;
    name: string;
    xp: number;
    streak: number;
    isCurrentUser: boolean;
    medal: 'gold' | 'silver' | 'bronze' | 'none';
    badge?: string;
  }>;
  nextConquests: Array<{ icon: string; title: string; desc: string }>;
  referrals?: Array<{
    id: string;
    colleague_name: string;
    colleague_contact: string;
    referral_code: string;
    xp_awarded: number;
    created_at: string;
  }>;
}
