import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';

function resolveStorageDirectories(): { mirrorDir: string; uploadsDir: string } {
  if (!process.env.VERCEL) {
    const localMirror = path.resolve(process.cwd(), 'data', 'r2-local-mirror');
    const localUploads = path.resolve(process.cwd(), 'data', 'uploads');
    try {
      if (!fs.existsSync(localMirror)) {
        fs.mkdirSync(localMirror, { recursive: true });
      }
      fs.accessSync(localMirror, fs.constants.W_OK);
      return { mirrorDir: localMirror, uploadsDir: localUploads };
    } catch {
      // fall through to os.tmpdir()
    }
  }
  const tmpMirror = path.resolve(os.tmpdir(), 'r2-local-mirror');
  const tmpUploads = path.resolve(os.tmpdir(), 'uploads');
  try {
    if (!fs.existsSync(tmpMirror)) {
      fs.mkdirSync(tmpMirror, { recursive: true });
    }
  } catch {
    // ignore
  }
  return { mirrorDir: tmpMirror, uploadsDir: tmpUploads };
}

const { mirrorDir: LOCAL_R2_MIRROR_DIR, uploadsDir: LEGACY_UPLOADS_DIR } = resolveStorageDirectories();
export { LOCAL_R2_MIRROR_DIR, LEGACY_UPLOADS_DIR };

let cachedR2Client: S3Client | null = null;
let loggedStorageMode = false;

export type StorageCategory = 'avatar' | 'receipt' | 'report' | 'export' | 'seal' | 'other';

export interface StoredObjectHead {
  exists: boolean;
  key: string;
  sizeBytes: number;
  etag?: string;
  contentType?: string;
  lastModified?: string;
  provider: 'cloudflare_r2' | 'local_mirror' | 'seed';
}

export interface StoredObjectListItem {
  key: string;
  fileName: string;
  sizeBytes: number;
  etag?: string;
  lastModified?: string;
  category: StorageCategory;
}

export interface R2StorageOverview {
  provider: 'cloudflare_r2' | 'local_mirror';
  r2Active: boolean;
  bucketVerified: boolean;
  bucketName: string;
  totalObjects: number;
  totalBytes: number;
  counts: {
    avatars: number;
    receipts: number;
    reports: number;
    exports: number;
    seals: number;
  };
  recentExports: StoredObjectListItem[];
  items: StoredObjectListItem[];
  error?: string;
}

export function isR2Configured(): boolean {
  const hasEndpoint = Boolean(process.env.R2_ENDPOINT?.trim() || process.env.R2_ACCOUNT_ID?.trim());
  return Boolean(
    hasEndpoint &&
      process.env.R2_ACCESS_KEY_ID?.trim() &&
      process.env.R2_SECRET_ACCESS_KEY?.trim() &&
      process.env.R2_BUCKET_NAME?.trim()
  );
}

export function getR2BucketName(): string {
  return (process.env.R2_BUCKET_NAME || '').trim();
}

export function getR2Endpoint(): string {
  const explicit = (process.env.R2_ENDPOINT || '').trim();
  if (explicit) return explicit.replace(/\/+$/, '');
  const accountId = (process.env.R2_ACCOUNT_ID || '').trim();
  return `https://${accountId}.r2.cloudflarestorage.com`;
}

export function getR2Client(): S3Client {
  if (!isR2Configured()) {
    throw new Error('Cloudflare R2 não está configurado nas variáveis de ambiente.');
  }
  if (!cachedR2Client) {
    cachedR2Client = new S3Client({
      region: 'auto',
      endpoint: getR2Endpoint(),
      credentials: {
        accessKeyId: process.env.R2_ACCESS_KEY_ID!.trim(),
        secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!.trim(),
      },
      forcePathStyle: true,
    });
  }
  return cachedR2Client;
}

export function logStorageInitialization(): void {
  if (loggedStorageMode) return;
  loggedStorageMode = true;
  if (isR2Configured()) {
    console.log(
      `[Storage] Cloudflare R2 ativo (bucket: ${getR2BucketName()}, endpoint: ${getR2Endpoint()})`
    );
  } else {
    console.log(
      '[Storage] Cloudflare R2 aguardando credenciais (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME). Usando espelho local temporário.'
    );
  }
}

