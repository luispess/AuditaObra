import { getNicheById } from '../../shared/niches';
import {
  AssistantHistoryResponse,
  AuditAlertRow,
  AuditAlertsResponse,
  AuditRules,
  AuthSessionResponse,
  AuthUser,
  DashboardSummary,
  GamificationProfileResponse,
  PixForensicReport,
  ProfileResponse,
  ProjectItem,
  ReceiptDetailResponse,
  ReceiptRecord,
} from '../types/copiloto';

const STORAGE_KEY = 'auditaobra_local_fallback_v1';

interface LocalUserState {
  user: AuthUser & {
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
    password?: string;
  };
  projects: ProjectItem[];
  receipts: ReceiptRecord[];
  alerts: AuditAlertRow[];
  rules: AuditRules;
  history: AssistantHistoryResponse['history'];
  comments: Record<string, ReceiptDetailResponse['comments']>;
}

interface LocalStore {
  users: Record<string, LocalUserState>;
  sessions: Record<string, string>;
  otps: Record<string, { code: string; channel: 'whatsapp' | 'email'; contact: string }>;
}

function createSeedForensicReport(rec: Partial<ReceiptRecord>): PixForensicReport {
  const isScheduled = Boolean(rec.is_scheduled);
  const cnaeBad = rec.cnae_valid === 0;
  return {
    verdict: isScheduled ? 'AGENDADO_NAO_LIQUIDADO' : cnaeBad ? 'SUSPEITO' : 'AUTENTICO',
    authenticityScore: isScheduled ? 42 : cnaeBad ? 55 : 96,
    isAuthentic: !isScheduled && !cnaeBad,
    isScheduledPix: isScheduled,
    isEditedOrTampered: false,
    documentPersonType: 'CNPJ',
    personTypeDetail: 'Pessoa Jurídica (CNPJ identificado)',
    pixDetails: {
      title: isScheduled ? 'Comprovante de Agendamento PIX' : 'Comprovante PIX Liquidado',
      senderName: 'MS Gestão de Obras & Imóveis',
      receiverName: rec.issuer_name || 'Fornecedor',
      pixKey: rec.issuer_cnpj || '12.345.678/0001-90',
      pixKeyType: 'CNPJ',
      transactionId: `E0000000020261205${rec.short_code?.replace(/\D/g, '') || '8249'}`,
      dateTime: rec.receipt_datetime || '05/12/2026 às 14:32',
      amount: Number(rec.total_amount || 0),
      bankName: 'Banco do Brasil / PIX BACEN',
      documentNumber: rec.issuer_cnpj || '12.345.678/0001-90',
    },
    tamperingFindings: [],
    checks: [
      {
        label: 'Status da Liquidação PIX',
        status: isScheduled ? 'ALERTA' : 'OK',
        detail: isScheduled ? 'Comprovante de agendamento futuro — não liquidado.' : 'Transação liquidada.',
      },
      {
        label: 'Situação Cadastral CNPJ',
        status: cnaeBad ? 'FALHA' : 'OK',
        detail: rec.cnpj_status || 'Ativo ✓',
      },
    ],
    executiveSummary: isScheduled
      ? 'Comprovante de agendamento detectado. Não aprovado para quitação até liquidação efetiva.'
      : 'Documento fiscal e comprovante analisados pelo motor forense.',
    fileSha256: rec.file_hash || 'sha256-local-seed',
  };
}

