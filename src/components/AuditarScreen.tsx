import React, { useRef, useState } from 'react';
import {
  AuditAlertRow,
  AuditAlertsResponse,
  AuditRules,
  ProjectItem,
} from '../types/copiloto';
import { apiRequest, downloadBlob } from '../services/apiClient';

interface AuditarScreenProps {
  data: AuditAlertsResponse | null;
  projects: ProjectItem[];
  loading: boolean;
  activeFilter: string;
  onChangeFilter: (filter: string) => void;
  onRefresh: () => Promise<void>;
  onGoBack: () => void;
  onNavigateAssistantWithPrompt: (projectId: string, prompt: string, receiptId: string) => void;
  onOpenReceipt: (receiptId: string) => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

function formatBRL(v: number): string {
  return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export const AuditarScreen: React.FC<AuditarScreenProps> = ({
  data,
  projects,
  loading,
  activeFilter,
  onChangeFilter,
  onRefresh,
  onGoBack,
  onNavigateAssistantWithPrompt,
  onOpenReceipt,
  onNotify,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [scanning, setScanning] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [showCustomRuleModal, setShowCustomRuleModal] = useState(false);
  const [showUploadHintModal, setShowUploadHintModal] = useState(false);
  const [thresholdInput, setThresholdInput] = useState('10');
  const [uploadProjectId, setUploadProjectId] = useState('');
  const [manualText, setManualText] = useState('');

  const handleRunScan = async () => {
    setScanning(true);
    try {
      const res = await apiRequest<{ scannedCount: number; newAlertsCount: number }>('/api/audit/scan', {
        method: 'POST',
      });
      await onRefresh();
      onNotify(
        `Varredura concluída em ${res.scannedCount} recibo(s): ${res.newAlertsCount} novo(s) alerta(s).`,
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao executar varredura.', 'error');
    } finally {
      setScanning(false);
    }
  };

  const handleToggleRule = async (key: keyof AuditRules, value: boolean | number) => {
    try {
      await apiRequest('/api/audit/rules', {
        method: 'PUT',
        body: JSON.stringify({ [key]: value }),
      });
      await onRefresh();
      onNotify('Regra de auditoria atualizada!', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao salvar regra.', 'error');
    }
  };

  const handleResolveAlert = async (alert: AuditAlertRow, action: string, aiPrompt?: string) => {
    setResolvingId(alert.id);
    try {
      await apiRequest(`/api/audit/alerts/${alert.id}/resolve`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      await onRefresh();
      if (aiPrompt) {
        onNavigateAssistantWithPrompt(alert.project_id, aiPrompt, alert.receipt_id);
      } else {
        onNotify(`Alerta atualizado (${action})! +50 XP creditados.`, 'success');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao resolver alerta.', 'error');
    } finally {
      setResolvingId(null);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      if (uploadProjectId || projects[0]?.id) {
        formData.append('projectId', uploadProjectId || projects[0].id);
      }
      const res = await apiRequest<{ receiptId: string; shortCode: string; alertsCount: number }>('/api/receipts/upload', {
        method: 'POST',
        body: formData,
      });
      await onRefresh();
      onNotify(
        `Comprovante ${res.shortCode} auditado! ${res.alertsCount} alerta(s) detectado(s).`,
        res.alertsCount > 0 ? 'info' : 'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao enviar comprovante.', 'error');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleManualAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualText.trim()) return;
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('manualHint', manualText.trim());
      if (uploadProjectId || projects[0]?.id) {
        formData.append('projectId', uploadProjectId || projects[0].id);
      }
      const res = await apiRequest<{ receiptId: string; shortCode: string; alertsCount: number }>('/api/receipts/upload', {
        method: 'POST',
        body: formData,
      });
      setManualText('');
      setShowUploadHintModal(false);
      await onRefresh();
      onNotify(`Recibo ${res.shortCode} processado pela IA (${res.alertsCount} alerta(s))!`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao analisar texto.', 'error');
    } finally {
      setUploading(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="screen-loading">
        <i className="fas fa-circle-notch fa-spin" />
        <p>Carregando Central de Auditoria...</p>
      </div>
    );
  }

  const kpis = data?.kpis;
  const alerts = data?.alerts || [];
  const rules = data?.rules;
  const summary = data?.summary;

  const filters = [
    { key: 'TODOS', label: `Todos (${kpis?.activeCount ?? alerts.length})` },
    { key: 'PIX_AGENDADO', label: 'PIX Agendado' },
    { key: 'DUPLICIDADE', label: 'Duplicados' },
    { key: 'CNPJ', label: 'CNPJ/Fiscal' },
    { key: 'SOBREPRECO', label: 'Sobrepreço' },
  ];

  return (
    <div className="screen-shell">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,.pdf,application/pdf,.xml,application/xml,text/xml"
        className="hidden-file-input"
        onChange={handleFileUpload}
      />

      <header className="detail-header">
        <button type="button" className="icon-btn" onClick={onGoBack} aria-label="Voltar">
          <i className="fas fa-chevron-left" />
        </button>
        <div className="header-title-area header-title-center">
          <h2>Central de Auditoria IA 🛡️</h2>
          <p>Auditor Forense • {kpis?.activeCount ?? 0} pendência(s) detectada(s)</p>
        </div>
        <button
          type="button"
          className="icon-btn"
          onClick={() => setShowUploadHintModal(true)}
          title="Subir novo comprovante ou texto"
        >
          <i className="fas fa-plus-circle" />
        </button>
      </header>

      <div className="content-scroll">
        {/* KPIs */}
        <div className="audit-kpi-grid">
          <div className="audit-kpi-card risk">
            <h4>Em Risco:</h4>
            <h2>
              {formatBRL(kpis?.riskTotal ?? 0)} <i className="fas fa-exclamation-triangle" style={{ fontSize: 10 }} />
            </h2>
            <p>{kpis?.activeCount ?? 0} incidência(s) ativa(s)</p>
          </div>
          <div className="audit-kpi-card savings">
            <h4>Economia Mês:</h4>
            <h2>
              {formatBRL(kpis?.savedMonth ?? 1150)} <i className="fas fa-trophy" style={{ fontSize: 10 }} />
            </h2>
            <p>Evitado em fraudes</p>
          </div>
          <div className="audit-kpi-card score">
            <h4>Score Integridade:</h4>
            <h2>
              {kpis?.integrityScore ?? 96}% <i className="fas fa-check-circle" style={{ fontSize: 10 }} />
            </h2>
            <p>Excelente • Nível 10</p>
          </div>
        </div>

        {/* Filtros */}
        <div className="filters-scroll">
          {filters.map((f) => (
            <button
              key={f.key}
              type="button"
              className={`filter-pill ${activeFilter === f.key ? 'active' : ''}`}
              onClick={() => onChangeFilter(f.key)}
            >
              {f.label}
            </button>
          ))}
        </div>

        {/* Varredura Forense */}
        <div className="scan-card">
          <div className="scan-title">
            Varredura Forense Ativa <i className="fas fa-search text-light" style={{ fontSize: 12 }} />
          </div>
          <div className="scan-desc">IA revisando metadados, chaves PIX e notas em tempo real</div>

          <button type="button" className="btn-scan" disabled={scanning} onClick={handleRunScan}>
            <span className="scan-badge">Lê em 3s!</span>
            <i className={`fas ${scanning ? 'fa-spinner fa-spin' : 'fa-bolt'}`} />
            {scanning ? 'Executando Varredura Forense...' : 'Rodar Auditoria Completa Agora'}
          </button>

          <div className="upload-action-strip">
            <button
              type="button"
              className="btn-upload-doc"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
            >
              <i className={`fas ${uploading ? 'fa-spinner fa-spin' : 'fa-camera'}`} />
              {uploading ? 'Auditando Arquivo...' : 'Subir Nota / PIX / XML (IA + Forense)'}
            </button>
          </div>

          <div className="toggle-row">
            <span>
              Bloqueio Automático de PIX Agendado: {rules?.block_scheduled_pix ? 'ON' : 'OFF'}
            </span>
            <label className="switch">
              <input
                type="checkbox"
                checked={Boolean(rules?.block_scheduled_pix)}
                onChange={(e) => handleToggleRule('block_scheduled_pix', e.target.checked)}
              />
              <span className="slider" />
            </label>
          </div>
        </div>

        {/* Lista de Alertas */}
        {alerts.length === 0 ? (
          <div className="card empty-audit-card">
            <i className="fas fa-shield-alt" />
            <h4>Nenhum alerta pendente neste filtro!</h4>
            <p>Todos os comprovantes filtrados estão em conformidade.</p>
          </div>
        ) : (
          alerts.map((alert) => {
            const isDanger = alert.severity === 'danger' || alert.alert_type === 'PIX_AGENDADO';
            const isResolving = resolvingId === alert.id;

            let leftBtn = { label: 'Resolver (IA)', icon: 'fa-comments', action: 'RESOLVER', prompt: '' };
            let rightBtn = { label: 'Aceitar', icon: 'fa-check', action: 'ACEITAR' };

            if (alert.alert_type === 'PIX_AGENDADO') {
              leftBtn = {
                label: 'Cobrar PIX Definitivo (IA)',
                icon: 'fa-comments',
                action: 'COBRAR_PIX',
                prompt: `Cobrar comprovante de PIX definitivo liquidado referente a: ${alert.subtitle}`,
              };
              rightBtn = { label: 'Rejeitar', icon: 'fa-times', action: 'REJEITAR' };
            } else if (alert.alert_type === 'DUPLICIDADE') {
              leftBtn = { label: 'Mesclar / Excluir Cópia', icon: 'fa-trash', action: 'MESCLAR', prompt: '' };
              rightBtn = { label: 'Manter Ambas', icon: 'fa-check', action: 'MANTER' };
            } else if (alert.alert_type === 'CNPJ_IRREGULAR') {
              leftBtn = {
                label: 'Solicitar Nota Válida',
                icon: 'fa-envelope',
                action: 'SOLICITAR_NOTA',
                prompt: `Solicitar nota fiscal regular e válida referente a: ${alert.subtitle}`,
              };
              rightBtn = { label: 'Bloquear Fornecedor', icon: 'fa-lock', action: 'BLOQUEAR_FORNECEDOR' };
            } else if (alert.alert_type === 'SOBREPRECO') {
              leftBtn = {
                label: 'Negociar Desconto (IA)',
                icon: 'fa-comments',
                action: 'NEGOCIAR',
                prompt: `Negociar desconto por sobrepreço detectado em: ${alert.subtitle}`,
              };
              rightBtn = { label: 'Aceitar Valor', icon: 'fa-check', action: 'ACEITAR' };
            }

            return (
              <div key={alert.id} className={`alert-card ${isDanger ? 'danger' : 'warning'}`}>
                <button
                  type="button"
                  className="alert-title-btn"
                  onClick={() => onOpenReceipt(alert.receipt_id)}
                >
                  <i
                    className={`fas ${
                      alert.alert_type === 'DUPLICIDADE'
                        ? 'fa-copy'
                        : alert.alert_type === 'SOBREPRECO'
                        ? 'fa-lightbulb'
                        : 'fa-exclamation-triangle'
                    }`}
                  />
                  <span>{alert.title}</span>
                </button>
                <div className="alert-subtitle">{alert.subtitle}</div>

                <div
                  className={`alert-box ${
                    isDanger || alert.alert_type === 'CNPJ_IRREGULAR' ? 'red-text' : ''
                  }`}
                >
                  <i
                    className={`fas ${
                      alert.alert_type === 'DUPLICIDADE'
                        ? 'fa-file-invoice'
                        : alert.alert_type === 'CNPJ_IRREGULAR'
                        ? 'fa-ban'
                        : 'fa-search'
                    }`}
                  />
                  <span>{alert.forensic_message}</span>
                </div>

                <div className="alert-actions">
                  <button
                    type="button"
                    className="btn-alert-outline"
                    disabled={isResolving}
                    onClick={() => handleResolveAlert(alert, leftBtn.action, leftBtn.prompt || undefined)}
                  >
                    <i className={`fas ${leftBtn.icon}`} /> {leftBtn.label}
                  </button>
                  <button
                    type="button"
                    className="btn-alert-solid"
                    disabled={isResolving}
                    onClick={() => handleResolveAlert(alert, rightBtn.action)}
                  >
                    {rightBtn.label} <i className={`fas ${rightBtn.icon}`} />
                  </button>
                </div>
              </div>
            );
          })
        )}

        {/* Regras de Auditoria */}
        <div className="rules-card">
          <div className="summary-title">
            Regras de Auditoria Automática <i className="fas fa-cog text-light" />
          </div>

          <div className="rule-item">
            <span>Bloquear PIX Agendado automaticamente</span>
            <label className="switch">
              <input
                type="checkbox"
                checked={Boolean(rules?.block_scheduled_pix)}
                onChange={(e) => handleToggleRule('block_scheduled_pix', e.target.checked)}
              />
              <span className="slider" />
            </label>
          </div>
          <div className="rule-item">
            <span>Checar CNPJ &amp; CNAE na Receita Federal</span>
            <label className="switch">
              <input
                type="checkbox"
                checked={Boolean(rules?.check_cnpj_cnae)}
                onChange={(e) => handleToggleRule('check_cnpj_cnae', e.target.checked)}
              />
              <span className="slider" />
            </label>
          </div>
          <div className="rule-item">
            <span>Alertar sobrepreço acima de {rules?.overprice_threshold_pct ?? 10}%</span>
            <label className="switch">
              <input
                type="checkbox"
                checked={Boolean(rules?.alert_overprice_above_10)}
                onChange={(e) => handleToggleRule('alert_overprice_above_10', e.target.checked)}
              />
              <span className="slider" />
            </label>
          </div>
          <div className="rule-item">
            <span>Detectar itens pessoais / bebidas</span>
            <label className="switch">
              <input
                type="checkbox"
                checked={Boolean(rules?.detect_personal_items)}
                onChange={(e) => handleToggleRule('detect_personal_items', e.target.checked)}
              />
              <span className="slider" />
            </label>
          </div>

          <button
            type="button"
            className="btn-link"
            onClick={() => {
              setThresholdInput(String(rules?.overprice_threshold_pct ?? 10));
              setShowCustomRuleModal(true);
            }}
          >
            <i className="fas fa-cog" /> Gerenciar Regras Customizadas
          </button>
        </div>

        {/* Resumo Concluído */}
        <div className="summary-card">
          <div className="summary-title">
            Resumo de Auditorias Concluídas <i className="fas fa-check-circle" style={{ color: 'var(--green)' }} />
          </div>

          <div className="summary-content">
            <h4>
              <i className="fas fa-check-circle" /> {summary?.approvedReceiptsCount ?? 79} Recibos Aprovados sem Ressalvas
            </h4>
            <p>
              <i className="far fa-clock" /> Última varredura: {summary?.lastScanLabel || 'Hoje'}
            </p>
            <p>
              Economia estimada em fraudes e erros:{' '}
              <strong style={{ color: 'var(--green)' }}>{formatBRL(summary?.savedMonth ?? 1150)}</strong>
            </p>
          </div>

          <button
            type="button"
            className="btn-export-log"
            onClick={() =>
              downloadBlob('/api/audit/export-log', 'log_forense_auditoria.csv')
                .then(() => onNotify('Log forense exportado!', 'success'))
                .catch((e) => onNotify(e.message, 'error'))
            }
          >
            Exportar Log Forense para Contador (CSV) <i className="fas fa-download" />
          </button>
        </div>

        <div className="chat-bubble">
          <div className="avatar">
            <i className="fas fa-robot" />
          </div>
          <p>
            <strong>Copiloto IA:</strong> &ldquo;Tudo verificado por aqui. Alguma dúvida sobre as regras?&rdquo;
          </p>
        </div>
      </div>

      {/* Modal: Regras Customizadas */}
      {showCustomRuleModal && (
        <div className="modal-overlay active" onClick={() => setShowCustomRuleModal(false)}>
          <div className="modal-content modal-form" onClick={(e) => e.stopPropagation()}>
            <h2>Tolerância de Sobrepreço (%)</h2>
            <p>Defina o percentual máximo acima da média regional antes de disparar alerta.</p>
            <label className="form-label">
              Percentual (%)
              <input
                type="number"
                min="1"
                max="100"
                value={thresholdInput}
                onChange={(e) => setThresholdInput(e.target.value)}
              />
            </label>
            <div className="modal-btn-row">
              <button type="button" className="btn-secondary-modal" onClick={() => setShowCustomRuleModal(false)}>
                Cancelar
              </button>
              <button
                type="button"
                className="btn-close"
                onClick={async () => {
                  await handleToggleRule('overprice_threshold_pct', Number(thresholdInput) || 10);
                  setShowCustomRuleModal(false);
                }}
              >
                Salvar Regra
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Enviar Comprovante / Texto para Auditoria IA */}
      {showUploadHintModal && (
        <div className="modal-overlay active" onClick={() => setShowUploadHintModal(false)}>
          <div className="modal-content modal-form" onClick={(e) => e.stopPropagation()}>
            <h2>Auditar Novo Comprovante</h2>
            <form onSubmit={handleManualAnalyze} className="form-stack">
              <label className="form-label">
                Projeto Destino
                <select
                  value={uploadProjectId || projects[0]?.id || ''}
                  onChange={(e) => setUploadProjectId(e.target.value)}
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} • {p.client_name}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className="btn-upload-doc"
                onClick={() => {
                  setShowUploadHintModal(false);
                  fileInputRef.current?.click();
                }}
              >
                <i className="fas fa-file-upload" /> Escolher Imagem / PDF / XML
              </button>
              <label className="form-label">
                Ou cole texto de comprovante / PIX:
                <textarea
                  rows={3}
                  placeholder="Ex: PIX Agendado para 12/12/2026 - Depósito Central CNPJ 12.345.678/0001-90 - R$ 540,00 Cabo Flexível 4mm"
                  value={manualText}
                  onChange={(e) => setManualText(e.target.value)}
                />
              </label>
              <div className="modal-btn-row">
                <button type="button" className="btn-secondary-modal" onClick={() => setShowUploadHintModal(false)}>
                  Cancelar
                </button>
                <button type="submit" className="btn-close" disabled={uploading}>
                  {uploading ? 'Auditando...' : 'Analisar com IA'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
