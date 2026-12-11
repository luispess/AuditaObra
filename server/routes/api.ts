import fs from 'fs';
import path from 'path';
import { Router } from 'express';
import multer from 'multer';
import { sessionMiddleware } from '../middlewares/sessionMiddleware.ts';
import { sanitizeUploadedFile, uploadSingleFile } from '../middlewares/uploadMiddleware.ts';
import {
  extractAvatarStorageKey,
  getObjectFromStorage,
  headObjectInStorage,
  inferContentTypeFromKey,
  isUserOwnedStorageKey,
  listUserObjectsInStorage,
  verifyR2Connection,
} from '../config/storage.ts';
import {
  createProject,
  exportClosingPackage,
  getDashboardSummary,
} from '../controllers/dashboardController.ts';
import {
  addReceiptComment,
  downloadReceiptDocument,
  getReceiptByUuid,
  listReceipts,
  updateReceiptData,
  updateReceiptStatus,
  uploadReceipt,
  verifyReceiptDocumentInR2,
} from '../controllers/receiptsController.ts';
import {
  exportForensicLog,
  getAuditAlerts,
  resolveAuditAlert,
  runAuditScan,
  updateAuditRules,
} from '../controllers/auditController.ts';
import {
  exportAssistantDocument,
  generateAssistantDocument,
  getAssistantHistory,
  sendAssistantMessage,
  transcribeAssistantAudio,
} from '../controllers/assistantController.ts';
import {
  getMe,
  loginWithGoogleBackend,
  loginWithPassword,
  logoutUser,
  registerUser,
  requestOtp,
  verifyOtp,
} from '../controllers/authController.ts';
import {
  createReferral,
  downloadDigitalSeal,
  getGamificationProfile,
} from '../controllers/gamificationController.ts';
import {
  getUserProfile,
  updateUserPassword,
  updateUserProfile,
} from '../controllers/profileController.ts';

const audioUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
});

export const apiRouter = Router();

// Public Auth Routes
apiRouter.post('/auth/login', loginWithPassword);
apiRouter.post('/auth/google', loginWithGoogleBackend);
apiRouter.post('/auth/otp/request', requestOtp);
apiRouter.post('/auth/otp/verify', verifyOtp);
apiRouter.post('/auth/register', registerUser);

// Public Android APK Distribution Routes (fixed verified build path)
const COMPILED_APK_PATH = path.resolve(
  process.cwd(),
  'android',
  'app',
  'build',
  'outputs',
  'apk',
  'debug',
  'app-debug.apk'
);

apiRouter.get('/android/apk/info', (_req, res) => {
  try {
    if (!fs.existsSync(COMPILED_APK_PATH)) {
      res.json({ available: false });
      return;
    }
    const stat = fs.statSync(COMPILED_APK_PATH);
    const mb = (stat.size / (1024 * 1024)).toFixed(2);
    res.json({
      available: true,
      fileName: 'AuditaObra-Android.apk',
      packageId: 'br.com.auditaobra.app',
      versionName: '1.0',
      sizeBytes: stat.size,
      sizeLabel: `${mb} MB`,
      downloadUrl: '/api/android/apk/download',
    });
  } catch {
    res.json({ available: false });
  }
});

apiRouter.get('/android/apk/download', (_req, res) => {
  if (!fs.existsSync(COMPILED_APK_PATH)) {
    res.status(404).json({ error: 'APK Android ainda não foi compilado neste servidor.' });
    return;
  }
  res.setHeader('Content-Type', 'application/vnd.android.package-archive');
  res.setHeader('Content-Disposition', 'attachment; filename="AuditaObra-Android.apk"');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.sendFile(COMPILED_APK_PATH);
});

// Public Project Source Code ZIP Distribution Routes
const PROJECT_ZIP_PATH = path.resolve(
  process.cwd(),
  'public',
  'AuditaObra-projeto-completo.zip'
);

apiRouter.get('/project/zip/info', (_req, res) => {
  try {
    if (!fs.existsSync(PROJECT_ZIP_PATH)) {
      res.json({ available: false });
      return;
    }
    const stat = fs.statSync(PROJECT_ZIP_PATH);
    const mb = (stat.size / (1024 * 1024)).toFixed(2);
    res.json({
      available: true,
      fileName: 'AuditaObra-projeto-completo.zip',
      sizeBytes: stat.size,
      sizeLabel: `${mb} MB`,
      downloadUrl: '/api/project/zip/download',
    });
  } catch {
    res.json({ available: false });
  }
});

apiRouter.get('/project/zip/download', (_req, res) => {
  if (!fs.existsSync(PROJECT_ZIP_PATH)) {
    res.status(404).json({ error: 'Arquivo ZIP do projeto ainda não foi gerado.' });
    return;
  }
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', 'attachment; filename="AuditaObra-projeto-completo.zip"');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.sendFile(PROJECT_ZIP_PATH);
});

// Public Avatar Media Proxy (streams validated R2 avatar images for <img> elements)
apiRouter.get('/media/avatars/:userId/:fileName', async (req, res) => {
  const { userId, fileName } = req.params;
  if (
    !/^[0-9a-f-]{36}$/i.test(userId) ||
    !/^[0-9a-f-]{36}\.(png|jpg|jpeg|webp)$/i.test(fileName)
  ) {
    res.status(400).json({ error: 'Identificador de imagem inválido.' });
    return;
  }

  try {
    const obj = await getObjectFromStorage(`avatars/${userId}/${fileName}`);
    if (!obj) {
      res.status(404).json({ error: 'Imagem não encontrada.' });
      return;
    }

    const ext = fileName.split('.').pop()?.toLowerCase();
    const safeMime =
      ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';

    res.setHeader('Content-Type', safeMime);
    res.setHeader('Cache-Control', 'public, max-age=86400, immutable');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(obj.buffer);
  } catch {
    res.status(500).json({ error: 'Falha ao carregar imagem do armazenamento.' });
  }
});