export function normalizeObjectKey(rawKey: string): string {
  const cleaned = rawKey
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .split('/')
    .filter((seg) => seg && seg !== '.' && seg !== '..')
    .map((seg) => seg.replace(/[^a-zA-Z0-9._-]/g, '_'))
    .join('/');

  if (!cleaned) {
    throw new Error('Chave de armazenamento inválida.');
  }
  return cleaned;
}

function resolveLocalMirrorPath(objectKey: string): string {
  const normalized = normalizeObjectKey(objectKey);
  const resolved = path.resolve(LOCAL_R2_MIRROR_DIR, normalized);
  if (!resolved.startsWith(LOCAL_R2_MIRROR_DIR + path.sep)) {
    throw new Error('Invalid local mirror storage path boundary');
  }
  return resolved;
}

function resolveLegacyLocalPath(storageKey: string): string {
  const sanitizedKey = path.basename(storageKey).replace(/[^a-zA-Z0-9._-]/g, '_');
  const resolved = path.resolve(LEGACY_UPLOADS_DIR, sanitizedKey);
  if (!resolved.startsWith(LEGACY_UPLOADS_DIR + path.sep)) {
    throw new Error('Invalid legacy storage path boundary');
  }
  return resolved;
}

export function inferContentTypeFromKey(key: string): string {
  const lower = key.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.svg')) return 'image/svg+xml; charset=utf-8';
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.xml')) return 'application/xml; charset=utf-8';
  if (lower.endsWith('.zip')) return 'application/zip';
  if (lower.endsWith('.csv')) return 'text/csv; charset=utf-8';
  if (lower.endsWith('.html')) return 'text/html; charset=utf-8';
  if (lower.endsWith('.json')) return 'application/json; charset=utf-8';
  return 'application/octet-stream';
}

function categorizeObjectKey(key: string): StorageCategory {
  if (key.startsWith('avatars/')) return 'avatar';
  if (key.startsWith('receipts/')) return 'receipt';
  if (key.startsWith('reports/')) return 'report';
  if (key.startsWith('exports/')) return 'export';
  if (key.startsWith('seals/')) return 'seal';
  return 'other';
}

export async function verifyR2Connection(): Promise<{
  connected: boolean;
  bucketName: string;
  error?: string;
}> {
  if (!isR2Configured()) {
    return {
      connected: false,
      bucketName: '',
      error: 'Credenciais R2 não configuradas.',
    };
  }

  try {
    const client = getR2Client();
    await client.send(new HeadBucketCommand({ Bucket: getR2BucketName() }));
    return {
      connected: true,
      bucketName: getR2BucketName(),
    };
  } catch (err) {
    // Some R2 tokens lack HeadBucket permission while still having List/Get/Put on the bucket.
    try {
      const client = getR2Client();
      await client.send(
        new ListObjectsV2Command({
          Bucket: getR2BucketName(),
          MaxKeys: 1,
        })
      );
      return {
        connected: true,
        bucketName: getR2BucketName(),
      };
    } catch (listErr) {
      return {
        connected: false,
        bucketName: getR2BucketName(),
        error: listErr instanceof Error ? listErr.message : err instanceof Error ? err.message : 'Falha na conexão R2',
      };
    }
  }
}

export async function putObjectToStorage(
  rawKey: string,
  buffer: Buffer,
  contentType?: string
): Promise<string> {
  const key = normalizeObjectKey(rawKey);
  const resolvedContentType = contentType || inferContentTypeFromKey(key);

  if (isR2Configured()) {
    const client = getR2Client();
    await client.send(
      new PutObjectCommand({
        Bucket: getR2BucketName(),
        Key: key,
        Body: buffer,
        ContentType: resolvedContentType,
      })
    );
    return key;
  }

  const localPath = resolveLocalMirrorPath(key);
  const parentDir = path.dirname(localPath);
  if (!fs.existsSync(parentDir)) {
    fs.mkdirSync(parentDir, { recursive: true });
  }
  fs.writeFileSync(localPath, buffer);
  return key;
}

