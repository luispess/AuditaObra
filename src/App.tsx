import React, { useCallback, useEffect, useState } from 'react';
import {
  AssistantHistoryResponse,
  AuditAlertsResponse,
  AuthSessionResponse,
  AuthUser,
  DashboardSummary,
  GamificationProfileResponse,
  ProfileResponse,
  ReceiptDetailResponse,
  ReceiptRecord,
  TabId,
} from './types/copiloto';
import {
  apiRequest,
  resolveApiUrl,
  setAuthToken,
  setUnauthorizedHandler,
} from './services/apiClient';
import { BottomNav } from './components/BottomNav';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { SplashAuthScreen } from './components/SplashAuthScreen';
import { DashboardScreen } from './components/DashboardScreen';
import { ReciboScreen } from './components/ReciboScreen';
import { AuditarScreen } from './components/AuditarScreen';
import { AssistenteScreen } from './components/AssistenteScreen';
import { ConquistasScreen } from './components/ConquistasScreen';
import { PerfilScreen } from './components/PerfilScreen';
import { getNicheById } from '../shared/niches';

function getInitials(name?: string): string {
  const parts = (name || 'MS').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'MS';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

const STORAGE_AUTH_TOKEN_KEY = 'auditaobra_auth_token_v1';
const STORAGE_AUTH_USER_KEY = 'auditaobra_auth_user_v1';

export default function App() {
  const [authUser, setAuthUser] = useState<AuthUser | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      const savedUser = window.localStorage.getItem(STORAGE_AUTH_USER_KEY);
      const savedToken = window.localStorage.getItem(STORAGE_AUTH_TOKEN_KEY);
      if (savedUser && savedToken) {
        setAuthToken(savedToken);
        return JSON.parse(savedUser) as AuthUser;
      }
    } catch {
      // ignore
    }
    return null;
  });
  const [playSplash, setPlaySplash] = useState<boolean>(() => !authUser);
  const [activeTab, setActiveTab] = useState<TabId>('dashboard');
  const [viewportMode, setViewportMode] = useState<'mobile' | 'fullscreen'>('mobile');
  const [headerAvatarError, setHeaderAvatarError] = useState(false);
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' | 'info' } | null>(null);

  const [dashboardData, setDashboardData] = useState<DashboardSummary | null>(null);
  const [activeProjectId, setActiveProjectId] = useState<string>('');
  const [receiptsList, setReceiptsList] = useState<ReceiptRecord[]>([]);
  const [selectedReceiptId, setSelectedReceiptId] = useState<string>('');
  const [receiptDetail, setReceiptDetail] = useState<ReceiptDetailResponse | null>(null);

  const [auditFilter, setAuditFilter] = useState<string>('TODOS');
  const [auditData, setAuditData] = useState<AuditAlertsResponse | null>(null);

  const [assistantProjectId, setAssistantProjectId] = useState<string>('');
  const [assistantData, setAssistantData] = useState<AssistantHistoryResponse | null>(null);
  const [pendingAssistantPrompt, setPendingAssistantPrompt] = useState<string>('');
  const [pendingAssistantReceiptId, setPendingAssistantReceiptId] = useState<string>('');

  const [gamificationData, setGamificationData] = useState<GamificationProfileResponse | null>(null);
  const [profileData, setProfileData] = useState<ProfileResponse | null>(null);
  const [loadingMap, setLoadingMap] = useState<Record<TabId, boolean>>({
    dashboard: false,
    recibo: false,
    auditar: false,
    assistente: false,
    conquistas: false,
    perfil: false,
  });

  // Nova Obra modal state
  const [showNewProjectModal, setShowNewProjectModal] = useState(false);
  const [newProjName, setNewProjName] = useState('');
  const [newProjClient, setNewProjClient] = useState('');
  const [newProjCategory, setNewProjCategory] = useState('Reforma Geral');
  const [newProjBudget, setNewProjBudget] = useState('120000');
  const [creatingProject, setCreatingProject] = useState(false);

  const notify = useCallback((msg: string, type: 'success' | 'error' | 'info' = 'info') => {
    setToast({ msg, type });
  }, []);

  const clearSessionState = useCallback(() => {
    setAuthToken(null);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem(STORAGE_AUTH_TOKEN_KEY);
        window.localStorage.removeItem(STORAGE_AUTH_USER_KEY);
      } catch {
        // ignore
      }
    }
    setAuthUser(null);
    setDashboardData(null);
    setActiveProjectId('');
    setReceiptsList([]);
    setSelectedReceiptId('');
    setReceiptDetail(null);
    setAuditData(null);
    setAssistantProjectId('');
    setAssistantData(null);
    setGamificationData(null);
    setProfileData(null);
    setActiveTab('dashboard');
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      clearSessionState();
      notify('Sua sessão expirou. Faça login novamente.', 'info');
    });
    return () => setUnauthorizedHandler(null);
  }, [clearSessionState, notify]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  const authUserId = authUser?.id || '';

  const fetchDashboard = useCallback(async () => {
    if (!authUserId) return;
    setLoadingMap((p) => ({ ...p, dashboard: true }));
    try {
      const res = await apiRequest<DashboardSummary>('/api/dashboard/summary');
      setDashboardData(res);
      setActiveProjectId((prev) =>
        prev && res.projects.some((p) => p.id === prev) ? prev : res.projects[0]?.id || ''
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao carregar início.', 'error');
    } finally {
      setLoadingMap((p) => ({ ...p, dashboard: false }));
    }
  }, [authUserId, notify]);

  const fetchReceiptSection = useCallback(
    async (receiptIdOverride?: string) => {
      if (!authUserId) return;
      setLoadingMap((p) => ({ ...p, recibo: true }));
      try {
        const listRes = await apiRequest<{ receipts: ReceiptRecord[] }>('/api/receipts');
        setReceiptsList(listRes.receipts);

        const targetId =
          receiptIdOverride ||
          (listRes.receipts.some((r) => r.id === selectedReceiptId)
            ? selectedReceiptId
            : listRes.receipts[0]?.id);

        if (targetId) {
          setSelectedReceiptId(targetId);
          const detailRes = await apiRequest<ReceiptDetailResponse>(`/api/receipts/${targetId}`);
          setReceiptDetail(detailRes);
        } else {
          setReceiptDetail(null);
        }
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Erro ao carregar recibos.', 'error');
      } finally {
        setLoadingMap((p) => ({ ...p, recibo: false }));
      }
    },
    [authUserId, selectedReceiptId, notify]
  );

  const fetchAudit = useCallback(
    async (filterOverride?: string) => {
      if (!authUserId) return;
      const f = filterOverride || auditFilter;
      setLoadingMap((p) => ({ ...p, auditar: true }));
      try {
        const res = await apiRequest<AuditAlertsResponse>(
          `/api/audit/alerts?filter=${encodeURIComponent(f)}`
        );
        setAuditData(res);
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Erro ao carregar auditoria.', 'error');
      } finally {
        setLoadingMap((p) => ({ ...p, auditar: false }));
      }
    },
    [authUserId, auditFilter, notify]
  );

  const fetchAssistant = useCallback(
    async (projectIdOverride?: string) => {
      if (!authUserId) return;
      const projId = projectIdOverride ?? (assistantProjectId || activeProjectId);
      setLoadingMap((p) => ({ ...p, assistente: true }));
      try {
        const q = projId ? `?projectId=${encodeURIComponent(projId)}` : '';
        const res = await apiRequest<AssistantHistoryResponse>(`/api/assistant/history${q}`);
        setAssistantData(res);
        if (!projId && res.activeProject) {
          setAssistantProjectId(res.activeProject.id);
        }
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Erro ao carregar assistente.', 'error');
      } finally {
        setLoadingMap((p) => ({ ...p, assistente: false }));
      }
    },
    [authUserId, assistantProjectId, activeProjectId, notify]
  );

  const fetchGamification = useCallback(async () => {
    if (!authUserId) return;
    setLoadingMap((p) => ({ ...p, conquistas: true }));
    try {
      const res = await apiRequest<GamificationProfileResponse>('/api/gamification/profile');
      setGamificationData(res);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao carregar conquistas.', 'error');
    } finally {
      setLoadingMap((p) => ({ ...p, conquistas: false }));
    }
  }, [authUserId, notify]);

  const fetchProfile = useCallback(async () => {
    if (!authUserId) return;
    setLoadingMap((p) => ({ ...p, perfil: true }));
    try {
      const res = await apiRequest<ProfileResponse>('/api/profile');
      setProfileData(res);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao carregar perfil.', 'error');
    } finally {
      setLoadingMap((p) => ({ ...p, perfil: false }));
    }
  }, [authUserId, notify]);

  const refreshAllRelevant = useCallback(async () => {
    if (!authUserId) return;
    await Promise.all([
      fetchDashboard(),
      fetchAudit(),
      fetchReceiptSection(),
      fetchAssistant(),
      fetchGamification(),
      fetchProfile(),
    ]);
  }, [authUserId, fetchDashboard, fetchAudit, fetchReceiptSection, fetchAssistant, fetchGamification, fetchProfile]);

  useEffect(() => {
    if (!authUserId) return;
    fetchDashboard();
    fetchAudit();
    fetchReceiptSection();
  }, [authUserId]);

  useEffect(() => {
    if (!authUserId) return;
    if (activeTab === 'recibo') fetchReceiptSection();
    if (activeTab === 'auditar') fetchAudit();
    if (activeTab === 'assistente') fetchAssistant();
    if (activeTab === 'conquistas') fetchGamification();
    if (activeTab === 'perfil') fetchProfile();
  }, [authUserId, activeTab]);

  const handleProfileSaved = (updated: ProfileResponse) => {
    setProfileData(updated);
    setHeaderAvatarError(false);
    setAuthUser((prev) =>
      prev
        ? {
            ...prev,
            name: updated.user.name,
            role: updated.user.role,
            phone: updated.user.phone,
            pix_key: updated.user.pix_key,
            pix_type: updated.user.pix_type,
            professional_doc: updated.user.professional_doc,
            report_signature: updated.user.report_signature,
            avatar_url: updated.user.avatar_url,
            org_name: updated.user.org_name,
            niche_id: updated.user.niche_id,
            document_number: updated.user.document_number,
            birth_date: updated.user.birth_date,
            has_password: updated.user.has_password ?? prev.has_password,
          }
        : prev
    );
    setDashboardData((prev) =>
      prev
        ? {
            ...prev,
            user: {
              ...prev.user,
              name: updated.user.name,
              role: updated.user.role,
              phone: updated.user.phone,
              pix_key: updated.user.pix_key,
              pix_type: updated.user.pix_type,
              professional_doc: updated.user.professional_doc,
              report_signature: updated.user.report_signature,
              avatar_url: updated.user.avatar_url,
              org_name: updated.user.org_name,
              niche_id: updated.user.niche_id,
              document_number: updated.user.document_number,
              birth_date: updated.user.birth_date,
            },
          }
        : prev
    );
    void fetchDashboard();
    void fetchAudit();
  };

  const handleAuthenticated = (session: AuthSessionResponse) => {
    setAuthToken(session.token);
    setAuthUser(session.user);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(STORAGE_AUTH_TOKEN_KEY, session.token);
        window.localStorage.setItem(STORAGE_AUTH_USER_KEY, JSON.stringify(session.user));
      } catch {
        // ignore
      }
    }
    setActiveTab('dashboard');
    notify(`Bem-vindo(a), ${session.user.name}!`, 'success');
  };

  const handleLogout = async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // Clear local session regardless
    } finally {
      setPlaySplash(false);
      clearSessionState();
      notify('Sessão encerrada com segurança.', 'info');
    }
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProjName.trim() || !newProjClient.trim()) {
      notify('Informe o nome da obra e do cliente.', 'error');
      return;
    }
    setCreatingProject(true);
    try {
      const created = await apiRequest<{ project: { id: string; name: string } }>('/api/projects', {
        method: 'POST',
        body: JSON.stringify({
          name: newProjName.trim(),
          clientName: newProjClient.trim(),
          category: newProjCategory.trim() || 'Reforma Geral',
          budgetTotal: Number(newProjBudget) || 100000,
        }),
      });
      setShowNewProjectModal(false);
      setNewProjName('');
      setNewProjClient('');
      await fetchDashboard();
      if (created?.project?.id) {
        setActiveProjectId(created.project.id);
        setAssistantProjectId(created.project.id);
      }
      notify('Nova obra cadastrada com sucesso!', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao criar obra.', 'error');
    } finally {
      setCreatingProject(false);
    }
  };

  const handleNavigateAssistantWithPrompt = (projectId: string, prompt: string, receiptId: string) => {
    setAssistantProjectId(projectId);
    setPendingAssistantPrompt(prompt);
    setPendingAssistantReceiptId(receiptId);
    setActiveTab('assistente');
  };

  const pendingAlertsBadge =
    auditData?.kpis.activeCount ?? dashboardData?.kpis.openAlertsCount ?? 0;

  const projects = dashboardData?.projects || [];
  const activeProject = projects.find((p) => p.id === activeProjectId) || projects[0] || null;

  const displayName = dashboardData?.user.name || authUser?.name || 'Mariana Silva';
  const rawDisplayAvatar = dashboardData?.user.avatar_url ?? authUser?.avatar_url;
  const displayAvatar =
    rawDisplayAvatar && !rawDisplayAvatar.startsWith('data:')
      ? resolveApiUrl(rawDisplayAvatar)
      : rawDisplayAvatar;
  const activeNiche = getNicheById(dashboardData?.user.niche_id || authUser?.niche_id);

  useEffect(() => {
    setHeaderAvatarError(false);
  }, [displayAvatar]);

  return (
    <>
      {/* BARRA SUPERIOR DESKTOP */}
      <div className="desktop-bar">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-emeraldBrand to-emeraldDeep flex items-center justify-center text-white shadow">
            <i className="fas fa-shield-halved text-sm" />
          </div>
          <div>
            <div className="text-xs font-bold tracking-wide text-white flex items-center gap-2">
              AUDITAOBRA • COPILOTO DE OBRA &amp; IMÓVEL
              <span className="px-2 py-0.5 text-[10px] rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-mono">
                v2.4 PropTech
              </span>
            </div>
            <div className="text-[11px] text-slate-400">
              Auditoria Forense de Obras, Perícia PIX com IA &amp; Prestação de Contas em Tempo Real
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 bg-slate-800/90 p-1 rounded-xl border border-slate-700">
          <button
            type="button"
            onClick={() => setViewportMode('mobile')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
              viewportMode === 'mobile'
                ? 'bg-emeraldDeep text-white'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <i className="fas fa-mobile-screen-button" /> Visualização Celular (Android)
          </button>
          <button
            type="button"
            onClick={() => setViewportMode('fullscreen')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
              viewportMode === 'fullscreen'
                ? 'bg-emeraldDeep text-white'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <i className="fas fa-expand" /> Tela Cheia
          </button>
          <a
            href="/api/project/zip/download"
            download="AuditaObra-projeto-completo.zip"
            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 flex items-center gap-1.5 transition no-underline cursor-pointer"
            title="Baixar código-fonte completo compactado em ZIP"
          >
            <i className="fas fa-file-zipper text-amber-400" />
            <span>Baixar ZIP</span>
          </a>
        </div>
      </div>

      {/* VIEWPORT PRINCIPAL */}
      <div className={`app-viewport ${viewportMode === 'fullscreen' ? 'fullscreen-mode' : ''}`}>
        <div className="app-shell">
          <OfflineIndicator />

          {toast && (
            <div className="toast-box" role="status">
              <i
                className={`fas ${
                  toast.type === 'error'
                    ? 'fa-circle-exclamation text-rose-400'
                    : toast.type === 'info'
                    ? 'fa-circle-info text-sky-400'
                    : 'fa-circle-check text-emerald-400'
                }`}
              />
              <span>{toast.msg}</span>
            </div>
          )}

          {!authUser ? (
            <SplashAuthScreen
              playSplash={playSplash}
              onAuthenticated={handleAuthenticated}
              onNotify={notify}
            />
          ) : (
            <>
              {/* CABEÇALHO FIXO (APP HEADER) */}
              <header className="bg-white/95 backdrop-blur-md border-b border-slate-200/80 px-4 pt-3 pb-2.5 z-30 shrink-0">
                <div className="flex items-center justify-between gap-2 mb-2">
                  {/* Brand + Avatar Link para Perfil */}
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-slateDark via-tealDeep to-emeraldDeep flex items-center justify-center text-white shadow-sm relative shrink-0">
                      <i className="fas fa-shield-halved text-base" />
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 border-2 border-white absolute -bottom-0.5 -right-0.5" />
                    </div>
                    <div className="min-w-0">
                      <h1 className="font-display font-bold text-[15px] leading-tight text-slate-900 tracking-tight">
                        Audita<span className="text-emeraldDeep">Obra</span>
                      </h1>
                      <p className="text-[10px] font-medium text-slate-500 leading-tight truncate">
                        {activeNiche.emoji} {activeNiche.title}
                      </p>
                    </div>
                  </div>

                  {/* Right: Security Badge + Install PWA + User Avatar Button -> Perfil */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    <PWAInstallButton variant="compact" />
                    <div className="hidden xs:flex sm:flex items-center gap-1.5 px-2 py-1 rounded-full bg-emerald-50 border border-emerald-200/80">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                      <span className="font-mono text-[9px] font-semibold text-emerald-800 tracking-tight">
                        RLS Ativo
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => setActiveTab('perfil')}
                      title={`Meu Perfil (${displayName})`}
                      className={`flex items-center gap-1.5 pl-1 pr-2 py-1 rounded-full border transition cursor-pointer ${
                        activeTab === 'perfil'
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                          : 'bg-slate-100 hover:bg-slate-200/70 border-slate-200/80 text-slate-800'
                      }`}
                    >
                      <div className="w-6 h-6 rounded-full bg-gradient-to-br from-emeraldBrand to-emeraldDeep text-white font-bold text-[10px] flex items-center justify-center overflow-hidden shrink-0">
                        {displayAvatar && !headerAvatarError ? (
                          <img
                            src={displayAvatar}
                            alt={displayName}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                            onError={() => setHeaderAvatarError(true)}
                          />
                        ) : (
                          <span>{getInitials(displayName)}</span>
                        )}
                      </div>
                      <span className="text-[10.5px] font-bold max-w-[78px] truncate">
                        {displayName.split(' ')[0]}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Seletor Interativo de Unidade / Obra Ativa */}
                <div className="flex items-center gap-1.5">
                  <div className="flex-1 min-w-0 flex items-center gap-2 bg-slate-100/90 hover:bg-slate-200/70 transition rounded-xl px-3 py-1.5 border border-slate-200/80">
                    <i className={`fas ${activeNiche.icon} text-emeraldDeep text-xs shrink-0`} />
                    <label
                      htmlFor="projectSelector"
                      className="text-[10px] font-bold uppercase tracking-wider text-slate-400 shrink-0"
                    >
                      {activeNiche.unitLabel}:
                    </label>
                    <select
                      id="projectSelector"
                      value={activeProject?.id || ''}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setActiveProjectId(nextId);
                        setAssistantProjectId(nextId);
                        const found = projects.find((p) => p.id === nextId);
                        if (found) notify(`Obra ativa: ${found.name}`, 'info');
                      }}
                      className="w-full bg-transparent text-xs font-bold text-slate-800 focus:outline-none cursor-pointer truncate"
                    >
                      {projects.length === 0 ? (
                        <option value="">Carregando obras...</option>
                      ) : (
                        projects.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} • {p.category}
                          </option>
                        ))
                      )}
                    </select>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowNewProjectModal(true)}
                    title="Cadastrar Nova Obra"
                    className="px-2.5 py-1.5 rounded-xl bg-slate-900 hover:bg-tealDeep text-white text-[10.5px] font-bold flex items-center gap-1 shrink-0 transition cursor-pointer"
                  >
                    <i className="fas fa-plus text-emerald-400 text-[10px]" />
                    <span>Nova</span>
                  </button>
                </div>
              </header>

              {/* CONTEÚDO DAS TELAS */}
              <main className="screen-scroll">
                {activeTab === 'dashboard' && (
                  <DashboardScreen
                    data={dashboardData}
                    activeProject={activeProject}
                    auditData={auditData}
                    receiptsList={receiptsList}
                    loading={loadingMap.dashboard}
                    onRefresh={refreshAllRelevant}
                    onNavigateTab={setActiveTab}
                    onOpenReceipt={(receiptId) => {
                      setSelectedReceiptId(receiptId);
                      fetchReceiptSection(receiptId);
                      setActiveTab('recibo');
                    }}
                    onOpenNewProject={() => setShowNewProjectModal(true)}
                    onNotify={notify}
                  />
                )}

                {activeTab === 'recibo' && (
                  <ReciboScreen
                    receiptsList={receiptsList}
                    selectedReceiptId={selectedReceiptId}
                    detail={receiptDetail}
                    projects={projects}
                    activeProjectId={activeProject?.id || ''}
                    loading={loadingMap.recibo}
                    onSelectReceipt={(id) => {
                      setSelectedReceiptId(id);
                      return fetchReceiptSection(id);
                    }}
                    onRefresh={refreshAllRelevant}
                    onNavigateAssistantWithPrompt={handleNavigateAssistantWithPrompt}
                    onNotify={notify}
                  />
                )}

                {activeTab === 'auditar' && (
                  <AuditarScreen
                    data={auditData}
                    projects={projects}
                    activeProjectId={activeProject?.id || ''}
                    loading={loadingMap.auditar}
                    activeFilter={auditFilter}
                    onChangeFilter={(f) => {
                      setAuditFilter(f);
                      fetchAudit(f);
                    }}
                    onRefresh={refreshAllRelevant}
                    onNavigateAssistantWithPrompt={handleNavigateAssistantWithPrompt}
                    onOpenReceipt={(receiptId) => {
                      setSelectedReceiptId(receiptId);
                      fetchReceiptSection(receiptId);
                      setActiveTab('recibo');
                    }}
                    onNotify={notify}
                  />
                )}

                {activeTab === 'assistente' && (
                  <AssistenteScreen
                    data={assistantData}
                    loading={loadingMap.assistente}
                    selectedProjectId={assistantProjectId || activeProject?.id || ''}
                    initialPrompt={pendingAssistantPrompt}
                    initialReceiptId={pendingAssistantReceiptId}
                    onConsumeInitialPrompt={() => {
                      setPendingAssistantPrompt('');
                      setPendingAssistantReceiptId('');
                    }}
                    onSelectProject={(pid) => {
                      setAssistantProjectId(pid);
                      fetchAssistant(pid);
                    }}
                    onRefresh={refreshAllRelevant}
                    onNotify={notify}
                  />
                )}

                {activeTab === 'conquistas' && (
                  <ConquistasScreen
                    data={gamificationData}
                    loading={loadingMap.conquistas}
                    onRefresh={refreshAllRelevant}
                    onOpenProfile={() => setActiveTab('perfil')}
                    onNotify={notify}
                  />
                )}

                {activeTab === 'perfil' && (
                  <PerfilScreen
                    data={profileData}
                    loading={loadingMap.perfil}
                    onProfileSaved={handleProfileSaved}
                    onRefresh={refreshAllRelevant}
                    onGoBack={() => setActiveTab('dashboard')}
                    onLogout={handleLogout}
                    onNotify={notify}
                  />
                )}
              </main>

              {/* BARRA DE NAVEGAÇÃO INFERIOR */}
              <BottomNav
                activeTab={activeTab}
                pendingAlertsCount={pendingAlertsBadge}
                onSelectTab={setActiveTab}
              />

              {/* MODAL NOVA OBRA */}
              {showNewProjectModal && (
                <div
                  className="sheet-backdrop"
                  onClick={() => setShowNewProjectModal(false)}
                >
                  <div className="sheet-panel" onClick={(e) => e.stopPropagation()}>
                    <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto mb-3" />
                    <div className="flex items-center justify-between mb-3">
                      <div>
                        <span className="font-mono text-[10px] font-bold uppercase text-emeraldDeep">
                          Cadastro de Obra
                        </span>
                        <h3 className="font-display font-bold text-base text-slate-900">
                          Nova Obra ou Imóvel
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowNewProjectModal(false)}
                        className="w-8 h-8 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center cursor-pointer"
                      >
                        <i className="fas fa-xmark" />
                      </button>
                    </div>

                    <form onSubmit={handleCreateProject} className="space-y-3">
                      <div>
                        <label className="block text-[10.5px] font-bold text-slate-600 mb-1">
                          Nome da Obra / Imóvel
                        </label>
                        <input
                          type="text"
                          required
                          placeholder="Ex: Casa Condomínio Ipê"
                          value={newProjName}
                          onChange={(e) => setNewProjName(e.target.value)}
                          className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-semibold text-slate-900 focus:outline-none focus:border-emeraldBrand"
                        />
                      </div>
                      <div>
                        <label className="block text-[10.5px] font-bold text-slate-600 mb-1">
                          Cliente / Proprietário
                        </label>
                        <input
                          type="text"
                          required
                          placeholder="Ex: Roberto Almeida"
                          value={newProjClient}
                          onChange={(e) => setNewProjClient(e.target.value)}
                          className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-semibold text-slate-900 focus:outline-none focus:border-emeraldBrand"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[10.5px] font-bold text-slate-600 mb-1">
                            Etapa / Categoria
                          </label>
                          <input
                            type="text"
                            value={newProjCategory}
                            onChange={(e) => setNewProjCategory(e.target.value)}
                            className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-semibold text-slate-900 focus:outline-none focus:border-emeraldBrand"
                          />
                        </div>
                        <div>
                          <label className="block text-[10.5px] font-bold text-slate-600 mb-1">
                            Orçamento Teto (R$)
                          </label>
                          <input
                            type="number"
                            min={1000}
                            value={newProjBudget}
                            onChange={(e) => setNewProjBudget(e.target.value)}
                            className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-mono font-bold text-slate-900 focus:outline-none focus:border-emeraldBrand"
                          />
                        </div>
                      </div>
                      <button
                        type="submit"
                        disabled={creatingProject}
                        className="w-full py-3 rounded-xl bg-gradient-to-r from-emeraldBrand to-emeraldDeep text-white font-bold text-xs shadow-md flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <i className={`fas ${creatingProject ? 'fa-spinner fa-spin' : 'fa-check'}`} />
                        <span>{creatingProject ? 'Salvando Obra...' : 'Cadastrar Obra no Cofre'}</span>
                      </button>
                    </form>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </>
  );
}