// Strict Bearer Token Authentication Barrier
apiRouter.use(sessionMiddleware);

// Protected Auth, Storage & Profile Routes
apiRouter.get('/auth/me', getMe);
apiRouter.post('/auth/logout', logoutUser);
apiRouter.get('/storage/status', async (req, res) => {
  try {
    const [conn, overview] = await Promise.all([
      verifyR2Connection(),
      listUserObjectsInStorage(req.currentUser!.id),
    ]);
    res.json({
      provider: overview.provider,
      r2Active: overview.r2Active,
      bucketConfigured: Boolean(overview.bucketName),
      bucketVerified: conn.connected,
      bucketName: overview.bucketName,
      totalObjects: overview.totalObjects,
      totalBytes: overview.totalBytes,
      counts: overview.counts,
      error: conn.error,
    });
  } catch (err) {
    res.status(500).json({
      provider: 'cloudflare_r2',
      r2Active: false,
      bucketVerified: false,
      error: err instanceof Error ? err.message : 'Erro ao consultar status do Cloudflare R2.',
    });
  }
});

apiRouter.get('/storage/r2/overview', async (req, res) => {
  try {
    const userId = req.currentUser!.id;
    const avatarKey = extractAvatarStorageKey(req.currentUser!.avatar_url) || '';
    const [overview, avatarHead] = await Promise.all([
      listUserObjectsInStorage(userId),
      headObjectInStorage(avatarKey),
    ]);
    res.json({ overview, avatarHead });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Falha ao listar arquivos no Cloudflare R2.',
    });
  }
});

apiRouter.get('/storage/r2/object', async (req, res) => {
  const userId = req.currentUser!.id;
  const rawKey = typeof req.query.key === 'string' ? req.query.key.trim() : '';
  const inline = req.query.inline === '1';

  if (!rawKey || !isUserOwnedStorageKey(userId, rawKey)) {
    res.status(403).json({ error: 'Acesso negado ou chave de objeto R2 inválida.' });
    return;
  }

  try {
    const obj = await getObjectFromStorage(rawKey);
    if (!obj) {
      res.status(404).json({ error: 'Objeto não encontrado no Cloudflare R2.' });
      return;
    }

    const fileName = path.basename(rawKey).replace(/"/g, '') || 'arquivo';
    const contentType = obj.contentType || inferContentTypeFromKey(rawKey);
    const safeInlineTypes = new Set([
      'image/png',
      'image/jpeg',
      'image/webp',
      'application/pdf',
      'application/json; charset=utf-8',
      'text/plain; charset=utf-8',
      'application/xml; charset=utf-8',
    ]);
    const disposition = inline && safeInlineTypes.has(contentType) ? 'inline' : 'attachment';

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `${disposition}; filename="${fileName}"`);
    res.send(obj.buffer);
  } catch {
    res.status(500).json({ error: 'Falha ao buscar objeto no Cloudflare R2.' });
  }
});

apiRouter.get('/profile', getUserProfile);
apiRouter.put('/profile', updateUserProfile);
apiRouter.put('/profile/password', updateUserPassword);

// Dashboard & Projects
apiRouter.get('/dashboard/summary', getDashboardSummary);
apiRouter.post('/projects', createProject);
apiRouter.post('/closing/export', exportClosingPackage);

// Receipts
apiRouter.get('/receipts', listReceipts);
apiRouter.post('/receipts/upload', uploadSingleFile, sanitizeUploadedFile, uploadReceipt);
apiRouter.get('/receipts/:uuid', getReceiptByUuid);
apiRouter.patch('/receipts/:uuid', updateReceiptData);
apiRouter.patch('/receipts/:uuid/status', updateReceiptStatus);
apiRouter.post('/receipts/:uuid/comments', addReceiptComment);
apiRouter.get('/receipts/:uuid/documents/:docId', downloadReceiptDocument);
apiRouter.get('/receipts/:uuid/documents/:docId/download', downloadReceiptDocument);
apiRouter.get('/receipts/:uuid/documents/:docId/verify', verifyReceiptDocumentInR2);

// Forensic Audit
apiRouter.get('/audit/alerts', getAuditAlerts);
apiRouter.post('/audit/scan', runAuditScan);
apiRouter.post('/audit/alerts/:uuid/resolve', resolveAuditAlert);
apiRouter.put('/audit/rules', updateAuditRules);
apiRouter.get('/audit/export-log', exportForensicLog);

// AI Writing Assistant
apiRouter.post('/assistant/generate', generateAssistantDocument);
apiRouter.post('/assistant/audio', audioUpload.single('audio'), transcribeAssistantAudio);
apiRouter.post('/assistant/send', sendAssistantMessage);
apiRouter.get('/assistant/history', getAssistantHistory);
apiRouter.post('/assistant/export-pdf', exportAssistantDocument);

// Gamification & Referrals
apiRouter.get('/gamification/profile', getGamificationProfile);
apiRouter.post('/gamification/referrals', createReferral);
apiRouter.get('/gamification/seal', downloadDigitalSeal);
