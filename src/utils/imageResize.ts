const IMAGE_EXT_REGEX = /\.(png|jpe?g|webp|gif|bmp|avif|heic|heif)$/i;

type DetectedFormat = 'png' | 'jpeg' | 'webp' | 'gif' | 'bmp' | 'heic' | 'unknown';

async function detectImageFormatFromBytes(file: File): Promise<DetectedFormat> {
  try {
    const header = new Uint8Array(await file.slice(0, 16).arrayBuffer());
    if (
      header.length >= 4 &&
      header[0] === 0x89 &&
      header[1] === 0x50 &&
      header[2] === 0x4e &&
      header[3] === 0x47
    ) {
      return 'png';
    }
    if (header.length >= 3 && header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff) {
      return 'jpeg';
    }
    if (
      header.length >= 12 &&
      header[0] === 0x52 &&
      header[1] === 0x49 &&
      header[2] === 0x46 &&
      header[3] === 0x46 &&
      header[8] === 0x57 &&
      header[9] === 0x45 &&
      header[10] === 0x42 &&
      header[11] === 0x50
    ) {
      return 'webp';
    }
    if (header.length >= 4 && header[0] === 0x47 && header[1] === 0x49 && header[2] === 0x46) {
      return 'gif';
    }
    if (header.length >= 2 && header[0] === 0x42 && header[1] === 0x4d) {
      return 'bmp';
    }
    if (
      header.length >= 12 &&
      header[4] === 0x66 &&
      header[5] === 0x74 &&
      header[6] === 0x79 &&
      header[7] === 0x70
    ) {
      const brand = String.fromCharCode(header[8], header[9], header[10], header[11]).toLowerCase();
      if (['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1'].includes(brand)) {
        return 'heic';
      }
    }
  } catch {
    // Ignore header read failures
  }
  return 'unknown';
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Não foi possível ler o arquivo de imagem.'));
      }
    };
    reader.onerror = () => reject(new Error('Erro ao ler a imagem selecionada.'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Não foi possível decodificar a imagem selecionada.'));
    img.src = src;
  });
}

function normalizeDataUrlMime(dataUrl: string, detected: DetectedFormat): string {
  const cleanMime =
    detected === 'png'
      ? 'image/png'
      : detected === 'webp'
      ? 'image/webp'
      : detected === 'jpeg'
      ? 'image/jpeg'
      : null;

  const base64Idx = dataUrl.indexOf(';base64,');
  if (base64Idx === -1) return dataUrl;

  const payload = dataUrl.slice(base64Idx + 8).replace(/\s+/g, '');
  if (cleanMime) {
    return `data:${cleanMime};base64,${payload}`;
  }
  const prefix = dataUrl.slice(0, base64Idx).replace(/^data:image\/pjpeg/i, 'data:image/jpeg');
  return `${prefix};base64,${payload}`;
}

function renderDrawableToDataUrl(
  source: CanvasImageSource,
  origW: number,
  origH: number,
  maxDimension: number
): string {
  if (!origW || !origH) {
    throw new Error('Dimensões da imagem inválidas.');
  }

  const scale = Math.min(1, maxDimension / Math.max(origW, origH));
  const targetW = Math.max(1, Math.round(origW * scale));
  const targetH = Math.max(1, Math.round(origH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas indisponível para redimensionamento.');
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(source, 0, 0, targetW, targetH);

  let result = canvas.toDataURL('image/jpeg', 0.86);
  if (result.length > 600_000) {
    result = canvas.toDataURL('image/jpeg', 0.72);
  }
  if (result.length > 1_200_000) {
    result = canvas.toDataURL('image/jpeg', 0.58);
  }
  return result;
}

/**
 * Accepts any device photo (up to 15 MB), resizes/compresses it via createImageBitmap
 * or DataURL/Blob fallback to a crisp max 512px JPEG ready for preview and R2 upload.
 */
export async function resizeImageFileToDataUrl(
  file: File,
  maxDimension = 512
): Promise<string> {
  if (file.size === 0) {
    throw new Error('O arquivo de imagem selecionado está vazio.');
  }

  if (file.size > 15 * 1024 * 1024) {
    throw new Error('A foto selecionada excede 15 MB. Escolha uma imagem menor.');
  }

  const detected = await detectImageFormatFromBytes(file);
  const looksLikeImage =
    detected !== 'unknown' ||
    file.type.startsWith('image/') ||
    IMAGE_EXT_REGEX.test(file.name);

  if (!looksLikeImage) {
    throw new Error('Selecione um arquivo de imagem válido (JPG, PNG ou WEBP).');
  }

  // 1. Try createImageBitmap first (handles EXIF orientation & avoids blob URL CSP issues)
  if (typeof createImageBitmap === 'function') {
    let bitmap: ImageBitmap | null = null;
    try {
      bitmap = await createImageBitmap(file);
      return renderDrawableToDataUrl(bitmap, bitmap.width, bitmap.height, maxDimension);
    } catch {
      // Continue to DataURL / ObjectURL decoders
    } finally {
      bitmap?.close();
    }
  }

  // 2. Try FileReader -> DataURL -> HTMLImageElement (works inside sandboxed iframes & Android WebViews)
  let rawDataUrl: string | null = null;
  try {
    rawDataUrl = await readFileAsDataUrl(file);
    const img = await loadImageElement(rawDataUrl);
    return renderDrawableToDataUrl(
      img,
      img.naturalWidth || img.width,
      img.naturalHeight || img.height,
      maxDimension
    );
  } catch {
    // Continue to ObjectURL fallback
  }

  // 3. Try Blob ObjectURL -> HTMLImageElement
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);
    return renderDrawableToDataUrl(
      img,
      img.naturalWidth || img.width,
      img.naturalHeight || img.height,
      maxDimension
    );
  } catch {
    // 4. Final fallback: send normalized raw DataURL if binary matches PNG/JPEG/WEBP and <= 2 MB
    if (
      file.size <= 2 * 1024 * 1024 &&
      (detected === 'png' || detected === 'jpeg' || detected === 'webp')
    ) {
      const dataUrl = rawDataUrl ?? (await readFileAsDataUrl(file));
      return normalizeDataUrlMime(dataUrl, detected);
    }

    if (detected === 'heic' || /\.heic$|\.heif$/i.test(file.name)) {
      throw new Error(
        'Formato HEIC/HEIF não é compatível com este navegador. Envie uma imagem JPG, PNG ou WEBP.'
      );
    }

    throw new Error('Não foi possível processar esta imagem. Tente escolher uma foto JPG ou PNG.');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
