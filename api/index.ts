import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApiApp } from '../server.ts';
import { refreshDatabaseFromSupabaseIfStale } from '../server/store.ts';
import { flushSupabaseSync } from '../server/supabase.ts';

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
    void flushSupabaseSync()
      .catch((err) => {
        console.error('Supabase flush error before response end:', err);
      })
      .finally(() => {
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