function createWorkspaceForUser(params: {
  id: string;
  name: string;
  email: string;
  phone: string;
  orgName: string;
  nicheId?: string;
  avatarUrl?: string;
  documentNumber?: string;
  birthDate?: string;
  officialDoc?: string;
  password?: string;
  isDemo?: boolean;
}): LocalUserState {
  const niche = getNicheById(params.nicheId);
  const proj1Id = params.isDemo ? '11111111-1111-4111-8111-111111111101' : crypto.randomUUID();
  const proj2Id = params.isDemo ? '11111111-1111-4111-8111-111111111102' : crypto.randomUUID();
  const rec1Id = params.isDemo ? '82490000-0000-4000-8000-000000008249' : crypto.randomUUID();
  const rec2Id = params.isDemo ? '82480000-0000-4000-8000-000000008248' : crypto.randomUUID();

  const projects: ProjectItem[] = params.isDemo
    ? [
        {
          id: proj1Id,
          user_id: params.id,
          name: 'Obra Apto 102',
          client_name: 'Sr. Cláudio',
          category: 'Hidráulica & Elétrica',
          budget_total: 15000,
          audited_total: 12450,
          audit_pct: 82,
          pending_count: 1,
          status: 'ATIVO',
          team_count: 3,
          updated_label: 'hoje, 11:30',
        },
        {
          id: proj2Id,
          user_id: params.id,
          name: 'Casa Jardins',
          client_name: 'Dra. Ana',
          category: 'Reforma Geral',
          budget_total: 20000,
          audited_total: 5970,
          audit_pct: 100,
          pending_count: 0,
          status: 'OK',
          team_count: 2,
          updated_label: 'ontem, 17:15',
        },
      ]
    : [
        {
          id: proj1Id,
          user_id: params.id,
          name: niche.sampleProjectName,
          client_name: niche.sampleClientName,
          category: niche.sampleProjectCategory || niche.title,
          budget_total: niche.sampleBudget,
          audited_total: 1240,
          audit_pct: 50,
          pending_count: 1,
          status: 'ATIVO',
          team_count: 1,
          updated_label: 'agora',
        },
      ];

  const r1: ReceiptRecord = {
    id: rec1Id,
    short_code: params.isDemo ? '#8249' : '#1001',
    project_id: proj1Id,
    project_name: projects[0].name,
    client_name: projects[0].client_name,
    budget_total: projects[0].budget_total,
    audited_total: projects[0].audited_total,
    issuer_name: params.isDemo ? 'Depósito Central de Materiais Ltda' : niche.sampleSupplier,
    issuer_cnpj: '12.345.678/0001-90',
    cnpj_status: 'Ativo ✓',
    cnae_valid: 1,
    receipt_datetime: '05/12/2026 às 14:32',
    payment_method: 'PIX (Chave CNPJ)',
    is_scheduled: 1,
    scheduled_date: '07/12/2026',
    category: params.isDemo ? 'Hidráulica & Elétrica 🛠️' : niche.sampleCategory,
    total_amount: 1240.0,
    discount_amount: 0,
    status: 'PENDENTE',
    doc_summary: 'Cupom Fiscal + Comprovante PIX',
  };
  r1.forensicReport = createSeedForensicReport(r1);

  const r2: ReceiptRecord = {
    id: rec2Id,
    short_code: params.isDemo ? '#8248' : '#1002',
    project_id: proj1Id,
    project_name: projects[0].name,
    client_name: projects[0].client_name,
    budget_total: projects[0].budget_total,
    audited_total: projects[0].audited_total,
    issuer_name: 'Roberto Pintor',
    issuer_cnpj: '44.123.890/0001-55',
    cnpj_status: 'Ativo ✓',
    cnae_valid: 1,
    receipt_datetime: '04/12/2026 às 16:10',
    payment_method: 'PIX Liquidado',
    is_scheduled: 0,
    scheduled_date: null,
    category: 'Pintura e Acabamento',
    total_amount: 850.0,
    discount_amount: 0,
    status: 'APROVADO',
    doc_summary: 'Comprovante PIX',
  };
  r2.forensicReport = createSeedForensicReport(r2);

  const alerts: AuditAlertRow[] = [
    {
      id: 'alt-1001-local',
      receipt_id: rec1Id,
      project_id: proj1Id,
      alert_type: 'PIX_AGENDADO',
      severity: 'danger',
      title: 'PIX Agendado (Não Liquidado) • R$ 1.240,00',
      subtitle: `${r1.issuer_name} • ${projects[0].name} • Agendado p/ 07/12`,
      forensic_message: 'Alerta Forense: Comprovante de agendamento futuro. Risco de cancelamento.',
      amount_at_risk: 1240,
      deviation_pct: 0,
      status: 'ABERTO',
    },
  ];

  return {
    user: {
      id: params.id,
      name: params.name,
      email: params.email,
      role: params.isDemo ? 'Mestre dos Recibos' : niche.defaultRole,
      phone: params.phone,
      pix_key: params.documentNumber || params.email,
      pix_type: params.documentNumber ? 'CPF/CNPJ' : 'E-mail',
      professional_doc: params.officialDoc || '',
      report_signature: `Atenciosamente, ${params.name} • ${params.orgName}`,
      avatar_url: params.avatarUrl || '',
      org_name: params.orgName,
      niche_id: niche.id,
      document_number: params.documentNumber || '',
      birth_date: params.birthDate || '',
      has_password: Boolean(params.password),
      password: params.password,
      xp_total: params.isDemo ? 3250 : 150,
      level: params.isDemo ? 4 : 1,
      level_xp: params.isDemo ? 820 : 150,
      next_level_xp: params.isDemo ? 1000 : 500,
      streak_days: params.isDemo ? 42 : 1,
      saved_month: params.isDemo ? 1150 : 0,
      saved_total: params.isDemo ? 3250 : 0,
      hours_saved: params.isDemo ? 28 : 1,
      notes_organized: params.isDemo ? 314 : 2,
      referral_code: `${params.name.split(' ')[0].toUpperCase().replace(/[^A-Z0-9]/g, '') || 'AUDITA'}-VIP`,
    },
    projects,
    receipts: [r1, r2],
    alerts,
    rules: {
      block_scheduled_pix: 1,
      check_cnpj_cnae: 1,
      alert_overprice_above_10: 1,
      overprice_threshold_pct: 10,
      detect_personal_items: 1,
      detect_duplicate_notes: 1,
    },
    history: [
      {
        id: 'msg-local-1',
        title: `Prestação de Contas • ${projects[0].name}`,
        body_text: 'Via WhatsApp • Recibos auditados anexados',
        channel: 'WhatsApp',
        status: 'Enviado ✓',
        created_at: new Date().toISOString(),
      },
    ],
    comments: {
      [rec1Id]: [
        {
          id: 'cmt-local-1',
          receipt_id: rec1Id,
          author_name: params.name,
          author_avatar: '👩🏻‍💼',
          comment_text: 'Verificar liquidação do PIX antes de aprovar',
          attachment_name: null,
          created_label: 'Agora',
        },
      ],
    },
  };
}

