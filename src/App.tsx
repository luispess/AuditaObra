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
  setAuthToken,
  setUnauthorizedHandler,
} from './services/apiClient';
import { BottomNav } from './components/BottomNav';
import { OfflineIndicator } from './components/OfflineIndicator';
import { SplashAuthScreen } from './components/SplashAuthScreen';
import { DashboardScreen } from './components/DashboardScreen';
import { ReciboScreen } from './components/ReciboScreen';
import { AuditarScreen } from './components/AuditarScreen';
import { AssistenteScreen } from './components/AssistenteScreen';
import { ConquistasScreen } from './components/ConquistasScreen';
import { PerfilScreen } from './components/PerfilScreen';

export default function App() {
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [playSplash, setPlaySplash] = useState<boolean>(true);
  const [activeTab, setActiveTab] = useState<TabId>('dashboard');
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' | 'info' } | null>(null);

  const [dashboardData, setDashboardData] = useState<DashboardSummary | null>(null);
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

  const notify = useCallback((msg: string, type: 'success' | 'error' | 'info' = 'info') => {
    setToast({ msg, type });
  }, []);

  const clearSessionState = useCallback(() => {
    setAuthToken(null);
    setAuthUser(null);
    setDashboardData(null);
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
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const fetchDashboard = useCallback(async () => {
    if (!authUser) return;
    setLoadingMap((p) => ({ ...p, dashboard: true }));
    try {
      const res = await apiRequest<DashboardSummary>('/api/dashboard/summary');
      setDashboardData(res);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao carregar início.', 'error');
    } finally {
      setLoadingMap((p) => ({ ...p, dashboard: false }));
    }
  }, [authUser, notify]);

  const fetchReceiptSection = useCallback(
    async (receiptIdOverride?: string) => {
      if (!authUser) return;
      setLoadingMap((p) => ({ ...p, recibo: true }));
      try {
        const listRes = await apiRequest<{ receipts: ReceiptRecord[] }>('/api/receipts');
        setReceiptsList(listRes.receipts);

        const targetId =
          receiptIdOverride ||
          (listRes.receipts.some((r) => r.id === selectedReceiptId) ? selectedReceiptId : listRes.receipts[0]?.id);

        if (targetId) {
          setSelectedReceiptId(targetId);
          const detailRes = await apiRequest<ReceiptDetailResponse>(`/api/receipts/${targetId}`);
          setReceiptDetail(detailRes);
        } else {
          setReceiptDetail(null);
        }
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Erro ao carregar recibo.', 'error');
      } finally {
        setLoadingMap((p) => ({ ...p, recibo: false }));
      }
    },
    [authUser, selectedReceiptId, notify]
  );

  const fetchAudit = useCallback(
    async (filterOverride?: string) => {
      if (!authUser) return;
      const f = filterOverride || auditFilter;
      setLoadingMap((p) => ({ ...p, auditar: true }));
      try {
        const res = await apiRequest<AuditAlertsResponse>(`/api/audit/alerts?filter=${encodeURIComponent(f)}`);
        setAuditData(res);
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Erro ao carregar auditoria.', 'error');
      } finally {
        setLoadingMap((p) => ({ ...p, auditar: false }));
      }
    },
    [authUser, auditFilter, notify]
  );

  const fetchAssistant = useCallback(
    async (projectIdOverride?: string) => {
      if (!authUser) return;
      const projId = projectIdOverride ?? assistantProjectId;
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
    [authUser, assistantProjectId, notify]
  );

  const fetchGamification = useCallback(async () => {
    if (!authUser) return;
    setLoadingMap((p) => ({ ...p, conquistas: true }));
    try {
      const res = await apiRequest<GamificationProfileResponse>('/api/gamification/profile');
      setGamificationData(res);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao carregar conquistas.', 'error');
    } finally {
      setLoadingMap((p) => ({ ...p, conquistas: false }));
    }
  }, [authUser, notify]);

  const fetchProfile = useCallback(async () => {
    if (!authUser) return;
    setLoadingMap((p) => ({ ...p, perfil: true }));
    try {
      const res = await apiRequest<ProfileResponse>('/api/profile');
      setProfileData(res);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao carregar perfil.', 'error');
    } finally {
      setLoadingMap((p) => ({ ...p, perfil: false }));
    }
  }, [authUser, notify]);

  const refreshAllRelevant = useCallback(async () => {
    if (!authUser) return;
    await Promise.all([
      fetchDashboard(),
      fetchAudit(),
      fetchReceiptSection(),
      fetchAssistant(),
      fetchGamification(),
      fetchProfile(),
    ]);
  }, [authUser, fetchDashboard, fetchAudit, fetchReceiptSection, fetchAssistant, fetchGamification, fetchProfile]);

  useEffect(() => {
    if (!authUser) return;
    fetchDashboard();
    fetchAudit();
  }, [authUser, fetchDashboard, fetchAudit]);

  useEffect(() => {
    if (!authUser) return;
    if (activeTab === 'recibo') fetchReceiptSection();
    if (activeTab === 'auditar') fetchAudit();
    if (activeTab === 'assistente') fetchAssistant();
    if (activeTab === 'conquistas') fetchGamification();
    if (activeTab === 'perfil') fetchProfile();
  }, [authUser, activeTab]);

  const handleProfileSaved = (updated: ProfileResponse) => {
    setProfileData(updated);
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
          }
        : prev
    );
  };

  const handleAuthenticated = (session: AuthSessionResponse) => {
    setAuthToken(session.token);
    setAuthUser(session.user);
    setActiveTab('dashboard');
    notify(`Bem-vindo(a), ${session.user.name}!`, 'success');
  };

  const handleLogout = async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // Proceed clearing local session even if server already expired token
    } finally {
      setPlaySplash(false);
      clearSessionState();
      notify('Sessão encerrada com segurança.', 'info');
    }
  };

  const handleOpenProjectReceipt = async (projectId: string) => {
    if (!authUser) return;
    try {
      const listRes = await apiRequest<{ receipts: ReceiptRecord[] }>(
        `/api/receipts?projectId=${encodeURIComponent(projectId)}`
      );
      if (listRes.receipts.length > 0) {
        const firstId = listRes.receipts[0].id;
        setSelectedReceiptId(firstId);
        await fetchReceiptSection(firstId);
        setActiveTab('recibo');
      } else {
        setAssistantProjectId(projectId);
        setActiveTab('auditar');
        notify('Este projeto ainda não possui recibos. Envie o primeiro abaixo!', 'info');
      }
    } catch {
      setActiveTab('recibo');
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

  return (
    <div className="app-viewport">
      <div className="mobile-container">
        <OfflineIndicator />

        {toast && (
          <div className={`toast-banner toast-${toast.type}`} role="status">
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
            {activeTab === 'dashboard' && (
              <DashboardScreen
                data={dashboardData}
                loading={loadingMap.dashboard}
                onRefresh={refreshAllRelevant}
                onNavigateTab={setActiveTab}
                onOpenProjectReceipt={handleOpenProjectReceipt}
                onLogout={handleLogout}
                onNotify={notify}
              />
            )}

            {activeTab === 'recibo' && (
              <ReciboScreen
                receiptsList={receiptsList}
                selectedReceiptId={selectedReceiptId}
                detail={receiptDetail}
                projects={dashboardData?.projects || []}
                loading={loadingMap.recibo}
                onSelectReceipt={(id) => {
                  setSelectedReceiptId(id);
                  fetchReceiptSection(id);
                }}
                onRefresh={refreshAllRelevant}
                onGoBack={() => setActiveTab('dashboard')}
                onNavigateAssistantWithPrompt={handleNavigateAssistantWithPrompt}
                onNavigateTab={setActiveTab}
                onNotify={notify}
              />
            )}

            {activeTab === 'auditar' && (
              <AuditarScreen
                data={auditData}
                projects={dashboardData?.projects || []}
                loading={loadingMap.auditar}
                activeFilter={auditFilter}
                onChangeFilter={(f) => {
                  setAuditFilter(f);
                  fetchAudit(f);
                }}
                onRefresh={refreshAllRelevant}
                onGoBack={() => setActiveTab('dashboard')}
                onNavigateAssistantWithPrompt={handleNavigateAssistantWithPrompt}
                onOpenReceipt={(receiptId) => {
                  setSelectedReceiptId(receiptId);
                  setActiveTab('recibo');
                }}
                onNotify={notify}
              />
            )}

            {activeTab === 'assistente' && (
              <AssistenteScreen
                data={assistantData}
                loading={loadingMap.assistente}
                selectedProjectId={assistantProjectId}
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
                onGoBack={() => setActiveTab('dashboard')}
                onNotify={notify}
              />
            )}

            {activeTab === 'conquistas' && (
              <ConquistasScreen
                data={gamificationData}
                loading={loadingMap.conquistas}
                onRefresh={refreshAllRelevant}
                onGoBack={() => setActiveTab('dashboard')}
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

            <BottomNav
              activeTab={activeTab}
              pendingAlertsCount={pendingAlertsBadge}
              onSelectTab={setActiveTab}
            />
          </>
        )}
      </div>
    </div>
  );
}
