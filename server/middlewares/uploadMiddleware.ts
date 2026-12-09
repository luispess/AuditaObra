import multer from 'multer';
import { Request, Response, NextFunction } from 'express';
import { XMLParser } from 'fast-xml-parser';

const MAX_FILE_SIZE_BYTES = 20 * 1024 * 1024; // 20 MB

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'application/pdf',
  'application/x-pdf',
  'application/acrobat',
  'applications/vnd.pdf',
  'text/pdf',
  'application/xml',
  'text/xml',
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    const lowerName = file.originalname.toLowerCase();
    const isXmlExt = lowerName.endsWith('.xml');
    const isPdfExt = lowerName.endsWith('.pdf');
    const isImageExt =
      lowerName.endsWith('.jpg') ||
      lowerName.endsWith('.jpeg') ||
      lowerName.endsWith('.png') ||
      lowerName.endsWith('.webp');
    const isGenericMime = !file.mimetype || file.mimetype === 'application/octet-stream' || file.mimetype === 'binary/octet-stream';

    if (
      ALLOWED_MIME_TYPES.has(file.mimetype) ||
      (isXmlExt && (file.mimetype === 'text/plain' || isGenericMime)) ||
      (isPdfExt && isGenericMime) ||
      (isImageExt && isGenericMime)
    ) {
      cb(null, true);
    } else {
      cb(new Error('Tipo de arquivo não permitido. Envie imagem (JPG, PNG, WEBP), PDF ou XML de NF-e.'));
    }
  },
});

const rawUploadSingle = upload.single('file');

export function uploadSingleFile(req: Request, res: Response, next: NextFunction): void {
  rawUploadSingle(req, res, (err: unknown) => {
    if (!err) {
      next();
      return;
    }
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        res.status(400).json({ error: 'O arquivo excede o limite máximo de 20 MB.' });
        return;
      }
      res.status(400).json({ error: `Erro no envio do arquivo: ${err.message}` });
      return;
    }
    const message = err instanceof Error ? err.message : 'Arquivo inválido.';
    res.status(400).json({ error: message });
  });
}

/**
 * Validates magic bytes for binary files and strips/blocks XXE in XML files.
 */
export function sanitizeUploadedFile(req: Request, res: Response, next: NextFunction): void {
  const file = req.file;
  if (!file) {
    next();
    return;
  }

  if (file.size === 0 || file.size > MAX_FILE_SIZE_BYTES) {
    res.status(400).json({ error: 'Arquivo vazio ou acima do limite permitido de 20 MB.' });
    return;
  }

  const lowerName = file.originalname.toLowerCase();
  const buf = file.buffer;

  // Magic-byte verification for images and PDFs (spec allows %PDF- within first 1024 bytes)
  if (file.mimetype.includes('pdf') || lowerName.endsWith('.pdf')) {
    const headerSlice = buf.subarray(0, 1024).toString('latin1');
    if (!headerSlice.includes('%PDF-')) {
      res.status(400).json({ error: 'Assinatura de arquivo PDF inválida. Verifique se o arquivo é um PDF real.' });
      return;
    }
    file.mimetype = 'application/pdf';
  } else if (file.mimetype === 'image/png' || lowerName.endsWith('.png')) {
    const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
    if (!buf.subarray(0, 4).equals(pngSig)) {
      res.status(400).json({ error: 'Assinatura de imagem PNG inválida.' });
      return;
    }
    file.mimetype = 'image/png';
  } else if (file.mimetype === 'image/jpeg' || file.mimetype === 'image/jpg' || lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')) {
    if (buf[0] !== 0xff || buf[1] !== 0xd8) {
      res.status(400).json({ error: 'Assinatura de imagem JPEG inválida.' });
      return;
    }
    file.mimetype = 'image/jpeg';
  } else if (file.mimetype === 'image/webp' || lowerName.endsWith('.webp')) {
    if (buf.subarray(0, 4).toString('ascii') !== 'RIFF' || buf.subarray(8, 12).toString('ascii') !== 'WEBP') {
      res.status(400).json({ error: 'Assinatura de imagem WEBP inválida.' });
      return;
    }
    file.mimetype = 'image/webp';
  } else if (file.mimetype.includes('xml') || lowerName.endsWith('.xml')) {
    const xmlText = buf.toString('utf-8');
    // Strict XXE protection: reject any DOCTYPE, ENTITY, SYSTEM, or PUBLIC declarations
    if (/<!\s*(DOCTYPE|ENTITY)\b/i.test(xmlText) || /\bSYSTEM\s+["']/i.test(xmlText)) {
      res.status(400).json({
        error: 'XML bloqueado pela proteção XXE: declarações DOCTYPE ou ENTITY externas não são permitidas.',
      });
      return;
    }

    try {
      const parser = new XMLParser({
        ignoreAttributes: false,
        processEntities: false,
        allowBooleanAttributes: true,
      });
      const parsed = parser.parse(xmlText);
      (req as Request & { parsedXml?: Record<string, unknown> }).parsedXml = parsed;
    } catch {
      res.status(400).json({ error: 'Arquivo XML malformado.' });
      return;
    }
  }

  next();
}
