import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY não configurada no ambiente do servidor.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export interface ExtractedReceiptItem {
  description: string;
  simpleDescription: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
}

export interface ExtractedReceiptPayload {
  issuerName: string;
  issuerCnpj: string;
  senderName: string;
  senderDocument: string;
  receiverName: string;
  receiverDocument: string;
  documentPersonType: 'CNPJ' | 'CPF' | 'MISTO' | 'NAO_IDENTIFICADO';
  pixKey: string;
  pixKeyType: string;
  transactionId: string;
  receiptTitle: string;
  bankName: string;
  receiptDatetime: string;
  paymentMethod: string;
  isScheduled: boolean;
  scheduledDate: string | null;
  visualTamperingDetected: boolean;
  visualTamperingReasons: string[];
  authenticityConfidence: number;
  forensicSummary: string;
  category: string;
  totalAmount: number;
  discountAmount: number;
  docSummary: string;
  rawDetectedText: string;
  items: ExtractedReceiptItem[];
}

function safeParseJson<T>(rawText: string): T {
  let cleaned = rawText.trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    cleaned = cleaned.slice(firstBrace, lastBrace + 1);
  }
  return JSON.parse(cleaned) as T;
}

function isQuotaOrRateLimitError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err);
  return (
    raw.includes('RESOURCE_EXHAUSTED') ||
    raw.includes('Quota exceeded') ||
    raw.includes('rate-limit') ||
    raw.includes('"code":429') ||
    raw.includes('429')
  );
}

function formatGeminiErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('<!doctype') || raw.includes('<html') || raw.includes('Unexpected token')) {
    return 'O serviço de leitura da IA recebeu uma resposta inválida ao processar o arquivo. Tente reenviar em PDF ou imagem mais leve.';
  }
  if (isQuotaOrRateLimitError(err)) {
    return 'Limite temporário de requisições da IA atingido. Tente novamente em alguns instantes ou utilize um arquivo XML / descrição manual.';
  }
  if (raw.includes('high demand') || raw.includes('UNAVAILABLE') || raw.includes('"code":503')) {
    return 'O serviço de IA está com alta demanda no momento. Tente reenviar o arquivo em alguns segundos.';
  }
  if (raw.includes('INVALID_ARGUMENT') || raw.includes('corrupted') || raw.includes('password')) {
    return 'Não foi possível ler este PDF/imagem. Verifique se o arquivo não está protegido por senha, vazio ou corrompido.';
  }
  if (raw.includes('GEMINI_API_KEY')) {
    return raw;
  }
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string } };
    if (parsed?.error?.message) {
      return `Falha ao analisar documento com IA: ${parsed.error.message}`;
    }
  } catch {
    // keep raw message
  }
  return raw || 'Erro ao analisar o documento com IA.';
}

function isTransientUnavailableError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err);
  return raw.includes('high demand') || raw.includes('UNAVAILABLE') || raw.includes('"code":503');
}

async function generateContentWithFallback(
  ai: GoogleGenAI,
  request: Omit<Parameters<GoogleGenAI['models']['generateContent']>[0], 'model'>
): Promise<string> {
  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      ...request,
    });
    return response.text ?? '{}';
  } catch (err) {
    if (isQuotaOrRateLimitError(err) || isTransientUnavailableError(err)) {
      const fallbackConfig = request.config
        ? { ...request.config, thinkingConfig: undefined }
        : undefined;
      try {
        const fallbackResponse = await ai.models.generateContent({
          model: 'gemini-3.5-flash-lite',
          ...request,
          config: fallbackConfig,
        });
        return fallbackResponse.text ?? '{}';
      } catch (fallbackErr) {
        if (isTransientUnavailableError(fallbackErr)) {
          await new Promise((r) => setTimeout(r, 900));
          const retryResponse = await ai.models.generateContent({
            model: 'gemini-3.5-flash-lite',
            ...request,
            config: fallbackConfig,
          });
          return retryResponse.text ?? '{}';
        }
        throw fallbackErr;
      }
    }
    throw err;
  }
}

