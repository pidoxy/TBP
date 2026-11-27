import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../lib/api';
import { makeQueue, memoryStore, ref, type Send } from '../lib/offline/queue';

let n = 0;
const ids = () => `op-${String(++n).padStart(4, '0')}`;
const apiErr = (status: number, code: string, retryable = false) => new ApiError(status, { code, message: code, retryable });

describe('offline queue (FR-OFF-02)', () => {
  it('sends in order with each op id as the Idempotency-Key, then empties', async () => {
    const q = makeQueue(memoryStore(), ids);
    await q.enqueue({ method: 'POST', path: '/patients', body: { firstName: 'Amina' }, label: 'New patient' });
    await q.enqueue({ method: 'POST', path: '/patients', body: { firstName: 'Bola' }, label: 'New patient' });
    const send = vi.fn<Send>().mockImplementation(async (o) => ({ id: `srv-${(o.body as { firstName: string }).firstName}` }));
    const out = await q.replay(send);
    expect(out).toEqual({ sent: 2, failed: 0 });
    expect(send.mock.calls.map((c) => (c[0].body as { firstName: string }).firstName)).toEqual(['Amina', 'Bola']);
    expect(new Set(send.mock.calls.map((c) => c[0].idempotencyKey)).size).toBe(2);
    expect(await q.list()).toEqual([]);
  });

  it('fills in a server id from an earlier op (consultation for a patient created offline)', async () => {
    const q = makeQueue(memoryStore(), ids);
    const p = await q.enqueue({ method: 'POST', path: '/patients', body: { firstName: 'Amina' }, label: 'New patient' });
    await q.enqueue({ method: 'POST', path: '/consultations', body: { patientId: ref(p.id), mode: 'TRIAGE' }, label: 'New consultation' });
    const send = vi.fn<Send>().mockImplementation(async (o) => (o.path === '/patients' ? { id: 'pat-123' } : { id: 'con-9' }));
    await q.replay(send);
    expect(send.mock.calls[1]![0].body).toEqual({ patientId: 'pat-123', mode: 'TRIAGE' });
  });

  it('keeps an earlier result when the network drops between dependent ops', async () => {
    const q = makeQueue(memoryStore(), ids);
    const p = await q.enqueue({ method: 'POST', path: '/patients', body: {}, label: 'New patient' });
    await q.enqueue({ method: 'POST', path: `/patients/${ref(p.id)}/consent`, body: { dataUse: true }, label: 'Consent' });
    let online = true;
    const send: Send = async (o) => { if (o.path === '/patients') return { id: 'pat-1' }; if (!online) throw apiErr(0, 'NETWORK', true); return { ok: true }; };
    online = false;
    expect(await q.replay(send)).toMatchObject({ sent: 1, stoppedBy: 'offline' });
    expect((await q.list()).map((o) => o.label)).toEqual(['Consent']);
    online = true;
    const seen: string[] = [];
    await q.replay(async (o) => { seen.push(o.path); return send(o); });
    expect(seen).toEqual(['/patients/pat-1/consent']);
    expect(await q.list()).toEqual([]);
  });

  it('stops on retryable errors and on 401 without losing anything', async () => {
    for (const [e, why] of [[apiErr(503, 'ENGINE_UNAVAILABLE', true), 'retryable'], [apiErr(409, 'CONFLICT', true), 'retryable'], [apiErr(401, 'AUTH_REQUIRED'), 'auth']] as const) {
      const q = makeQueue(memoryStore(), ids);
      await q.enqueue({ method: 'POST', path: '/a', label: 'A' });
      await q.enqueue({ method: 'POST', path: '/b', label: 'B' });
      const send = vi.fn<Send>().mockRejectedValue(e);
      expect((await q.replay(send)).stoppedBy).toBe(why);
      expect(send).toHaveBeenCalledTimes(1);
      expect((await q.list()).every((o) => o.state === 'pending')).toBe(true);
    }
  });

  it('a rejected op is kept as failed with its dependants; independent ops still go', async () => {
    const q = makeQueue(memoryStore(), ids);
    const p = await q.enqueue({ method: 'POST', path: '/patients', body: { bad: true }, label: 'New patient' });
    await q.enqueue({ method: 'POST', path: '/consultations', body: { patientId: ref(p.id) }, label: 'New consultation' });
    await q.enqueue({ method: 'POST', path: '/patients', body: { ok: true }, label: 'Other patient' });
    const send = vi.fn<Send>().mockImplementation(async (o) => { if ((o.body as { bad?: boolean }).bad) throw apiErr(422, 'VALIDATION_FAILED'); return { id: 'x' }; });
    const out = await q.replay(send);
    expect(out).toEqual({ sent: 1, failed: 2 });
    const left = await q.list();
    expect(left.map((o) => [o.label, o.state, o.error?.code])).toEqual([['New patient', 'failed', 'VALIDATION_FAILED'], ['New consultation', 'failed', 'DEPENDENCY_FAILED']]);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('concurrent replays share one run (no double send)', async () => {
    const q = makeQueue(memoryStore(), ids);
    await q.enqueue({ method: 'POST', path: '/a', label: 'A' });
    const send = vi.fn<Send>().mockImplementation(async () => { await new Promise((r) => setTimeout(r, 10)); return {}; });
    await Promise.all([q.replay(send), q.replay(send), q.replay(send)]);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('retry, discard and clear', async () => {
    const q = makeQueue(memoryStore(), ids);
    const a = await q.enqueue({ method: 'POST', path: '/a', label: 'A' });
    await q.replay(async () => { throw apiErr(422, 'VALIDATION_FAILED'); });
    await q.retry(a.id);
    expect((await q.list())[0]!.state).toBe('pending');
    await q.discard(a.id);
    expect(await q.list()).toEqual([]);
    await q.enqueue({ method: 'POST', path: '/b', label: 'B' });
    await q.clear();
    expect(await q.list()).toEqual([]);
  });
});

describe('request() idempotency header', () => {
  it('sends Idempotency-Key when given', async () => {
    const { request } = await import('../lib/api');
    const f = vi.fn().mockResolvedValue(new Response('{}', { status: 201 }));
    await request('/patients', { method: 'POST', body: {}, idempotencyKey: 'op-abc12345' }, f as never);
    expect(f.mock.calls[0]![1].headers['idempotency-key']).toBe('op-abc12345');
  });
});
