import React, { useRef, useState } from 'react';
import {
  AuditAlertRow,
  AuditAlertsResponse,
  ProjectItem,
  ReceiptUploadResponse,
} from '../types/copiloto';
import { apiRequest, apiUpload, downloadAuthenticatedFile } from '../services/apiClient';

interface AuditarScreenProps {
  data: AuditAlertsResponse | null;
  projects: ProjectItem[];
  activeProjectId: string;
  loading: boolean;
  activeFilter: string;
  onChangeFilter: (filter: string) => void;
  onRefresh: () => Promise<void>;
  onNavigateAssistantWithPrompt: (projectId: string, prompt: string, receiptId: string) => void;
  onOpenReceipt: (receiptId: string) => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

function formatBRL(val: number): string {
  return Number(val || 0).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

export const AuditarScreen: React.FC<AuditarScreenProps> = ({
  data,
  projects,
  activeProjectId,
  loading,
  activeFilter,
  onChangeFilter,
  onRefresh,
  onNavigateAssistantWithPrompt,
  onOpenReceipt,
  onNotify,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [scanning, setScanning] = useState(false);
  const [scanResultMsg, setScanResultMsg] = useState<string | null>(null);
  const [scanStep, setScanStep] = useState(0);
  const [lastUploadVerdict, setLastUploadVerdict] = useState<ReceiptUploadResponse | null>(null);

  const [expandedAlertId, setExpandedAlertId] = useState<string | null>(null);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [updatingRule, setUpdatingRule] = useState(false);

  const handleRunDbScan = async () => {
    setScanning(true);
    setScanStep(1);
    setLastUploadVerdict(null);
    const timer = window.setInterval(() => {
      setScanStep((p) => (p < 4 ? p + 1 : 4));
    }, 320);

    try {
      const res = await apiRequest<{
        scannedCount: number;
        newAlertsCount: number;
        r2VerifiedCount?: number;
        r2MismatchCount?: number;
      }>('/api/audit/scan', { method: 'POST' });
      window.clearInterval(timer);
      setScanStep(4);
      setScanResultMsg(
        `Varredura em 4 camadas concluída: ${res.scannedCount} recibo(s) analisado(s) • ${
          res.r2VerifiedCount ?? 0
        } documento(s) íntegro(s) no Cloudflare R2${
          res.r2MismatchCount ? ` • ${res.r2MismatchCount} divergência(s) R2` : ''
        } • ${res.newAlertsCount} novo(s) alerta(s).`
      );
      await onRefresh();
      onNotify('Varredura forense + checagem Cloudflare R2 concluída!', 'success');
    } catch (err) {
      window.clearInterval(timer);
      setScanStep(0);
      onNotify(err instanceof Error ? err.message : 'Erro ao executar varredura.', 'error');
    } finally {
      setScanning(false);
    }
  };

  const handleQuickAuditUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setScanning(true);
    setScanStep(1);
    setScanResultMsg(null);
    const timer = window.setInterval(() => {
      setScanStep((p) => (p < 4 ? p + 1 : 4));
    }, 600);

    try {
      const fd = new FormData();
      fd.append('file', file);
      const pid = activeProjectId || projects[0]?.id;
      if (pid) fd.append('projectId', pid);

      const res = await apiUpload<ReceiptUploadResponse>('/api/receipts/upload', fd);
      window.clearInterval(timer);
      setScanStep(4);
      setLastUploadVerdict(res);
      await onRefresh();
      onNotify('Comprovante salvo no Cloudflare R2 e periciado pelo Motor IA!', 'success');
    } catch (err) {
      window.clearInterval(timer);
      setScanStep(0);
      onNotify(err instanceof Error ? err.message : 'Falha na perícia do arquivo.', 'error');
    } finally {
      setScanning(false);
    }
  };

  const handleResolveAlert = async (alert: AuditAlertRow, action: string) => {
    setResolvingId(alert.id);
    try {
      const res = await apiRequest<{ savingsEarned: number }>(
        `/api/audit/alerts/${alert.id}/resolve`,
        {
          method: 'POST',
          body: JSON.stringify({ action }),
        }
      );
      await onRefresh();
      onNotify(
        res.savingsEarned > 0
          ? `Alerta resolvido! Economia de ${formatBRL(res.savingsEarned)} registrada.`
          : 'Alerta tratado e movido para o log forense!',
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao resolver alerta.', 'error');
    } finally {
      setResolvingId(null);
    }
  };

  const handleToggleRule = async (field: string, value: boolean) => {
    setUpdatingRule(true);
    try {
      await apiRequest('/api/audit/rules', {
        method: 'PUT',
        body: JSON.stringify({ [field]: value }),
      });
      await onRefresh();
      onNotify('Regra forense atualizada!', 'info');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao atualizar regra.', 'error');
    } finally {
      setUpdatingRule(false);
    }
  };

  const copyWhatsAppContest = async (alert: AuditAlertRow) => {
    const msg = `Olá! Nosso sistema AuditaObra detectou uma inconsistência (${alert.title}) no valor de ${formatBRL(alert.amount_at_risk)}: ${alert.forensic_message}`;
    try {
      await navigator.clipboard.writeText(msg);
      onNotify('Mensagem de contestação copiada para WhatsApp!', 'success');
    } catch {
      onNotify('Não foi possível copiar.', 'error');
    }
  };

  const riskTotal = data?.kpis.riskTotal ?? 0;
  const savedMonth = data?.kpis.savedMonth ?? 0;
  const integrityScore = data?.kpis.integrityScore ?? 94;
  const activeCount = data?.kpis.activeCount ?? 0;
  const alerts = data?.alerts || [];

  const filterPills = [
    { key: 'TODOS', label: 'Todos' },
    { key: 'PIX_AGENDADO', label: 'PIX Agendado' },
    { key: 'DUPLICIDADE', label: 'Duplicados' },
    { key: 'SOBREPRECO', label: 'Sobrepreço' },
    { key: 'CNPJ', label: 'CNPJ/CPF' },
  ];

  return (
    <section className="tab-screen space-y-4">
      {/* 3 KPIs Superiores */}
      <div className="grid grid-cols-3 gap-2">
        <div className="fintech-card p-2.5 border-l-4 border-l-rose-500">
          <div className="text-[9.5px] font-bold uppercase text-rose-600">Risco Detectado</div>
          <div className="font-mono font-bold text-xs text-slate-900 mt-0.5">
            {formatBRL(riskTotal).replace(',00', '')}
          </div>
          <div className="text-[9px] text-slate-400">{activeCount} bloqueio(s) ativo(s)</div>
        </div>

        <div className="fintech-card p-2.5 border-l-4 border-l-emerald-500">
          <div className="text-[9.5px] font-bold uppercase text-emerald-600">Economia Gerada</div>
          <div className="font-mono font-bold text-xs text-slate-900 mt-0.5">
            {formatBRL(savedMonth).replace(',00', '')}
          </div>
          <div className="text-[9px] text-slate-400">Acumulado obra</div>
        </div>

        <div className="fintech-card p-2.5 border-l-4 border-l-sky-500">
          <div className="text-[9.5px] font-bold uppercase text-sky-600">Score Forense</div>
          <div className="font-mono font-bold text-xs text-slate-900 mt-0.5">
            {integrityScore} / 100
          </div>
          <div className="text-[9px] text-slate-400">Blindagem alta</div>
        </div>
      </div>

      {/* Scanner Forense Instantâneo */}
      <div className="fintech-card p-4 bg-gradient-to-b from-white to-slate-50/90 border-emerald-200/80">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2">
            <span className="w-7 h-7 rounded-lg bg-slate-900 text-emerald-400 flex items-center justify-center text-xs">
              <i className="fas fa-microscope" />
            </span>
            <div>
              <h2 className="font-display font-bold text-xs text-slate-900">
                Scanner Forense Instantâneo
              </h2>
              <p className="text-[10px] text-slate-500">
                Validação cruzada Receita (CNPJ/CPF), BACEN, Edição &amp; SHA-256
              </p>
            </div>
          </div>
          <span className="font-mono text-[9px] px-2 py-0.5 rounded bg-slate-900 text-emerald-300">
            IA ENGINE
          </span>
        </div>

        <input
          id="audit-quick-input"
          ref={fileInputRef}
          type="file"
          accept=".pdf,application/pdf,image/png,image/jpeg,image/webp,.zip,application/zip,.xml,text/xml"
          className="sr-only"
          onChange={handleQuickAuditUpload}
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-3">
          <label
            htmlFor="audit-quick-input"
            className={`w-full py-2.5 px-3 rounded-xl bg-gradient-to-r from-slateDark via-tealDeep to-emeraldDeep text-white font-bold text-xs shadow-md hover:opacity-95 transition flex items-center justify-center gap-2 cursor-pointer ${
              scanning ? 'opacity-60 pointer-events-none' : ''
            }`}
          >
            <i className="fas fa-file-arrow-up text-emerald-300" />
            <span>Auditar Extrato/PIX (PDF/IMG/ZIP)</span>
          </label>

          <button
            type="button"
            disabled={scanning}
            onClick={handleRunDbScan}
            className="w-full py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 font-bold text-xs transition flex items-center justify-center gap-2 cursor-pointer"
          >
            <i className={`fas ${scanning ? 'fa-spinner fa-spin' : 'fa-shield-virus text-emeraldDeep'}`} />
            <span>{scanning ? 'Varrendo...' : 'Reescanear Cofre'}</span>
          </button>
        </div>

        {/* Etapas de Varredura em 4 Passos */}
        {(scanning || scanStep > 0) && (
          <div className="mt-3.5 pt-3 border-t border-slate-200/80 space-y-2">
            {[
              { icon: 'fa-building-columns', label: '1. Receita Federal (CNPJ vs CPF & CNAE)' },
              { icon: 'fa-clock', label: '2. Bloqueio de PIX Agendado' },
              { icon: 'fa-fingerprint', label: '3. Assinatura SHA-256 & Anti-Edição' },
              { icon: 'fa-chart-line', label: '4. Benchmark SINAPI / Mercado' },
            ].map((st, idx) => {
              const done = scanStep >= idx + 1;
              return (
                <div
                  key={st.label}
                  className={`flex items-center justify-between text-[11px] p-2 rounded-lg transition ${
                    done
                      ? 'bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold'
                      : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <i className={`fas ${st.icon} w-4 text-center`} /> {st.label}
                  </span>
                  <span className="font-mono text-[10px]">
                    {done ? 'Verificado ✓' : 'Analisando...'}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {scanResultMsg && (
          <div className="mt-3 rounded-xl p-3 border bg-emerald-50 border-emerald-200 text-emerald-950 text-xs">
            <div className="font-bold flex items-center gap-1.5">
              <i className="fas fa-circle-check text-emeraldDeep" /> Varredura Concluída
            </div>
            <p className="text-[11px] mt-1">{scanResultMsg}</p>
          </div>
        )}

        {lastUploadVerdict && (
          <div
            className={`mt-3 rounded-xl p-3 border text-xs ${
              lastUploadVerdict.forensicReport.isAuthentic
                ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                : 'bg-rose-50 border-rose-200 text-rose-950'
            }`}
          >
            <div className="flex items-center justify-between gap-2 font-bold">
              <span>
                {lastUploadVerdict.forensicReport.verdict} •{' '}
                {lastUploadVerdict.forensicReport.documentPersonType}
              </span>
              <span className="font-mono">
                Score {lastUploadVerdict.forensicReport.authenticityScore}/100
              </span>
            </div>
            <p className="text-[11px] mt-1">
              {lastUploadVerdict.forensicReport.executiveSummary}
            </p>
            <button
              type="button"
              onClick={() => onOpenReceipt(lastUploadVerdict.receiptId)}
              className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-[10.5px] font-bold cursor-pointer"
            >
              <i className="fas fa-x-ray text-emerald-300" /> Abrir Relatório Completo do PIX
            </button>
          </div>
        )}
      </div>

      {/* Regras de Blindagem Automática */}
      {data?.rules && (
        <div className="fintech-card p-3.5">
          <div className="flex items-center justify-between mb-2">
            <h3 className="font-display font-bold text-xs text-slate-900">
              Regras de Bloqueio Automático
            </h3>
            <button
              type="button"
              onClick={async () => {
                try {
                  await downloadAuthenticatedFile('/api/audit/export-log', 'log_forense_auditoria.csv');
                  await onRefresh();
                  onNotify('Log forense salvo no R2 e baixado!', 'success');
                } catch (err) {
                  onNotify(err instanceof Error ? err.message : 'Erro ao exportar log.', 'error');
                }
              }}
              className="text-[10.5px] font-bold text-emeraldDeep hover:underline flex items-center gap-1 cursor-pointer"
            >
              <i className="fas fa-download" /> Log CSV
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {[
              {
                key: 'block_scheduled_pix',
                label: 'Bloquear PIX Agendado',
                checked: data.rules.block_scheduled_pix !== 0,
              },
              {
                key: 'check_cnpj_cnae',
                label: 'Validar CNPJ/CPF',
                checked: data.rules.check_cnpj_cnae !== 0,
              },
              {
                key: 'detect_duplicate_notes',
                label: 'Anti-Duplicidade SHA-256',
                checked: (data.rules.detect_duplicate_notes ?? 1) !== 0,
              },
              {
                key: 'alert_overprice_above_10',
                label: 'Sobrepreço SINAPI',
                checked: data.rules.alert_overprice_above_10 !== 0,
              },
            ].map((r) => (
              <label
                key={r.key}
                className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200/70 rounded-xl px-2.5 py-2 cursor-pointer"
              >
                <span className="text-[10.5px] font-semibold text-slate-700 leading-tight">
                  {r.label}
                </span>
                <input
                  type="checkbox"
                  disabled={updatingRule}
                  checked={r.checked}
                  onChange={(e) => handleToggleRule(r.key, e.target.checked)}
                  className="accent-emeraldDeep w-3.5 h-3.5 cursor-pointer"
                />
              </label>
            ))}
          </div>
        </div>
      )}

      {/* Filtros em Pílulas */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        {filterPills.map((fp) => (
          <button
            key={fp.key}
            type="button"
            onClick={() => onChangeFilter(fp.key)}
            className={`px-3 py-1.5 rounded-full text-[11px] shrink-0 transition cursor-pointer ${
              activeFilter === fp.key
                ? 'font-bold bg-slate-900 text-white'
                : 'font-semibold bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            {fp.label}
          </button>
        ))}
      </div>

      {/* Lista de Auditorias Expansíveis */}
      {loading && alerts.length === 0 ? (
        <div className="fintech-card p-6 text-center text-xs text-slate-500">
          <i className="fas fa-circle-notch fa-spin text-emeraldDeep mr-2" />
          Carregando alertas forenses...
        </div>
      ) : alerts.length === 0 ? (
        <div className="fintech-card p-6 text-center text-xs text-slate-500">
          <i className="fas fa-shield-check text-2xl text-emeraldDeep mb-2 block" />
          Nenhuma pendência aberta para o filtro selecionado!
        </div>
      ) : (
        <div className="space-y-3">
          {alerts.map((al) => {
            const isDanger = al.severity === 'danger';
            const isOpen = expandedAlertId === al.id;
            const badgeText =
              al.alert_type === 'PIX_AGENDADO'
                ? 'PIX AGENDADO'
                : al.alert_type === 'ADULTERACAO'
                ? 'ADULTERAÇÃO'
                : al.alert_type === 'DUPLICIDADE'
                ? 'DUPLICADO'
                : al.alert_type === 'SOBREPRECO'
                ? 'ALERTA SINAPI'
                : 'CRÍTICO';

            return (
              <div
                key={al.id}
                className={`fintech-card p-3.5 border-l-4 ${
                  isDanger ? 'border-l-rose-500' : 'border-l-amber-500'
                }`}
              >
                <div
                  onClick={() => setExpandedAlertId(isOpen ? null : al.id)}
                  className="cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span
                      className={`text-[9.5px] font-mono font-bold px-2 py-0.5 rounded border ${
                        isDanger
                          ? 'bg-rose-50 text-rose-700 border-rose-200'
                          : 'bg-amber-50 text-amber-700 border-amber-200'
                      }`}
                    >
                      {badgeText}
                    </span>
                    <span className="font-mono font-bold text-xs text-slate-900">
                      {formatBRL(al.amount_at_risk)}
                    </span>
                  </div>
                  <h4 className="font-display font-bold text-xs text-slate-900 mt-1">
                    {al.title}
                  </h4>
                  <p className="text-[11px] text-slate-500 mt-0.5">{al.subtitle}</p>
                  <div className="flex items-center justify-between mt-2 pt-2 border-t border-slate-100 text-[10px] text-slate-400">
                    <span>Clique para resolver ou inspecionar</span>
                    <span className="font-bold text-emeraldDeep flex items-center gap-1">
                      Detalhes Forenses{' '}
                      <i className={`fas fa-chevron-${isOpen ? 'up' : 'down'} text-[9px]`} />
                    </span>
                  </div>
                </div>

                {isOpen && (
                  <div className="mt-3 pt-3 border-t border-slate-200/80 space-y-2.5 text-[11px]">
                    <p className="text-slate-700 leading-relaxed">{al.forensic_message}</p>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={resolvingId === al.id}
                        onClick={() => handleResolveAlert(al, 'REJEITAR')}
                        className="py-2 px-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-[10.5px] cursor-pointer"
                      >
                        Bloquear &amp; Rejeitar
                      </button>
                      <button
                        type="button"
                        disabled={resolvingId === al.id}
                        onClick={() => handleResolveAlert(al, 'MANTER')}
                        className="py-2 px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-[10.5px] cursor-pointer"
                      >
                        Aprovar Mesmo Assim
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => copyWhatsAppContest(al)}
                        className="py-2 px-2.5 rounded-xl bg-emeraldDeep hover:bg-emerald-700 text-white font-bold text-[10.5px] flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <i className="fab fa-whatsapp text-xs" /> Copiar Contestação
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenReceipt(al.receipt_id)}
                        className="py-2 px-2.5 rounded-xl bg-slate-900 text-white font-bold text-[10.5px] flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <i className="fas fa-x-ray text-emerald-300" /> Abrir Laudo PIX
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        onNavigateAssistantWithPrompt(
                          al.project_id,
                          `Redija uma cobrança firme sobre o alerta "${al.title}" (${formatBRL(al.amount_at_risk)}): ${al.forensic_message}`,
                          al.receipt_id
                        )
                      }
                      className="w-full py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold text-[10.5px] flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <i className="fas fa-wand-magic-sparkles" /> Redigir Notificação no Assistente IA
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
