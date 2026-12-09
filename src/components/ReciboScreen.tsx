import React, { useRef, useState } from 'react';
import {
  ProjectItem,
  ReceiptDetailResponse,
  ReceiptRecord,
  TabId,
} from '../types/copiloto';
import { apiRequest, downloadBlob } from '../services/apiClient';

interface ReciboScreenProps {
  receiptsList: ReceiptRecord[];
  selectedReceiptId: string;
  detail: ReceiptDetailResponse | null;
  projects: ProjectItem[];
  loading: boolean;
  onSelectReceipt: (uuid: string) => void;
  onRefresh: () => Promise<void>;
  onGoBack: () => void;
  onNavigateAssistantWithPrompt: (projectId: string, prompt: string, receiptId: string) => void;
  onNavigateTab: (tab: TabId) => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

function formatMoney(v: number): string {
  return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export const ReciboScreen: React.FC<ReciboScreenProps> = ({
  receiptsList,
  selectedReceiptId,
  detail,
  projects,
  loading,
  onSelectReceipt,
  onRefresh,
  onGoBack,
  onNavigateAssistantWithPrompt,
  onNotify,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [itemsOpen, setItemsOpen] = useState(true);
  const [commentText, setCommentText] = useState('');
  const [attachmentLabel, setAttachmentLabel] = useState('');
  const [sendingComment, setSendingComment] = useState(false);
  const [uploading, setUploading] = useState(false);

  const [zoomDoc, setZoomDoc] = useState<'cupom' | 'pix' | null>(null);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showProjectModal, setShowProjectModal] = useState(false);
  const [showMenuModal, setShowMenuModal] = useState(false);

  const [editIssuer, setEditIssuer] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [editTotal, setEditTotal] = useState('');
  const [editProjectId, setEditProjectId] = useState('');

  const receipt = detail?.receipt;
  const items = detail?.items || [];
  const comments = detail?.comments || [];
  const documents = detail?.documents || [];
  const trailLogs = detail?.trailLogs || [];
  const alerts = detail?.alerts || [];

  const openEdit = () => {
    if (!receipt) return;
    setEditIssuer(receipt.issuer_name);
    setEditCategory(receipt.category);
    setEditTotal(String(receipt.total_amount));
    setEditProjectId(receipt.project_id);
    setShowEditModal(true);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!receipt) return;
    try {
      await apiRequest(`/api/receipts/${receipt.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          issuerName: editIssuer,
          category: editCategory,
          totalAmount: Number(editTotal),
          projectId: editProjectId,
        }),
      });
      setShowEditModal(false);
      await onRefresh();
      onNotify('Dados do recibo atualizados e registrados na trilha!', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao atualizar recibo.', 'error');
    }
  };

  const handleChangeProject = async (newProjId: string) => {
    if (!receipt) return;
    try {
      await apiRequest(`/api/receipts/${receipt.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ projectId: newProjId }),
      });
      setShowProjectModal(false);
      await onRefresh();
      onNotify('Projeto do recibo alterado!', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao mudar projeto.', 'error');
    }
  };

