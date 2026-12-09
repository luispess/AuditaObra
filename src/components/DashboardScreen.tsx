import React, { useState } from 'react';
import { DashboardSummary, ProjectItem, TabId } from '../types/copiloto';
import { apiRequest, downloadBlob } from '../services/apiClient';
import { PWAInstallButton } from './PWAInstallButton';

interface DashboardScreenProps {
  data: DashboardSummary | null;
  loading: boolean;
  onRefresh: () => Promise<void>;
  onNavigateTab: (tab: TabId) => void;
  onOpenProjectReceipt: (projectId: string) => void;
  onLogout: () => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

function formatBRL(val: number): string {
  return val.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 0, maximumFractionDigits: 0 });
}

export const DashboardScreen: React.FC<DashboardScreenProps> = ({
  data,
  loading,
  onRefresh,
  onNavigateTab,
  onOpenProjectReceipt,
  onLogout,
  onNotify,
}) => {
  const [showNewProject, setShowNewProject] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [selectedIntegration, setSelectedIntegration] = useState<{ name: string; status: string; detail: string } | null>(null);
  const [exporting, setExporting] = useState(false);

  const [projName, setProjName] = useState('');
  const [clientName, setClientName] = useState('');
  const [projCategory, setProjCategory] = useState('Hidráulica & Elétrica');
  const [budgetTotal, setBudgetTotal] = useState('15000');
  const [creatingProj, setCreatingProj] = useState(false);

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projName.trim() || !clientName.trim()) return;
    setCreatingProj(true);
    try {
      await apiRequest('/api/projects', {
        method: 'POST',
        body: JSON.stringify({
          name: projName.trim(),
          clientName: clientName.trim(),
          category: projCategory.trim(),
          budgetTotal: Number(budgetTotal) || 10000,
        }),
      });
      setProjName('');
      setClientName('');
      setBudgetTotal('15000');
      setShowNewProject(false);
      await onRefresh();
      onNotify('Novo projeto cadastrado com sucesso!', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao criar projeto.', 'error');
    } finally {
      setCreatingProj(false);
    }
  };

  const handleExportClosing = async (format: 'zip' | 'csv') => {
    setExporting(true);
    try {
      await downloadBlob('/api/closing/export', `fechamento_contabil.${format}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ format }),
      });
      onNotify(`Fechamento exportado em ${format.toUpperCase()} com sucesso!`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao exportar fechamento.', 'error');
    } finally {
      setExporting(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="screen-loading">
        <i className="fas fa-circle-notch fa-spin" />
        <p>Carregando painel do Copiloto...</p>
      </div>
    );
  }

  const user = data?.user;
  const kpis = data?.kpis;
  const projects = data?.projects || [];
  const closing = data?.closing;
  const gamification = data?.gamification;
  const xpPct = gamification ? Math.min(100, Math.round((gamification.levelXp / gamification.nextLevelXp) * 100)) : 82;

  return (
    <div className="screen-shell">
      <header className="header">
        <div className="top-bar">
          <div className="user-info">
            <button
              type="button"
              className="avatar avatar-link-btn"
              onClick={() => onNavigateTab('perfil')}
              aria-label="Abrir Meu Perfil e Configurações"
              title="Meu Perfil & Configurações"
            >
              {user?.avatar_url ? (
                <img src={user.avatar_url} alt={user?.name || 'Perfil'} className="avatar-photo-img" />
              ) : (
                '👩🏻‍💼'
              )}
            </button>
            <div className="user-text">
              <h2>{user?.name || 'Mariana Silva'}</h2>
              <p>Copiloto IA Ativo 🟢</p>
            </div>
          </div>
          <div className="header-right-actions">
            <PWAInstallButton />
            <button
              type="button"
              className="notification-icon"
              onClick={() => setShowNotifications(true)}
              aria-label="Notificações"
            >
              <i className="far fa-bell" />
              {(kpis?.openAlertsCount || 0) > 0 && (
                <span className="badge">{kpis?.openAlertsCount}</span>
              )}
            </button>
            <button
              type="button"
              className="notification-icon"
              onClick={onLogout}
              aria-label="Sair da conta"
              title="Sair"
            >
              <i className="fas fa-sign-out-alt" />
            </button>
          </div>
        </div>

        <div className="kpi-grid">
          <div className="kpi-card">
            <h4>Processado (Mês)</h4>
            <h1>{formatBRL(kpis?.processedMonth ?? 18420)}</h1>
            <p>
              <i className="fas fa-arrow-up kpi-up-icon" /> {kpis?.receiptCount ?? 124} comprovantes
            </p>
          </div>
          <div className="kpi-card">
            <h4>Economia / Recuperado</h4>
            <h1>{formatBRL(kpis?.savedMonth ?? 1150)}</h1>
            <p>
              <i className="fas fa-trophy kpi-trophy-icon" /> Evitou prejuízo
            </p>
          </div>
        </div>
      </header>

      <div className="content-scroll content-scroll-dashboard">
        <div className="section-title-row">
          <h3 className="section-title">
            Projetos &amp; Centros de Custo <i className="fas fa-folder-open" />
          </h3>
          <button
            type="button"
            className="btn-add-mini"
            onClick={() => setShowNewProject(true)}
          >
            <i className="fas fa-plus" /> Novo
          </button>
        </div>

        {projects.map((proj: ProjectItem) => {
          const pct = proj.budget_total > 0 ? Math.min(100, Math.round((proj.audited_total / proj.budget_total) * 100)) : 0;
          const isOk = proj.status === 'OK';
          const isPending = proj.status === 'AGUARDANDO';

          return (
            <div
              key={proj.id}
              className="project-card clickable-card"
              onClick={() => onOpenProjectReceipt(proj.id)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') onOpenProjectReceipt(proj.id);
              }}
            >
              <div className="project-header">
                <h4>{proj.name} • {proj.client_name}</h4>
                <span className={`project-status ${isOk ? 'ok' : isPending ? 'pending' : ''}`}>
                  {isOk
                    ? '100% OK ✓'
                    : isPending
                    ? 'Aguardando Notas 🕒'
                    : `${proj.audit_pct}% auditado • ${proj.pending_count} pendência ⚠`}
                </span>
              </div>

              {!isPending && (
                <>
                  <p className="project-value">
                    <strong>{formatBRL(proj.audited_total)}</strong> / {formatBRL(proj.budget_total)}
                  </p>
                  <div className="progress-bar">
                    <div
                      className={`progress-fill ${proj.status === 'ATIVO' ? 'green' : ''}`}
                      style={{ width: `${proj.status === 'ATIVO' ? Math.max(pct, proj.audit_pct) : pct}%` }}
                    />
                  </div>
                </>
              )}

              {proj.status === 'ATIVO' && (
                <div className="project-footer">
                  <span>Última atualização: {proj.updated_label}</span>
                  <span>👥 {proj.team_count}</span>
                </div>
              )}
            </div>
          );
        })}

        <h3 className="section-title">
          Fechamento &amp; Envio p/ Contador <i className="fas fa-building" />
        </h3>
        <div className="closing-card">
          <h3>Fechamento do Mês ({closing?.monthLabel || 'Dezembro'})</h3>
          <p>{closing?.auditedCount ?? 82} Recibos, NF-es e PIX auditados prontos para a contabilidade</p>
          <div className="tags">
            {(closing?.tags || ['XMLs gerados', 'Sem inconsistências', 'Organizado por Categoria']).map((t) => (
              <span key={t} className="tag">{t}</span>
            ))}
          </div>
          <div className="export-actions-row">
            <button
              type="button"
              className="btn-export"
              disabled={exporting}
              onClick={() => handleExportClosing('zip')}
            >
              <i className={`fas ${exporting ? 'fa-spinner fa-spin' : 'fa-file-export'}`} />
              {exporting ? 'Gerando Pacote...' : 'Exportar Relatório (ZIP/XML/CSV)'}
            </button>
          </div>
        </div>

        <h3 className="section-title">
          Game &amp; Conquistas: Nível Nota 10 <i className="fas fa-trophy" />
        </h3>
        <div
          className="game-card clickable-card"
          onClick={() => onNavigateTab('conquistas')}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') onNavigateTab('conquistas');
          }}
        >
          <div className="game-header">
            <span>
              Nível {gamification?.level ?? 4} ({gamification?.levelXp ?? 820} / {gamification?.nextLevelXp ?? 1000} XP)
            </span>
            <span className="game-next-label">Próximo: Mestre das Notas</span>
          </div>
          <div className="game-xp-bar">
            <div className="game-xp-fill" style={{ width: `${xpPct}%` }} />
          </div>

          <div className="badge-row">
            <span className="badge-row-emoji">🛡️</span>
            <span>
              <strong>{formatBRL(gamification?.savedMonth ?? 1150)}</strong> em fraudes/erros evitados este mês!
            </span>
          </div>
          <div className="badge-row">
            <span className="badge-row-emoji">🚀</span>
            <span>
              Desafio Semanal: 100% dos recibos lançados (+200 XP) •{' '}
              <strong>
                {gamification?.activeChallenge?.current ?? 4}/{gamification?.activeChallenge?.target ?? 5}
              </strong>{' '}
              concluídos
            </span>
          </div>
        </div>

        <h3 className="section-title">
          Insights do Copiloto IA <i className="fas fa-lightbulb" />
        </h3>
        <div className="insight-card">
          {(data?.insights || []).map((ins) => (
            <p key={ins.title}>
              {ins.icon} <strong>{ins.title}</strong> {ins.text}
            </p>
          ))}
        </div>

        <h3 className="section-title">
          Integrações Ativas <i className="fas fa-bolt" />
        </h3>
        <div className="integrations-scroll">
          {(data?.integrations || []).map((item) => {
            const iconMap: Record<string, { cls: string; color: string }> = {
              whatsapp: { cls: 'fab fa-whatsapp', color: '#25D366' },
              cnpj: { cls: 'fas fa-search-dollar', color: '#0984e3' },
              drive: { cls: 'fab fa-google-drive', color: '#f1c40f' },
              pix: { cls: 'fas fa-university', color: '#2c3e50' },
            };
            const ico = iconMap[item.id] || { cls: 'fas fa-plug', color: '#6C5CE7' };
            return (
              <button
                key={item.id}
                type="button"
                className="integration-item"
                onClick={() => setSelectedIntegration(item)}
              >
                <i className={ico.cls} style={{ color: ico.color }} />
                <span>{item.name}</span>
                <small>
                  <i className="fas fa-circle integration-dot" /> {item.status}
                </small>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          className="chat-footer clickable-card"
          onClick={() => onNavigateTab('assistente')}
        >
          🤖 Copiloto IA: &ldquo;Precisa de ajuda com algum recibo? Me chama!&rdquo;
        </button>
      </div>

      {/* Modal: Novo Projeto */}
      {showNewProject && (
        <div className="modal-overlay active" onClick={() => setShowNewProject(false)}>
          <div className="modal-content modal-form" onClick={(e) => e.stopPropagation()}>
            <div className="modal-icon">
              <i className="fas fa-folder-plus" />
            </div>
            <h2>Novo Projeto / Obra</h2>
            <form onSubmit={handleCreateProject} className="form-stack">
              <label className="form-label">
                Nome da Obra / Imóvel
                <input
                  type="text"
                  required
                  placeholder="Ex: Cobertura Vila Nova"
                  value={projName}
                  onChange={(e) => setProjName(e.target.value)}
                />
              </label>
              <label className="form-label">
                Cliente / Proprietário
                <input
                  type="text"
                  required
                  placeholder="Ex: Sra. Beatriz"
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                />
              </label>
              <label className="form-label">
                Categoria Principal
                <input
                  type="text"
                  value={projCategory}
                  onChange={(e) => setProjCategory(e.target.value)}
                />
              </label>
              <label className="form-label">
                Orçamento Planejado (R$)
                <input
                  type="number"
                  min="100"
                  step="50"
                  value={budgetTotal}
                  onChange={(e) => setBudgetTotal(e.target.value)}
                />
              </label>
              <div className="modal-btn-row">
                <button
                  type="button"
                  className="btn-secondary-modal"
                  onClick={() => setShowNewProject(false)}
                >
                  Cancelar
                </button>
                <button type="submit" className="btn-close" disabled={creatingProj}>
                  {creatingProj ? 'Salvando...' : 'Criar Projeto'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Notificações */}
      {showNotifications && (
        <div className="modal-overlay active" onClick={() => setShowNotifications(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-icon">
              <i className="fas fa-bell" />
            </div>
            <h2>Notificações ({kpis?.openAlertsCount ?? 0})</h2>
            <p>
              Você tem {kpis?.openAlertsCount ?? 0} alerta(s) forense(s) aberto(s) na Central de Auditoria e{' '}
              {projects.filter((p) => p.status === 'AGUARDANDO').length} projeto(s) aguardando notas.
            </p>
            <div className="modal-btn-row">
              <button
                type="button"
                className="btn-secondary-modal"
                onClick={() => setShowNotifications(false)}
              >
                Fechar
              </button>
              <button
                type="button"
                className="btn-close"
                onClick={() => {
                  setShowNotifications(false);
                  onNavigateTab('auditar');
                }}
              >
                Ir para Auditoria
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Detalhe Integração */}
      {selectedIntegration && (
        <div className="modal-overlay active" onClick={() => setSelectedIntegration(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-icon">
              <i className="fas fa-bolt" />
            </div>
            <h2>{selectedIntegration.name} ({selectedIntegration.status})</h2>
            <p>{selectedIntegration.detail}</p>
            <button type="button" className="btn-close" onClick={() => setSelectedIntegration(null)}>
              Entendi
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
