/**
 * Offline write queue (FR-OFF-02, docs/04 §5.5).
 *
 * When the phone has no signal, a creating request (new patient, new consultation, a flag) is saved on the device and sent later,
 * in the order it was made. Every queued request carries its own id as an `Idempotency-Key`, so if the reply is lost and the
 * request is sent again, the API replays the first answer instead of creating a duplicate.
 *
 * A later request can use the server id of an earlier one before either has been sent: `ref(op.id)` puts a placeholder in the path
 * or body, filled in when the earlier request succeeds (e.g. a consultation for a patient created offline).
 *
 * Replay rules:
 *   2xx (or replayed)                      → done; its result is kept while a pending request still refers to it
 *   no network, 5xx, 429, retryable 409    → stop and keep everything pending (try again when back online)
 *   401                                    → stop: the person must sign in again; nothing is lost
 *   any other 4xx                          → that request (and any request that depends on it) is marked failed and kept for the
 *                                            person to fix or discard; the rest carry on
 *
 * The queue holds patient details on the device, so it is cleared on sign-out (see lib/auth.tsx).
 */
import { ApiError, request } from '../api';

export type QueueMethod = 'POST' | 'PUT' | 'PATCH';
export interface QueuedOp {
  id: string;                  // also the Idempotency-Key
  method: QueueMethod;
  path: string;                // may contain ref() placeholders
  body: unknown;               // JSON only (files are not queued)
  label: string;               // shown in the sync list, e.g. "New patient"
  createdAt: number;
  attempts: number;
  state: 'pending' | 'failed' | 'done';
  error?: { status: number; code: string; message: string };
  result?: unknown;            // server response, kept while referenced
}

export interface QueueStore {
  all(): Promise<QueuedOp[]>;
  put(op: QueuedOp): Promise<void>;
  delete(id: string): Promise<void>;
  clear(): Promise<void>;
}

const REF = /@op:([\w-]+):([\w.]+)@/g;
/** Placeholder for a field of an earlier queued request's response (default: its `id`). */
export const ref = (opId: string, field = 'id') => `@op:${opId}:${field}@`;
const refsIn = (v: unknown): string[] => [...JSON.stringify(v ?? null).matchAll(REF)].map((m) => m[1]!);

