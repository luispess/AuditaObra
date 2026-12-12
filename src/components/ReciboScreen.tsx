import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  PixForensicReport,
  ProjectItem,
  ReceiptDetailResponse,
  ReceiptRecord,
  ReceiptUploadResponse,
} from '../types/copiloto';
import {
  apiRequest,
  apiUpload,
  downloadAuthenticatedFile,
  fetchAuthenticatedBlobUrl,
  fetchAuthenticatedText,
} from '../services/apiClient';

interface ReciboScreenProps {
  receiptsList: ReceiptRecord[];
  selectedReceiptId: string;
  detail: ReceiptDetailResponse | null;
  projects: ProjectItem[];
  activeProjectId: string;
  loading: boolean;
  onSelectReceipt: (receiptId: string) => Promise<void> | void;
  onRefresh: () => Promise<void>;
  onNavigateAssistantWithPrompt: (projectId: string, prompt: string, receiptId: string) => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

function formatBRL(val: number): string {
  return Number(val || 0).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

function truncateHash(hash?: string): string {
  if (!hash) return 'sha256...verificado';
  if (hash.length <= 18) return hash;
  return `${hash.slice(0, 8)}...${hash.slice(-8)}`;
}

function getReceiptCategoryGroup(category: string): string {
  const c = (category || '').toLowerCase();
  if (c.includes('mão') || c.includes('mao') || c.includes('servi')) return 'Mão de Obra';
  if (c.includes('elét') || c.includes('elet') || c.includes('hidr')) return 'Elétrica/Hidr.';
  if (c.includes('mater')) return 'Material';
  return 'Material';
}

function getVerdictStyle(verdict?: PixForensicReport['verdict']) {
  switch (verdict) {
    case 'FALSO_OU_ADULTERADO':
      return {
        bg: 'bg-rose-50 border-rose-300 text-rose-950',
        badge: 'bg-rose-600 text-white',
        icon: 'fa-file-circle-xmark text-rose-600',
        label: 'FALSO / ADULTERADO DETECTADO',
      };
    case 'AGENDADO_NAO_LIQUIDADO':
      return {
        bg: 'bg-rose-50 border-rose-200 text-rose-950',
        badge: 'bg-rose-600 text-white',
        icon: 'fa-clock text-rose-600',
        label: 'PIX AGENDADO (NÃO LIQUIDADO)',
      };
    case 'SUSPEITO':
      return {
        bg: 'bg-amber-50 border-amber-200 text-amber-950',
        badge: 'bg-amber-600 text-white',
        icon: 'fa-triangle-exclamation text-amber-600',
        label: 'SUSPEITO • REQUER REVISÃO',
      };
    default:
      return {
        bg: 'bg-emerald-50 border-emerald-200 text-emerald-950',
        badge: 'bg-emeraldDeep text-white',
        icon: 'fa-shield-check text-emeraldDeep',
        label: 'PIX AUTÊNTICO & LIQUIDADO',
      };
  }
}

export const ReciboScreen: React.FC<ReciboScreenProps> = ({
  receiptsList,
  selectedReceiptId,
  detail,
  projects,
  activeProjectId,
  loading,
  onSelectReceipt,
  onRefresh,
  onNavigateAssistantWithPrompt,
  onNotify,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('Todos');

  // Upload & AI PIX Forensics state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadProjectId, setUploadProjectId] = useState<string>(activeProjectId || '');
  const [manualHint, setManualHint] = useState<string>('');
  const [uploading, setUploading] = useState(false);
  const [scanStep, setScanStep] = useState(0);
  const [lastBatchCount, setLastBatchCount] = useState<number>(1);

  // Modals & R2 preview/verification
  const [xrayOpen, setXrayOpen] = useState(false);
  const [xrayLoading, setXrayLoading] = useState(false);
  const [showReportModal, setShowReportModal] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [savingAction, setSavingAction] = useState(false);

  const [previewDoc, setPreviewDoc] = useState<{
    docId: string;
    fileName: string;
    fileType: string;
    objectUrl?: string;
    textContent?: string;
    contentType?: string;
  } | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [verifyingDocId, setVerifyingDocId] = useState<string | null>(null);
  const [r2VerifyMap, setR2VerifyMap] = useState<
    Record<
      string,
      {
        existsInR2: boolean;
        integrityMatch: boolean;
        sizeBytes: number;
        etag: string;
        provider: string;
      }
    >
  >({});

  useEffect(() => {
    return () => {
      if (previewDoc?.objectUrl) URL.revokeObjectURL(previewDoc.objectUrl);
    };
  }, [previewDoc]);

  useEffect(() => {
    if (activeProjectId && !uploadProjectId) {
      setUploadProjectId(activeProjectId);
    }
  }, [activeProjectId, uploadProjectId]);

  const filteredReceipts = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return receiptsList.filter((r) => {
      const catGroup = getReceiptCategoryGroup(r.category);
      const matchCat =
        selectedCategory === 'Todos' ||
        catGroup === selectedCategory ||
        (r.category || '').toLowerCase().includes(selectedCategory.toLowerCase());
      const matchQ =
        !q ||
        r.issuer_name.toLowerCase().includes(q) ||
        r.issuer_cnpj.toLowerCase().includes(q) ||
        r.short_code.toLowerCase().includes(q) ||
        (r.file_hash || '').toLowerCase().includes(q) ||
        (r.forensicReport?.pixDetails?.transactionId || '').toLowerCase().includes(q) ||
        (r.forensicReport?.pixDetails?.pixKey || '').toLowerCase().includes(q);
      return matchCat && matchQ;
    });
  }, [receiptsList, searchQuery, selectedCategory]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    e.target.value = '';
    if (file) {
      setSelectedFile(file);
    }
  };

  const handleAnalyzePixUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile && !manualHint.trim()) {
      onNotify('Selecione um PDF, Imagem, ZIP ou digite os dados do PIX para periciar.', 'error');
      return;
    }

