import { relations } from 'drizzle-orm';
import { integer, pgTable, text, timestamp, real, serial } from 'drizzle-orm/pg-core';

export const users = pgTable('organizations_users', {
  id: text('id').primaryKey(),
  uid: text('uid').unique(),
  name: text('name').notNull(),
  email: text('email').notNull(),
  role: text('role').notNull(),
  phone: text('phone').notNull(),
  pixKey: text('pix_key').notNull(),
  orgName: text('org_name').notNull(),
  xpTotal: integer('xp_total').notNull().default(3250),
  level: integer('level').notNull().default(4),
  levelXp: integer('level_xp').notNull().default(820),
  nextLevelXp: integer('next_level_xp').notNull().default(1000),
  streakDays: integer('streak_days').notNull().default(42),
  savedMonth: real('saved_month').notNull().default(1150),
  savedTotal: real('saved_total').notNull().default(3250),
  hoursSaved: integer('hours_saved').notNull().default(28),
  notesOrganized: integer('notes_organized').notNull().default(314),
  referralCode: text('referral_code').notNull(),
  passwordHash: text('password_hash'),
  professionalDoc: text('professional_doc').default(''),
  pixType: text('pix_type').notNull().default('CPF/CNPJ'),
  reportSignature: text('report_signature').default(''),
  avatarUrl: text('avatar_url').default(''),
  createdAt: text('created_at').notNull(),
});

export const projects = pgTable('projects', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id),
  name: text('name').notNull(),
  clientName: text('client_name').notNull(),
  category: text('category').notNull(),
  budgetTotal: real('budget_total').notNull().default(0),
  auditedTotal: real('audited_total').notNull().default(0),
  auditPct: integer('audit_pct').notNull().default(0),
  pendingCount: integer('pending_count').notNull().default(0),
  status: text('status').notNull().default('ATIVO'),
  teamCount: integer('team_count').notNull().default(1),
  updatedLabel: text('updated_label').notNull(),
  createdAt: text('created_at').notNull(),
});

export const receipts = pgTable('receipts', {
  id: text('id').primaryKey(),
  shortCode: text('short_code').notNull(),
  userId: text('user_id').notNull().references(() => users.id),
  projectId: text('project_id').notNull().references(() => projects.id),
  issuerName: text('issuer_name').notNull(),
  issuerCnpj: text('issuer_cnpj').notNull(),
  cnpjStatus: text('cnpj_status').notNull(),
  cnaeValid: integer('cnae_valid').notNull().default(1),
  receiptDatetime: text('receipt_datetime').notNull(),
  paymentMethod: text('payment_method').notNull(),
  isScheduled: integer('is_scheduled').notNull().default(0),
  scheduledDate: text('scheduled_date'),
  category: text('category').notNull(),
  totalAmount: real('total_amount').notNull(),
  discountAmount: real('discount_amount').notNull().default(0),
  status: text('status').notNull().default('PENDENTE'),
  docSummary: text('doc_summary').notNull(),
  fileHash: text('file_hash').notNull(),
  semanticHash: text('semantic_hash').notNull(),
  imageUrl: text('image_url'),
  pixImageUrl: text('pix_image_url'),
  createdAt: text('created_at').notNull(),
});

export const receiptItems = pgTable('receipt_items', {
  id: text('id').primaryKey(),
  receiptId: text('receipt_id').notNull().references(() => receipts.id, { onDelete: 'cascade' }),
  description: text('description').notNull(),
  simpleDescription: text('simple_description').notNull(),
  quantity: real('quantity').notNull().default(1),
  unitPrice: real('unit_price').notNull().default(0),
  totalPrice: real('total_price').notNull(),
  hasOverprice: integer('has_overprice').notNull().default(0),
  overpricePct: real('overprice_pct').notNull().default(0),
  benchmarkPrice: real('benchmark_price').notNull().default(0),
});

export const receiptComments = pgTable('receipt_comments', {
  id: text('id').primaryKey(),
  receiptId: text('receipt_id').notNull().references(() => receipts.id, { onDelete: 'cascade' }),
  authorName: text('author_name').notNull(),
  authorAvatar: text('author_avatar').notNull(),
  commentText: text('comment_text').notNull(),
  attachmentName: text('attachment_name'),
  createdLabel: text('created_label').notNull(),
  createdAt: text('created_at').notNull(),
});