function getSeedBuffer(rawKey: string): { buffer: Buffer; contentType: string } | null {
  if (rawKey === 'seed-xml-8249') {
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
    return { buffer: Buffer.from(sampleXml, 'utf-8'), contentType: 'application/xml; charset=utf-8' };
  }
  if (rawKey === 'seed-pdf-8249') {
    const sampleSummary = `COMPROVANTE DE AGENDAMENTO PIX - #8249\nEmitente: Depósito Central de Materiais Ltda\nCNPJ: 12.345.678/0001-90\nValor: R$ 1.240,00\nData da Solicitação: 05/12/2026 14:32\nStatus: PIX AGENDADO PARA 07/12/2026 (NAO LIQUIDADO)\nProjeto: Obra Apto 102 - Sr. Cláudio\n`;
    return { buffer: Buffer.from(sampleSummary, 'utf-8'), contentType: 'text/plain; charset=utf-8' };
  }
  return null;
}

export async function getObjectFromStorage(
  rawKey: string
): Promise<{ buffer: Buffer; contentType: string } | null> {
  const seed = getSeedBuffer(rawKey);
  if (seed) {
    // Also ensure seed docs are persisted in R2 when R2 is active so R2 checks find real objects
    if (isR2Configured()) {
      const seedKey = `receipts/seed/${rawKey}`;
      try {
        await putObjectToStorage(seedKey, seed.buffer, seed.contentType);
      } catch {
        // Return seed buffer even if background sync fails
      }
    }
    return seed;
  }

  const key = normalizeObjectKey(rawKey);

  if (isR2Configured()) {
    try {
      const client = getR2Client();
      const response = await client.send(
        new GetObjectCommand({
          Bucket: getR2BucketName(),
          Key: key,
        })
      );
      if (!response.Body) return null;
      const byteArray = await response.Body.transformToByteArray();
      return {
        buffer: Buffer.from(byteArray),
        contentType: response.ContentType || inferContentTypeFromKey(key),
      };
    } catch (err: unknown) {
      const code = (err as { name?: string; $metadata?: { httpStatusCode?: number } })?.name;
      const status = (err as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode;
      if (code === 'NoSuchKey' || status === 404) {
        return null;
      }
      throw err;
    }
  }

  const mirrorPath = resolveLocalMirrorPath(key);
  if (fs.existsSync(mirrorPath)) {
    return {
      buffer: fs.readFileSync(mirrorPath),
      contentType: inferContentTypeFromKey(key),
    };
  }

  if (fs.existsSync(LEGACY_UPLOADS_DIR)) {
    const legacyPath = resolveLegacyLocalPath(key);
    if (fs.existsSync(legacyPath)) {
      return {
        buffer: fs.readFileSync(legacyPath),
        contentType: inferContentTypeFromKey(key),
      };
    }
  }

  return null;
}

export async function headObjectInStorage(rawKey: string): Promise<StoredObjectHead> {
  if (!rawKey) {
    return { exists: false, key: '', sizeBytes: 0, provider: isR2Configured() ? 'cloudflare_r2' : 'local_mirror' };
  }

  const seed = getSeedBuffer(rawKey);
  if (seed) {
    if (isR2Configured()) {
      const seedKey = `receipts/seed/${rawKey}`;
      try {
        const client = getR2Client();
        const head = await client.send(
          new HeadObjectCommand({ Bucket: getR2BucketName(), Key: seedKey })
        );
        return {
          exists: true,
          key: seedKey,
          sizeBytes: Number(head.ContentLength ?? seed.buffer.length),
          etag: head.ETag?.replace(/"/g, ''),
          contentType: head.ContentType || seed.contentType,
          lastModified: head.LastModified?.toISOString(),
          provider: 'cloudflare_r2',
        };
      } catch {
        try {
          await putObjectToStorage(seedKey, seed.buffer, seed.contentType);
          return {
            exists: true,
            key: seedKey,
            sizeBytes: seed.buffer.length,
            contentType: seed.contentType,
            provider: 'cloudflare_r2',
          };
        } catch {
          return {
            exists: true,
            key: rawKey,
            sizeBytes: seed.buffer.length,
            contentType: seed.contentType,
            provider: 'seed',
          };
        }
      }
    }
    return {
      exists: true,
      key: rawKey,
      sizeBytes: seed.buffer.length,
      contentType: seed.contentType,
      provider: 'seed',
    };
  }

  const key = normalizeObjectKey(rawKey);

  if (isR2Configured()) {
    try {
      const client = getR2Client();
      const head = await client.send(
        new HeadObjectCommand({
          Bucket: getR2BucketName(),
          Key: key,
        })
      );
      return {
        exists: true,
        key,
        sizeBytes: Number(head.ContentLength ?? 0),
        etag: head.ETag?.replace(/"/g, ''),
        contentType: head.ContentType || inferContentTypeFromKey(key),
        lastModified: head.LastModified?.toISOString(),
        provider: 'cloudflare_r2',
      };
    } catch {
      return {
        exists: false,
        key,
        sizeBytes: 0,
        provider: 'cloudflare_r2',
      };
    }
  }

  const mirrorPath = resolveLocalMirrorPath(key);
  if (fs.existsSync(mirrorPath)) {
    const stat = fs.statSync(mirrorPath);
    return {
      exists: true,
      key,
      sizeBytes: stat.size,
      contentType: inferContentTypeFromKey(key),
      lastModified: stat.mtime.toISOString(),
      provider: 'local_mirror',
    };
  }

  return {
    exists: false,
    key,
    sizeBytes: 0,
    provider: 'local_mirror',
  };
}

function listMirrorPrefixRecursive(prefix: string): StoredObjectListItem[] {
  const baseDir = resolveLocalMirrorPath(prefix.replace(/\/$/, ''));
  if (!fs.existsSync(baseDir)) return [];
  const results: StoredObjectListItem[] = [];
  const entries = fs.readdirSync(baseDir, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const full = path.resolve(baseDir, entry.name);
    if (!full.startsWith(LOCAL_R2_MIRROR_DIR + path.sep)) continue;
    const stat = fs.statSync(full);
    const key = normalizeObjectKey(`${prefix}${entry.name}`);
    results.push({
      key,
      fileName: entry.name,
      sizeBytes: stat.size,
      lastModified: stat.mtime.toISOString(),
      category: categorizeObjectKey(key),
    });
  }
  return results;
}

export async function listUserObjectsInStorage(userId: string): Promise<R2StorageOverview> {
  const safeUserId = userId.replace(/[^a-zA-Z0-9_-]/g, '');
  const prefixes = [
    `avatars/${safeUserId}/`,
    `receipts/${safeUserId}/`,
    `reports/${safeUserId}/`,
    `exports/${safeUserId}/`,
    `seals/${safeUserId}/`,
  ];

  const conn = await verifyR2Connection();
  const r2Active = isR2Configured();
  const items: StoredObjectListItem[] = [];

  if (r2Active && conn.connected) {
    const client = getR2Client();
    const bucket = getR2BucketName();

    const batches = await Promise.all(
      prefixes.map(async (prefix) => {
        try {
          const res = await client.send(
            new ListObjectsV2Command({
              Bucket: bucket,
              Prefix: prefix,
              MaxKeys: 200,
            })
          );
          return (res.Contents || [])
            .filter((obj) => Boolean(obj.Key))
            .map((obj) => {
              const key = obj.Key!;
              return {
                key,
                fileName: path.basename(key),
                sizeBytes: Number(obj.Size ?? 0),
                etag: obj.ETag?.replace(/"/g, ''),
                lastModified: obj.LastModified?.toISOString(),
                category: categorizeObjectKey(key),
              } satisfies StoredObjectListItem;
            });
        } catch {
          return [];
        }
      })
    );
    for (const b of batches) items.push(...b);
  } else if (!r2Active) {
    for (const prefix of prefixes) {
      items.push(...listMirrorPrefixRecursive(prefix));
    }
  }

  items.sort((a, b) => (b.lastModified || '').localeCompare(a.lastModified || ''));

  const counts = {
    avatars: items.filter((i) => i.category === 'avatar').length,
    receipts: items.filter((i) => i.category === 'receipt').length,
    reports: items.filter((i) => i.category === 'report').length,
    exports: items.filter((i) => i.category === 'export').length,
    seals: items.filter((i) => i.category === 'seal').length,
  };

  const totalBytes = items.reduce((sum, i) => sum + i.sizeBytes, 0);

  return {
    provider: r2Active ? 'cloudflare_r2' : 'local_mirror',
    r2Active,
    bucketVerified: conn.connected,
    bucketName: getR2BucketName(),
    totalObjects: items.length,
    totalBytes,
    counts,
    recentExports: items.filter((i) => i.category === 'export').slice(0, 6),
    items,
    error: conn.error,
  };
}

export function isUserOwnedStorageKey(userId: string, rawKey: string): boolean {
  const safeUserId = userId.replace(/[^a-zA-Z0-9_-]/g, '');
  let normalized = '';
  try {
    normalized = normalizeObjectKey(rawKey);
  } catch {
    return false;
  }
  const allowedPrefixes = [
    `avatars/${safeUserId}/`,
    `receipts/${safeUserId}/`,
    `reports/${safeUserId}/`,
    `exports/${safeUserId}/`,
    `seals/${safeUserId}/`,
  ];
  return allowedPrefixes.some((p) => normalized.startsWith(p));
}

export async function deleteObjectFromStorage(rawKey: string): Promise<void> {
  const key = normalizeObjectKey(rawKey);
  if (isR2Configured()) {
    try {
      const client = getR2Client();
      await client.send(
        new DeleteObjectCommand({
          Bucket: getR2BucketName(),
          Key: key,
        })
      );
    } catch {
      // Ignore deletion errors for missing objects
    }
    return;
  }

  const mirrorPath = resolveLocalMirrorPath(key);
  if (fs.existsSync(mirrorPath)) {
    try {
      fs.unlinkSync(mirrorPath);
    } catch {
      // Ignore unlink error
    }
  }
}

export async function saveUploadedBuffer(
  buffer: Buffer,
  originalName: string,
  options?: { userId?: string; mimeType?: string }
): Promise<{ storageKey: string; sizeLabel: string }> {
  const ext = path.extname(originalName).toLowerCase().replace(/[^a-z0-9.]/g, '') || '.bin';
  const id = crypto.randomUUID();
  const safeFolder = (options?.userId || 'shared').replace(/[^a-zA-Z0-9-]/g, '');
  const storageKey = `receipts/${safeFolder}/${id}${ext}`;
  await putObjectToStorage(storageKey, buffer, options?.mimeType || inferContentTypeFromKey(storageKey));

  const kb = Math.max(1, Math.round(buffer.length / 1024));
  const typeLabel = ext.replace('.', '').toUpperCase() || 'FILE';
  return {
    storageKey,
    sizeLabel: `${typeLabel} • ${kb} KB`,
  };
}

export async function saveReceiptForensicReportToR2(
  userId: string,
  receiptId: string,
  report: unknown
): Promise<string> {
  const safeUserId = userId.replace(/[^a-zA-Z0-9-]/g, '');
  const safeReceiptId = receiptId.replace(/[^a-zA-Z0-9-]/g, '');
  const key = `reports/${safeUserId}/${safeReceiptId}_laudo.json`;
  const payload = Buffer.from(JSON.stringify(report, null, 2), 'utf-8');
  await putObjectToStorage(key, payload, 'application/json; charset=utf-8');
  return key;
}

export async function readStoredBuffer(storageKey: string): Promise<Buffer | null> {
  const obj = await getObjectFromStorage(storageKey);
  return obj ? obj.buffer : null;
}

function detectImageMagic(buffer: Buffer, declaredSubtype?: string): { ext: string; mime: string } | null {
  const isPng =
    buffer.length >= 4 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47;
  const isJpeg =
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff;
  const isWebp =
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP';

  const normalized = (declaredSubtype || '').toLowerCase().split(';')[0].trim();
  if (normalized === 'png' || normalized === 'x-png') {
    if (isPng) return { ext: 'png', mime: 'image/png' };
  }
  if (normalized === 'jpeg' || normalized === 'jpg' || normalized === 'pjpeg') {
    if (isJpeg) return { ext: 'jpg', mime: 'image/jpeg' };
  }
  if (normalized === 'webp') {
    if (isWebp) return { ext: 'webp', mime: 'image/webp' };
  }

  // Fallback: trust verified magic bytes (handles Android pickers sending generic image/* or octet-stream)
  if (isPng) return { ext: 'png', mime: 'image/png' };
  if (isJpeg) return { ext: 'jpg', mime: 'image/jpeg' };
  if (isWebp) return { ext: 'webp', mime: 'image/webp' };
  return null;
}

export async function saveAvatarDataUrl(
  userId: string,
  dataUrl: string
): Promise<{ avatarUrl: string; storageKey: string }> {
  const match = /^data:image\/([a-z0-9.+-]+)(?:;[a-z0-9=_-]+)*;base64,([\s\S]+)$/i.exec(
    dataUrl.trim()
  );
  if (!match) {
    throw new Error('Formato de foto inválido. Envie PNG, JPG ou WEBP.');
  }
  const declaredSubtype = match[1].toLowerCase();
  const base64Payload = match[2].replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/=]+$/.test(base64Payload)) {
    throw new Error('Conteúdo Base64 da foto inválido.');
  }
  const buffer = Buffer.from(base64Payload, 'base64');
  if (buffer.length === 0 || buffer.length > 5 * 1024 * 1024) {
    throw new Error('Tamanho da foto excede o limite de 5 MB.');
  }

  const magic = detectImageMagic(buffer, declaredSubtype);
  if (!magic) {
    throw new Error('Conteúdo de imagem inválido ou corrompido. Envie PNG, JPG ou WEBP.');
  }

  const safeUserId = userId.replace(/[^a-zA-Z0-9_-]/g, '');
  const fileName = `${crypto.randomUUID()}.${magic.ext}`;
  const storageKey = `avatars/${safeUserId}/${fileName}`;
  await putObjectToStorage(storageKey, buffer, magic.mime);

  const avatarUrl = `/api/media/avatars/${safeUserId}/${fileName}`;

  return { avatarUrl, storageKey };
}

export async function saveAvatarBuffer(
  userId: string,
  buffer: Buffer,
  mimeType: string
): Promise<{ avatarUrl: string; storageKey: string }> {
  if (!buffer || buffer.length === 0 || buffer.length > 5 * 1024 * 1024) {
    throw new Error('Tamanho da foto inválido ou acima de 5 MB.');
  }
  const subtype = (mimeType || '').replace(/^image\//i, '').toLowerCase();
  const magic = detectImageMagic(buffer, subtype);
  if (!magic) {
    throw new Error('Conteúdo de imagem inválido. Envie PNG, JPG ou WEBP.');
  }
  const safeUserId = userId.replace(/[^a-zA-Z0-9_-]/g, '');
  const fileName = `${crypto.randomUUID()}.${magic.ext}`;
  const storageKey = `avatars/${safeUserId}/${fileName}`;
  await putObjectToStorage(storageKey, buffer, magic.mime);

  const avatarUrl = `/api/media/avatars/${safeUserId}/${fileName}`;

  return { avatarUrl, storageKey };
}

export function toBrowserAvatarUrl(avatarUrl?: string | null): string {
  const raw = (avatarUrl || '').trim();
  if (!raw) return '';
  const match = /(?:^|\/)(avatars\/[a-zA-Z0-9_-]{6,80}\/[0-9a-f-]{36}\.(?:png|jpg|jpeg|webp))$/i.exec(
    raw
  );
  if (match) {
    return `/api/media/${match[1]}`;
  }
  return raw;
}

export function extractAvatarStorageKey(avatarUrl?: string | null): string | null {
  if (!avatarUrl) return null;
  const match = /(?:^|\/)(avatars\/[a-zA-Z0-9_-]{6,80}\/[0-9a-f-]{36}\.(?:png|jpg|jpeg|webp))$/i.exec(
    avatarUrl.trim()
  );
  if (match) return match[1];
  return null;
}

export async function saveExportArchive(
  userId: string,
  filename: string,
  buffer: Buffer,
  contentType: string
): Promise<string> {
  const safeUserId = userId.replace(/[^a-zA-Z0-9-]/g, '');
  const safeName = path.basename(filename).replace(/[^a-zA-Z0-9._-]/g, '_');
  const storageKey = `exports/${safeUserId}/${Date.now()}_${safeName}`;
  await putObjectToStorage(storageKey, buffer, contentType);
  return storageKey;
}

export async function saveDigitalSealToR2(userId: string, svgText: string): Promise<string> {
  const safeUserId = userId.replace(/[^a-zA-Z0-9-]/g, '');
  const key = `seals/${safeUserId}/selo_operacao_auditada_ia.svg`;
  await putObjectToStorage(key, Buffer.from(svgText, 'utf-8'), 'image/svg+xml; charset=utf-8');
  return key;
}