function loadStore(): LocalStore {
  if (typeof window === 'undefined') {
    const demoId = '550e8400-e29b-41d4-a716-446655440000';
    return {
      users: {
        [demoId]: createWorkspaceForUser({
          id: demoId,
          name: 'Mariana Silva',
          email: 'mariana.silva@copilotoobra.com.br',
          phone: '(11) 98765-4321',
          orgName: 'MS Gestão de Obras & Imóveis',
          documentNumber: '04.252.011/0001-10',
          password: 'Audita@123',
          isDemo: true,
        }),
      },
      sessions: {},
      otps: {},
    };
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      return JSON.parse(raw) as LocalStore;
    }
  } catch {
    // ignore corrupted local storage
  }

  const demoId = '550e8400-e29b-41d4-a716-446655440000';
  const initial: LocalStore = {
    users: {
      [demoId]: createWorkspaceForUser({
        id: demoId,
        name: 'Mariana Silva',
        email: 'mariana.silva@copilotoobra.com.br',
        phone: '(11) 98765-4321',
        orgName: 'MS Gestão de Obras & Imóveis',
        documentNumber: '04.252.011/0001-10',
        password: 'Audita@123',
        isDemo: true,
      }),
    },
    sessions: {},
    otps: {},
  };
  saveStore(initial);
  return initial;
}

function saveStore(store: LocalStore): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // ignore quota errors
  }
}

function publicAuthUser(u: LocalUserState['user']): AuthUser {
  const { password: _pw, ...rest } = u;
  return rest;
}

function resolveUserFromToken(store: LocalStore, token?: string | null): LocalUserState | null {
  if (token && store.sessions[token]) {
    const uid = store.sessions[token];
    if (store.users[uid]) return store.users[uid];
  }
  const firstId = Object.keys(store.users)[0];
  return firstId ? store.users[firstId] : null;
}

export function createClientGoogleFallbackSession(params: {
  email: string;
  name: string;
  avatarUrl?: string;
  uid?: string;
}): AuthSessionResponse {
  const store = loadStore();
  const cleanEmail = params.email.trim().toLowerCase();
  let state = Object.values(store.users).find(
    (u) => u.user.email.toLowerCase() === cleanEmail || u.user.id === params.uid
  );
  let isNewUser = false;
  if (!state) {
    isNewUser = true;
    const id = params.uid || crypto.randomUUID();
    state = createWorkspaceForUser({
      id,
      name: params.name || cleanEmail.split('@')[0],
      email: cleanEmail,
      phone: '(11) 99999-8888',
      orgName: `${(params.name || 'Gestor').split(' ')[0]} Gestão`,
      avatarUrl: params.avatarUrl || '',
    });
    store.users[id] = state;
  } else if (params.avatarUrl && !state.user.avatar_url) {
    state.user.avatar_url = params.avatarUrl;
  }
  const token = `local-google-${crypto.randomUUID()}`;
  store.sessions[token] = state.user.id;
  saveStore(store);
  return {
    token,
    user: publicAuthUser(state.user),
    contactDisplay: cleanEmail,
    channel: 'email',
    isNewUser,
  };
}

