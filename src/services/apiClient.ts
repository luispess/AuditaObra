let inMemoryAuthToken: string | null = null;
let unauthorizedHandler: (() => void) | null = null;

const ENV_API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');
const STORAGE_API_BASE_KEY = 'auditaobra_api_base';

export function isNativeAndroidApp(): boolean {
  if (typeof window === 'undefined') return false;
  const proto = window.location.protocol;
  const host = window.location.hostname;
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  if (cap?.isNativePlatform?.()) return true;
  return proto === 'capacitor:' || (proto === 'https:' && host === 'localhost');
}

export function getApiBaseUrl(): string {
  if (typeof window !== 'undefined' && isNativeAndroidApp()) {
    try {
      const saved = window.localStorage.getItem(STORAGE_API_BASE_KEY)?.trim().replace(/\/+$/, '');
      if (saved) return saved;
    } catch {
      // ignore storage errors
    }
  }
  return ENV_API_BASE_URL;
}

export function setApiBaseUrl(nextUrl: string): void {
  if (typeof window === 'undefined') return;
  const cleaned = nextUrl.trim().replace(/\/+$/, '');
  if (cleaned) {
    window.localStorage.setItem(STORAGE_API_BASE_KEY, cleaned);
  } else {
    window.localStorage.removeItem(STORAGE_API_BASE_KEY);
  }
}

export function resolveApiUrl(url: string): string {
  const base = getApiBaseUrl();
  if (/^https?:\/\//i.test(url) || !base) {
    return url;
  }
  return `${base}${url.startsWith('/') ? url : `/${url}`}`;
}

export function setAuthToken(token: string | null): void {
  inMemoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryAuthToken;
}

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

function buildAuthHeaders(existing?: HeadersInit): Record<string, string> {
  const result: Record<string, string> = {};
  if (existing instanceof Headers) {
    existing.forEach((v, k) => {
      result[k] = v;
    });
  } else if (Array.isArray(existing)) {
    for (const [k, v] of existing) {
      result[k] = v;
    }
  } else if (existing) {
    Object.assign(result, existing);
  }

  if (inMemoryAuthToken) {
    result.Authorization = `Bearer ${inMemoryAuthToken}`;
  }
  return result;
}

async function resilientFetch(url: string, options?: RequestInit): Promise<Response> {
  const targetUrl = resolveApiUrl(url);
  const isCrossOrigin =
    /^https?:\/\//i.test(targetUrl) &&
    typeof window !== 'undefined' &&
    !targetUrl.startsWith(window.location.origin);

  const fetchOpts: RequestInit = {
    ...options,
    credentials: isCrossOrigin ? 'include' : 'same-origin',
  };

  try {
    return await fetch(targetUrl, fetchOpts);
  } catch (firstErr) {
    // Retry once after brief pause in case the server just restarted or proxy hiccupped
    await new Promise((r) => setTimeout(r, 400));
    try {
      return await fetch(targetUrl, fetchOpts);
    } catch (secondErr) {
      const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
      if (!isOnline) {
        throw new Error('Sem conexão com a internet. Verifique sua rede e tente novamente.');
      }
      const rawMsg = secondErr instanceof Error ? secondErr.message : String(firstErr);
      if (/failed to fetch|networkerror|load failed/i.test(rawMsg)) {
        throw new Error(
          'Não foi possível conectar ao servidor da API. Recarregue a página ou tente entrar com sua conta Google.'
        );
      }
      throw secondErr;
    }
  }
}

