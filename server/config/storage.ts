import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

export const UPLOADS_DIR = path.resolve(process.cwd(), 'data', 'uploads');

if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

export function resolveSafeStoragePath(storageKey: string): string {
  const sanitizedKey = path.basename(storageKey).replace(/[^a-zA-Z0-9._-]/g, '_');
  const resolved = path.resolve(UPLOADS_DIR, sanitizedKey);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
    throw new Error('Invalid storage path boundary');
  }
  return resolved;
}

export function saveUploadedBuffer(buffer: Buffer, originalName: string): { storageKey: string; sizeLabel: string } {
  const ext = path.extname(originalName).toLowerCase().replace(/[^a-z0-9.]/g, '') || '.bin';
  const id = crypto.randomUUID();
  const storageKey = `${id}${ext}`;
  const fullPath = resolveSafeStoragePath(storageKey);
  fs.writeFileSync(fullPath, buffer);
  const kb = Math.max(1, Math.round(buffer.length / 1024));
  const typeLabel = ext.replace('.', '').toUpperCase() || 'FILE';
  return {
    storageKey,
    sizeLabel: `${typeLabel} • ${kb} KB`,
  };
}

export function readStoredBuffer(storageKey: string): Buffer | null {
  if (storageKey === 'seed-xml-8249') {
    const sampleXml = `<?xml version="1.0" encoding="UTF-8"?>
<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00">
  <NFe>
    <infNFe Id="NFe35261212345678000190550010000082491000082491">
      <ide><nNF>8249</nNF><dhEmi>2026-12-05T14:32:00-03:00</dhEmi></ide>
      <emit><CNPJ>12345678000190</CNPJ><xNome>Depósito Central de Materiais Ltda</xNome></emit>
      <det nItem="1"><prod><xProd>Tubo PVC Tigre 50mm</xProd><qCom>10</qCom><vProd>320.00</vProd></prod></det>
      <det nItem="2"><prod><xProd>Cimento Votoran CP-II</xProd><qCom>5</qCom><vProd>195.00</vProd></prod></det>
      <det nItem="3"><prod><xProd>Cabo Flexível 4mm</xProd><qCom>2</qCom><vProd>540.00</vProd></prod></det>
      <det nItem="4"><prod><xProd>Caixa de Passagem</xProd><qCom>1</qCom><vProd>185.00</vProd></prod></det>
      <total><ICMSTot><vNF>1240.00</vNF></ICMSTot></total>
    </infNFe>
  </NFe>
</nfeProc>`;
    return Buffer.from(sampleXml, 'utf-8');
  }
  if (storageKey === 'seed-pdf-8249') {
    const sampleSummary = `COMPROVANTE DE AGENDAMENTO PIX - #8249\nEmitente: Depósito Central de Materiais Ltda\nCNPJ: 12.345.678/0001-90\nValor: R$ 1.240,00\nData da Solicitação: 05/12/2026 14:32\nStatus: PIX AGENDADO PARA 07/12/2026 (NAO LIQUIDADO)\nProjeto: Obra Apto 102 - Sr. Cláudio\n`;
    return Buffer.from(sampleSummary, 'utf-8');
  }

  const fullPath = resolveSafeStoragePath(storageKey);
  if (!fs.existsSync(fullPath)) return null;
  return fs.readFileSync(fullPath);
}