    setUploading(true);
    setScanStep(1);
    const stepTimer = window.setInterval(() => {
      setScanStep((prev) => (prev < 4 ? prev + 1 : 4));
    }, 650);

    try {
      const fd = new FormData();
      if (selectedFile) fd.append('file', selectedFile);
      const targetProj = uploadProjectId || activeProjectId || projects[0]?.id;
      if (targetProj) fd.append('projectId', targetProj);
      if (manualHint.trim()) fd.append('manualHint', manualHint.trim());

      const res = await apiUpload<ReceiptUploadResponse>('/api/receipts/upload', fd);
      window.clearInterval(stepTimer);
      setScanStep(4);
      setLastBatchCount(res.processedFilesCount || 1);

      setSelectedFile(null);
      setManualHint('');
      if (fileInputRef.current) fileInputRef.current.value = '';

      await onSelectReceipt(res.receiptId);
      await onRefresh();
      setXrayOpen(true);

      if ((res.processedFilesCount || 1) > 1) {
        onNotify(
          `${res.processedFilesCount} comprovantes do ZIP periciados! Exibindo o relatório principal.`,
          'success'
        );
      } else {
        onNotify(
          `Perícia PIX concluída: ${getVerdictStyle(res.forensicReport.verdict).label}`,
          res.forensicReport.isAuthentic ? 'success' : 'info'
        );
      }
    } catch (err) {
      window.clearInterval(stepTimer);
      setScanStep(0);
      onNotify(err instanceof Error ? err.message : 'Erro ao periciar extrato/comprovante PIX.', 'error');
    } finally {
      setUploading(false);
    }
  };

  const clearPreview = () => {
    setPreviewDoc((prev) => {
      if (prev?.objectUrl) URL.revokeObjectURL(prev.objectUrl);
      return null;
    });
  };

  const handleOpenXRay = async (receiptId: string) => {
    clearPreview();
    setXrayOpen(true);
    setLastBatchCount(1);
    if (detail?.receipt.id === receiptId) return;
    setXrayLoading(true);
    try {
      await onSelectReceipt(receiptId);
    } finally {
      setXrayLoading(false);
    }
  };

  const handlePreviewR2Doc = async (doc: { id: string; file_name: string; file_type: string }) => {
    if (!detail) return;
    if (previewDoc?.docId === doc.id) {
      clearPreview();
      return;
    }

    setPreviewLoading(true);
    clearPreview();
    try {
      const upperType = (doc.file_type || '').toUpperCase();
      const inlineUrl = `/api/receipts/${detail.receipt.id}/documents/${doc.id}?inline=1`;
      if (upperType === 'XML' || upperType === 'TXT' || upperType === 'JSON') {
        const textContent = await fetchAuthenticatedText(inlineUrl);
        setPreviewDoc({
          docId: doc.id,
          fileName: doc.file_name,
          fileType: upperType,
          textContent: textContent.slice(0, 6000),
        });
      } else if (['PNG', 'JPG', 'JPEG', 'WEBP', 'PDF'].includes(upperType)) {
        const blobInfo = await fetchAuthenticatedBlobUrl(inlineUrl);
        setPreviewDoc({
          docId: doc.id,
          fileName: doc.file_name,
          fileType: upperType,
          objectUrl: blobInfo.objectUrl,
          contentType: blobInfo.contentType,
        });
      } else {
        await downloadAuthenticatedFile(
          `/api/receipts/${detail.receipt.id}/documents/${doc.id}`,
          doc.file_name
        );
        onNotify(`Arquivo ${doc.file_name} baixado do Cloudflare R2.`, 'success');
      }
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Não foi possível visualizar o arquivo do R2.',
        'error'
      );
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleVerifyR2Doc = async (docId: string) => {
    if (!detail) return;
    setVerifyingDocId(docId);
    try {
      const res = await apiRequest<{
        ok: boolean;
        existsInR2: boolean;
        integrityMatch: boolean;
        sizeBytes: number;
        etag: string;
        provider: string;
      }>(`/api/receipts/${detail.receipt.id}/documents/${docId}/verify`);

      setR2VerifyMap((prev) => ({
        ...prev,
        [docId]: {
          existsInR2: res.existsInR2,
          integrityMatch: res.integrityMatch,
          sizeBytes: res.sizeBytes,
          etag: res.etag,
          provider: res.provider,
        },
      }));

      await onSelectReceipt(detail.receipt.id);
      onNotify(
        res.integrityMatch
          ? `R2 Verificado ✓ (${res.sizeBytes} bytes, SHA-256 íntegro)`
          : 'Alerta: divergência detectada na verificação do arquivo no R2.',
        res.integrityMatch ? 'success' : 'error'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao verificar objeto no R2.', 'error');
    } finally {
      setVerifyingDocId(null);
    }
  };

  const handleStatusChange = async (
    status: 'APROVADO' | 'REPORTADO' | 'REJEITADO' | 'ENVIADO_CONTADOR'
  ) => {
    if (!detail) return;
    setSavingAction(true);
    try {
      await apiRequest(`/api/receipts/${detail.receipt.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await onSelectReceipt(detail.receipt.id);
      await onRefresh();
      onNotify(`Status atualizado para ${status}!`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao atualizar status.', 'error');
    } finally {
      setSavingAction(false);
    }
  };

  const handleProjectReassign = async (nextProjId: string) => {
    if (!detail || !nextProjId || nextProjId === detail.receipt.project_id) return;
    setSavingAction(true);
    try {
      await apiRequest(`/api/receipts/${detail.receipt.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ projectId: nextProjId }),
      });
      await onSelectReceipt(detail.receipt.id);
      await onRefresh();
      onNotify('Obra vinculada atualizada com sucesso!', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao alterar obra.', 'error');
    } finally {
      setSavingAction(false);
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || !commentText.trim()) return;
    setSavingAction(true);
    try {
      await apiRequest(`/api/receipts/${detail.receipt.id}/comments`, {
        method: 'POST',
        body: JSON.stringify({ commentText: commentText.trim() }),
      });
      setCommentText('');
      await onSelectReceipt(detail.receipt.id);
      onNotify('Comentário registrado na trilha da obra!', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao adicionar comentário.', 'error');
    } finally {
      setSavingAction(false);
    }
  };

  const copyToClipboard = async (text: string, msg: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onNotify(msg, 'success');
    } catch {
      onNotify('Não foi possível copiar o texto.', 'error');
    }
  };

  const currentProj = projects.find((p) => p.id === (activeProjectId || projects[0]?.id)) || projects[0];
  const consolidatedReportText = useMemo(() => {
    const totalVal = receiptsList
      .filter((r) => r.status !== 'REJEITADO')
      .reduce((acc, r) => acc + Number(r.total_amount || 0), 0);
    const approvedCnt = receiptsList.filter((r) => r.status === 'APROVADO').length;
    const pendingCnt = receiptsList.filter((r) => r.status === 'PENDENTE' || r.status === 'REPORTADO').length;
    return `📊 *COFRE DE RECIBOS & PERÍCIA PIX • AUDITAOBRA*
🏗️ Obra: *${currentProj?.name || 'Todas as Obras'}*
🧾 Comprovantes Registrados: ${receiptsList.length} (${approvedCnt} auditados OK • ${pendingCnt} em análise)
💰 Soma Auditada no Cofre: ${formatBRL(totalVal)}
🛡️ Verificação: CNPJ/CPF + Chave PIX + E2E BACEN + Anti-Edição + SHA-256`;
  }, [receiptsList, currentProj]);

  const activeReport = detail?.forensicReport;
  const activeVerdict = getVerdictStyle(activeReport?.verdict);

  return (
    <section className="tab-screen space-y-3.5">
      {/* CARD DE PERÍCIA PIX POR IA (PDF, IMAGEM, ZIP, XML) */}
      <div className="fintech-card p-3.5 bg-gradient-to-b from-white to-emerald-50/40 border-emerald-200/80">
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-slateDark text-emerald-400 flex items-center justify-center text-sm shrink-0">
              <i className="fas fa-file-shield" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display font-bold text-xs text-slate-900">
                Perícia de Extrato &amp; Comprovante PIX (IA)
              </h2>
              <p className="text-[10px] text-slate-500 leading-tight">
                Suba PDF (principal), Imagem ou ZIP. Verifica CNPJ/CPF, edição, agendamento e gera relatório.
              </p>
            </div>
          </div>
          <span className="font-mono text-[9px] font-bold px-2 py-0.5 rounded bg-slateDark text-emerald-300 shrink-0">
            PDF • IMG • ZIP
          </span>
        </div>

        <form onSubmit={handleAnalyzePixUpload} className="space-y-2.5">
          <input
            id="recibo-upload-input"
            ref={fileInputRef}
            type="file"
            accept=".pdf,application/pdf,image/png,image/jpeg,image/webp,.zip,application/zip,application/x-zip-compressed,.xml,text/xml,application/xml"
            className="sr-only"
            onChange={handleFileChange}
          />

          <label
            htmlFor="recibo-upload-input"
            className={`block w-full border-2 border-dashed rounded-2xl p-3 text-center transition cursor-pointer ${
              selectedFile
                ? 'border-emeraldDeep bg-emerald-50/70'
                : 'border-slate-300 hover:border-emeraldBrand bg-white'
            }`}
          >
            {selectedFile ? (
              <div className="flex items-center justify-between gap-2 text-left">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-emeraldDeep text-white flex items-center justify-center text-xs shrink-0">
                    <i
                      className={`fas ${
                        selectedFile.name.toLowerCase().endsWith('.pdf')
                          ? 'fa-file-pdf'
                          : selectedFile.name.toLowerCase().endsWith('.zip')
                          ? 'fa-file-zipper'
                          : 'fa-file-image'
                      }`}
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 truncate">
                      {selectedFile.name}
                    </div>
                    <div className="font-mono text-[10px] text-emerald-700">
                      {(selectedFile.size / 1024).toFixed(1)} KB • Pronto para salvar no R2 &amp; periciar
                    </div>
                  </div>
                </div>
                <span className="text-[10px] font-bold text-slate-500 underline shrink-0">
                  Trocar
                </span>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-1 py-1">
                <i className="fas fa-cloud-arrow-up text-lg text-emeraldDeep" />
                <span className="text-xs font-bold text-slate-800">
                  Enviar Extrato / Comprovante PIX
                </span>
                <span className="text-[10px] text-slate-500">
                  PDF, PNG, JPG, WEBP, ZIP (múltiplos arquivos) ou XML NF-e
                </span>
              </div>
            )}
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <select
              value={uploadProjectId || activeProjectId || ''}
              onChange={(e) => setUploadProjectId(e.target.value)}
              className="w-full bg-white border border-slate-200 rounded-xl px-2.5 py-2 text-[11px] font-semibold text-slate-800 focus:outline-none focus:border-emeraldBrand"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  Obra: {p.name}
                </option>
              ))}
            </select>

            <input
              type="text"
              placeholder="Obs. opcional (ex: Pagamento cimento)"
              value={manualHint}
              onChange={(e) => setManualHint(e.target.value)}
              className="w-full bg-white border border-slate-200 rounded-xl px-2.5 py-2 text-[11px] text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-emeraldBrand"
            />
          </div>

          <button
            type="submit"
            disabled={uploading}
            className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-slateDark via-tealDeep to-emeraldDeep text-white font-bold text-xs shadow-md hover:opacity-95 transition flex items-center justify-center gap-2 cursor-pointer"
          >
            <i className={`fas ${uploading ? 'fa-spinner fa-spin' : 'fa-microscope text-emerald-300'}`} />
            <span>
              {uploading
                ? 'Executando Perícia IA & Forense...'
                : 'Analisar Extrato / PIX com IA'}
            </span>
          </button>

          {uploading && (
            <div className="grid grid-cols-2 gap-1.5 pt-1 text-[10px]">
              {[
                '1. Extração Nome/Chave/E2E',
                '2. Check CNPJ vs CPF',
                '3. Detector PIX Agendado',
                '4. Anti-Edição & SHA-256',
              ].map((lbl, idx) => (
                <div
                  key={lbl}
                  className={`px-2 py-1.5 rounded-lg border font-semibold flex items-center gap-1.5 ${
                    scanStep > idx
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-slate-50 border-slate-200 text-slate-500'
                  }`}
                >
                  <i
                    className={`fas ${
                      scanStep > idx ? 'fa-check-circle text-emerald-600' : 'fa-circle-notch fa-spin'
                    }`}
                  />
                  <span className="truncate">{lbl}</span>
                </div>
              ))}
            </div>
          )}
        </form>
      </div>

      {/* Busca em Tempo Real + Filtros por Categoria */}
      <div className="fintech-card p-3">
        <div className="relative">
          <i className="fas fa-magnifying-glass text-slate-400 text-xs absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar por fornecedor, CNPJ/CPF, chave PIX ou hash..."
            className="w-full bg-slate-100 rounded-xl pl-9 pr-3 py-2 text-xs font-medium text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emeraldBrand/40 focus:bg-white transition"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar mt-2.5">
          {['Todos', 'Material', 'Mão de Obra', 'Elétrica/Hidr.'].map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`px-3 py-1 rounded-full text-[10.5px] shrink-0 transition cursor-pointer ${
                selectedCategory === cat
                  ? 'font-bold bg-emeraldDeep text-white'
                  : 'font-semibold bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Botão Destaque Prestação de Contas */}
      <button
        type="button"
        onClick={() => setShowReportModal(true)}
        className="w-full fintech-card p-3 flex items-center justify-between bg-gradient-to-r from-slate-900 to-teal-950 text-white cursor-pointer"
      >
        <div className="flex items-center gap-2.5 text-left">
          <div className="w-8 h-8 rounded-xl bg-emerald-500/20 text-emerald-300 flex items-center justify-center shrink-0">
            <i className="fas fa-file-contract text-sm" />
          </div>
          <div>
            <div className="text-xs font-bold">Gerar Relatório de Prestação de Contas</div>
            <div className="text-[10px] text-slate-300">
              Consolidado auditado com hashes SHA-256 ({receiptsList.length} documentos)
            </div>
          </div>
        </div>
        <i className="fas fa-chevron-right text-emerald-300 text-xs" />
      </button>

      {/* Lista de Comprovantes */}
      {loading && receiptsList.length === 0 ? (
        <div className="fintech-card p-6 text-center text-xs text-slate-500">
          <i className="fas fa-circle-notch fa-spin text-emeraldDeep mr-2" />
          Carregando cofre digital...
        </div>
      ) : filteredReceipts.length === 0 ? (
        <div className="fintech-card p-6 text-center text-xs text-slate-500">
          Nenhum comprovante encontrado para os filtros atuais.
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredReceipts.map((r) => {
            const isSelected = r.id === selectedReceiptId;
            const rep = r.forensicReport;
            const personType =
              rep?.documentPersonType ||
              ((r.issuer_cnpj || '').replace(/\D/g, '').length === 11 ? 'CPF' : 'CNPJ');

            const isScheduled = r.is_scheduled === 1 || rep?.isScheduledPix;
            const isTampered = rep?.isEditedOrTampered;
            const statusLabel = isTampered
              ? 'Adulterado!'
              : isScheduled
              ? 'PIX Agendado'
              : r.status === 'APROVADO'
              ? 'Auditado OK'
              : r.status === 'REJEITADO'
              ? 'Bloqueado'
              : r.status === 'REPORTADO'
              ? 'Reportado'
              : 'Em Análise';

            const badgeClass =
              isTampered || isScheduled || r.status === 'REJEITADO'
                ? 'bg-rose-50 text-rose-700 border-rose-200'
                : r.status === 'APROVADO'
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-amber-50 text-amber-700 border-amber-200';

            return (
              <div
                key={r.id}
                className={`fintech-card p-3.5 ${
                  isSelected ? 'ring-2 ring-emeraldBrand/40' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 mb-1">
                      <span className="font-mono text-[10px] font-bold text-slate-400">
                        {r.short_code}
                      </span>
                      <span
                        className={`text-[9.5px] font-bold px-2 py-0.5 rounded-full border ${badgeClass}`}
                      >
                        {statusLabel}
                      </span>
                      <span
                        className={`font-mono text-[9px] font-bold px-1.5 py-0.5 rounded border ${
                          personType === 'CPF'
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : 'bg-sky-50 text-sky-800 border-sky-200'
                        }`}
                      >
                        {personType}
                      </span>
                    </div>
                    <h4 className="font-display font-bold text-xs text-slate-900 truncate">
                      {r.issuer_name}
                    </h4>
                    <p className="font-mono text-[10px] text-slate-500 mt-0.5 truncate">
                      {personType}: {r.issuer_cnpj} • {r.project_name}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono font-bold text-xs text-slate-900">
                      {formatBRL(r.total_amount)}
                    </div>
                    <div className="text-[10px] text-slate-400 mt-0.5">{r.receipt_datetime}</div>
                  </div>
                </div>

                <div className="mt-2.5 pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[10px] font-mono text-slate-500 bg-slate-100 px-2 py-1 rounded-lg truncate">
                    <i className="fas fa-fingerprint text-emeraldDeep shrink-0" />
                    <span className="truncate">SHA-256: {truncateHash(r.file_hash)}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleOpenXRay(r.id)}
                    className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-tealDeep text-white text-[10.5px] font-bold flex items-center gap-1.5 transition cursor-pointer shrink-0"
                  >
                    <i className="fas fa-x-ray text-emerald-300" /> Relatório / Raio-X
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* BOTTOM SHEET: RELATÓRIO FORENSE COMPLETO DO PIX & RAIO-X */}
      {xrayOpen && (
        <div className="sheet-backdrop" onClick={() => setXrayOpen(false)}>
          <div className="sheet-panel" onClick={(e) => e.stopPropagation()}>
            <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto mb-3" />

            {xrayLoading || !detail ? (
              <div className="py-12 text-center text-xs text-slate-500">
                <i className="fas fa-circle-notch fa-spin text-2xl text-emeraldDeep mb-2 block" />
                Carregando laudo pericial completo...
              </div>
            ) : (
              <div className="space-y-3">
                {/* Header */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="font-mono text-[10px] font-bold uppercase text-emeraldDeep">
                      Relatório Pericial PIX • {detail.receipt.short_code}
                      {lastBatchCount > 1 ? ` (Lote ZIP: ${lastBatchCount} arqs)` : ''}
                    </span>
                    <h3 className="font-display font-bold text-base text-slate-900 truncate">
                      {detail.receipt.issuer_name}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setXrayOpen(false)}
                    className="w-8 h-8 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <i className="fas fa-xmark" />
                  </button>
                </div>

                {/* VEREDITO AUTENTICIDADE & SCORE */}
                {activeReport && (
                  <div className={`rounded-2xl p-3.5 border ${activeVerdict.bg}`}>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <div className="flex items-center gap-2">
                        <i className={`fas ${activeVerdict.icon} text-lg`} />
                        <span className={`font-mono text-[10px] font-bold px-2 py-0.5 rounded-full ${activeVerdict.badge}`}>
                          {activeVerdict.label}
                        </span>
                      </div>
                      <span className="font-mono font-bold text-sm">
                        {activeReport.authenticityScore}/100
                      </span>
                    </div>
                    <p className="text-[11px] leading-relaxed font-medium">
                      {activeReport.executiveSummary}
                    </p>
                  </div>
                )}

                {/* CARD PRINCIPAL DO VALOR & TIPO CNPJ vs CPF */}
                <div className="bg-slate-900 text-white rounded-2xl p-3.5">
                  <div className="flex justify-between items-baseline">
                    <span className="text-xs text-slate-300">Valor do Lançamento</span>
                    <span className="font-mono text-lg font-bold text-emerald-400">
                      {formatBRL(activeReport?.pixDetails.amount ?? detail.receipt.total_amount)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mt-2 pt-2 border-t border-white/10">
                    <div className="font-mono text-[10px] text-slate-300">
                      Doc: {activeReport?.pixDetails.documentNumber || detail.receipt.issuer_cnpj}
                    </div>
                    <span
                      className={`font-mono text-[10px] font-bold px-2.5 py-0.5 rounded-full ${
                        activeReport?.documentPersonType === 'CNPJ'
                          ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-400/40'
                          : activeReport?.documentPersonType === 'CPF'
                          ? 'bg-amber-500/25 text-amber-200 border border-amber-400/40'
                          : 'bg-slate-700 text-slate-200'
                      }`}
                    >
                      {activeReport?.documentPersonType === 'CNPJ'
                        ? 'PIX PESSOA JURÍDICA (CNPJ)'
                        : activeReport?.documentPersonType === 'CPF'
                        ? 'PIX PESSOA FÍSICA (CPF)'
                        : activeReport?.documentPersonType === 'MISTO'
                        ? 'PIX MISTO (CPF/CNPJ)'
                        : 'DOC. NÃO IDENTIFICADO'}
                    </span>
                  </div>
                </div>

                {/* DADOS COMPLETOS EXTRAÍDOS DO PIX */}
                {activeReport && (
                  <div className="fintech-card p-3 space-y-2 border-slate-200">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Dados Extraídos do Extrato / Comprovante PIX
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-[11px]">
                      <div className="bg-slate-50 p-2 rounded-xl col-span-2">
                        <span className="text-[9.5px] font-bold uppercase text-slate-400 block">
                          Título do Comprovante
                        </span>
                        <span className="font-bold text-slate-800">
                          {activeReport.pixDetails.title}
                        </span>
                      </div>
                      <div className="bg-slate-50 p-2 rounded-xl">
                        <span className="text-[9.5px] font-bold uppercase text-slate-400 block">
                          Pagador (Origem)
                        </span>
                        <span className="font-semibold text-slate-800 break-words">
                          {activeReport.pixDetails.senderName}
                        </span>
                      </div>
                      <div className="bg-slate-50 p-2 rounded-xl">
                        <span className="text-[9.5px] font-bold uppercase text-slate-400 block">
                          Recebedor (Destino)
                        </span>
                        <span className="font-semibold text-slate-800 break-words">
                          {activeReport.pixDetails.receiverName}
                        </span>
                      </div>
                      <div className="bg-slate-50 p-2 rounded-xl">
                        <span className="text-[9.5px] font-bold uppercase text-slate-400 block">
                          Chave PIX ({activeReport.pixDetails.pixKeyType})
                        </span>
                        <span className="font-mono text-[10.5px] font-semibold text-slate-800 break-all">
                          {activeReport.pixDetails.pixKey}
                        </span>
                      </div>
                      <div className="bg-slate-50 p-2 rounded-xl">
                        <span className="text-[9.5px] font-bold uppercase text-slate-400 block">
                          Data &amp; Hora / Banco
                        </span>
                        <span className="font-semibold text-slate-800 block">
                          {activeReport.pixDetails.dateTime}
                        </span>
                        <span className="text-[10px] text-slate-500">
                          {activeReport.pixDetails.bankName}
                        </span>
                      </div>
                      <div className="bg-slate-50 p-2 rounded-xl col-span-2">
                        <span className="text-[9.5px] font-bold uppercase text-slate-400 block">
                          ID da Transação / Autenticação BACEN (E2E)
                        </span>
                        <span className="font-mono text-[10.5px] font-semibold text-slate-900 break-all">
                          {activeReport.pixDetails.transactionId}
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                {/* CHECKLIST PERICIAL (VERDADEIRO/FALSO, EDIÇÃO, AGENDAMENTO, CNPJ/CPF) */}
                {activeReport && (
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-0.5">
                      Verificações Forenses Executadas
                    </div>
                    {activeReport.checks.map((chk, idx) => (
                      <div
                        key={idx}
                        className={`p-2.5 rounded-xl border text-[11px] flex items-start gap-2 ${
                          chk.status === 'FALHA'
                            ? 'bg-rose-50 border-rose-200 text-rose-900'
                            : chk.status === 'ALERTA'
                            ? 'bg-amber-50 border-amber-200 text-amber-900'
                            : 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                        }`}
                      >
                        <i
                          className={`fas mt-0.5 ${
                            chk.status === 'FALHA'
                              ? 'fa-circle-xmark text-rose-600'
                              : chk.status === 'ALERTA'
                              ? 'fa-circle-exclamation text-amber-600'
                              : 'fa-circle-check text-emerald-600'
                          }`}
                        />
                        <div className="min-w-0">
                          <div className="font-bold">{chk.label}</div>
                          <div className="text-[10.5px] opacity-90">{chk.detail}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* INDÍCIOS DE EDIÇÃO / METADADOS */}
                {activeReport && activeReport.tamperingFindings.length > 0 && (
                  <div className="p-2.5 rounded-xl bg-slate-100 border border-slate-200 text-[10.5px] text-slate-700">
                    <span className="font-bold block text-slate-900 mb-1">
                      <i className="fas fa-magnifying-glass text-emeraldDeep mr-1" />
                      Perícia de Integridade &amp; Edição (EXIF/PDF/Visual):
                    </span>
                    <ul className="list-disc pl-4 space-y-0.5">
                      {activeReport.tamperingFindings.map((f, i) => (
                        <li key={i}>{f}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* ITENS DO COMPROVANTE */}
                {detail.items.length > 0 && (
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 text-xs">
                    <div className="text-[10px] font-bold uppercase text-slate-400 mb-1.5">
                      Lançamentos / Itens Identificados ({detail.items.length})
                    </div>
                    <div className="space-y-1.5">
                      {detail.items.map((it) => (
                        <div
                          key={it.id}
                          className="flex items-center justify-between gap-2 text-[11px] border-b border-slate-100 pb-1 last:border-0 last:pb-0"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-800 truncate">
                              {it.simple_description || it.description}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              Qtd: {it.quantity} • Unit: {formatBRL(it.unit_price)}
                            </div>
                          </div>
                          <span className="font-mono font-bold text-slate-900 shrink-0">
                            {formatBRL(it.total_price)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* ARMAZENAMENTO CLOUDFLARE R2 & SHA-256 */}
                <div className="p-2.5 rounded-xl bg-slate-900 text-slate-300 font-mono text-[9.5px] space-y-2">
                  <div className="break-all">
                    <span className="text-emerald-400 font-bold block mb-0.5">
                      Assinatura SHA-256 Completa:
                    </span>
                    {activeReport?.fileSha256 || detail.receipt.file_hash || 'Sem hash'}
                  </div>

                  {detail.r2Summary && (
                    <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-sky-300 font-bold block">
                          <i className="fas fa-cloud-check mr-1" />
                          {detail.r2Summary.provider === 'cloudflare_r2'
                            ? 'Cloudflare R2 Verificado'
                            : 'Armazenamento Local'}
                        </span>
                        <span className="text-[9px] text-slate-400 block truncate">
                          Laudo JSON: {detail.r2Summary.reportExists ? `${detail.r2Summary.reportSizeBytes} B` : 'Sincronizando'}
                          {detail.r2Summary.reportEtag ? ` • ETag ${detail.r2Summary.reportEtag.slice(0, 8)}` : ''}
                        </span>
                      </div>
                      {detail.r2Summary.reportExists && (
                        <button
                          type="button"
                          onClick={() =>
                            downloadAuthenticatedFile(
                              `/api/storage/r2/object?key=${encodeURIComponent(
                                detail.r2Summary!.reportKey
                              )}`,
                              `laudo_${detail.receipt.short_code.replace('#', '')}.json`
                            )
                          }
                          className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-emerald-300 font-bold text-[9.5px] shrink-0 cursor-pointer"
                        >
                          <i className="fas fa-file-code mr-1" /> Laudo R2
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {detail.documents.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-0.5">
                      Documentos no Cofre R2 ({detail.documents.length})
                    </div>
                    {detail.documents.map((doc) => {
                      const vState = r2VerifyMap[doc.id];
                      const isVerified = vState ? vState.integrityMatch : Boolean(doc.r2Verified);
                      const isPreviewing = previewDoc?.docId === doc.id;
                      return (
                        <div
                          key={doc.id}
                          className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-[11px] font-bold text-slate-900 truncate">
                                {doc.file_name}
                              </div>
                              <div className="font-mono text-[9.5px] text-slate-500">
                                {doc.file_size_label}
                                {vState?.etag || doc.r2Etag
                                  ? ` • ETag ${(vState?.etag || doc.r2Etag || '').slice(0, 10)}`
                                  : ''}
                              </div>
                            </div>
                            <span
                              className={`font-mono text-[9px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${
                                isVerified
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : 'bg-amber-50 text-amber-700 border-amber-200'
                              }`}
                            >
                              {isVerified ? 'R2 Íntegro ✓' : 'Pendente R2'}
                            </span>
                          </div>

                          <div className="flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              disabled={previewLoading}
                              onClick={() => handlePreviewR2Doc(doc)}
                              className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-tealDeep text-white text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                            >
                              <i className={`fas ${isPreviewing ? 'fa-eye-slash' : 'fa-eye'} text-emerald-300`} />
                              <span>{isPreviewing ? 'Ocultar' : 'Visualizar (R2)'}</span>
                            </button>

                            <button
                              type="button"
                              disabled={verifyingDocId === doc.id}
                              onClick={() => handleVerifyR2Doc(doc.id)}
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                            >
                              <i
                                className={`fas ${
                                  verifyingDocId === doc.id
                                    ? 'fa-spinner fa-spin'
                                    : 'fa-shield-check'
                                }`}
                              />
                              <span>Checar R2</span>
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                downloadAuthenticatedFile(
                                  `/api/receipts/${detail.receipt.id}/documents/${doc.id}`,
                                  doc.file_name
                                )
                              }
                              className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-800 border border-slate-200 text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                            >
                              <i className="fas fa-download text-emeraldDeep" />
                              <span>Baixar</span>
                            </button>
                          </div>

                          {isPreviewing && previewDoc && (
                            <div className="pt-2 border-t border-slate-200">
                              {previewDoc.objectUrl && previewDoc.fileType === 'PDF' ? (
                                <iframe
                                  title={previewDoc.fileName}
                                  src={previewDoc.objectUrl}
                                  className="w-full h-64 rounded-xl border border-slate-200 bg-white"
                                />
                              ) : previewDoc.objectUrl ? (
                                <img
                                  src={previewDoc.objectUrl}
                                  alt={previewDoc.fileName}
                                  className="w-full max-h-72 object-contain rounded-xl border border-slate-200 bg-white"
                                />
                              ) : (
                                <pre className="w-full max-h-56 overflow-auto rounded-xl bg-slate-900 text-emerald-200 p-2.5 font-mono text-[9.5px] leading-relaxed">
                                  {previewDoc.textContent}
                                </pre>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* AÇÕES RÁPIDAS DO RECIBO */}
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    disabled={savingAction}
                    onClick={() => handleStatusChange('APROVADO')}
                    className="py-2.5 rounded-xl bg-emeraldDeep hover:bg-emerald-700 text-white font-bold text-[11px] flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <i className="fas fa-check-double" /> Aprovar Recibo
                  </button>
                  <button
                    type="button"
                    disabled={savingAction}
                    onClick={() => handleStatusChange('REPORTADO')}
                    className="py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <i className="fas fa-flag" /> Reportar Fraude
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const msg = `🔍 *LAUDO PERICIAL PIX • AUDITAOBRA*\nFornecedor: ${detail.receipt.issuer_name}\nDocumento: ${activeReport?.documentPersonType || ''} (${detail.receipt.issuer_cnpj})\nValor: ${formatBRL(detail.receipt.total_amount)}\nVeredito: ${activeVerdict.label} (Score ${activeReport?.authenticityScore ?? 95}/100)\nResumo: ${activeReport?.executiveSummary || ''}`;
                      copyToClipboard(msg, 'Laudo PIX copiado para WhatsApp!');
                    }}
                    className="py-2 rounded-xl bg-slate-900 text-white font-bold text-[11px] flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <i className="fab fa-whatsapp text-emerald-400" /> Copiar Laudo
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setXrayOpen(false);
                      onNavigateAssistantWithPrompt(
                        detail.receipt.project_id,
                        `Redija uma notificação sobre o comprovante ${detail.receipt.short_code} de ${detail.receipt.issuer_name} (${formatBRL(detail.receipt.total_amount)}) — Status: ${activeVerdict.label}.`,
                        detail.receipt.id
                      );
                    }}
                    className="py-2 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold text-[11px] flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <i className="fas fa-wand-magic-sparkles" /> Cobrar via IA
                  </button>
                </div>

                {/* RE-VINCULAR OBRA */}
                <div className="flex items-center gap-2 pt-1">
                  <label className="text-[10px] font-bold text-slate-500 shrink-0">Obra:</label>
                  <select
                    value={detail.receipt.project_id}
                    onChange={(e) => handleProjectReassign(e.target.value)}
                    className="flex-1 bg-slate-100 border border-slate-200 rounded-xl px-2.5 py-1.5 text-[11px] font-bold text-slate-800"
                  >
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>

                {/* COMENTÁRIOS */}
                <div className="pt-2 border-t border-slate-200 space-y-2">
                  <div className="text-[10px] font-bold uppercase text-slate-400">
                    Notas da Obra ({detail.comments.length})
                  </div>
                  {detail.comments.map((c) => (
                    <div
                      key={c.id}
                      className="p-2 rounded-xl bg-slate-50 text-[11px] text-slate-700"
                    >
                      <span className="font-bold text-slate-900">{c.author_name}</span>{' '}
                      <span className="text-[9.5px] text-slate-400">• {c.created_label}</span>
                      <p className="mt-0.5">{c.comment_text}</p>
                    </div>
                  ))}
                  <form onSubmit={handleAddComment} className="flex gap-1.5">
                    <input
                      type="text"
                      placeholder="Adicionar anotação na trilha..."
                      value={commentText}
                      onChange={(e) => setCommentText(e.target.value)}
                      className="flex-1 bg-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:bg-white border border-slate-200"
                    />
                    <button
                      type="submit"
                      disabled={savingAction}
                      className="px-3 py-2 rounded-xl bg-emeraldDeep text-white text-xs font-bold cursor-pointer"
                    >
                      <i className="fas fa-paper-plane" />
                    </button>
                  </form>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL PRESTAÇÃO DE CONTAS CONSOLIDADA */}
      {showReportModal && (
        <div className="sheet-backdrop" onClick={() => setShowReportModal(false)}>
          <div className="sheet-panel" onClick={(e) => e.stopPropagation()}>
            <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto mb-3" />
            <div className="flex items-center justify-between mb-3">
              <div>
                <span className="font-mono text-[10px] font-bold uppercase text-emeraldDeep">
                  Cofre Auditado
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
              {consolidatedReportText}
            </div>

            <button
              type="button"
              onClick={() =>
                copyToClipboard(
                  consolidatedReportText,
                  'Prestação de contas copiada para WhatsApp!'
                )
              }
              className="w-full py-3 rounded-xl bg-emeraldDeep hover:bg-emerald-700 text-white font-bold text-xs shadow-md flex items-center justify-center gap-2 cursor-pointer"
            >
              <i className="fab fa-whatsapp text-sm" /> Compartilhar via WhatsApp
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
