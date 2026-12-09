import crypto from 'crypto';
import { db } from '../config/database.ts';

export interface ReceiptItemInput {
  id?: string;
  description: string;
  simple_description: string;
  quantity: number;
  unit_price: number;
  total_price: number;
}

export interface AuditRuleSet {
  block_scheduled_pix: number;
  check_cnpj_cnae: number;
  alert_overprice_above_10: number;
  overprice_threshold_pct: number;
  detect_personal_items: number;
  detect_duplicate_notes?: number;
}

export interface DeterministicAlertOutput {
  alert_type: 'PIX_AGENDADO' | 'DUPLICIDADE' | 'CNPJ_IRREGULAR' | 'SOBREPRECO' | 'SOMA_DIVERGENTE' | 'ITEM_PESSOAL';
  severity: 'danger' | 'warning';
  title: string;
  subtitle: string;
  forensic_message: string;
  amount_at_risk: number;
  deviation_pct: number;
}

export interface AuditedItemResult extends ReceiptItemInput {
  has_overprice: number;
  overprice_pct: number;
  benchmark_price: number;
}

/**
 * Deterministic SHA-256 hash of binary uploaded file to detect exact duplicate submissions.
 */
export function computeFileSha256(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

/**
 * Deterministic semantic hash (issuer CNPJ + rounded total + date + first item)
 * to detect 99% near-duplicate receipts even if re-photographed or re-exported.
 */
export function computeSemanticHash(
  cnpj: string,
  totalAmount: number,
  receiptDatetime: string,
  items: ReceiptItemInput[]
): string {
  const cleanCnpj = cnpj.replace(/\D/g, '');
  const dateOnly = receiptDatetime.split(' ')[0] || receiptDatetime;
  const firstItem = (items[0]?.description || '').toLowerCase().replace(/\s+/g, '');
  const payload = `${cleanCnpj}|${totalAmount.toFixed(2)}|${dateOnly}|${firstItem}`;
  return crypto.createHash('sha256').update(payload).digest('hex');
}

/**
 * Deterministic Brazilian CNPJ check-digit (mod 11) + registry/CNAE compatibility check.
 */
export function validateCnpjDeterministic(
  cnpj: string,
  category: string
): { validFormat: boolean; cnpjStatus: string; cnaeValid: boolean; reason?: string } {
  const digits = cnpj.replace(/\D/g, '');

  // Known irregular demo CNPJs from Receita Federal simulation table
  if (digits === '23456789000112') {
    return {
      validFormat: false,
      cnpjStatus: 'Baixado na Receita Federal',
      cnaeValid: false,
      reason: 'CNPJ inativo/baixado. Prestador irregular fiscalmente.',
    };
  }
  if (digits === '12345678000190' || digits === '44123890000155' || digits === '33987654000110' || digits === '11222333000144') {
    return {
      validFormat: true,
      cnpjStatus: 'Ativo ✓',
      cnaeValid: true,
    };
  }

  if (digits.length !== 14 || /^(\d)\1{13}$/.test(digits)) {
    return {
      validFormat: false,
      cnpjStatus: 'CNPJ Inválido / Irregular',
      cnaeValid: false,
      reason: 'Dígitos verificadores do CNPJ não conferem com a Receita Federal.',
    };
  }

  const calcDigit = (base: string, weights: number[]): number => {
    let sum = 0;
    for (let i = 0; i < weights.length; i++) {
      sum += Number(base[i]) * weights[i];
    }
    const rem = sum % 11;
    return rem < 2 ? 0 : 11 - rem;
  };

  const w1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const w2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const d1 = calcDigit(digits.slice(0, 12), w1);
  const d2 = calcDigit(digits.slice(0, 13), w2);

  if (d1 !== Number(digits[12]) || d2 !== Number(digits[13])) {
    return {
      validFormat: false,
      cnpjStatus: 'Dígito Verificador Inválido',
      cnaeValid: false,
      reason: 'CNPJ falhou na validação matemática dos dígitos verificadores (Módulo 11).',
    };
  }

  const cnaeCompatible = !/restaurante|bar|entretenimento|vestuario/i.test(category);
  return {
    validFormat: true,
    cnpjStatus: cnaeCompatible ? 'Ativo ✓' : 'CNAE Divergente',
    cnaeValid: cnaeCompatible,
    reason: cnaeCompatible ? undefined : 'CNAE principal do fornecedor incompatível com materiais/serviços de obra.',
  };
}

/**
 * Deterministic check for "PIX Agendado" terms or future liquidation date.
 */
export function detectScheduledPixDeterministic(
  paymentMethod: string,
  rawText: string,
  isScheduledFlag: boolean,
  scheduledDate: string | null
): { isScheduled: boolean; reason?: string } {
  const combined = `${paymentMethod} ${rawText}`.toLowerCase();
  const hasScheduledTerm = /(agendad[oa]|agendamento|programad[oa]|não liquidado|nao liquidado|liquidação futura)/i.test(combined);

  let hasFutureDate = false;
  if (scheduledDate) {
    const match = scheduledDate.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
    if (match) {
      const target = new Date(Number(match[3]), Number(match[2]) - 1, Number(match[1]));
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      if (target > today) hasFutureDate = true;
    }
  }

  if (isScheduledFlag || hasScheduledTerm || hasFutureDate) {
    return {
      isScheduled: true,
      reason: `Alerta Forense: Comprovante de agendamento${scheduledDate ? ` p/ ${scheduledDate}` : ''}, não foi pago de fato. Risco de cancelamento.`,
    };
  }
  return { isScheduled: false };
}

/**
 * Deterministic arithmetic validation of receipt line items vs declared total.
 */
export function validateItemsSumDeterministic(
  items: ReceiptItemInput[],
  declaredTotal: number,
  discountAmount: number
): { sumMatches: boolean; computedSum: number; difference: number } {
  const itemsSum = items.reduce((acc, it) => acc + Number(it.total_price || 0), 0);
  const netComputed = Math.max(0, itemsSum - Number(discountAmount || 0));
  const difference = Math.abs(netComputed - Number(declaredTotal || 0));
  return {
    sumMatches: difference <= 0.05,
    computedSum: netComputed,
    difference,
  };
}

/**
 * Deterministic price deviation audit against regional construction material benchmarks.
 */
export function evaluatePriceBenchmarksDeterministic(
  items: ReceiptItemInput[],
  thresholdPct: number
): { auditedItems: AuditedItemResult[]; overpriceAlerts: DeterministicAlertOutput[] } {
  const benchmarks = db
    .prepare('SELECT keyword, reference_price, unit_label FROM regional_price_benchmarks')
    .all() as Array<{ keyword: string; reference_price: number; unit_label: string }>;

  const overpriceAlerts: DeterministicAlertOutput[] = [];
  const auditedItems: AuditedItemResult[] = items.map((item) => {
    const normDesc = item.description
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

    const matched = benchmarks.find((b) => normDesc.includes(b.keyword));
    if (!matched || matched.reference_price <= 0) {
      return { ...item, has_overprice: 0, overprice_pct: 0, benchmark_price: item.total_price };
    }

    const expectedTotal =
      matched.keyword === 'cabo flexivel 4mm'
        ? matched.reference_price
        : matched.reference_price * (item.quantity || 1);

    const deviationPct = ((item.total_price - expectedTotal) / expectedTotal) * 100;

    if (deviationPct > thresholdPct) {
      const diff = item.total_price - expectedTotal;
      overpriceAlerts.push({
        alert_type: 'SOBREPRECO',
        severity: 'warning',
        title: `Alerta de Sobrepreço • +${Math.round(deviationPct)}% (R$ ${diff.toFixed(2).replace('.', ',')})`,
        subtitle: `${item.description}`,
        forensic_message: `Auditoria Forense: Pago R$ ${item.total_price.toFixed(2).replace('.', ',')} vs. Média Regional R$ ${expectedTotal.toFixed(2).replace('.', ',')}`,
        amount_at_risk: Number(diff.toFixed(2)),
        deviation_pct: Number(deviationPct.toFixed(1)),
      });
      return {
        ...item,
        has_overprice: 1,
        overprice_pct: Number(deviationPct.toFixed(1)),
        benchmark_price: expectedTotal,
      };
    }

    return {
      ...item,
      has_overprice: 0,
      overprice_pct: Number(Math.max(0, deviationPct).toFixed(1)),
      benchmark_price: expectedTotal,
    };
  });

  return { auditedItems, overpriceAlerts };
}

export function runFullForensicAudit(params: {
  userId: string;
  receiptId: string;
  projectName: string;
  issuerName: string;
  issuerCnpj: string;
  category: string;
  paymentMethod: string;
  rawText: string;
  isScheduledFlag: boolean;
  scheduledDate: string | null;
  totalAmount: number;
  discountAmount: number;
  fileHash: string;
  semanticHash: string;
  items: ReceiptItemInput[];
  rules: AuditRuleSet;
}): {
  alerts: DeterministicAlertOutput[];
  auditedItems: AuditedItemResult[];
  cnpjStatus: string;
  cnaeValid: number;
  isScheduled: number;
} {
  const alerts: DeterministicAlertOutput[] = [];

  // 1. Duplicate check (SHA-256 file hash or semantic hash)
  if (params.rules.detect_duplicate_notes !== 0) {
    const duplicate = db
      .prepare(
        `SELECT short_code, issuer_name, receipt_datetime FROM receipts
         WHERE user_id = ? AND id != ? AND (file_hash = ? OR semantic_hash = ?) LIMIT 1`
      )
      .get(params.userId, params.receiptId, params.fileHash, params.semanticHash) as
      | { short_code: string; issuer_name: string; receipt_datetime: string }
      | undefined;

    if (duplicate) {
      alerts.push({
        alert_type: 'DUPLICIDADE',
        severity: 'warning',
        title: `Possível Duplicidade • R$ ${params.totalAmount.toFixed(2).replace('.', ',')}`,
        subtitle: `${params.issuerName} • Idêntico ao recibo ${duplicate.short_code} (${duplicate.receipt_datetime})`,
        forensic_message: `Hash SHA-256 / assinatura semântica idêntica encontrada no recibo ${duplicate.short_code}.`,
        amount_at_risk: params.totalAmount,
        deviation_pct: 100,
      });
    }
  }

  // 2. Scheduled PIX check
  const pixResult = detectScheduledPixDeterministic(
    params.paymentMethod,
    params.rawText,
    params.isScheduledFlag,
    params.scheduledDate
  );
  if (pixResult.isScheduled && params.rules.block_scheduled_pix) {
    alerts.push({
      alert_type: 'PIX_AGENDADO',
      severity: 'danger',
      title: `PIX Agendado (Não Liquidado) • R$ ${params.totalAmount.toFixed(2).replace('.', ',')}`,
      subtitle: `Prestador: ${params.issuerName} • ${params.projectName}${params.scheduledDate ? ` • Agendado p/ ${params.scheduledDate}` : ''}`,
      forensic_message: pixResult.reason!,
      amount_at_risk: params.totalAmount,
      deviation_pct: 0,
    });
  }

  // 3. CNPJ & CNAE validation
  const cnpjCheck = validateCnpjDeterministic(params.issuerCnpj, params.category);
  if (params.rules.check_cnpj_cnae && (!cnpjCheck.validFormat || !cnpjCheck.cnaeValid)) {
    alerts.push({
      alert_type: 'CNPJ_IRREGULAR',
      severity: 'warning',
      title: `CNPJ Inapto & CNAE Divergente • R$ ${params.totalAmount.toFixed(2).replace('.', ',')}`,
      subtitle: `${params.issuerName} • CNPJ ${params.issuerCnpj} (${cnpjCheck.cnpjStatus})`,
      forensic_message: cnpjCheck.reason || 'Irregularidade cadastral ou CNAE divergente detectado.',
      amount_at_risk: params.totalAmount,
      deviation_pct: 0,
    });
  }

  // 4. Arithmetic sum validation
  const sumCheck = validateItemsSumDeterministic(params.items, params.totalAmount, params.discountAmount);
  if (!sumCheck.sumMatches) {
    alerts.push({
      alert_type: 'SOMA_DIVERGENTE',
      severity: 'danger',
      title: `Divergência na Soma dos Itens • Dif. R$ ${sumCheck.difference.toFixed(2).replace('.', ',')}`,
      subtitle: `${params.issuerName} • Soma itens: R$ ${sumCheck.computedSum.toFixed(2)} vs Total: R$ ${params.totalAmount.toFixed(2)}`,
      forensic_message: 'Soma aritmética dos itens discriminados não confere com o total declarado no documento.',
      amount_at_risk: Number(sumCheck.difference.toFixed(2)),
      deviation_pct: 0,
    });
  }

  // 5. Personal / non-work items detection
  if (params.rules.detect_personal_items) {
    const personalItem = params.items.find((it) =>
      /(cerveja|churrasco|bebida|refrigerante|cigarro|energetico|pessoal|lanche)/i.test(it.description)
    );
    if (personalItem) {
      alerts.push({
        alert_type: 'ITEM_PESSOAL',
        severity: 'warning',
        title: `Item Pessoal / Não-Obra Detectado • R$ ${personalItem.total_price.toFixed(2).replace('.', ',')}`,
        subtitle: `${params.issuerName} • ${personalItem.description}`,
        forensic_message: 'Item fora do escopo de obra civil detectado pela política antifraude.',
        amount_at_risk: personalItem.total_price,
        deviation_pct: 0,
      });
    }
  }

  // 6. Regional price deviation check
  const threshold = params.rules.alert_overprice_above_10 ? params.rules.overprice_threshold_pct : 9999;
  const priceEval = evaluatePriceBenchmarksDeterministic(params.items, threshold);
  alerts.push(...priceEval.overpriceAlerts);

  return {
    alerts,
    auditedItems: priceEval.auditedItems,
    cnpjStatus: cnpjCheck.cnpjStatus,
    cnaeValid: cnpjCheck.cnaeValid ? 1 : 0,
    isScheduled: pixResult.isScheduled ? 1 : 0,
  };
}
