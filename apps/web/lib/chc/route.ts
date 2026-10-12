/* Wiring for the game's Vercel functions (pages/api/chc/*): environment → store + Vatar client, and a tiny method guard.
   Env: DATABASE_URL (Neon pooled url), VATAR_SECRET, VATAR_WEBHOOK_SECRET, optional VATAR_API_BASE, CHC_ENABLED=false to switch off. */
import type { NextApiRequest, NextApiResponse } from 'next';
import { makeVatar, memoryStore, type Deps, type Reply } from './server';
import { neonStore } from './store-neon';

let deps: Deps | null = null;
export function getDeps(): Deps {
  if (deps) return deps;
  const url = process.env.DATABASE_URL;
  deps = {
    store: url ? neonStore(url) : memoryStore(),   // no database configured (local dev): counts live in memory only
    vatar: makeVatar(process.env.VATAR_API_BASE ?? 'https://lagoslife.app/api/games/v1', process.env.VATAR_SECRET),
    webhookSecret: process.env.VATAR_WEBHOOK_SECRET,
    log: (m) => console.log(m),
  };
  return deps;
}

export const clientIp = (req: NextApiRequest) =>
  (String(req.headers['x-forwarded-for'] ?? '').split(',')[0] || req.socket.remoteAddress || 'unknown').trim();

export function handle(method: 'GET' | 'POST', fn: (req: NextApiRequest, d: Deps) => Promise<Reply>) {
  return async (req: NextApiRequest, res: NextApiResponse) => {
    res.setHeader('Cache-Control', 'no-store');
    if (process.env.CHC_ENABLED === 'false') return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Not available' } });
    if (req.method !== method) { res.setHeader('Allow', method); return res.status(405).end(); }
    try {
      const r = await fn(req, getDeps());
      return r.json === undefined ? res.status(r.status).end() : res.status(r.status).json(r.json);
    } catch (e) {
      console.error('chc route failed', (e as Error).message);
      return res.status(500).json({ error: { code: 'INTERNAL', message: 'Something went wrong. Try again.' } });
    }
  };
}
