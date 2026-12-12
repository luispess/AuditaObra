import React, { useEffect, useRef, useState } from 'react';
import { AssistantHistoryResponse } from '../types/copiloto';
import { apiRequest, downloadAuthenticatedFile } from '../services/apiClient';

interface AssistenteScreenProps {
  data: AssistantHistoryResponse | null;
  loading: boolean;
  selectedProjectId: string;
  initialPrompt: string;
  initialReceiptId: string;
  onConsumeInitialPrompt: () => void;
  onSelectProject: (projectId: string) => void;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

interface ChatBubble {
  id: string;
  sender: 'user' | 'ai';
  text: string;
  copyPayload?: string;
  recipientName?: string;
}

export const AssistenteScreen: React.FC<AssistenteScreenProps> = ({
  data,
  loading,
  selectedProjectId,
  initialPrompt,
  initialReceiptId,
  onConsumeInitialPrompt,
  onRefresh,
  onNotify,
}) => {
  const [tone, setTone] = useState<'Formal' | 'Amigável' | 'Firme'>('Formal');
  const [inputPrompt, setInputPrompt] = useState('');
  const [generating, setGenerating] = useState(false);
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState<ChatBubble[]>([
    {
      id: 'welcome',
      sender: 'ai',
      text: 'Olá! Sou o Copiloto AuditaObra. Posso redigir prestações de contas, notificações de estorno de PIX agendado ou cobranças formais para WhatsApp usando os dados reais da sua obra.',
    },
  ]);

  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const runGeneratePrompt = async (promptText: string, templateKey = 'prestacao_contas', receiptOverride?: string) => {
    const clean = promptText.trim();
    if (!clean) return;

    const userMsgId = `u-${Date.now()}`;
    setMessages((prev) => [...prev, { id: userMsgId, sender: 'user', text: clean }]);
    setGenerating(true);

    try {
      const targetProj = selectedProjectId || data?.activeProject?.id || data?.projects[0]?.id;
      const lower = clean.toLowerCase();
      const autoTemplate = lower.includes('pix') || lower.includes('estorno')
        ? 'notificar_prestador'
        : lower.includes('reembolso')
        ? 'cobranca_reembolso'
        : templateKey;

      const res = await apiRequest<{
        recipientName: string;
        bodyText: string;
      }>('/api/assistant/generate', {
        method: 'POST',
        body: JSON.stringify({
          projectId: targetProj,
          templateKey: autoTemplate,
          tone,
          receiptIds: receiptOverride ? [receiptOverride] : undefined,
          omitPendingAlerts: false,
          translateTechnical: true,
          includeSignature: true,
          customPrompt: clean,
        }),
      });

      setMessages((prev) => [
        ...prev,
        {
          id: `ai-${Date.now()}`,
          sender: 'ai',
          text: res.bodyText,
          copyPayload: res.bodyText,
          recipientName: res.recipientName,
        },
      ]);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao gerar mensagem com IA.', 'error');
    } finally {
      setGenerating(false);
    }
  };

  useEffect(() => {
    if (!initialPrompt) return;
    const p = initialPrompt;
    const rid = initialReceiptId;
    onConsumeInitialPrompt();
    runGeneratePrompt(p, 'notificar_prestador', rid || undefined);
  }, [initialPrompt]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputPrompt.trim() || generating) return;
    const val = inputPrompt;
    setInputPrompt('');
    runGeneratePrompt(val);
  };

  const handleCopyAndSave = async (msg: ChatBubble) => {
    const text = msg.copyPayload || msg.text;
    try {
      await navigator.clipboard.writeText(text);
      onNotify('Texto copiado para WhatsApp!', 'success');
    } catch {
      onNotify('Texto pronto, selecione para copiar.', 'info');
    }

    setSending(true);
    try {
      await apiRequest('/api/assistant/send', {
        method: 'POST',
        body: JSON.stringify({
          projectId: selectedProjectId || data?.activeProject?.id,
          tone,
          channel: 'WhatsApp',
          recipientName: msg.recipientName || data?.activeProject?.client_name || 'Cliente',
          bodyText: text,
        }),
      });
      await onRefresh();
    } catch {
      // Non-blocking save
    } finally {
      setSending(false);
    }
  };

