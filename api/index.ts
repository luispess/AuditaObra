import type { IncomingMessage, ServerResponse } from 'http';
import { getApiApp } from '../server/app.ts';

export default function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.url) {
    try {
      const parsed = new URL(req.url, 'http://localhost');
      const apiPath = parsed.searchParams.get('__api_path');
      if (apiPath !== null) {
        parsed.searchParams.delete('__api_path');
        const cleanSubPath = apiPath.replace(/^\/+/, '');
        const remainingQuery = parsed.searchParams.toString();
        req.url = `/api/${cleanSubPath}${remainingQuery ? `?${remainingQuery}` : ''}`;
      }
    } catch {
      // keep original req.url if URL parsing fails
    }
  }

  const app = getApiApp();
  return app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1]);
}