export async function handleClientFallbackRequest<T>(
  url: string,
  options?: RequestInit,
  authToken?: string | null
): Promise<T> {
  const store = loadStore();
  const method = (options?.method || 'GET').toUpperCase();
  const parsedUrl = new URL(url, 'http://localhost');
  const pathname = parsedUrl.pathname;

  let body: Record<string, unknown> = {};
  if (typeof options?.body === 'string') {
    try {
      body = JSON.parse(options.body) as Record<string, unknown>;
    } catch {
      body = {};
    }
  }

  // AUTH ENDPOINTS
  if (pathname === '/api/auth/google' && method === 'POST') {
    const res = createClientGoogleFallbackSession({
      email: String(body.email || ''),
      name: String(body.name || 'Gestor Google'),
      avatarUrl: String(body.avatarUrl || ''),
      uid: String(body.uid || ''),
    });
    return res as unknown as T;
  }

  if (pathname === '/api/auth/login' && method === 'POST') {
    const idRaw = String(body.identifier || '').trim().toLowerCase();
    const digits = idRaw.replace(/\D/g, '');
    const pw = String(body.password || '');
    const found = Object.values(store.users).find((s) => {
      const u = s.user;
      return (
        u.email.toLowerCase() === idRaw ||
        (digits.length >= 10 && u.phone.replace(/\D/g, '') === digits) ||
        (digits.length >= 11 && (u.document_number || '').replace(/\D/g, '') === digits)
      );
    });
    if (!found || (found.user.password && found.user.password !== pw)) {
      throw new Error('Credenciais inválidas. Confira os dados informados (demo: mariana.silva@copilotoobra.com.br / Audita@123).');
    }
    const token = `local-${crypto.randomUUID()}`;
    store.sessions[token] = found.user.id;
    saveStore(store);
    return {
      token,
      user: publicAuthUser(found.user),
      contactDisplay: found.user.email,
      isNewUser: false,
    } as unknown as T;
  }

  if (pathname === '/api/auth/otp/request' && method === 'POST') {
    const channel = (body.channel === 'email' ? 'email' : 'whatsapp') as 'whatsapp' | 'email';
    const contact = String(body.contact || '').trim();
    const challengeId = crypto.randomUUID();
    const code = String(Math.floor(100000 + Math.random() * 900000));
    store.otps[challengeId] = { code, channel, contact };
    saveStore(store);
    return {
      challengeId,
      channel,
      contactDisplay: contact,
      expiresInSeconds: 600,
      previewOtpCode: code,
    } as unknown as T;
  }

  if (pathname === '/api/auth/otp/verify' && method === 'POST') {
    const challengeId = String(body.challengeId || '');
    const code = String(body.code || '').replace(/\D/g, '');
    const otp = store.otps[challengeId];
    if (!otp || otp.code !== code) {
      throw new Error('Código incorreto ou expirado. Solicite um novo código.');
    }
    delete store.otps[challengeId];
    const cleanContact = otp.contact.toLowerCase();
    let state = Object.values(store.users).find(
      (s) =>
        s.user.email.toLowerCase() === cleanContact ||
        s.user.phone.replace(/\D/g, '') === cleanContact.replace(/\D/g, '')
    );
    let isNewUser = false;
    if (!state) {
      isNewUser = true;
      const uid = crypto.randomUUID();
      state = createWorkspaceForUser({
        id: uid,
        name: String(body.name || '').trim() || 'Gestor(a) AuditaObra',
        email: otp.channel === 'email' ? cleanContact : `${cleanContact.replace(/\D/g, '')}@whatsapp.auditaobra.app`,
        phone: otp.channel === 'whatsapp' ? otp.contact : '(11) 99999-0000',
        orgName: 'Minha Gestão',
      });
      store.users[uid] = state;
    }
    const token = `local-${crypto.randomUUID()}`;
    store.sessions[token] = state.user.id;
    saveStore(store);
    return {
      token,
      user: publicAuthUser(state.user),
      contactDisplay: otp.contact,
      channel: otp.channel,
      isNewUser,
    } as unknown as T;
  }

  if (pathname === '/api/auth/register' && method === 'POST') {
    const uid = crypto.randomUUID();
    const state = createWorkspaceForUser({
      id: uid,
      name: String(body.name || 'Gestor'),
      email: String(body.email || '').trim().toLowerCase(),
      phone: String(body.phone || '(11) 99999-8888'),
      orgName: String(body.orgName || 'Gestão de Obras'),
      nicheId: String(body.nicheId || 'obras_imoveis'),
      documentNumber: String(body.documentNumber || ''),
      birthDate: String(body.birthDate || ''),
      officialDoc: String(body.officialDoc || ''),
      avatarUrl: String(body.avatarUrl || ''),
      password: String(body.password || ''),
    });
    store.users[uid] = state;
    const token = `local-${crypto.randomUUID()}`;
    store.sessions[token] = uid;
    saveStore(store);
    return {
      token,
      user: publicAuthUser(state.user),
      contactDisplay: state.user.phone,
      channel: 'whatsapp',
      isNewUser: true,
    } as unknown as T;
  }

  if (pathname === '/api/auth/logout') {
    if (authToken) delete store.sessions[authToken];
    saveStore(store);
    return { ok: true } as unknown as T;
  }

  const state = resolveUserFromToken(store, authToken);
  if (!state) {
    throw new Error('Sessão não encontrada.');
  }

  // DASHBOARD
  if (pathname === '/api/dashboard/summary' && method === 'GET') {
    const openAlertsCount = state.alerts.filter((a) => a.status === 'ABERTO').length;
    const totalSum = state.receipts.reduce((acc, r) => acc + (r.status !== 'REJEITADO' ? r.total_amount : 0), 0);
    const res: DashboardSummary = {
      user: state.user,
      kpis: {
        processedMonth: totalSum,
        receiptCount: state.receipts.length,
        savedMonth: state.user.saved_month,
        openAlertsCount,
      },
      projects: state.projects,
      closing: {
        monthLabel: 'Dezembro',
        auditedCount: state.receipts.filter((r) => r.status === 'APROVADO').length,
        tags: ['XMLs gerados', openAlertsCount === 0 ? 'Sem inconsistências' : `${openAlertsCount} pendência(s)`, 'Organizado por Categoria'],
      },
      gamification: {
        level: state.user.level,
        levelXp: state.user.level_xp,
        nextLevelXp: state.user.next_level_xp,
        savedMonth: state.user.saved_month,
        activeChallenge: {
          title: 'Comunicador de Elite',
          desc: 'Envie 5 prestações de contas aprovadas',
          current: 4,
          target: 5,
          rewardText: '80% • +120 XP',
        },
      },
      insights: [
        { icon: '💡', title: 'Dica de Preço:', text: 'Materiais elétricos estão 8% mais baratos no Depósito Central.' },
        { icon: '⏰', title: 'Lembrete:', text: `${Math.max(1, openAlertsCount)} pendência(s) aguardando revisão.` },
      ],
      integrations: [
        { id: 'whatsapp', name: 'Bot WhatsApp', status: 'Conectado', detail: 'Pronto para receber comprovantes.' },
      ],
    };
    return res as unknown as T;
  }

  if (pathname === '/api/projects' && method === 'POST') {
    const proj: ProjectItem = {
      id: crypto.randomUUID(),
      user_id: state.user.id,
      name: String(body.name || 'Nova Obra'),
      client_name: String(body.clientName || 'Cliente'),
      category: String(body.category || 'Reforma Geral'),
      budget_total: Number(body.budgetTotal || 100000),
      audited_total: 0,
      audit_pct: 0,
      pending_count: 0,
      status: 'ATIVO',
      team_count: 1,
      updated_label: 'agora',
    };
    state.projects.push(proj);
    saveStore(store);
    return { project: proj } as unknown as T;
  }

  // RECEIPTS
  if (pathname === '/api/receipts' && method === 'GET') {
    return { receipts: state.receipts } as unknown as T;
  }

  const receiptDetailMatch = pathname.match(/^\/api\/receipts\/([^/]+)$/);
  if (receiptDetailMatch && method === 'GET') {
    const rec = state.receipts.find((r) => r.id === receiptDetailMatch[1]) || state.receipts[0];
    const detail: ReceiptDetailResponse = {
      receipt: rec,
      items: [
        {
          id: `item-${rec.id}`,
          receipt_id: rec.id,
          description: rec.doc_summary || 'Item do Comprovante',
          simple_description: rec.category,
          quantity: 1,
          unit_price: rec.total_amount,
          total_price: rec.total_amount,
          has_overprice: 0,
          overprice_pct: 0,
          benchmark_price: rec.total_amount,
        },
      ],
      comments: state.comments[rec.id] || [],
      documents: [],
      alerts: state.alerts.filter((a) => a.receipt_id === rec.id),
      trailLogs: [
        {
          id: 'trl-local-1',
          time_label: '14:32',
          title: 'Análise forense concluída',
          detail: rec.issuer_name,
          status_type: rec.is_scheduled ? 'warning' : 'success',
          actor: 'Auditor Forense IA',
        },
      ],
      forensicReport: rec.forensicReport || createSeedForensicReport(rec),
    };
    return detail as unknown as T;
  }

  const receiptStatusMatch = pathname.match(/^\/api\/receipts\/([^/]+)\/status$/);
  if (receiptStatusMatch && method === 'PATCH') {
    const rec = state.receipts.find((r) => r.id === receiptStatusMatch[1]);
    if (rec && typeof body.status === 'string') {
      rec.status = body.status as ReceiptRecord['status'];
      saveStore(store);
    }
    return { ok: true, receipt: rec } as unknown as T;
  }

  const receiptCommentMatch = pathname.match(/^\/api\/receipts\/([^/]+)\/comments$/);
  if (receiptCommentMatch && method === 'POST') {
    const rid = receiptCommentMatch[1];
    const list = state.comments[rid] || [];
    list.push({
      id: crypto.randomUUID(),
      receipt_id: rid,
      author_name: state.user.name,
      author_avatar: '👩🏻‍💼',
      comment_text: String(body.text || ''),
      attachment_name: null,
      created_label: 'Agora',
    });
    state.comments[rid] = list;
    saveStore(store);
    return { ok: true } as unknown as T;
  }

  // AUDIT
  if (pathname === '/api/audit/alerts' && method === 'GET') {
    const filter = parsedUrl.searchParams.get('filter') || 'TODOS';
    const open = state.alerts.filter((a) => a.status === 'ABERTO');
    const filtered = filter === 'TODOS' ? open : open.filter((a) => a.alert_type === filter);
    const res: AuditAlertsResponse = {
      kpis: {
        riskTotal: open.reduce((s, a) => s + a.amount_at_risk, 0),
        activeCount: open.length,
        totalAlertsCount: state.alerts.length,
        savedMonth: state.user.saved_month,
        integrityScore: open.length === 0 ? 100 : 84,
      },
      alerts: filtered,
      rules: state.rules,
      summary: {
        approvedReceiptsCount: state.receipts.filter((r) => r.status === 'APROVADO').length,
        lastScanLabel: 'Agora',
        savedMonth: state.user.saved_month,
      },
    };
    return res as unknown as T;
  }

  if (pathname === '/api/audit/scan' && method === 'POST') {
    return { ok: true, alertsFound: state.alerts.filter((a) => a.status === 'ABERTO').length } as unknown as T;
  }

  const resolveAlertMatch = pathname.match(/^\/api\/audit\/alerts\/([^/]+)\/resolve$/);
  if (resolveAlertMatch && method === 'POST') {
    const alert = state.alerts.find((a) => a.id === resolveAlertMatch[1]);
    if (alert) {
      alert.status = 'RESOLVIDO';
      state.user.xp_total += 50;
      saveStore(store);
    }
    return { ok: true } as unknown as T;
  }

  if (pathname === '/api/audit/rules' && method === 'PUT') {
    state.rules = { ...state.rules, ...(body as Partial<AuditRules>) };
    saveStore(store);
    return { rules: state.rules } as unknown as T;
  }

  // ASSISTANT
  if (pathname === '/api/assistant/history' && method === 'GET') {
    const pid = parsedUrl.searchParams.get('projectId') || state.projects[0]?.id;
    const activeProject = state.projects.find((p) => p.id === pid) || state.projects[0] || null;
    const res: AssistantHistoryResponse = {
      projects: state.projects.map((p) => ({
        id: p.id,
        name: p.name,
        client_name: p.client_name,
        audited_total: p.audited_total,
        budget_total: p.budget_total,
      })),
      activeProject: activeProject
        ? {
            id: activeProject.id,
            name: activeProject.name,
            client_name: activeProject.client_name,
            audited_total: activeProject.audited_total,
            budget_total: activeProject.budget_total,
          }
        : null,
      receipts: state.receipts.map((r) => ({
        id: r.id,
        short_code: r.short_code,
        issuer_name: r.issuer_name,
        total_amount: r.total_amount,
        status: r.status,
        cnpj_status: r.cnpj_status,
        is_scheduled: r.is_scheduled,
        open_alerts_count: state.alerts.filter((a) => a.receipt_id === r.id && a.status === 'ABERTO').length,
      })),
      history: state.history,
    };
    return res as unknown as T;
  }

  if (pathname === '/api/assistant/generate' && method === 'POST') {
    const recipient = String(body.recipientName || 'Cliente');
    const tone = String(body.tone || 'Formal');
    const text = `Olá ${recipient},\n\nSegue a prestação de contas atualizada e auditada pelo sistema AuditaObra (tom: ${tone}). Todos os recibos e comprovantes PIX estão organizados para sua conferência.\n\n${state.user.report_signature || state.user.name}`;
    return { generatedText: text, title: `Prestação de Contas • ${recipient}` } as unknown as T;
  }

  if (pathname === '/api/assistant/send' && method === 'POST') {
    state.history.unshift({
      id: crypto.randomUUID(),
      title: String(body.title || 'Mensagem enviada'),
      body_text: String(body.bodyText || ''),
      channel: String(body.channel || 'WhatsApp'),
      status: 'Enviado ✓',
      created_at: new Date().toISOString(),
    });
    saveStore(store);
    return { ok: true } as unknown as T;
  }

  // GAMIFICATION
  if (pathname === '/api/gamification/profile' && method === 'GET') {
    const res: GamificationProfileResponse = {
      user: {
        id: state.user.id,
        name: state.user.name,
        role: state.user.role,
        xp_total: state.user.xp_total,
        level: state.user.level,
        level_xp: state.user.level_xp,
        next_level_xp: state.user.next_level_xp,
        streak_days: state.user.streak_days,
        saved_month: state.user.saved_month,
        saved_total: state.user.saved_total,
        hours_saved: state.user.hours_saved,
        notes_organized: state.user.notes_organized,
        referral_code: state.user.referral_code,
      },
      xpPercent: Math.min(100, Math.round((state.user.level_xp / Math.max(1, state.user.next_level_xp)) * 100)),
      challenges: [
        { id: 'c1', emoji: '🕵️', title: 'Caçador de Fraudes', desc: 'Revise inconsistências da IA', rewardText: 'Completado! +150 XP 🎉', current: 3, target: 3, completed: true, barColor: 'green' },
        { id: 'c2', emoji: '📄', title: 'Scanner Turbo', desc: 'Digitalize notas/PIX na semana', rewardText: '80% • +100 XP', current: 12, target: 15, completed: false, barColor: 'blue' },
      ],
      badges: [
        { id: 'b1', title: 'Olho Clínico', desc: 'Pegou 1º PIX Agendado', icon: 'fa-trophy', color: 'gold', unlocked: true, statusLabel: 'Concluído ✓' },
        { id: 'b2', title: 'Nota 1000', desc: '100 notas sem erros', icon: 'fa-shield-alt', color: 'gold', unlocked: true, statusLabel: 'Concluído ✓' },
      ],
      badgesSummary: { unlocked: 2, total: 6 },
      rewards: [
        { id: 'r1', theme: 'r1', icon: 'fa-ticket-alt', title: '15% OFF no Plano Anual', desc: 'Desbloqueado por Streak', status: 'Resgatado ✓', unlocked: true },
        { id: 'r3', theme: 'r3', icon: 'fa-certificate', title: 'Selo Digital "Operação Auditada IA"', desc: 'Insira no site/WhatsApp', downloadable: true, unlocked: true },
      ],
      ranking: [
        { position: 1, name: state.user.name, xp: state.user.xp_total, streak: state.user.streak_days, isCurrentUser: true, medal: 'gold' },
      ],
      nextConquests: [
        { icon: 'fa-award', title: 'Auditor Sênior', desc: 'Continue revisando alertas para subir de nível.' },
      ],
      referrals: [],
    };
    return res as unknown as T;
  }

  if (pathname === '/api/auth/me' && method === 'GET') {
    return { user: publicAuthUser(state.user) } as unknown as T;
  }

  if (pathname === '/api/closing/export' && method === 'POST') {
    return { ok: true, exportedAt: new Date().toISOString() } as unknown as T;
  }

  if (pathname === '/api/receipts/upload' && method === 'POST') {
    const newId = crypto.randomUUID();
    const shortCode = `#${Math.floor(8300 + Math.random() * 1600)}`;
    const proj = state.projects[0];
    const rec: ReceiptRecord = {
      id: newId,
      short_code: shortCode,
      project_id: proj.id,
      project_name: proj.name,
      client_name: proj.client_name,
      budget_total: proj.budget_total,
      audited_total: proj.audited_total,
      issuer_name: 'Fornecedor Analisado',
      issuer_cnpj: '12.345.678/0001-90',
      cnpj_status: 'Ativo ✓',
      cnae_valid: 1,
      receipt_datetime: new Date().toLocaleString('pt-BR'),
      payment_method: 'PIX Liquidado',
      is_scheduled: 0,
      scheduled_date: null,
      category: proj.category,
      total_amount: 350,
      discount_amount: 0,
      status: 'PENDENTE',
      doc_summary: 'Comprovante enviado',
    };
    rec.forensicReport = createSeedForensicReport(rec);
    state.receipts.unshift(rec);
    saveStore(store);
    return {
      receiptId: newId,
      shortCode,
      alertsCount: 0,
      status: 'PENDENTE',
      forensicReport: rec.forensicReport,
    } as unknown as T;
  }

  if (pathname === '/api/gamification/referrals' && method === 'POST') {
    state.user.xp_total += 200;
    saveStore(store);
    return { ok: true, xpAwarded: 200 } as unknown as T;
  }

  if (pathname === '/api/profile/password' && method === 'PUT') {
    state.user.password = String(body.newPassword || '');
    state.user.has_password = Boolean(state.user.password);
    saveStore(store);
    return { ok: true, has_password: state.user.has_password } as unknown as T;
  }

  // PROFILE AVATAR (fallback)
  if (pathname === '/api/profile/avatar' && method === 'POST') {
    if (body.avatarDataUrl) {
      state.user.avatar_url = String(body.avatarDataUrl);
      saveStore(store);
    }
    const profileRes: ProfileResponse = {
      user: {
        id: state.user.id,
        name: state.user.name,
        email: state.user.email,
        role: state.user.role,
        phone: state.user.phone,
        professional_doc: state.user.professional_doc || '',
        pix_type: state.user.pix_type || 'CPF/CNPJ',
        pix_key: state.user.pix_key,
        report_signature: state.user.report_signature || '',
        avatar_url: state.user.avatar_url || '',
        org_name: state.user.org_name,
        niche_id: state.user.niche_id || 'obras_imoveis',
        document_number: state.user.document_number || '',
        birth_date: state.user.birth_date || '',
        has_password: Boolean(state.user.has_password),
        xp_total: state.user.xp_total,
        level: state.user.level,
      },
      rules: state.rules,
    };
    return profileRes as unknown as T;
  }

  // PROFILE
  if (pathname === '/api/profile') {
    if (method === 'PUT') {
      const nextRules = body.rules as
        | {
            block_scheduled_pix?: boolean;
            detect_duplicate_notes?: boolean;
            check_cnpj_cnae?: boolean;
          }
        | undefined;

      state.user = {
        ...state.user,
        name: body.name !== undefined ? String(body.name) : state.user.name,
        phone: body.phone !== undefined ? String(body.phone) : state.user.phone,
        org_name:
          body.orgName !== undefined
            ? String(body.orgName)
            : body.org_name !== undefined
            ? String(body.org_name)
            : state.user.org_name,
        niche_id:
          body.nicheId !== undefined
            ? String(body.nicheId)
            : body.niche_id !== undefined
            ? String(body.niche_id)
            : state.user.niche_id,
        document_number:
          body.documentNumber !== undefined
            ? String(body.documentNumber)
            : body.document_number !== undefined
            ? String(body.document_number)
            : state.user.document_number,
        birth_date:
          body.birthDate !== undefined
            ? String(body.birthDate)
            : body.birth_date !== undefined
            ? String(body.birth_date)
            : state.user.birth_date,
        role: body.role !== undefined ? String(body.role) : state.user.role,
        professional_doc:
          body.professionalDoc !== undefined
            ? String(body.professionalDoc)
            : body.professional_doc !== undefined
            ? String(body.professional_doc)
            : state.user.professional_doc,
        pix_type:
          body.pixType !== undefined
            ? String(body.pixType)
            : body.pix_type !== undefined
            ? String(body.pix_type)
            : state.user.pix_type,
        pix_key:
          body.pixKey !== undefined
            ? String(body.pixKey)
            : body.pix_key !== undefined
            ? String(body.pix_key)
            : state.user.pix_key,
        report_signature:
          body.reportSignature !== undefined
            ? String(body.reportSignature)
            : body.report_signature !== undefined
            ? String(body.report_signature)
            : state.user.report_signature || '',
        avatar_url:
          body.avatarUrl !== undefined
            ? String(body.avatarUrl)
            : body.avatar_url !== undefined
            ? String(body.avatar_url)
            : state.user.avatar_url,
      };
      if (nextRules) {
        state.rules = {
          ...state.rules,
          block_scheduled_pix:
            nextRules.block_scheduled_pix !== undefined
              ? nextRules.block_scheduled_pix
                ? 1
                : 0
              : state.rules.block_scheduled_pix,
          detect_duplicate_notes:
            nextRules.detect_duplicate_notes !== undefined
              ? nextRules.detect_duplicate_notes
                ? 1
                : 0
              : state.rules.detect_duplicate_notes,
          check_cnpj_cnae:
            nextRules.check_cnpj_cnae !== undefined
              ? nextRules.check_cnpj_cnae
                ? 1
                : 0
              : state.rules.check_cnpj_cnae,
        };
      }
      saveStore(store);
    }
    const profileRes: ProfileResponse = {
      user: {
        id: state.user.id,
        name: state.user.name,
        email: state.user.email,
        role: state.user.role,
        phone: state.user.phone,
        professional_doc: state.user.professional_doc || '',
        pix_type: state.user.pix_type || 'CPF/CNPJ',
        pix_key: state.user.pix_key,
        report_signature: state.user.report_signature || '',
        avatar_url: state.user.avatar_url || '',
        org_name: state.user.org_name,
        niche_id: state.user.niche_id || 'obras_imoveis',
        document_number: state.user.document_number || '',
        birth_date: state.user.birth_date || '',
        has_password: Boolean(state.user.has_password),
        xp_total: state.user.xp_total,
        level: state.user.level,
      },
      rules: state.rules,
    };
    return profileRes as unknown as T;
  }

  throw new Error('Operação indisponível no modo offline.');
}