export async function apiRequest<T>(url: string, options?: RequestInit): Promise<T> {
  const headers = buildAuthHeaders(options?.headers);
  if (!(options?.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await resilientFetch(url, {
    ...options,
    headers,
  });

  if (res.status === 401 && unauthorizedHandler && !url.startsWith('/api/auth/')) {
    unauthorizedHandler();
  }

  const rawText = await res.text();
  const contentType = res.headers.get('content-type') || '';
  const looksLikeHtml = contentType.includes('text/html') || /^\s*<!doctype|^\s*<html/i.test(rawText);

  if (!res.ok) {
    let message = `Erro HTTP ${res.status}`;
    if (looksLikeHtml) {
      if (rawText.includes('__cookie_check') || rawText.includes('_aistudio-iframe')) {
        message = 'Sessão do preview expirada. Recarregue a página para renovar a autenticação.';
      } else {
        message = `O servidor retornou uma resposta inesperada (HTTP ${res.status}). Recarregue a página e tente novamente.`;
      }
    } else if (rawText) {
      try {
        const errBody = JSON.parse(rawText) as { error?: string };
        if (errBody.error) message = errBody.error;
      } catch {
        message = rawText.slice(0, 180);
      }
    }
    throw new Error(message);
  }

  if (looksLikeHtml) {
    if (rawText.includes('__cookie_check') || rawText.includes('_aistudio-iframe')) {
      throw new Error('Sessão do preview expirada. Recarregue a página para renovar a autenticação.');
    }
    throw new Error('O servidor retornou HTML em vez de JSON. Atualize a página e tente novamente.');
  }

  try {
    return JSON.parse(rawText) as T;
  } catch {
    throw new Error('Resposta inválida do servidor (formato não JSON).');
  }
}

export async function downloadBlob(url: string, fallbackFilename: string, options?: RequestInit): Promise<void> {
  const headers = buildAuthHeaders(options?.headers);
  const res = await fetch(resolveApiUrl(url), {
    ...options,
    headers,
  });

  if (res.status === 401 && unauthorizedHandler) {
    unauthorizedHandler();
  }

  if (!res.ok) {
    let message = `Erro ao baixar arquivo (${res.status})`;
    try {
      const rawText = await res.text();
      const contentType = res.headers.get('content-type') || '';
      const looksLikeHtml = contentType.includes('text/html') || /^\s*<!doctype|^\s*<html/i.test(rawText);
      if (!looksLikeHtml && rawText) {
        const errBody = JSON.parse(rawText) as { error?: string };
        if (errBody.error) message = errBody.error;
      }
    } catch {
      // ignore
    }
    throw new Error(message);
  }

  const blob = await res.blob();
  const disposition = res.headers.get('Content-Disposition') || '';
  const match = disposition.match(/filename="?([^";]+)"?/i);
  const filename = match?.[1] || fallbackFilename;

  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(objectUrl);
}

export async function fetchAuthenticatedBlobUrl(
  url: string
): Promise<{ objectUrl: string; contentType: string; sizeBytes: number }> {
  const headers = buildAuthHeaders();
  const res = await fetch(resolveApiUrl(url), { headers });

  if (res.status === 401 && unauthorizedHandler) {
    unauthorizedHandler();
  }

  if (!res.ok) {
    let message = `Erro ao buscar arquivo no R2 (${res.status})`;
    try {
      const rawText = await res.text();
      if (rawText) {
        const parsed = JSON.parse(rawText) as { error?: string };
        if (parsed.error) message = parsed.error;
      }
    } catch {
      // ignore
    }
    throw new Error(message);
  }

  const blob = await res.blob();
  const contentType = res.headers.get('content-type') || blob.type || 'application/octet-stream';
  return {
    objectUrl: URL.createObjectURL(blob),
    contentType,
    sizeBytes: blob.size,
  };
}

export async function fetchAuthenticatedText(url: string): Promise<string> {
  const headers = buildAuthHeaders();
  const res = await fetch(resolveApiUrl(url), { headers });
  if (res.status === 401 && unauthorizedHandler) {
    unauthorizedHandler();
  }
  if (!res.ok) {
    throw new Error(`Falha ao carregar conteúdo (${res.status})`);
  }
  return res.text();
}

export async function apiUpload<T>(url: string, formData: FormData): Promise<T> {
  return apiRequest<T>(url, {
    method: 'POST',
    body: formData,
  });
}

export const downloadAuthenticatedFile = downloadBlob;
