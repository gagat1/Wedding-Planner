import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApiApp } from '../server.ts';
import { refreshDatabaseFromSupabaseIfStale } from '../server/store.ts';
import { flushSupabaseSyncAndTakeError } from '../server/supabase.ts';

export const config = {
  api: {
    bodyParser: false,
  },
};

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const rawUrl = req.url || '/api/health';
  if (!rawUrl.startsWith('/api')) {
    req.url = `/api${rawUrl.startsWith('/') ? '' : '/'}${rawUrl}`;
  }

  const app = await createApiApp();
  await refreshDatabaseFromSupabaseIfStale();

  const origEnd = res.end.bind(res) as (...args: unknown[]) => ServerResponse;
  let flushed = false;

  res.end = ((...args: unknown[]) => {
    if (flushed) {
      return origEnd(...args);
    }
    flushed = true;
    void flushSupabaseSyncAndTakeError()
      .catch((err: unknown) => (err instanceof Error ? err : new Error(String(err))))
      .then((syncErr) => {
        // A write that did not reach Supabase would vanish on the next request
        // (state is reloaded from Supabase), so fail this one loudly instead.
        if (syncErr && !res.headersSent && res.statusCode < 400) {
          console.error('Supabase write failed for', req.method, req.url, syncErr);
          const body = JSON.stringify({
            error: 'Perubahan gagal disimpan ke database.',
            detail: syncErr.message,
            path: `${req.method} ${(req.url || '').split('?')[0]}`,
          });
          res.statusCode = 500;
          res.removeHeader('ETag');
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Content-Length', Buffer.byteLength(body));
          origEnd(body);
          return;
        }
        origEnd(...args);
      });
    return res;
  }) as ServerResponse['end'];

  await new Promise<void>((resolve, reject) => {
    res.once('finish', resolve);
    res.once('close', resolve);
    app(req as never, res as never, (err?: unknown) => {
      if (err) reject(err);
      else resolve();
    });
  });
}
