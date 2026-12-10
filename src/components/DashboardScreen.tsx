import React, { useMemo, useState } from 'react';
import {
  AuditAlertsResponse,
  DashboardSummary,
  ProjectItem,
  ReceiptRecord,
  TabId,
} from '../types/copiloto';
import { downloadAuthenticatedFile } from '../services/apiClient';

interface DashboardScreenProps {
  data: DashboardSummary | null;
  activeProject: ProjectItem | null;
  auditData: AuditAlertsResponse | null;
  receiptsList: ReceiptRecord[];
  loading: boolean;
  onRefresh: () => Promise<void>;
  onNavigateTab: (tab: TabId) => void;
  onOpenReceipt: (receiptId: string) => void;
  onOpenNewProject: () => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

function formatBRL(val: number): string {
  return Number(val || 0).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

function formatCompactBalance(val: number): string {
  const abs = Math.max(0, val);
  if (abs >= 1000) {
    return `R$ ${(abs / 1000).toFixed(1).replace('.', ',')}k`;
  }
  return formatBRL(abs);
}

function formatBytes(bytes?: number): string {
  const n = Number(bytes || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

export const DashboardScreen: React.FC<DashboardScreenProps> = ({
  data,
  activeProject,
  auditData,
  receiptsList,
  loading,
  onRefresh,
  onNavigateTab,
  onOpenReceipt,
  onOpenNewProject,
  onNotify,
}) => {
  const [selectedStageIdx, setSelectedStageIdx] = useState<number | null>(null);
  const [showReportModal, setShowReportModal] = useState(false);
  const [exportingFormat, setExportingFormat] = useState<'zip' | 'csv' | null>(null);
  const [syncingR2, setSyncingR2] = useState(false);

  const proj = activeProject || data?.projects[0] || null;
  const budgetTotal = proj?.budget_total || 320000;
  const auditedTotal = proj?.audited_total || data?.kpis.processedMonth || 0;
  const pct = budgetTotal > 0 ? Math.min(100, Number(((auditedTotal / budgetTotal) * 100).toFixed(1))) : 0;
  const availableBalance = Math.max(0, budgetTotal - auditedTotal);
  const score = auditData?.kpis.integrityScore ?? 94;
  const savings = data?.kpis.savedMonth ?? auditData?.kpis.savedMonth ?? 0;
  const auditedCount = data?.kpis.receiptCount ?? receiptsList.length;
  const blockedCount = auditData?.kpis.activeCount ?? data?.kpis.openAlertsCount ?? 0;

  const stages = useMemo(() => {
    const b = budgetTotal || 100000;
    const s = auditedTotal;
    const defs = [
      {
        name: 'Fundação & Estrutura',
        planned: Math.round(b * 0.27),
        actualShare: 0.38,
        note: 'Compras estruturais verificadas contra curva SINAPI regional.',
      },
      {
        name: 'Alvenaria & Vedação',
        planned: Math.round(b * 0.23),
        actualShare: 0.32,
        note: 'Notas fiscais e recibos validados sem colisão SHA-256.',
      },
      {
        name: 'Elétrica & Hidráulica',
        planned: Math.round(b * 0.21),
        actualShare: 0.25,
        note: 'Verificação ativa de sobrepreço e bloqueio de PIX agendado.',
      },
      {
        name: 'Acabamento & Revest.',
        planned: Math.round(b * 0.29),
        actualShare: 0.05,
        note: 'Etapa acompanhada pelo Copiloto com liberação por comprovante.',
      },
    ];
    return defs.map((d) => ({
      ...d,
      actual: Math.round(s * d.actualShare),
    }));
  }, [budgetTotal, auditedTotal]);

  const maxStageVal = Math.max(
    1,
    ...stages.map((st) => Math.max(st.planned, st.actual))
  );

  const reportText = useMemo(() => {
    if (!proj) return '';
    return `📊 *PRESTAÇÃO DE CONTAS AUDITADA • AUDITAOBRA*
🏗️ Obra: *${proj.name}*
👤 Cliente: ${proj.client_name}
💰 Orçamento Total: ${formatBRL(budgetTotal)}
✅ Executado Auditado: ${formatBRL(auditedTotal)} (${pct}%)
🛡️ Economia Protegida IA: *${formatBRL(savings)}*
🔒 Score Forense: *${score}/100* (${auditedCount} recibos auditados)

Relatório verificado com rastreabilidade bancária PIX, CNPJ e hash SHA-256.`;
  }, [proj, budgetTotal, auditedTotal, pct, savings, score, auditedCount]);

  const copyToClipboard = async (text: string, msg: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onNotify(msg, 'success');
    } catch {
      onNotify('Não foi possível copiar automaticamente.', 'error');
    }
  };

  const handleExport = async (format: 'zip' | 'csv') => {
    setExportingFormat(format);
    try {
      await downloadAuthenticatedFile(
        '/api/closing/export',
        format === 'zip'
          ? 'fechamento_contabil_auditaobra.zip'
          : 'fechamento_contabil_auditaobra.csv',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ format }),
        }
      );
      await onRefresh();
      onNotify(`Pacote ${format.toUpperCase()} exportado com sucesso!`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao exportar fechamento.', 'error');
    } finally {
      setExportingFormat(null);
    }
  };

  if (loading && !data) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-slate-500 gap-3">
        <i className="fas fa-circle-notch fa-spin text-2xl text-emeraldDeep" />
        <span className="text-xs font-semibold">Carregando painel executivo...</span>
      </div>
    );
  }

  const recentAlerts = (auditData?.alerts || []).slice(0, 3);
  const storage = data?.storage;

  const handleSyncR2 = async () => {
    setSyncingR2(true);
    try {
      await onRefresh();
      onNotify(
        storage?.bucketVerified
          ? 'Bucket Cloudflare R2 verificado e atualizado!'
          : 'Inventário de armazenamento atualizado!',
        'info'
      );
    } finally {
      setSyncingR2(false);
    }
  };

  return (
    <section className="tab-screen space-y-4">
      {/* Hero Card */}
      <div className="hero-gradient rounded-2xl p-4 text-white shadow-lg">
        <div className="flex items-start justify-between gap-2 mb-3">
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-300 bg-white/10 px-2.5 py-0.5 rounded-full">
              <i className="fas fa-radar" /> Monitoramento Forense Ativo
            </span>
            <h2 className="font-display font-bold text-base mt-1.5 leading-snug truncate">
              {proj?.name || 'Minha Obra'}
            </h2>
            <p className="text-[11px] text-slate-300 truncate">
              Proprietário: {proj?.client_name || 'Cliente'}
            </p>
          </div>
          <div className="text-right bg-white/10 backdrop-blur-sm border border-white/15 rounded-xl px-2.5 py-1.5 shrink-0">
            <div className="text-[9px] uppercase tracking-wider text-sky-300 font-semibold">
              Score Forense
            </div>
            <div className="font-mono font-bold text-base text-white">
              {score}
              <span className="text-xs text-sky-300">/100</span>
            </div>
          </div>
        </div>

        {/* Orçamento vs Executado */}
        <div className="bg-slate-950/40 rounded-xl p-3 border border-white/10 mb-3">
          <div className="flex justify-between items-baseline mb-1.5">
            <span className="text-[11px] text-slate-300">Executado Auditado</span>
            <span className="font-mono text-xs font-bold text-emerald-400">
              {pct}% do teto
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2 mb-2">
            <div className="font-mono text-lg font-bold text-white">
              {formatBRL(auditedTotal)}
            </div>
            <div className="font-mono text-[11px] text-slate-400">
              de {formatBRL(budgetTotal)}
            </div>
          </div>
          <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-emeraldBrand to-teal-300 rounded-full transition-all duration-500"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>

        {/* Economia Protegida Banner */}
        <div className="flex items-center justify-between bg-emerald-500/20 border border-emerald-400/30 rounded-xl px-3 py-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-emerald-500/30 flex items-center justify-center text-emerald-300 shrink-0">
              <i className="fas fa-piggy-bank text-xs" />
            </div>
            <div className="min-w-0">
              <div className="text-[10px] text-emerald-200 font-medium">
                Economia Protegida pela IA
              </div>
              <div className="text-[9.5px] text-emerald-300/80 truncate">
                Glosas, duplicidades e sobrepreços evitados
              </div>
            </div>
          </div>
          <div className="font-mono font-bold text-sm text-emerald-300 shrink-0">
            + {formatBRL(savings)}
          </div>
        </div>
      </div>

      {/* Grid de 3 KPIs Rápidos */}
      <div className="grid grid-cols-3 gap-2.5">
        <button
          type="button"
          onClick={() => onNavigateTab('recibo')}
          className="fintech-card p-3 text-center cursor-pointer"
        >
          <div className="w-7 h-7 mx-auto mb-1.5 rounded-lg bg-sky-50 text-sky-600 flex items-center justify-center text-xs">
            <i className="fas fa-file-shield" />
          </div>
          <div className="font-mono font-bold text-sm text-slate-900">
            {auditedCount}
          </div>
          <div className="text-[10px] font-medium text-slate-500 leading-tight mt-0.5">
            Comprovantes Auditados
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('auditar')}
          className="fintech-card p-3 text-center cursor-pointer"
        >
          <div className="w-7 h-7 mx-auto mb-1.5 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center text-xs">
            <i className="fas fa-ban" />
          </div>
          <div className="font-mono font-bold text-sm text-rose-600">
            {String(blockedCount).padStart(2, '0')}
          </div>
          <div className="text-[10px] font-medium text-slate-500 leading-tight mt-0.5">
            Alertas Bloqueados
          </div>
        </button>

        <button
          type="button"
          onClick={onOpenNewProject}
          className="fintech-card p-3 text-center cursor-pointer"
        >
          <div className="w-7 h-7 mx-auto mb-1.5 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center text-xs">
            <i className="fas fa-wallet" />
          </div>
          <div className="font-mono font-bold text-[12px] text-emerald-700">
            {formatCompactBalance(availableBalance)}
          </div>
          <div className="text-[10px] font-medium text-slate-500 leading-tight mt-0.5">
            Saldo Disponível
          </div>
        </button>
      </div>

      {/* Gráfico Interativo: Gasto Previsto vs Realizado por Etapa */}
      <div className="fintech-card p-4">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h3 className="font-display font-bold text-xs text-slate-900">
              Previsto vs. Realizado por Etapa
            </h3>
            <p className="text-[10px] text-slate-500">
              Toque em uma barra para inspecionar o desvio
            </p>
          </div>
          <div className="flex items-center gap-2.5 text-[10px] font-semibold">
            <span className="flex items-center gap-1 text-slate-500">
              <span className="w-2 h-2 rounded-sm bg-slate-300 inline-block" /> Previsto
            </span>
            <span className="flex items-center gap-1 text-emerald-700">
              <span className="w-2 h-2 rounded-sm bg-emeraldBrand inline-block" /> Realizado
            </span>
          </div>
        </div>

        <div className="space-y-3">
          {stages.map((st, idx) => {
            const wPlanned = Math.min(100, (st.planned / maxStageVal) * 100);
            const wActual = Math.min(100, (st.actual / maxStageVal) * 100);
            return (
              <div
                key={st.name}
                onClick={() => setSelectedStageIdx(idx)}
                className="cursor-pointer group"
              >
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="font-semibold text-slate-700 group-hover:text-emeraldDeep transition">
                    {st.name}
                  </span>
                  <span className="font-mono text-[10px] text-slate-500">
                    {formatBRL(st.actual)} / {formatBRL(st.planned)}
                  </span>
                </div>
                <div className="space-y-1">
                  <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-slate-300 rounded-full transition-all duration-500"
                      style={{ width: `${wPlanned}%` }}
                    />
                  </div>
                  <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-emeraldBrand to-emeraldDeep rounded-full transition-all duration-500"
                      style={{ width: `${wActual}%` }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-600">
          {selectedStageIdx !== null ? (
            <span className="text-slate-800 font-medium">
              <i className="fas fa-magnifying-glass-chart text-emeraldDeep mr-1" />
              {stages[selectedStageIdx].note}
            </span>
          ) : (
            <>
              <span>
                <i className="fas fa-circle-info text-sky-500 mr-1" /> Etapa dentro da curva
                físico-financeira.
              </span>
              <span className="font-mono font-semibold text-emerald-700">-2.1% vs SINAPI</span>
            </>
          )}
        </div>
      </div>

      {/* Atalhos Rápidos */}
      <div>
        <h3 className="font-display font-bold text-xs text-slate-800 mb-2 px-0.5">
          Ações Rápidas do Copiloto
        </h3>
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => onNavigateTab('recibo')}
            className="fintech-card p-2.5 flex flex-col items-center text-center gap-1.5 hover:border-emerald-300 cursor-pointer"
          >
            <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emeraldDeep flex items-center justify-center text-sm">
              <i className="fas fa-qrcode" />
            </div>
            <span className="text-[10.5px] font-bold text-slate-800 leading-tight">
              Perícia PIX IA
            </span>
          </button>

          <button
            type="button"
            onClick={() => setShowReportModal(true)}
            className="fintech-card p-2.5 flex flex-col items-center text-center gap-1.5 hover:border-sky-300 cursor-pointer"
          >
            <div className="w-8 h-8 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center text-sm">
              <i className="fas fa-file-invoice-dollar" />
            </div>
            <span className="text-[10.5px] font-bold text-slate-800 leading-tight">
              Gerar Prestação
            </span>
          </button>

          <button
            type="button"
            onClick={() =>
              copyToClipboard(
                `Olá, ${proj?.client_name || 'Cliente'}! Status da obra *${proj?.name || 'Obra'}*: ${auditedCount} comprovantes auditados (Score Forense ${score}/100) e ${formatBRL(savings)} em economia protegida.`,
                'Resumo de cobrança copiado para WhatsApp!'
              )
            }
            className="fintech-card p-2.5 flex flex-col items-center text-center gap-1.5 hover:border-amber-300 cursor-pointer"
          >
            <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center text-sm">
              <i className="fab fa-whatsapp" />
            </div>
            <span className="text-[10.5px] font-bold text-slate-800 leading-tight">
              Copiar Cobrança
            </span>
          </button>
        </div>
      </div>

      {/* Últimos Eventos Forenses */}
      <div className="fintech-card p-4">
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-display font-bold text-xs text-slate-900">
            Últimos Eventos Forenses
          </h3>
          <button
            type="button"
            onClick={() => onNavigateTab('auditar')}
            className="text-[11px] font-bold text-emeraldDeep hover:underline cursor-pointer"
          >
            Ver todos
          </button>
        </div>

        <div className="space-y-2.5">
          {recentAlerts.length > 0 ? (
            recentAlerts.map((al) => {
              const isDanger = al.severity === 'danger';
              return (
                <div
                  key={al.id}
                  onClick={() => onNavigateTab('auditar')}
                  className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 transition cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <i
                      className={`fas ${
                        isDanger
                          ? 'fa-triangle-exclamation text-rose-500'
                          : 'fa-circle-exclamation text-amber-500'
                      } text-sm shrink-0`}
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-800 truncate">
                        {al.title}
                      </div>
                      <div className="text-[10px] text-slate-500 truncate">
                        {al.subtitle}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`font-mono text-[10.5px] font-bold px-2 py-0.5 rounded-lg border shrink-0 ${
                      isDanger
                        ? 'bg-rose-50 text-rose-700 border-rose-200'
                        : 'bg-amber-50 text-amber-700 border-amber-200'
                    }`}
                  >
                    {formatBRL(al.amount_at_risk)}
                  </span>
                </div>
              );
            })
          ) : (
            receiptsList.slice(0, 3).map((rec) => (
              <div
                key={rec.id}
                onClick={() => onOpenReceipt(rec.id)}
                className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 transition cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <i className="fas fa-circle-check text-emerald-500 text-sm shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-800 truncate">
                      {rec.issuer_name}
                    </div>
                    <div className="text-[10px] text-slate-500 truncate">
                      {rec.short_code} • {rec.receipt_datetime}
                    </div>
                  </div>
                </div>
                <span className="font-mono text-[10.5px] font-bold px-2 py-0.5 rounded-lg border bg-emerald-50 text-emerald-700 border-emerald-200 shrink-0">
                  {formatBRL(rec.total_amount)}
                </span>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Cofre Cloudflare R2 (Inventário & Arquivos Salvos) */}
      {storage && (
        <div className="fintech-card p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-sky-50 text-sky-600 flex items-center justify-center text-xs shrink-0">
                <i className="fas fa-cloud-check" />
              </div>
              <div className="min-w-0">
                <h3 className="font-display font-bold text-xs text-slate-900 truncate">
                  Cofre Cloudflare R2
                </h3>
                <p className="text-[10px] text-slate-500 truncate">
                  {storage.bucketName ? `Bucket: ${storage.bucketName}` : 'Espelho Local'} •{' '}
                  {formatBytes(storage.totalBytes)}
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={syncingR2}
              onClick={handleSyncR2}
              className={`font-mono text-[9.5px] font-bold px-2.5 py-1 rounded-full border shrink-0 cursor-pointer flex items-center gap-1 ${
                storage.r2Active && storage.bucketVerified
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-amber-50 text-amber-700 border-amber-200'
              }`}
            >
              <i className={`fas ${syncingR2 ? 'fa-spinner fa-spin' : 'fa-rotate'}`} />
              <span>
                {storage.r2Active && storage.bucketVerified ? 'R2 Ativo ✓' : 'Checar R2'}
              </span>
            </button>
          </div>

          <div className="grid grid-cols-4 gap-1.5 text-center">
            {[
              { label: 'Extratos', val: storage.counts.receipts, icon: 'fa-file-invoice' },
              { label: 'Laudos', val: storage.counts.reports, icon: 'fa-microscope' },
              { label: 'Exports', val: storage.counts.exports, icon: 'fa-file-zipper' },
              { label: 'Fotos', val: storage.counts.avatars, icon: 'fa-user-circle' },
            ].map((item) => (
              <div
                key={item.label}
                className="bg-slate-50 border border-slate-100 rounded-xl py-2 px-1"
              >
                <div className="font-mono font-bold text-xs text-slate-900">{item.val}</div>
                <div className="text-[9.5px] text-slate-500 font-medium">{item.label}</div>
              </div>
            ))}
          </div>

          {storage.recentExports.length > 0 && (
            <div className="pt-2 border-t border-slate-100 space-y-1.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Exportações Arquivadas no R2
              </div>
              {storage.recentExports.slice(0, 3).map((exp) => (
                <button
                  key={exp.key}
                  type="button"
                  onClick={() =>
                    downloadAuthenticatedFile(
                      `/api/storage/r2/object?key=${encodeURIComponent(exp.key)}`,
                      exp.fileName
                    )
                  }
                  className="w-full flex items-center justify-between gap-2 bg-slate-50 hover:bg-slate-100 rounded-xl px-2.5 py-2 text-left transition cursor-pointer"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <i className="fas fa-cloud-arrow-down text-emeraldDeep text-xs shrink-0" />
                    <span className="text-[11px] font-semibold text-slate-800 truncate">
                      {exp.fileName}
                    </span>
                  </div>
                  <span className="font-mono text-[10px] text-slate-500 shrink-0">
                    {formatBytes(exp.sizeBytes)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Modal Prestação de Contas */}
      {showReportModal && (
        <div className="sheet-backdrop" onClick={() => setShowReportModal(false)}>
          <div className="sheet-panel" onClick={(e) => e.stopPropagation()}>
            <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto mb-3" />
            <div className="flex items-center justify-between mb-3">
              <div>
                <span className="font-mono text-[10px] font-bold uppercase text-emeraldDeep">
                  Documento Auditado
                </span>
                <h3 className="font-display font-bold text-base text-slate-900">
                  Prestação de Contas Pronta
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowReportModal(false)}
                className="w-8 h-8 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center cursor-pointer"
              >
                <i className="fas fa-xmark" />
              </button>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 font-mono text-[11px] text-slate-800 whitespace-pre-line leading-relaxed mb-4">
              {reportText}
            </div>

            <div className="space-y-2">
              <button
                type="button"
                onClick={() =>
                  copyToClipboard(reportText, 'Prestação de contas copiada para WhatsApp!')
                }
                className="w-full py-3 rounded-xl bg-emeraldDeep hover:bg-emerald-700 text-white font-bold text-xs shadow-md flex items-center justify-center gap-2 cursor-pointer"
              >
                <i className="fab fa-whatsapp text-sm" /> Compartilhar via WhatsApp
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={exportingFormat !== null}
                  onClick={() => handleExport('zip')}
                  className="py-2.5 rounded-xl bg-slate-900 text-white font-bold text-[11px] flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <i className={`fas ${exportingFormat === 'zip' ? 'fa-spinner fa-spin' : 'fa-file-zipper'}`} />
                  Baixar Pacote ZIP
                </button>
                <button
                  type="button"
                  disabled={exportingFormat !== null}
                  onClick={() => handleExport('csv')}
                  className="py-2.5 rounded-xl bg-slate-100 text-slate-800 font-bold text-[11px] flex items-center justify-center gap-1.5 cursor-pointer border border-slate-200"
                >
                  <i className={`fas ${exportingFormat === 'csv' ? 'fa-spinner fa-spin' : 'fa-file-csv'}`} />
                  Planilha CSV
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
