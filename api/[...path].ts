import type { IncomingMessage, ServerResponse } from 'http';
import { getApiApp } from '../server/app.ts';

export default function handler(req: IncomingMessage, res: ServerResponse) {
  const app = getApiApp();
  return app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1]);
}