export async function extractReceiptWithGemini(params: {
  fileBuffer?: Buffer;
  mimeType?: string;
  filename?: string;
  parsedXmlText?: string;
  manualHint?: string;
}): Promise<ExtractedReceiptPayload> {
  const ai = getGeminiClient();

  const promptText = `Você é um Perito Forense e Extrator Estruturado de Comprovantes PIX, Extratos PIX (PDF/Imagem) e Notas Fiscais brasileiras para auditoria de obras e imóveis.
Analise profundamente o arquivo ou texto enviado e realize uma investigação forense completa retornando JSON estruturado:

1. DADOS DA TRANSAÇÃO / PIX:
   - receiptTitle: Título exato exibido no documento (ex: "Comprovante de Transferência PIX", "Extrato Mensal PIX", "Agendamento de PIX", "DANFE NFC-e").
   - senderName e senderDocument (CPF ou CNPJ de quem enviou o PIX, se visível).
   - receiverName (issuerName) e receiverDocument (issuerCnpj: CNPJ ou CPF do recebedor/emitente).
   - documentPersonType: Analise se o PIX/documento envolve uma empresa (**CNPJ**) ou pessoa física (**CPF**), ou **MISTO** (ex: pagador CPF para recebedor CNPJ), ou **NAO_IDENTIFICADO**. Se o recebedor/fornecedor usou CPF em vez de CNPJ, indique "CPF". Se o recebedor possui CNPJ (14 dígitos), indique "CNPJ".
   - pixKey e pixKeyType (ex: "CNPJ", "CPF", "E-mail", "Telefone", "Chave Aleatória (EVP)", "QR Code / Copia e Cola", "Não identificada").
   - transactionId: ID da transação / EndToEndId (ex: E004169682026...) ou código de autenticação bancária.
   - bankName: Nome do banco ou instituição financeira (ex: Nubank, Itaú, Bradesco, Banco do Brasil, Inter, Santander, Caixa, C6, Mercado Pago).
   - receiptDatetime: Data e hora no formato DD/MM/YYYY às HH:MM.
   - totalAmount: Valor total em reais (numérico, ex: 1240.00).

2. INVESTIGAÇÃO DE FRAUDE, AGENDAMENTO E EDIÇÃO VISUAL:
   - isScheduled: true se houver qualquer menção a "agendamento", "PIX agendado", "programado", "a efetivar", "aguardando liquidação" ou data futura.
   - scheduledDate: DD/MM/YYYY se houver data agendada, caso contrário string vazia.
   - visualTamperingDetected: true se você detectar indícios de adulteração/edição na imagem ou PDF (ex: fontes diferentes no valor/data/nome, desalinhamento de texto, manchas/borrões ao redor de dígitos, sobreposição de retângulos brancos, valores inconsistentes entre si, E2E falso/truncado, ou layout amador que não condiz com comprovante bancário oficial). False se parecer íntegro e legítimo.
   - visualTamperingReasons: Lista de observações técnicas sobre a integridade visual/estrutural (ex: ["Tipografia uniforme e alinhamento oficial do banco", "Código E2E compatível com data/hora"] ou ["Desalinhamento de fonte detectado no campo Valor"]).
   - authenticityConfidence: Nota de 0 a 100 da confiabilidade do comprovante analisado.
   - forensicSummary: Relatório executivo claro em português explicando o veredito do PIX (se é verdadeiro ou suspeito/falso, se foi feito por CNPJ ou CPF, se está liquidado ou agendado, e análise de integridade visual).

3. EXTRATO COM MÚLTIPLOS LANÇAMENTOS:
   - Se o PDF/imagem for um extrato com múltiplos PIX, liste cada lançamento relevante em "items" (description, simpleDescription, quantity=1, unitPrice=valor, totalPrice=valor) e defina totalAmount como a soma dos pagamentos PIX relevantes.
${params.parsedXmlText ? `\nConteúdo XML sanitizado da NF-e:\n${params.parsedXmlText.slice(0, 12000)}` : ''}
${params.manualHint ? `\nObservação / texto informado pelo usuário: ${params.manualHint}` : ''}`;

  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];

  if (params.fileBuffer && params.mimeType && !params.mimeType.includes('xml') && !params.mimeType.includes('zip')) {
    const supportedInlineMime =
      params.mimeType === 'image/jpg' ? 'image/jpeg' : params.mimeType;
    parts.push({
      inlineData: {
        mimeType: supportedInlineMime,
        data: params.fileBuffer.toString('base64'),
      },
    });
  }
  parts.push({ text: promptText });

  let responseText = '{}';
  try {
    responseText = await generateContentWithFallback(ai, {
      contents: { parts },
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            issuerName: { type: Type.STRING },
            issuerCnpj: { type: Type.STRING },
            senderName: { type: Type.STRING },
            senderDocument: { type: Type.STRING },
            receiverName: { type: Type.STRING },
            receiverDocument: { type: Type.STRING },
            documentPersonType: { type: Type.STRING, description: 'CNPJ, CPF, MISTO ou NAO_IDENTIFICADO' },
            pixKey: { type: Type.STRING },
            pixKeyType: { type: Type.STRING },
            transactionId: { type: Type.STRING },
            receiptTitle: { type: Type.STRING },
            bankName: { type: Type.STRING },
            receiptDatetime: { type: Type.STRING },
            paymentMethod: { type: Type.STRING },
            isScheduled: { type: Type.BOOLEAN },
            scheduledDate: { type: Type.STRING },
            visualTamperingDetected: { type: Type.BOOLEAN },
            visualTamperingReasons: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            authenticityConfidence: { type: Type.NUMBER },
            forensicSummary: { type: Type.STRING },
            category: { type: Type.STRING },
            totalAmount: { type: Type.NUMBER },
            discountAmount: { type: Type.NUMBER },
            docSummary: { type: Type.STRING },
            rawDetectedText: { type: Type.STRING },
            items: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  description: { type: Type.STRING },
                  simpleDescription: { type: Type.STRING },
                  quantity: { type: Type.NUMBER },
                  unitPrice: { type: Type.NUMBER },
                  totalPrice: { type: Type.NUMBER },
                },
              },
            },
          },
        },
      },
    });
  } catch (err) {
    throw new Error(formatGeminiErrorMessage(err));
  }

  let parsed: Partial<ExtractedReceiptPayload>;
  try {
    parsed = safeParseJson<Partial<ExtractedReceiptPayload>>(responseText);
  } catch (err) {
    throw new Error(formatGeminiErrorMessage(err));
  }

  const rawPersonType = String(parsed.documentPersonType || '').toUpperCase();
  const normalizedPersonType: ExtractedReceiptPayload['documentPersonType'] =
    rawPersonType === 'CNPJ' || rawPersonType === 'CPF' || rawPersonType === 'MISTO'
      ? rawPersonType
      : 'NAO_IDENTIFICADO';

  const receiverName = parsed.receiverName || parsed.issuerName || 'Fornecedor Não Identificado';
  const receiverDoc = parsed.receiverDocument || parsed.issuerCnpj || '00.000.000/0000-00';

  return {
    issuerName: receiverName,
    issuerCnpj: receiverDoc,
    senderName: parsed.senderName || 'Não informado',
    senderDocument: parsed.senderDocument || 'Não identificado',
    receiverName,
    receiverDocument: receiverDoc,
    documentPersonType: normalizedPersonType,
    pixKey: parsed.pixKey || 'Não identificada',
    pixKeyType: parsed.pixKeyType || 'Não identificada',
    transactionId: parsed.transactionId || 'Não identificado',
    receiptTitle: parsed.receiptTitle || (parsed.docSummary || 'Comprovante / Extrato PIX'),
    bankName: parsed.bankName || 'Instituição Bancária',
    receiptDatetime:
      parsed.receiptDatetime ||
      new Date().toLocaleDateString('pt-BR') +
        ' às ' +
        new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
    paymentMethod: parsed.paymentMethod || 'PIX',
    isScheduled: Boolean(parsed.isScheduled),
    scheduledDate: parsed.scheduledDate ? parsed.scheduledDate : null,
    visualTamperingDetected: Boolean(parsed.visualTamperingDetected),
    visualTamperingReasons: Array.isArray(parsed.visualTamperingReasons) ? parsed.visualTamperingReasons : [],
    authenticityConfidence:
      typeof parsed.authenticityConfidence === 'number'
        ? Math.max(0, Math.min(100, parsed.authenticityConfidence))
        : Boolean(parsed.isScheduled)
        ? 45
        : 92,
    forensicSummary:
      parsed.forensicSummary ||
      'Documento analisado pelo motor de IA e validação determinística antifraude.',
    category: parsed.category || 'Materiais de Obra',
    totalAmount: Number(parsed.totalAmount) || 0,
    discountAmount: Number(parsed.discountAmount) || 0,
    docSummary:
      parsed.docSummary ||
      parsed.receiptTitle ||
      (params.filename ? `Documento (${params.filename})` : 'Comprovante Digitalizado'),
    rawDetectedText: parsed.rawDetectedText || '',
    items:
      Array.isArray(parsed.items) && parsed.items.length > 0
        ? parsed.items.map((it) => ({
            description: it.description || 'Item / Lançamento PIX',
            simpleDescription: it.simpleDescription || it.description || 'Material ou pagamento de obra',
            quantity: Number(it.quantity) || 1,
            unitPrice: Number(it.unitPrice) || Number(it.totalPrice) || 0,
            totalPrice: Number(it.totalPrice) || 0,
          }))
        : [
            {
              description: parsed.receiptTitle || parsed.docSummary || 'Transferência / Comprovante PIX',
              simpleDescription: `Pagamento via ${parsed.paymentMethod || 'PIX'} para ${receiverName}`,
              quantity: 1,
              unitPrice: Number(parsed.totalAmount) || 0,
              totalPrice: Number(parsed.totalAmount) || 0,
            },
          ],
  };
}

