import type { NextApiRequest } from 'next';
import { webhook } from '@/lib/chc/server';
import { handle } from '@/lib/chc/route';

// The signature is over the raw body, so Next must not parse it.
export const config = { api: { bodyParser: false } };

async function rawBody(req: NextApiRequest): Promise<Buffer> {
  const chunks: Buffer[] = []; let size = 0;
  for await (const c of req) { size += (c as Buffer).length; if (size > 64 * 1024) throw new Error('webhook body too large'); chunks.push(c as Buffer); }
  return Buffer.concat(chunks);
}

export default handle('POST', async (req, d) => webhook(d, await rawBody(req), req.headers['x-vatar-signature'] as string | undefined));