export const receiptDocuments = pgTable('receipt_documents', {
  id: text('id').primaryKey(),
  receiptId: text('receipt_id').notNull().references(() => receipts.id, { onDelete: 'cascade' }),
  fileName: text('file_name').notNull(),
  fileType: text('file_type').notNull(),
  fileSizeLabel: text('file_size_label').notNull(),
  storageKey: text('storage_key').notNull(),
  createdAt: text('created_at').notNull(),
});

export const auditAlerts = pgTable('audit_alerts', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id),
  receiptId: text('receipt_id').notNull().references(() => receipts.id, { onDelete: 'cascade' }),
  projectId: text('project_id').notNull().references(() => projects.id),
  alertType: text('alert_type').notNull(),
  severity: text('severity').notNull(),
  title: text('title').notNull(),
  subtitle: text('subtitle').notNull(),
  forensicMessage: text('forensic_message').notNull(),
  amountAtRisk: real('amount_at_risk').notNull().default(0),
  deviationPct: real('deviation_pct').notNull().default(0),
  status: text('status').notNull().default('ABERTO'),
  resolutionAction: text('resolution_action'),
  createdAt: text('created_at').notNull(),
  resolvedAt: text('resolved_at'),
});

export const auditTrailLogs = pgTable('audit_trail_logs', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id),
  receiptId: text('receipt_id'),
  projectId: text('project_id'),
  timeLabel: text('time_label').notNull(),
  title: text('title').notNull(),
  detail: text('detail').notNull(),
  statusType: text('status_type').notNull(),
  actor: text('actor').notNull(),
  createdAt: text('created_at').notNull(),
});

export const assistantMessages = pgTable('assistant_messages', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id),
  projectId: text('project_id').notNull(),
  templateKey: text('template_key').notNull(),
  tone: text('tone').notNull(),
  channel: text('channel').notNull(),
  recipientName: text('recipient_name').notNull(),
  title: text('title').notNull(),
  bodyText: text('body_text').notNull(),
  attachedReceiptIds: text('attached_receipt_ids').notNull(),
  status: text('status').notNull(),
  scheduledFor: text('scheduled_for'),
  createdAt: text('created_at').notNull(),
});

export const orgRulesAndBadges = pgTable('org_rules_and_badges', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id),
  blockScheduledPix: integer('block_scheduled_pix').notNull().default(1),
  checkCnpjCnae: integer('check_cnpj_cnae').notNull().default(1),
  alertOverpriceAbove10: integer('alert_overprice_above_10').notNull().default(1),
  overpriceThresholdPct: real('overprice_threshold_pct').notNull().default(10),
  detectPersonalItems: integer('detect_personal_items').notNull().default(1),
  detectDuplicateNotes: integer('detect_duplicate_notes').notNull().default(1),
  badgesJson: text('badges_json').notNull(),
  challengesJson: text('challenges_json').notNull(),
  rewardsJson: text('rewards_json').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const referrals = pgTable('referrals', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id),
  colleagueName: text('colleague_name').notNull(),
  colleagueContact: text('colleague_contact').notNull(),
  referralCode: text('referral_code').notNull(),
  xpAwarded: integer('xp_awarded').notNull().default(200),
  createdAt: text('created_at').notNull(),
});

export const regionalPriceBenchmarks = pgTable('regional_price_benchmarks', {
  id: text('id').primaryKey(),
  keyword: text('keyword').notNull(),
  referencePrice: real('reference_price').notNull(),
  unitLabel: text('unit_label').notNull(),
});

export const otpChallenges = pgTable('otp_challenges', {
  id: text('id').primaryKey(),
  channel: text('channel').notNull(),
  contactNormalized: text('contact_normalized').notNull(),
  contactDisplay: text('contact_display').notNull(),
  codeHash: text('code_hash').notNull(),
  attempts: integer('attempts').notNull().default(0),
  expiresAt: text('expires_at').notNull(),
  consumedAt: text('consumed_at'),
  createdAt: text('created_at').notNull(),
});