  const handleStatusChange = async (status: 'APROVADO' | 'REPORTADO' | 'ENVIADO_CONTADOR', note?: string) => {
    if (!receipt) return;
    try {
      await apiRequest(`/api/receipts/${receipt.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status, note }),
      });
      await onRefresh();
      onNotify(
        status === 'APROVADO'
          ? 'Recibo aprovado e lançado no caixa!'
          : status === 'ENVIADO_CONTADOR'
          ? 'Recibo enviado para o contador!'
          : 'Problema reportado para revisão.',
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao atualizar status.', 'error');
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!receipt || !commentText.trim()) return;
    setSendingComment(true);
    try {
      await apiRequest(`/api/receipts/${receipt.id}/comments`, {
        method: 'POST',
        body: JSON.stringify({
          commentText: commentText.trim(),
          attachmentName: attachmentLabel || undefined,
        }),
      });
      setCommentText('');
      setAttachmentLabel('');
      await onRefresh();
      onNotify('Comentário adicionado!', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao enviar comentário.', 'error');
    } finally {
      setSendingComment(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      if (receipt?.project_id) {
        formData.append('projectId', receipt.project_id);
      }
      const res = await apiRequest<{ receiptId: string; shortCode: string; alertsCount: number }>('/api/receipts/upload', {
        method: 'POST',
        body: formData,
      });
      await onRefresh();
      onSelectReceipt(res.receiptId);
      onNotify(
        `Comprovante ${res.shortCode} extraído pela IA (${res.alertsCount} alerta(s) forense(s))!`,
        res.alertsCount > 0 ? 'info' : 'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Falha ao processar arquivo.', 'error');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleVoiceNote = () => {
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

    if (!SpeechRec) {
      setCommentText((prev) => (prev ? `${prev} (Nota de voz verificada)` : 'Verificar comprovante definitivo com fornecedor.'));
      onNotify('Texto sugerido inserido no campo de observação.', 'info');
      return;
    }

    const recognition = new (SpeechRec as new () => {
      lang: string;
      onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      onerror: () => void;
      start: () => void;
    })();
    recognition.lang = 'pt-BR';
    recognition.onresult = (ev) => {
      const txt = ev.results[0]?.[0]?.transcript;
      if (txt) setCommentText((prev) => (prev ? `${prev} ${txt}` : txt));
    };
    recognition.onerror = () => {
      onNotify('Não foi possível capturar áudio do microfone.', 'info');
    };
    recognition.start();
    onNotify('Ouvindo observação por voz...', 'info');
  };

  if (loading && !receipt) {
    return (
      <div className="screen-loading">
        <i className="fas fa-circle-notch fa-spin" />
        <p>Carregando detalhes do recibo...</p>
      </div>
    );
  }

  const budgetTotal = Number(receipt?.budget_total || 15000);
  const auditedTotal = Number(receipt?.audited_total || 12450) + Number(receipt?.total_amount || 0);
  const budgetPct = Math.min(100, Math.round((auditedTotal / budgetTotal) * 100));
  const remaining = Math.max(0, budgetTotal - auditedTotal);
  const openAlerts = alerts.filter((a) => a.status === 'ABERTO');
  const hasOverprice = items.some((i) => i.has_overprice === 1);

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
        <h2>
          Recibo {receipt?.short_code || '#8249'} • {receipt?.project_name || 'Obra Apto 102'}
        </h2>
        <button
          type="button"
          className="icon-btn"
          onClick={() => setShowMenuModal(true)}
          aria-label="Selecionar ou enviar recibo"
        >
          <i className="fas fa-ellipsis-h" />
        </button>
      </header>
      <div className="subtitle">
        {receipt?.doc_summary || 'Cupom Fiscal + Comprovante PIX'} • Cliente: {receipt?.client_name || 'Sr. Cláudio'} 🧾
      </div>

      {/* Seletor rápido de recibos */}
      {receiptsList.length > 1 && (
        <div className="receipt-switcher-bar">
          {receiptsList.slice(0, 8).map((r) => (
            <button
              key={r.id}
              type="button"
              className={`receipt-switch-btn ${r.id === selectedReceiptId ? 'active' : ''}`}
              onClick={() => onSelectReceipt(r.id)}
            >
              {r.short_code} · {r.issuer_name.split(' ')[0]}
            </button>
          ))}
        </div>
      )}

      <div className="content-scroll">
        {(receipt?.is_scheduled === 1 || openAlerts.length > 0) && (
          <div className="alert-banner">
            <i className="fas fa-exclamation-triangle" />
            <span>
              {receipt?.is_scheduled === 1
                ? 'Alerta de Auditoria: Comprovante Agendado! (Requer atenção)'
                : `Alerta de Auditoria: ${openAlerts[0]?.title || 'Pendência identificada'}`}
            </span>
          </div>
        )}

        {/* 1. Visualização do Documento */}
        <div className="card">
          <div className="card-title">Visualização do Documento 📸</div>
          <div className="doc-viewer">
            <button type="button" className="doc-image" onClick={() => setZoomDoc('cupom')}>
              <i className="fas fa-receipt" />
              <span>Cupom Fiscal</span>
              <span className="doc-badge">{formatMoney(receipt?.total_amount ?? 1240)}</span>
            </button>
            <button type="button" className="doc-image" onClick={() => setZoomDoc('pix')}>
              <i className="fas fa-money-check-alt" />
              <span>Comprovante PIX</span>
              <span
                className="doc-badge"
                style={{ background: receipt?.is_scheduled ? 'var(--orange)' : 'var(--green)' }}
              >
                {receipt?.is_scheduled ? 'Agendado' : 'Liquidado'}
              </span>
            </button>
          </div>
          <div className="doc-viewer-actions">
            <button type="button" className="btn-outline flex-1-btn" onClick={() => setZoomDoc('cupom')}>
              <i className="fas fa-search-plus" /> Zoom / Original
            </button>
            <button
              type="button"
              className="btn-outline flex-1-btn"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
            >
              <i className={`fas ${uploading ? 'fa-spinner fa-spin' : 'fa-sync-alt'}`} />
              {uploading ? 'Lendo IA...' : 'Escanear novo / XML'}
            </button>
          </div>
        </div>

        {/* 2. Dados Extraídos */}
        <div className="card">
          <div className="card-title">
            Dados Extraídos pela IA <span className="badge-green">Auditado em 3s ⚡</span>
          </div>
          <div className="total-highlight">{formatMoney(receipt?.total_amount ?? 1240)}</div>
          <div className="data-row">
            <span className="data-label">Emitente</span>
            <span className="data-value">
              {receipt?.issuer_name}
              <br />
              <small>
                CNPJ: {receipt?.issuer_cnpj} • {receipt?.cnpj_status}
              </small>
            </span>
          </div>
          <div className="data-row">
            <span className="data-label">Data &amp; Hora</span>
            <span className="data-value">{receipt?.receipt_datetime}</span>
          </div>
          <div className="data-row">
            <span className="data-label">Forma Pgto.</span>
            <span className="data-value">
              {receipt?.payment_method} •{' '}
              <span className={receipt?.is_scheduled ? 'badge-orange' : 'badge-green'}>
                {receipt?.is_scheduled ? 'AGENDADO' : receipt?.status || 'LIQUIDADO'}
              </span>
            </span>
          </div>
          <div className="data-row">
            <span className="data-label">Centro de Custo</span>
            <span className="data-value">
              {receipt?.project_name} • {receipt?.category}
            </span>
          </div>
        </div>

        {/* 3. Itens Discriminados */}
        <div className="card">
          <button
            type="button"
            className="card-title card-title-btn"
            onClick={() => setItemsOpen((v) => !v)}
          >
            <span>Itens Discriminados</span>
            <i className={`fas fa-chevron-${itemsOpen ? 'up' : 'down'} text-light`} style={{ fontSize: 12 }} />
          </button>

          {itemsOpen && (
            <>
              {items.map((item) => (
                <div key={item.id} className="item-row">
                  <span>
                    {item.description}
                    {item.has_overprice === 1 && <i className="fas fa-exclamation-triangle item-alert" />}
                  </span>
                  <span style={item.has_overprice === 1 ? { color: 'var(--red)', fontWeight: 600 } : undefined}>
                    {formatMoney(item.total_price)}
                  </span>
                </div>
              ))}
              <div className="total-row">
                <span>Total (Desc: {formatMoney(receipt?.discount_amount ?? 0)})</span>
                <span>{formatMoney(receipt?.total_amount ?? 0)}</span>
              </div>
            </>
          )}
        </div>

        {/* 4. Raio-X Antifraude */}
        <div className="card">
          <div className="card-title">
            Raio-X Antifraude{' '}
            <span className="badge-green" style={{ background: 'var(--primary)', color: 'white' }}>
              Auditor Ativo
            </span>
          </div>
          <div className="xray-list">
            <div className="xray-item">
              <i
                className={`fas ${
                  receipt?.cnae_valid ? 'fa-check-circle icon-check' : 'fa-exclamation-triangle icon-warn'
                } xray-icon`}
              />
              <div className="xray-text">
                <strong>CNPJ &amp; Chave PIX</strong>
                <span>
                  {receipt?.cnae_valid
                    ? 'Ativo, regular e compatível com atividade comercial.'
                    : `Atenção: ${receipt?.cnpj_status}`}
                </span>
              </div>
            </div>
            <div className="xray-item">
              <i className="fas fa-check-circle xray-icon icon-check" />
              <div className="xray-text">
                <strong>Verificação de Duplicidade</strong>
                <span>
                  {alerts.some((a) => a.alert_type === 'DUPLICIDADE')
                    ? 'Possível duplicidade detectada via hash SHA-256.'
                    : 'Nenhum recibo idêntico encontrado.'}
                </span>
              </div>
            </div>
            {receipt?.is_scheduled === 1 && (
              <div className="xray-item">
                <i className="fas fa-exclamation-triangle xray-icon icon-warn" />
                <div className="xray-text">
                  <strong>Alerta de Pagamento</strong>
                  <span>
                    O comprovante anexado é um AGENDAMENTO de PIX para {receipt?.scheduled_date || '07/12'}, não uma
                    transferência concluída!
                  </span>
                </div>
              </div>
            )}
            {hasOverprice && (
              <div className="xray-item">
                <i className="fas fa-lightbulb xray-icon icon-tip" />
                <div className="xray-text">
                  <strong>Preço vs. Mercado</strong>
                  <span>
                    Cabo flexível está R$ 540 (média regional: R$ 480). Alerta de sobrepreço.
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 5. Assistente de Escrita */}
        <div className="card">
          <div className="card-title">Assistente de Escrita Contextual IA 🪄</div>
          <button
            type="button"
            className="ai-btn"
            onClick={() =>
              receipt &&
              onNavigateAssistantWithPrompt(
                receipt.project_id,
                `Gerar prestação de contas incluindo o recibo ${receipt.short_code} (${receipt.issuer_name})`,
                receipt.id
              )
            }
          >
            <div className="ai-btn-icon bg-green">
              <i className="fab fa-whatsapp" />
            </div>
            <div className="ai-btn-content">
              <h4>Gerar Prestação de Contas ({receipt?.client_name || 'Sr. Cláudio'})</h4>
              <p>
                Olá {receipt?.client_name}! Segue a prestação de contas de hoje: {receipt?.category} no valor de{' '}
                {formatMoney(receipt?.total_amount ?? 1240)}...
              </p>
            </div>
          </button>

          <button
            type="button"
            className="ai-btn"
            onClick={() =>
              receipt &&
              onNavigateAssistantWithPrompt(
                receipt.project_id,
                `Cobrar comprovante de PIX definitivo (liquidado) de ${receipt.issuer_name} referente ao recibo ${receipt.short_code}`,
                receipt.id
              )
            }
          >
            <div className="ai-btn-icon bg-blue">
              <i className="fas fa-file-invoice" />
            </div>
            <div className="ai-btn-content">
              <h4>Pedir Comprovante de PIX Definitivo</h4>
              <p>Redigir cobrança educada solicitando comprovante liquidado.</p>
            </div>
          </button>

          <button
            type="button"
            className="ai-btn"
            onClick={() =>
              receipt &&
              onNavigateAssistantWithPrompt(
                receipt.project_id,
                `Notificar ${receipt.issuer_name} sobre divergência de preço acima da média regional no recibo ${receipt.short_code}`,
                receipt.id
              )
            }
          >
            <div className="ai-btn-icon bg-orange">
              <i className="fas fa-exclamation-triangle" />
            </div>
            <div className="ai-btn-content">
              <h4>Notificar Fornecedor sobre divergência</h4>
              <p>Alerta de preço acima da média no Cabo Flexível.</p>
            </div>
          </button>
        </div>

        {/* 6. Ações de Fluxo */}
        <div className="card">
          <div className="card-title">
            Ações de Fluxo &amp; Contabilidade <i className="fas fa-cog text-light" />
          </div>
          <div className="action-grid">
            <button type="button" className="btn-action" onClick={openEdit}>
              <i className="fas fa-pen" /> Editar Dados
            </button>
            <button type="button" className="btn-action" onClick={() => setShowProjectModal(true)}>
              <i className="fas fa-folder" /> Mudar Projeto
            </button>
            <button
              type="button"
              className="btn-action"
              onClick={() => handleStatusChange('ENVIADO_CONTADOR', 'Enviado para contabilidade')}
            >
              <i className="fas fa-building" /> Enviar p/ Contador
            </button>
          </div>
          <div className="action-row-bottom">
            <button
              type="button"
              className="btn-report"
              onClick={() => handleStatusChange('REPORTADO', 'Marcado para revisão manual')}
            >
              <i className="fas fa-exclamation-triangle" /> Reportar
            </button>
            <button
              type="button"
              className="btn-approve"
              onClick={() => handleStatusChange('APROVADO', 'Aprovado e lançado no caixa')}
            >
              Aprovar &amp; Lançar ({formatMoney(receipt?.total_amount ?? 1240)}) <i className="fas fa-check" />
            </button>
          </div>
        </div>

        {/* 7. Histórico e Trilha (Append-Only) */}
        <div className="card">
          <div className="card-title">
            Histórico &amp; Trilha de Auditoria <i className="far fa-clock text-light" />
          </div>
          <div className="timeline">
            {trailLogs.map((log) => (
              <div key={log.id} className="timeline-item">
                <div className={`timeline-icon ${log.status_type}`}>
                  <i
                    className={`fas ${
                      log.status_type === 'success' ? 'fa-check-circle' : 'fa-exclamation-triangle'
                    }`}
                  />
                </div>
                <div className="timeline-content">
                  <h4>
                    <span className="timeline-time">{log.time_label}</span> {log.title}
                  </h4>
                  <p>{log.detail}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* 8. Comentários */}
        <div className="card">
          <div className="card-title">
            Comentários &amp; Notas da Equipe <i className="far fa-comments text-light" />
          </div>
          {comments.map((cmt) => (
            <div key={cmt.id}>
              <div className="comment-user">
                <div className="comment-avatar">{cmt.author_avatar}</div>
                <div className="comment-meta">
                  <strong>{cmt.author_name}</strong> • {cmt.created_label}
                </div>
              </div>
              <div className="comment-bubble">
                {cmt.comment_text}
                {cmt.attachment_name && (
                  <div className="comment-attachment-tag">📎 {cmt.attachment_name}</div>
                )}
              </div>
            </div>
          ))}

          <form onSubmit={handleAddComment} className="chat-input">
            <input
              type="text"
              placeholder="Adicionar observação ou áudio..."
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
            />
            <button type="button" className="icon-inline-btn" onClick={handleVoiceNote} title="Ditado por voz">
              <i className="fas fa-microphone" />
            </button>
            <button
              type="button"
              className="icon-inline-btn"
              onClick={() => setAttachmentLabel('Foto_Obra_Anexo.jpg')}
              title="Anexar referência"
            >
              <i className="fas fa-paperclip" />
            </button>
            <button type="submit" className="btn-send" disabled={sendingComment} aria-label="Enviar comentário">
              <i className="fas fa-paper-plane" />
            </button>
          </form>
        </div>

        {/* 9. Documentos Vinculados */}
        <div className="card">
          <div className="card-title">
            Documentos Vinculados <i className="fas fa-paperclip text-light" />
          </div>
          {documents.length === 0 ? (
            <p className="empty-hint">Nenhum arquivo anexado a este lançamento.</p>
          ) : (
            documents.map((doc) => {
              const isXml = doc.file_type.toUpperCase() === 'XML';
              return (
                <div key={doc.id} className="doc-item">
                  <div className="doc-info">
                    <div className={`doc-icon ${isXml ? 'xml' : 'pdf'}`}>
                      <i className={`fas ${isXml ? 'fa-file-code' : 'fa-file-pdf'}`} />
                    </div>
                    <div className="doc-text">
                      <h4>{doc.file_name}</h4>
                      <p>{doc.file_size_label}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="icon-inline-btn"
                    onClick={() =>
                      receipt &&
                      downloadBlob(`/api/receipts/${receipt.id}/documents/${doc.id}`, doc.file_name).catch((e) =>
                        onNotify(e.message, 'error')
                      )
                    }
                    aria-label={`Baixar ${doc.file_name}`}
                  >
                    <i className="fas fa-download" />
                  </button>
                </div>
              );
            })
          )}
        </div>

        {/* 10. Impacto no Orçamento */}
        <div className="card">
          <div className="card-title">
            Impacto no Orçamento da Obra <i className="fas fa-chart-bar text-light" />
          </div>
          <div className="budget-title">
            {receipt?.project_name} • {receipt?.category}
          </div>
          <div className="budget-bar">
            <div className="budget-fill" style={{ width: `${budgetPct}%` }} />
          </div>
          <div className="budget-values">
            {formatMoney(auditedTotal)} <span>/ {formatMoney(budgetTotal)}</span>
          </div>
          <div className="budget-desc">
            + {formatMoney(receipt?.total_amount ?? 1240)} adicionados ({budgetPct}% do teto planejado)
          </div>
          <div className="budget-badge">{formatMoney(remaining)} disponíveis</div>
        </div>
      </div>

      {/* Modal: Zoom Documento */}
      {zoomDoc && receipt && (
        <div className="modal-overlay active" onClick={() => setZoomDoc(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-icon">
              <i className={`fas ${zoomDoc === 'cupom' ? 'fa-receipt' : 'fa-money-check-alt'}`} />
            </div>
            <h2>{zoomDoc === 'cupom' ? `Cupom Fiscal ${receipt.short_code}` : `Comprovante PIX ${receipt.short_code}`}</h2>
            <p>
              <strong>Emitente:</strong> {receipt.issuer_name}
              <br />
              <strong>CNPJ:</strong> {receipt.issuer_cnpj} ({receipt.cnpj_status})
              <br />
              <strong>Pagamento:</strong> {receipt.payment_method}
              {receipt.is_scheduled ? ` (Agendado p/ ${receipt.scheduled_date || '07/12'})` : ''}
              <br />
              <strong>Valor Total:</strong> {formatMoney(receipt.total_amount)}
            </p>
            <button type="button" className="btn-close" onClick={() => setZoomDoc(null)}>
              Fechar Zoom
            </button>
          </div>
        </div>
      )}

      {/* Modal: Editar Dados */}
      {showEditModal && (
        <div className="modal-overlay active" onClick={() => setShowEditModal(false)}>
          <div className="modal-content modal-form" onClick={(e) => e.stopPropagation()}>
            <h2>Editar Dados do Recibo</h2>
            <form onSubmit={handleSaveEdit} className="form-stack">
              <label className="form-label">
                Emitente
                <input type="text" required value={editIssuer} onChange={(e) => setEditIssuer(e.target.value)} />
              </label>
              <label className="form-label">
                Categoria
                <input type="text" required value={editCategory} onChange={(e) => setEditCategory(e.target.value)} />
              </label>
              <label className="form-label">
                Valor Total (R$)
                <input
                  type="number"
                  step="0.01"
                  required
                  value={editTotal}
                  onChange={(e) => setEditTotal(e.target.value)}
                />
              </label>
              <div className="modal-btn-row">
                <button type="button" className="btn-secondary-modal" onClick={() => setShowEditModal(false)}>
                  Cancelar
                </button>
                <button type="submit" className="btn-close">
                  Salvar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Mudar Projeto */}
      {showProjectModal && (
        <div className="modal-overlay active" onClick={() => setShowProjectModal(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <h2>Mover para Outro Projeto</h2>
            <div className="project-pick-list">
              {projects.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`project-pick-btn ${p.id === receipt?.project_id ? 'active' : ''}`}
                  onClick={() => handleChangeProject(p.id)}
                >
                  <span>{p.name} • {p.client_name}</span>
                  {p.id === receipt?.project_id && <i className="fas fa-check" />}
                </button>
              ))}
            </div>
            <button type="button" className="btn-secondary-modal" onClick={() => setShowProjectModal(false)}>
              Fechar
            </button>
          </div>
        </div>
      )}

      {/* Modal: Menu Opções */}
      {showMenuModal && (
        <div className="modal-overlay active" onClick={() => setShowMenuModal(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <h2>Opções do Recibo</h2>
            <div className="project-pick-list">
              <button
                type="button"
                className="project-pick-btn"
                onClick={() => {
                  setShowMenuModal(false);
                  fileInputRef.current?.click();
                }}
              >
                <span>📸 Enviar Novo Comprovante / XML</span>
                <i className="fas fa-upload" />
              </button>
              <button
                type="button"
                className="project-pick-btn"
                onClick={() => {
                  setShowMenuModal(false);
                  openEdit();
                }}
              >
                <span>✏️ Editar Dados Extraídos</span>
                <i className="fas fa-pen" />
              </button>
            </div>
            <button type="button" className="btn-close" onClick={() => setShowMenuModal(false)}>
              Fechar
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