  const handleExportHtml = async (msg: ChatBubble) => {
    try {
      await downloadAuthenticatedFile('/api/assistant/export-pdf', 'documento_auditaobra.html', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectName: data?.activeProject?.name || 'Obra',
          recipientName: msg.recipientName || data?.activeProject?.client_name || 'Cliente',
          bodyText: msg.copyPayload || msg.text,
        }),
      });
      await onRefresh();
      onNotify('Documento HTML salvo no Cloudflare R2 e baixado!', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao exportar documento.', 'error');
    }
  };

  if (loading && !data) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-slate-500 gap-3">
        <i className="fas fa-circle-notch fa-spin text-2xl text-emeraldDeep" />
        <span className="text-xs font-semibold">Conectando Copiloto IA...</span>
      </div>
    );
  }

  return (
    <section className="tab-screen space-y-3">
      {/* Banner do Copiloto */}
      <div className="fintech-card p-3.5 bg-gradient-to-r from-slateDark to-tealDeep text-white flex items-center gap-3">
        <div className="w-10 h-10 rounded-2xl bg-emeraldBrand/20 border border-emerald-400/40 flex items-center justify-center text-emerald-300 shrink-0">
          <i className="fas fa-robot text-lg" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <h2 className="font-display font-bold text-xs">Copiloto Jurídico &amp; Financeiro</h2>
              <span className="w-2 h-2 rounded-full bg-emerald-400" />
            </div>
            <select
              value={tone}
              onChange={(e) => setTone(e.target.value as 'Formal' | 'Amigável' | 'Firme')}
              className="bg-white/15 border border-white/20 text-white text-[10px] font-bold rounded-lg px-2 py-0.5 focus:outline-none"
            >
              <option value="Formal" className="text-slate-900">Tom Formal</option>
              <option value="Amigável" className="text-slate-900">Tom Amigável</option>
              <option value="Firme" className="text-slate-900">Tom Firme</option>
            </select>
          </div>
          <p className="text-[10.5px] text-slate-300 leading-snug mt-0.5">
            Gera prestações de contas, notificações de glosa e cobranças formais prontas para WhatsApp.
          </p>
        </div>
      </div>

      {/* Sugestões Rápidas Clicáveis */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        <button
          type="button"
          disabled={generating}
          onClick={() => runGeneratePrompt('Gerar Prestação de Contas consolidada desta obra', 'prestacao_contas')}
          className="px-3 py-1.5 rounded-full bg-white border border-emerald-200 text-emerald-800 text-[10.5px] font-bold shrink-0 hover:bg-emerald-50 transition cursor-pointer"
        >
          📄 Gerar Prestação de Contas
        </button>
        <button
          type="button"
          disabled={generating}
          onClick={() => runGeneratePrompt('Cobrar Estorno PIX Agendado não liquidado', 'notificar_prestador')}
          className="px-3 py-1.5 rounded-full bg-white border border-rose-200 text-rose-700 text-[10.5px] font-bold shrink-0 hover:bg-rose-50 transition cursor-pointer"
        >
          🚨 Cobrar Estorno PIX Agendado
        </button>
        <button
          type="button"
          disabled={generating}
          onClick={() => runGeneratePrompt('Resumo de Economia Protegida para enviar ao Cliente', 'relatorio_semanal')}
          className="px-3 py-1.5 rounded-full bg-white border border-sky-200 text-sky-800 text-[10.5px] font-bold shrink-0 hover:bg-sky-50 transition cursor-pointer"
        >
          💰 Resumo de Economia para Cliente
        </button>
      </div>

      {/* Feed de Mensagens */}
      <div className="space-y-3 pb-4">
        {messages.map((m) =>
          m.sender === 'user' ? (
            <div key={m.id} className="flex justify-end">
              <div className="max-w-[82%] bg-slate-900 text-white rounded-2xl rounded-br-sm px-3.5 py-2.5 text-xs leading-relaxed shadow-sm">
                {m.text}
              </div>
            </div>
          ) : (
            <div key={m.id} className="flex items-start gap-2">
              <div className="w-7 h-7 rounded-xl bg-emeraldDeep text-white flex items-center justify-center text-xs shrink-0 mt-0.5">
                <i className="fas fa-shield-halved" />
              </div>
              <div className="max-w-[86%] fintech-card p-3 rounded-tl-sm text-xs text-slate-800 leading-relaxed">
                <div className="whitespace-pre-line">{m.text}</div>
                {m.copyPayload && (
                  <div className="flex flex-wrap gap-1.5 mt-2.5">
                    <button
                      type="button"
                      disabled={sending}
                      onClick={() => handleCopyAndSave(m)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10.5px] font-bold transition cursor-pointer"
                    >
                      <i className="fab fa-whatsapp text-emerald-600" /> Copiar p/ WhatsApp
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExportHtml(m)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 text-[10.5px] font-bold transition cursor-pointer"
                    >
                      <i className="fas fa-file-export text-slate-600" /> Baixar Doc
                    </button>
                  </div>
                )}
              </div>
            </div>
          )
        )}

        {generating && (
          <div className="flex items-start gap-2">
            <div className="w-7 h-7 rounded-xl bg-emeraldDeep text-white flex items-center justify-center text-xs shrink-0">
              <i className="fas fa-spinner fa-spin" />
            </div>
            <div className="fintech-card p-3 text-xs text-slate-500">
              Redigindo documento com Gemini IA...
            </div>
          </div>
        )}
        <div ref={chatEndRef} />
      </div>

      {/* Input Fixo de Mensagem */}
      <div className="sticky bottom-0 pt-2 bg-gradient-to-t from-[#F1F5F9] via-[#F1F5F9] to-transparent">
        <form
          onSubmit={handleSubmit}
          className="flex items-center gap-2 bg-white border border-slate-200 rounded-2xl p-1.5 shadow-md"
        >
          <input
            type="text"
            value={inputPrompt}
            onChange={(e) => setInputPrompt(e.target.value)}
            placeholder="Peça uma cobrança, glosa ou resumo..."
            className="flex-1 bg-transparent px-3 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none"
          />
          <button
            type="submit"
            disabled={generating}
            className="w-9 h-9 rounded-xl bg-emeraldDeep hover:bg-emerald-700 text-white flex items-center justify-center transition cursor-pointer shrink-0"
          >
            <i className="fas fa-paper-plane text-xs" />
          </button>
        </form>
      </div>

      {/* Histórico recente de envios */}
      {data && data.history.length > 0 && (
        <div className="fintech-card p-3.5 mt-2">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2">
            Histórico de Comunicações ({data.history.length})
          </div>
          <div className="space-y-1.5">
            {data.history.slice(0, 3).map((h) => (
              <div
                key={h.id}
                className="flex items-center justify-between gap-2 text-[11px] bg-slate-50 rounded-xl px-2.5 py-2"
              >
                <span className="font-semibold text-slate-800 truncate">{h.title}</span>
                <span className="font-mono text-[9.5px] font-bold text-emeraldDeep shrink-0">
                  {h.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
