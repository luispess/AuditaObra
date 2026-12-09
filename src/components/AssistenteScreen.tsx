import React, { useEffect, useRef, useState } from 'react';
import { AssistantHistoryResponse } from '../types/copiloto';
import { apiRequest, downloadBlob } from '../services/apiClient';

interface AssistenteScreenProps {
  data: AssistantHistoryResponse | null;
  loading: boolean;
  selectedProjectId: string;
  initialPrompt?: string;
  initialReceiptId?: string;
  onConsumeInitialPrompt: () => void;
  onSelectProject: (projectId: string) => void;
  onRefresh: () => Promise<void>;
  onGoBack: () => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

function formatBRL(v: number): string {
  return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export const AssistenteScreen: React.FC<AssistenteScreenProps> = ({
  data,
  loading,
  selectedProjectId,
  initialPrompt,
  initialReceiptId,
  onConsumeInitialPrompt,
  onSelectProject,
  onRefresh,
  onGoBack,
  onNotify,
}) => {
  const [templateKey, setTemplateKey] = useState<string>('prestacao_contas');
  const [tone, setTone] = useState<'Formal' | 'Amigável' | 'Firme'>('Formal');
  const [customPrompt, setCustomPrompt] = useState('');
  const [omitPending, setOmitPending] = useState(true);
  const [translateTechnical, setTranslateTechnical] = useState(true);
  const [includeSignature, setIncludeSignature] = useState(true);
  const [selectedReceiptIds, setSelectedReceiptIds] = useState<string[]>([]);

  const [recipientName, setRecipientName] = useState('Sr. Cláudio');
  const [previewText, setPreviewText] = useState(
    'Olá Sr. Cláudio, segue o resumo auditado da Obra Apto 102 (01/12 a 05/12):\n\n• Material Hidráulico e Elétrico (Depósito Central): R$ 1.240,00\n• Pintura e Acabamento (Roberto Pintor): R$ 850,00\n\nTotal aprovado: R$ 2.090,00. Todos os comprovantes fiscais estão anexados.'
  );
  const [attachments, setAttachments] = useState<Array<{ receiptId: string; label: string }>>([
    { receiptId: '82490000-0000-4000-8000-000000008249', label: 'NF-e #8249_DepositoCentral.pdf' },
    { receiptId: '82480000-0000-4000-8000-000000008248', label: 'Comprovante_PIX_Roberto.pdf' },
  ]);
  const [updatedLabel, setUpdatedLabel] = useState('Atualizado agora ✨');

  const [generating, setGenerating] = useState(false);
  const [sending, setSending] = useState(false);
  const [recording, setRecording] = useState(false);
  const [showProjectSwap, setShowProjectSwap] = useState(false);
  const [showHelpModal, setShowHelpModal] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  const activeProject = data?.activeProject;
  const receipts = data?.receipts || [];
  const projects = data?.projects || [];
  const history = data?.history || [];

  useEffect(() => {
    if (!receipts.length) return;
    if (initialReceiptId) {
      setSelectedReceiptIds([initialReceiptId]);
    } else {
      const defaults = receipts
        .filter((r) => (omitPending ? r.open_alerts_count === 0 || r.status === 'APROVADO' || r.short_code === '#8249' : true))
        .slice(0, 2)
        .map((r) => r.id);
      setSelectedReceiptIds(defaults.length > 0 ? defaults : receipts.slice(0, 2).map((r) => r.id));
    }
    if (activeProject) {
      setRecipientName(activeProject.client_name);
    }
  }, [activeProject?.id, receipts.length]);

  const runGenerate = async (overrides?: {
    template?: string;
    nextTone?: 'Formal' | 'Amigável' | 'Firme';
    prompt?: string;
    receiptsIds?: string[];
    omit?: boolean;
    translate?: boolean;
    signature?: boolean;
  }) => {
    setGenerating(true);
    try {
      const res = await apiRequest<{
        recipientName: string;
        bodyText: string;
        attachments: Array<{ receiptId: string; label: string }>;
        updatedLabel: string;
      }>('/api/assistant/generate', {
        method: 'POST',
        body: JSON.stringify({
          projectId: selectedProjectId || activeProject?.id,
          templateKey: overrides?.template ?? templateKey,
          tone: overrides?.nextTone ?? tone,
          receiptIds: overrides?.receiptsIds ?? selectedReceiptIds,
          omitPendingAlerts: overrides?.omit ?? omitPending,
          translateTechnical: overrides?.translate ?? translateTechnical,
          includeSignature: overrides?.signature ?? includeSignature,
          customPrompt: overrides?.prompt ?? customPrompt,
        }),
      });
      setRecipientName(res.recipientName);
      setPreviewText(res.bodyText);
      setAttachments(res.attachments);
      setUpdatedLabel(res.updatedLabel);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao gerar texto com IA.', 'error');
    } finally {
      setGenerating(false);
    }
  };

  useEffect(() => {
    if (initialPrompt && activeProject) {
      setCustomPrompt(initialPrompt);
      runGenerate({ prompt: initialPrompt, receiptsIds: initialReceiptId ? [initialReceiptId] : undefined });
      onConsumeInitialPrompt();
    }
  }, [initialPrompt, activeProject?.id]);

  const handleToggleReceipt = (id: string) => {
    const exists = selectedReceiptIds.includes(id);
    const next = exists ? selectedReceiptIds.filter((x) => x !== id) : [...selectedReceiptIds, id];
    setSelectedReceiptIds(next);
    runGenerate({ receiptsIds: next });
  };

  const handleSendAction = async (
    channel: 'WhatsApp' | 'E-mail' | 'Rascunho' | 'Lembrete',
    isDraft = false,
    scheduledFor?: string
  ) => {
    setSending(true);
    try {
      await apiRequest('/api/assistant/send', {
        method: 'POST',
        body: JSON.stringify({
          projectId: selectedProjectId || activeProject?.id,
          templateKey,
          tone,
          channel,
          recipientName,
          bodyText: previewText,
          attachedReceiptIds: selectedReceiptIds,
          isDraft,
          scheduledFor,
        }),
      });
      await onRefresh();
      onNotify(
        isDraft
          ? 'Documento salvo nos rascunhos!'
          : scheduledFor
          ? 'Lembrete agendado para daqui a 48h!'
          : `Mensagem registrada e enviada via ${channel}! +30 XP`,
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao enviar comunicação.', 'error');
    } finally {
      setSending(false);
    }
  };

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(previewText);
      onNotify('Texto copiado para a área de transferência!', 'success');
    } catch {
      onNotify('Não foi possível copiar automaticamente.', 'info');
    }
  };

  const handleToggleRecording = async () => {
    if (recording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setRecording(false);
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      const sampleCmd = 'Cobrar nota fiscal pendente da Souza Elétrica em tom firme';
      setCustomPrompt(sampleCmd);
      await runGenerate({ prompt: sampleCmd, nextTone: 'Firme' });
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        const formData = new FormData();
        formData.append('audio', blob, 'comando.webm');
        try {
          const res = await apiRequest<{ transcript: string }>('/api/assistant/audio', {
            method: 'POST',
            body: formData,
          });
          if (res.transcript) {
            setCustomPrompt(res.transcript);
            await runGenerate({ prompt: res.transcript });
            onNotify('Áudio transcrito e aplicado pela IA!', 'success');
          }
        } catch (err) {
          onNotify(err instanceof Error ? err.message : 'Falha ao transcrever áudio.', 'error');
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      onNotify('Gravando áudio... Toque novamente para finalizar.', 'info');
    } catch {
      onNotify('Permissão de microfone negada. Digite seu comando abaixo.', 'info');
    }
  };

  if (loading && !data) {
    return (
      <div className="screen-loading">
        <i className="fas fa-circle-notch fa-spin" />
        <p>Carregando Assistente de Escrita IA...</p>
      </div>
    );
  }

  const templates = [
    { key: 'prestacao_contas', cls: 't1', icon: 'fa-file-invoice-dollar', title: 'Prestação de Contas p/ Cliente', desc: 'Resumo financeiro e notas anexas' },
    { key: 'cobranca_reembolso', cls: 't2', icon: 'fa-envelope-open-text', title: 'Cobrança Amigável de Reembolso', desc: 'Notificação elegante de gastos' },
    { key: 'notificar_prestador', cls: 't3', icon: 'fa-file-alt', title: 'Notificar Prestador (PIX/Nota)', desc: 'Solicitar nota ou PIX correto' },
    { key: 'relatorio_semanal', cls: 't4', icon: 'fa-chart-line', title: 'Relatório Semanal de Obra', desc: 'Compilado técnico para o cliente' },
  ];

  return (
    <div className="screen-shell">
      <header className="detail-header">
        <button type="button" className="icon-btn" onClick={onGoBack} aria-label="Voltar">
          <i className="fas fa-chevron-left" />
        </button>
        <div className="header-title-area">
          <h2>Assistente de Escrita IA 🪄✨</h2>
          <p>Especialista Imobiliário &amp; Obras • Conectado aos seus recibos</p>
        </div>
        <button type="button" className="icon-btn" onClick={() => setShowHelpModal(true)} aria-label="Sobre o assistente">
          <i className="fas fa-robot" />
        </button>
      </header>

      <div className="content-scroll">
        {/* Projeto Ativo */}
        <div className="project-active">
          <div>
            <h3>
              Projeto Ativo: {activeProject?.name || 'Obra Apto 102'} • {activeProject?.client_name || 'Sr. Cláudio'}
            </h3>
            <p>
              ({receipts.length} recibos • {formatBRL(activeProject?.audited_total ?? 12450)})
            </p>
          </div>
          <button type="button" className="btn-swap" onClick={() => setShowProjectSwap(true)}>
            Trocar <i className="fas fa-exchange-alt" />
          </button>
        </div>

        {/* Templates */}
        <div className="section-title-compact">Templates Inteligentes do Nicho ⚡</div>
        <p className="section-sub-hint">Selecione um modelo para começar</p>

        <div className="templates-grid">
          {templates.map((tpl) => (
            <button
              key={tpl.key}
              type="button"
              className={`template-card ${tpl.cls} ${templateKey === tpl.key ? 'active' : ''}`}
              onClick={() => {
                setTemplateKey(tpl.key);
                runGenerate({ template: tpl.key });
              }}
            >
              <i className={`fas ${tpl.icon}`} />
              <h4>{tpl.title}</h4>
              <p>{tpl.desc}</p>
            </button>
          ))}
        </div>

        {/* Prévia do Documento */}
        <div className="section-title-compact">Prévia do Documento Gerado 📄</div>
        <p className="section-sub-hint">
          {generating ? 'Gerando com Gemini IA... ⏳' : `Gerado por IA • ${updatedLabel}`}
        </p>

        <div className="card">
          <div className="doc-header">
            <div className="doc-user">
              <div className="doc-avatar">👨🏻‍💼</div>
              <div className="doc-user-info">
                <h4>{recipientName}</h4>
                <p>Para: {recipientName} (Destinatário)</p>
              </div>
            </div>
            <div className="tone-tags">
              {(['Formal', 'Amigável', 'Firme'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  className={`tone-tag ${tone === t ? 'active' : ''}`}
                  onClick={() => {
                    setTone(t);
                    runGenerate({ nextTone: t });
                  }}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <textarea
            className="preview-box preview-textarea"
            rows={6}
            value={previewText}
            onChange={(e) => setPreviewText(e.target.value)}
          />

          <div className="attachments">
            {attachments.map((att) => (
              <div key={att.receiptId} className="attachment-pill">
                <i className="fas fa-paperclip" /> {att.label}
              </div>
            ))}
          </div>

          <div className="doc-actions">
            <button
              type="button"
              className="btn-doc primary"
              disabled={sending}
              onClick={() => handleSendAction('WhatsApp')}
            >
              <i className="fab fa-whatsapp" /> Enviar no WhatsApp
            </button>
            <button
              type="button"
              className="btn-doc secondary"
              onClick={() =>
                downloadBlob('/api/assistant/export-pdf', 'documento_copiloto_ia.html', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    projectName: activeProject?.name || 'Obra',
                    recipientName,
                    bodyText: previewText,
                  }),
                })
                  .then(() => onNotify('Documento exportado!', 'success'))
                  .catch((e) => onNotify(e.message, 'error'))
              }
            >
              <i className="fas fa-download" /> PDF
            </button>
            <button type="button" className="btn-doc secondary" onClick={handleCopyText}>
              <i className="fas fa-copy" /> Texto
            </button>
          </div>
        </div>

        {/* Input Chat */}
        <div className="section-title-compact">Peça algo à IA ou envie um áudio 🎙️</div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            runGenerate();
          }}
          className="chat-input-wrapper"
        >
          <div className="chat-input-pill">
            <i className={`fas fa-microphone ${recording ? 'recording-pulse' : ''}`} onClick={handleToggleRecording} />
            <input
              type="text"
              placeholder='Peça algo (ex: "Cobrar nota da Souza Elétrica")...'
              value={customPrompt}
              onChange={(e) => setCustomPrompt(e.target.value)}
            />
          </div>
          <button type="submit" className="btn-send-circle" disabled={generating} aria-label="Gerar com IA">
            <i className={`fas ${generating ? 'fa-spinner fa-spin' : 'fa-play'}`} />
          </button>
        </form>
        <button type="button" className="audio-link" onClick={handleToggleRecording}>
          <i className="fas fa-microphone" /> {recording ? 'Parar Gravação e Transcrever' : 'Gravar Áudio'}
        </button>

        {/* Seletor Granular */}
        <div className="section-title-compact">
          Seletor Granular de Recibos &amp; Itens <i className="fas fa-list text-light" />
        </div>
        <p className="section-sub-hint">Marque quais comprovantes entram no documento</p>

        <div className="card card-compact-pad">
          <div className="toggle-row-line">
            <span>Omitir itens com alerta pendente</span>
            <label className="switch">
              <input
                type="checkbox"
                checked={omitPending}
                onChange={(e) => {
                  setOmitPending(e.target.checked);
                  runGenerate({ omit: e.target.checked });
                }}
              />
              <span className="slider" />
            </label>
          </div>

          {receipts.map((rec) => {
            const checked = selectedReceiptIds.includes(rec.id);
            const hasAlert = rec.open_alerts_count > 0;
            return (
              <div key={rec.id} className="receipt-check">
                <div className="receipt-left">
                  <button
                    type="button"
                    className={`checkbox-custom ${checked ? 'checked' : ''}`}
                    onClick={() => handleToggleReceipt(rec.id)}
                    aria-label={`Selecionar recibo ${rec.short_code}`}
                  >
                    {checked && <i className="fas fa-check" />}
                  </button>
                  <div className="receipt-info">
                    <h4>
                      {rec.short_code} • {rec.issuer_name}
                    </h4>
                    <span className={`receipt-badge ${hasAlert ? 'badge-orange-pill' : 'badge-green-pill'}`}>
                      {hasAlert
                        ? rec.is_scheduled
                          ? 'PIX Agendado ⚠'
                          : 'Alerta Pendente ⚠'
                        : rec.status === 'APROVADO'
                        ? 'Aprovado ✓'
                        : 'Verificado ✓'}
                    </span>
                  </div>
                </div>
                <div className="receipt-value">{formatBRL(rec.total_amount)}</div>
              </div>
            );
          })}
        </div>

        {/* Personalização */}
        <div className="section-title-compact">
          Personalização, Tradução &amp; Assinatura <i className="fas fa-cog text-light" />
        </div>
        <div className="card card-compact-pad">
          <div className="toggle-row-line">
            <span>Traduzir códigos técnicos p/ linguagem simples</span>
            <label className="switch">
              <input
                type="checkbox"
                checked={translateTechnical}
                onChange={(e) => {
                  setTranslateTechnical(e.target.checked);
                  runGenerate({ translate: e.target.checked });
                }}
              />
              <span className="slider" />
            </label>
          </div>
          <div className="toggle-row-line">
            <span>Incluir assinatura e dados PIX p/ reembolso</span>
            <label className="switch">
              <input
                type="checkbox"
                checked={includeSignature}
                onChange={(e) => {
                  setIncludeSignature(e.target.checked);
                  runGenerate({ signature: e.target.checked });
                }}
              />
              <span className="slider" />
            </label>
          </div>

          <p className="channels-subtitle">Canais e Ações Adicionais</p>
          <div className="channels-grid">
            <button type="button" className="btn-channel" onClick={() => handleSendAction('E-mail')}>
              <i className="fas fa-envelope" /> Enviar por E-mail
            </button>
            <button
              type="button"
              className="btn-channel"
              onClick={() =>
                handleSendAction(
                  'Lembrete',
                  false,
                  new Date(Date.now() + 48 * 3600 * 1000).toISOString()
                )
              }
            >
              <i className="far fa-clock" /> Agendar Lembrete (48h)
            </button>
            <button
              type="button"
              className="btn-channel btn-channel-full"
              onClick={() => handleSendAction('Rascunho', true)}
            >
              <i className="far fa-save" /> Salvar Rascunho
            </button>
          </div>
        </div>

        {/* Histórico */}
        <div className="section-title-compact">
          Histórico de Comunicações &amp; Rascunhos <i className="far fa-clock text-light" />
        </div>
        <div className="card card-history-pad">
          {history.map((h) => {
            const isSent = h.status.includes('Enviado');
            return (
              <div key={h.id} className="history-item">
                <div className="history-info">
                  <h4>{h.title}</h4>
                  <p>{h.body_text.slice(0, 75)}{h.body_text.length > 75 ? '...' : ''}</p>
                </div>
                <span className={`history-badge ${isSent ? 'badge-green-pill' : 'badge-orange-pill'}`}>
                  {h.status}
                </span>
              </div>
            );
          })}
        </div>

        <div className="chat-bubble">
          <div className="avatar">
            <i className="fas fa-robot" />
          </div>
          <p>
            <strong>Copiloto IA:</strong> &ldquo;Personalize os itens e canais acima. Tudo pronto para disparar!&rdquo;
          </p>
        </div>
      </div>

      {/* Modal: Trocar Projeto */}
      {showProjectSwap && (
        <div className="modal-overlay active" onClick={() => setShowProjectSwap(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <h2>Selecionar Projeto Ativo</h2>
            <div className="project-pick-list">
              {projects.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`project-pick-btn ${p.id === activeProject?.id ? 'active' : ''}`}
                  onClick={() => {
                    onSelectProject(p.id);
                    setShowProjectSwap(false);
                  }}
                >
                  <span>
                    {p.name} • {p.client_name}
                  </span>
                  {p.id === activeProject?.id && <i className="fas fa-check" />}
                </button>
              ))}
            </div>
            <button type="button" className="btn-secondary-modal" onClick={() => setShowProjectSwap(false)}>
              Fechar
            </button>
          </div>
        </div>
      )}

      {/* Modal: Ajuda */}
      {showHelpModal && (
        <div className="modal-overlay active" onClick={() => setShowHelpModal(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-icon">
              <i className="fas fa-magic" />
            </div>
            <h2>Assistente de Escrita IA</h2>
            <p>
              Escolha um template, ajuste o tom (Formal, Amigável ou Firme) e selecione os recibos auditados. A IA
              traduz termos técnicos de obra para linguagem clara ao cliente.
            </p>
            <button type="button" className="btn-close" onClick={() => setShowHelpModal(false)}>
              Entendi
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
