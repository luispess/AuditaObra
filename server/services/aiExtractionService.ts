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
  receiptDatetime: string;
  paymentMethod: string;
  isScheduled: boolean;
  scheduledDate: string | null;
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
    return 'O serviço de leitura da IA recebeu uma resposta inválida ao processar o PDF. Tente reenviar o arquivo ou usar um PDF mais leve.';
  }
  if (isQuotaOrRateLimitError(err)) {
    return 'Limite temporário de requisições da IA atingido. Tente novamente em alguns instantes ou utilize um arquivo XML / descrição manual.';
  }
  if (raw.includes('high demand') || raw.includes('UNAVAILABLE') || raw.includes('"code":503')) {
    return 'O serviço de IA está com alta demanda no momento. Tente reenviar o arquivo em alguns segundos.';
  }
  if (raw.includes('INVALID_ARGUMENT') || raw.includes('corrupted') || raw.includes('password')) {
    return 'Não foi possível ler este PDF. Verifique se o arquivo não está protegido por senha, vazio ou corrompido.';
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
          model: 'gemini-3.1-flash-lite',
          ...request,
          config: fallbackConfig,
        });
        return fallbackResponse.text ?? '{}';
      } catch (fallbackErr) {
        if (isTransientUnavailableError(fallbackErr)) {
          await new Promise((r) => setTimeout(r, 900));
          const retryResponse = await ai.models.generateContent({
            model: 'gemini-3.1-flash-lite',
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

  const promptText = `Você é um extrator estruturado de documentos fiscais, comprovantes PIX e extratos de PIX brasileiros para gestão de obras e imóveis.
Analise o documento enviado (imagem, PDF de comprovante ou extrato de PIX, XML de NF-e ou descrição) e extraia com precisão os dados em JSON.
Regras:
- Se o PDF for um extrato bancário / extrato de PIX com vários lançamentos: liste cada transferência ou pagamento PIX relevante em "items" (com favorecido/descrição técnica em "description", descrição amigável em "simpleDescription", quantity = 1, unitPrice = valor e totalPrice = valor) e defina "totalAmount" como a soma dos pagamentos/saídas PIX do extrato (e "issuerName" como o banco ou principal recebedor).
- Se houver indicação de "agendamento", "PIX agendado", "programado" ou data futura de liquidação em qualquer lançamento, defina isScheduled = true e preencha scheduledDate (DD/MM/YYYY).
- Traduza cada item técnico da nota ou lançamento para uma descrição simples e clara para o cliente final em simpleDescription.
- Formate valores numéricos em reais (ex: 1240.00).
- Se não houver CNPJ explícito, tente identificar o CPF/CNPJ principal ou retorne "00.000.000/0000-00".
${params.parsedXmlText ? `\nConteúdo XML sanitizado da NF-e:\n${params.parsedXmlText.slice(0, 12000)}` : ''}
${params.manualHint ? `\nObservação do usuário: ${params.manualHint}` : ''}`;

  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];

  if (params.fileBuffer && params.mimeType && !params.mimeType.includes('xml')) {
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
            issuerName: { type: Type.STRING, description: 'Nome ou razão social do emitente/banco/recebedor' },
            issuerCnpj: { type: Type.STRING, description: 'CNPJ ou CPF formatado' },
            receiptDatetime: { type: Type.STRING, description: 'Data e hora no formato DD/MM/YYYY às HH:MM' },
            paymentMethod: { type: Type.STRING, description: 'Forma de pagamento (ex: PIX Liquidado, Extrato PIX, PIX Agendado)' },
            isScheduled: { type: Type.BOOLEAN, description: 'True se for um PIX ou pagamento agendado não liquidado' },
            scheduledDate: { type: Type.STRING, description: 'Data prevista do agendamento se houver, ou string vazia' },
            category: { type: Type.STRING, description: 'Categoria da obra (ex: Hidráulica & Elétrica, Alvenaria, Pintura)' },
            totalAmount: { type: Type.NUMBER, description: 'Valor total líquido do recibo ou extrato em BRL' },
            discountAmount: { type: Type.NUMBER, description: 'Valor de desconto em BRL' },
            docSummary: { type: Type.STRING, description: 'Tipo resumido (ex: Extrato PIX PDF, Cupom Fiscal + PIX)' },
            rawDetectedText: { type: Type.STRING, description: 'Trechos textuais relevantes encontrados no comprovante ou extrato' },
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

  return {
    issuerName: parsed.issuerName || 'Fornecedor Não Identificado',
    issuerCnpj: parsed.issuerCnpj || '00.000.000/0000-00',
    receiptDatetime: parsed.receiptDatetime || new Date().toLocaleDateString('pt-BR') + ' às ' + new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
    paymentMethod: parsed.paymentMethod || 'PIX',
    isScheduled: Boolean(parsed.isScheduled),
    scheduledDate: parsed.scheduledDate ? parsed.scheduledDate : null,
    category: parsed.category || 'Materiais de Obra',
    totalAmount: Number(parsed.totalAmount) || 0,
    discountAmount: Number(parsed.discountAmount) || 0,
    docSummary: parsed.docSummary || (params.filename ? `Documento (${params.filename})` : 'Comprovante Digitalizado'),
    rawDetectedText: parsed.rawDetectedText || '',
    items: Array.isArray(parsed.items) && parsed.items.length > 0
      ? parsed.items.map((it) => ({
          description: it.description || 'Item de obra',
          simpleDescription: it.simpleDescription || it.description || 'Material ou serviço de obra',
          quantity: Number(it.quantity) || 1,
          unitPrice: Number(it.unitPrice) || Number(it.totalPrice) || 0,
          totalPrice: Number(it.totalPrice) || 0,
        }))
      : [
          {
            description: parsed.docSummary || 'Serviço / Material de Obra',
            simpleDescription: 'Material ou serviço de obra auditado',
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
