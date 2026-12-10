import multer from 'multer';
import { Request, Response, NextFunction } from 'express';
import { XMLParser } from 'fast-xml-parser';

const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB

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
  'application/zip',
  'application/x-zip-compressed',
  'application/x-zip',
  'multipart/x-zip',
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
    const isZipExt = lowerName.endsWith('.zip');
    const isImageExt =
      lowerName.endsWith('.jpg') ||
      lowerName.endsWith('.jpeg') ||
      lowerName.endsWith('.png') ||
      lowerName.endsWith('.webp');
    const isGenericMime =
      !file.mimetype ||
      file.mimetype === 'application/octet-stream' ||
      file.mimetype === 'binary/octet-stream';

    if (
      ALLOWED_MIME_TYPES.has(file.mimetype) ||
      (isXmlExt && (file.mimetype === 'text/plain' || isGenericMime)) ||
      (isPdfExt && isGenericMime) ||
      (isZipExt && isGenericMime) ||
      (isImageExt && isGenericMime)
    ) {
      cb(null, true);
    } else {
      cb(
        new Error(
          'Tipo de arquivo não permitido. Envie PDF, imagem (JPG, PNG, WEBP), ZIP ou XML de NF-e.'
        )
      );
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
        res.status(400).json({ error: 'O arquivo excede o limite máximo de 25 MB.' });
        return;
      }
      res.status(400).json({ error: `Erro no envio do arquivo: ${err.message}` });
      return;
    }
    const message = err instanceof Error ? err.message : 'Arquivo inválido.';
    res.status(400).json({ error: message });
  });
}

export function validateSingleBufferMagic(
  buf: Buffer,
  mimeType: string,
  filename: string
): { ok: true; normalizedMime: string; parsedXml?: Record<string, unknown> } | { ok: false; error: string } {
  const lowerName = filename.toLowerCase();

  if (mimeType.includes('pdf') || lowerName.endsWith('.pdf')) {
    const headerSlice = buf.subarray(0, 1024).toString('latin1');
    if (!headerSlice.includes('%PDF-')) {
      return { ok: false, error: 'Assinatura de arquivo PDF inválida. Verifique se o arquivo é um PDF real.' };
    }
    return { ok: true, normalizedMime: 'application/pdf' };
  }

  if (mimeType === 'image/png' || lowerName.endsWith('.png')) {
    const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
    if (!buf.subarray(0, 4).equals(pngSig)) {
      return { ok: false, error: 'Assinatura de imagem PNG inválida.' };
    }
    return { ok: true, normalizedMime: 'image/png' };
  }

  if (
    mimeType === 'image/jpeg' ||
    mimeType === 'image/jpg' ||
    lowerName.endsWith('.jpg') ||
    lowerName.endsWith('.jpeg')
  ) {
    if (buf[0] !== 0xff || buf[1] !== 0xd8) {
      return { ok: false, error: 'Assinatura de imagem JPEG inválida.' };
    }
    return { ok: true, normalizedMime: 'image/jpeg' };
  }

  if (mimeType === 'image/webp' || lowerName.endsWith('.webp')) {
    if (buf.subarray(0, 4).toString('ascii') !== 'RIFF' || buf.subarray(8, 12).toString('ascii') !== 'WEBP') {
      return { ok: false, error: 'Assinatura de imagem WEBP inválida.' };
    }
    return { ok: true, normalizedMime: 'image/webp' };
  }

  if (mimeType.includes('zip') || lowerName.endsWith('.zip')) {
    const isPkZip =
      buf.length >= 4 &&
      buf[0] === 0x50 &&
      buf[1] === 0x4b &&
      ((buf[2] === 0x03 && buf[3] === 0x04) ||
        (buf[2] === 0x05 && buf[3] === 0x06) ||
        (buf[2] === 0x07 && buf[3] === 0x08));
    if (!isPkZip) {
      return { ok: false, error: 'Assinatura de arquivo ZIP inválida.' };
    }
    return { ok: true, normalizedMime: 'application/zip' };
  }

  if (mimeType.includes('xml') || lowerName.endsWith('.xml')) {
    const xmlText = buf.toString('utf-8');
    if (/<!\s*(DOCTYPE|ENTITY)\b/i.test(xmlText) || /\bSYSTEM\s+["']/i.test(xmlText)) {
      return {
        ok: false,
        error: 'XML bloqueado pela proteção XXE: declarações DOCTYPE ou ENTITY externas não são permitidas.',
      };
    }
    try {
      const parser = new XMLParser({
        ignoreAttributes: false,
        processEntities: false,
        allowBooleanAttributes: true,
      });
      const parsed = parser.parse(xmlText) as Record<string, unknown>;
      return { ok: true, normalizedMime: 'application/xml', parsedXml: parsed };
    } catch {
      return { ok: false, error: 'Arquivo XML malformado.' };
    }
  }

  return { ok: false, error: 'Tipo de arquivo não suportado.' };
}

/**
 * Validates magic bytes for binary files (PDF, PNG, JPEG, WEBP, ZIP) and strips/blocks XXE in XML files.
 */
export function sanitizeUploadedFile(req: Request, res: Response, next: NextFunction): void {
  const file = req.file;
  if (!file) {
    next();
    return;
  }

  if (file.size === 0 || file.size > MAX_FILE_SIZE_BYTES) {
    res.status(400).json({ error: 'Arquivo vazio ou acima do limite permitido de 25 MB.' });
    return;
  }

  const check = validateSingleBufferMagic(file.buffer, file.mimetype, file.originalname);
  if (!check.ok) {
    res.status(400).json({ error: check.error });
    return;
  }

  file.mimetype = check.normalizedMime;
  if (check.parsedXml) {
    (req as Request & { parsedXml?: Record<string, unknown> }).parsedXml = check.parsedXml;
  }

  next();
}