function pick(obj: unknown, field: string): unknown {
  return field.split('.').reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined), obj);
}
function resolve<T>(v: T, results: Map<string, unknown>): T {
  const s = JSON.stringify(v ?? null).replace(REF, (_m, id: string, field: string) => {
    const val = pick(results.get(id), field);
    if (val === undefined) throw new Error(`unresolved reference ${id}.${field}`);
    return String(val).replace(/["\\]/g, '');
  });
  return JSON.parse(s) as T;
}

export type Send = (op: { method: QueueMethod; path: string; body: unknown; idempotencyKey: string }) => Promise<unknown>;
export const defaultSend: Send = (o) => request(o.path, { method: o.method, body: o.body, idempotencyKey: o.idempotencyKey });

export interface ReplayOutcome { sent: number; failed: number; stoppedBy?: 'offline' | 'retryable' | 'auth' }

export function makeQueue(store: QueueStore, newId: () => string = () => crypto.randomUUID()) {
  const listeners = new Set<() => void>();
  const changed = () => listeners.forEach((l) => l());
  let replaying: Promise<ReplayOutcome> | null = null;

  const ordered = async () => (await store.all()).sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));

  async function enqueue(o: { method: QueueMethod; path: string; body?: unknown; label: string }): Promise<QueuedOp> {
    const op: QueuedOp = { id: newId(), method: o.method, path: o.path, body: o.body ?? {}, label: o.label, createdAt: Date.now(), attempts: 0, state: 'pending' };
    await store.put(op);
    changed();
    return op;
  }

  async function prune() {
    const ops = await ordered();
    const live = new Set(ops.filter((o) => o.state !== 'done').flatMap((o) => [...refsIn(o.path), ...refsIn(o.body)]));
    for (const o of ops) if (o.state === 'done' && !live.has(o.id)) await store.delete(o.id);
  }

  async function runReplay(send: Send): Promise<ReplayOutcome> {
    const ops = await ordered();
    const results = new Map(ops.filter((o) => o.state === 'done').map((o) => [o.id, o.result]));
    const failed = new Set(ops.filter((o) => o.state === 'failed').map((o) => o.id));
    const out: ReplayOutcome = { sent: 0, failed: 0 };
    for (const op of ops) {
      if (op.state !== 'pending') continue;
      const deps = [...refsIn(op.path), ...refsIn(op.body)];
      if (deps.some((d) => failed.has(d))) {
        failed.add(op.id); out.failed++;
        await store.put({ ...op, state: 'failed', error: { status: 0, code: 'DEPENDENCY_FAILED', message: 'An earlier item this depends on could not be sent' } });
        continue;
      }
      try {
        const result = await send({ method: op.method, path: resolve(op.path, results), body: resolve(op.body, results), idempotencyKey: op.id });
        results.set(op.id, result);
        await store.put({ ...op, state: 'done', attempts: op.attempts + 1, result, error: undefined });
        out.sent++;
      } catch (e) {
        const err = e instanceof ApiError ? e : new ApiError(0, { code: 'NETWORK', message: (e as Error).message, retryable: true });
        const next: QueuedOp = { ...op, attempts: op.attempts + 1, error: { status: err.status, code: err.code, message: err.message } };
        if (err.status === 0) { await store.put(next); out.stoppedBy = 'offline'; break; }
        if (err.status === 401) { await store.put(next); out.stoppedBy = 'auth'; break; }
        if (err.retryable || err.status >= 500 || err.status === 429) { await store.put(next); out.stoppedBy = 'retryable'; break; }
        failed.add(op.id); out.failed++;
        await store.put({ ...next, state: 'failed' });
      }
    }
    await prune();
    changed();
    return out;
  }

  return {
    enqueue,
    /** Sends pending requests in order. Concurrent calls share one run. */
    replay(send: Send = defaultSend): Promise<ReplayOutcome> {
      replaying ??= runReplay(send).finally(() => { replaying = null; });
      return replaying;
    },
    async list() { return (await ordered()).filter((o) => o.state !== 'done'); },
    /** Try a failed request again (e.g. after the person fixed the cause on the server). */
    async retry(id: string) { const op = (await store.all()).find((o) => o.id === id); if (op?.state === 'failed') { await store.put({ ...op, state: 'pending', error: undefined }); changed(); } },
    async discard(id: string) { await store.delete(id); await prune(); changed(); },
    async clear() { await store.clear(); changed(); },
    subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
  };
}
export type OfflineQueue = ReturnType<typeof makeQueue>;

export function memoryStore(): QueueStore {
  const m = new Map<string, QueuedOp>();
  return {
    async all() { return [...m.values()].map((o) => structuredClone(o)); },
    async put(op) { m.set(op.id, structuredClone(op)); },
    async delete(id) { m.delete(id); },
    async clear() { m.clear(); },
  };
}

/** IndexedDB store (browser). One object store keyed by op id. */
export function indexedDbStore(dbName = 'aidcare-offline', storeName = 'queue'): QueueStore {
  let dbp: Promise<IDBDatabase> | null = null;
  const open = () => (dbp ??= new Promise<IDBDatabase>((res, rej) => {
    const r = indexedDB.open(dbName, 1);
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(storeName)) r.result.createObjectStore(storeName, { keyPath: 'id' }); };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
  const tx = async <T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>) => {
    const db = await open();
    return new Promise<T>((res, rej) => { const q = fn(db.transaction(storeName, mode).objectStore(storeName)); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
  };
  return {
    all: () => tx<QueuedOp[]>('readonly', (s) => s.getAll() as IDBRequest<QueuedOp[]>),
    put: async (op) => { await tx('readwrite', (s) => s.put(op)); },
    delete: async (id) => { await tx('readwrite', (s) => s.delete(id)); },
    clear: async () => { await tx('readwrite', (s) => s.clear()); },
  };
}

let shared: OfflineQueue | null = null;
/** The app-wide queue (IndexedDB in the browser, memory elsewhere). */
export function offlineQueue(): OfflineQueue {
  shared ??= makeQueue(typeof indexedDB !== 'undefined' ? indexedDbStore() : memoryStore());
  return shared;
}