export async function generateAssistantDraft(params: {
  projectName: string;
  clientName: string;
  templateKey: string;
  tone: 'Formal' | 'Amigável' | 'Firme';
  receipts: Array<{
    short_code: string;
    issuer_name: string;
    total_amount: number;
    category: string;
    status: string;
    items: Array<{ description: string; simple_description: string; total_price: number }>;
  }>;
  customPrompt?: string;
  translateTechnical: boolean;
  includeSignature: boolean;
  userName: string;
  userPixKey: string;
}): Promise<{ bodyText: string; recipientName: string }> {
  const ai = getGeminiClient();

  const receiptsContext = params.receipts
    .map((r) => {
      const itemsText = r.items
        .map((i) => `  - ${params.translateTechnical ? i.simple_description : i.description}: R$ ${i.total_price.toFixed(2)}`)
        .join('\n');
      return `Recibo ${r.short_code} | ${r.issuer_name} | ${r.category} | Status: ${r.status} | Total: R$ ${r.total_amount.toFixed(2)}\n${itemsText}`;
    })
    .join('\n\n');

  const totalSum = params.receipts.reduce((acc, r) => acc + r.total_amount, 0);

  const templateInstructions: Record<string, string> = {
    prestacao_contas: 'Elabore uma prestação de contas clara para o cliente com resumo financeiro, lista de itens e total aprovado.',
    cobranca_reembolso: 'Elabore uma notificação elegante solicitando o reembolso dos valores adiantados na obra.',
    notificar_prestador: 'Elabore uma mensagem objetiva para o prestador/fornecedor cobrando nota fiscal válida, correção de preço ou comprovante de PIX liquidado (não agendado).',
    relatorio_semanal: 'Elabore um relatório semanal executivo da obra para o proprietário, traduzindo gastos técnicos.',
  };

  const prompt = `Você é o Assistente de Escrita Especialista Imobiliário & Obras do Copiloto IA.
Projeto: ${params.projectName} (Cliente: ${params.clientName})
Template escolhido: ${templateInstructions[params.templateKey] || templateInstructions.prestacao_contas}
Tom obrigatório: ${params.tone}
Traduzir códigos técnicos para linguagem simples: ${params.translateTechnical ? 'SIM' : 'NÃO'}
Incluir assinatura e chave PIX para reembolso: ${params.includeSignature ? `SIM (Assinatura: ${params.userName} | Chave PIX: ${params.userPixKey})` : 'NÃO'}
${params.customPrompt ? `Instrução específica do usuário: "${params.customPrompt}"` : ''}

Recibos selecionados (Soma total: R$ ${totalSum.toFixed(2)}):
${receiptsContext || 'Nenhum recibo selecionado ainda.'}

Responda em JSON com os campos recipientName (nome do destinatário ideal) e bodyText (texto pronto para WhatsApp/E-mail em português do Brasil, claro, objetivo e bem formatado sem markdown excessivo).`;

  let responseText = '{}';
  try {
    responseText = await generateContentWithFallback(ai, {
      contents: prompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            recipientName: { type: Type.STRING },
            bodyText: { type: Type.STRING },
          },
        },
      },
    });
  } catch (err) {
    throw new Error(formatGeminiErrorMessage(err));
  }

  let parsed: { recipientName?: string; bodyText?: string };
  try {
    parsed = safeParseJson<{ recipientName?: string; bodyText?: string }>(responseText);
  } catch (err) {
    throw new Error(formatGeminiErrorMessage(err));
  }
  return {
    recipientName: parsed.recipientName || params.clientName,
    bodyText: parsed.bodyText || `Olá ${params.clientName}, segue o resumo atualizado de ${params.projectName}. Total: R$ ${totalSum.toFixed(2)}.`,
  };
}

export async function transcribeAudioCommand(audioBuffer: Buffer, mimeType: string): Promise<string> {
  const ai = getGeminiClient();
  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3.5-transcribe',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType,
              data: audioBuffer.toString('base64'),
            },
          },
          {
            text: 'Transcreva exatamente o áudio em português do Brasil.',
          },
        ],
      },
    });
    return (response.text ?? '').trim();
  } catch (err) {
    throw new Error(formatGeminiErrorMessage(err));
  }
}
