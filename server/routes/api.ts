import { Router } from 'express';
import multer from 'multer';
import { sessionMiddleware } from '../middlewares/sessionMiddleware.ts';
import { sanitizeUploadedFile, uploadSingleFile } from '../middlewares/uploadMiddleware.ts';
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
  logoutUser,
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
  updateUserProfile,
} from '../controllers/profileController.ts';

const audioUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
});

export const apiRouter = Router();

// Public OTP Auth Routes
apiRouter.post('/auth/otp/request', requestOtp);
apiRouter.post('/auth/otp/verify', verifyOtp);

// Strict Bearer Token Authentication Barrier
apiRouter.use(sessionMiddleware);

// Protected Auth & Profile Routes
apiRouter.get('/auth/me', getMe);
apiRouter.post('/auth/logout', logoutUser);
apiRouter.get('/profile', getUserProfile);
apiRouter.put('/profile', updateUserProfile);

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
