// Typed API client (docs/06). Cookie session + double-submit CSRF; one transparent refresh on 401.
export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000').replace(/\/$/, '');

export interface ApiErrorBody { code: string; message: string; details?: { path: string; issue: string }[]; requestId?: string; retryable?: boolean }

export class ApiError extends Error {
  constructor(public status: number, public body: ApiErrorBody) { super(body.message); this.name = 'ApiError'; }
  get code() { return this.body.code; }
  get retryable() { return !!this.body.retryable; }
  get details() { return this.body.details ?? []; }
  /** First validation message for a field path, if any. */
  fieldError(path: string): string | undefined { return this.details.find((d) => d.path === path)?.issue; }
}

/** The API sets its CSRF cookie on its own host, which a page on another subdomain cannot read: the API also returns the token in
 *  login/refresh/me responses and we echo it. Falls back to the cookie when both share a host (local development). */
let csrfToken: string | undefined;
export const setCsrf = (t: string | undefined) => { csrfToken = t; };
export const csrfValue = (): string | undefined => csrfToken ?? readCookie('aid_csrf');

export function readCookie(name: string, source: string = typeof document !== 'undefined' ? document.cookie : ''): string | undefined {
  for (const part of source.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim().endsWith(name)) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return undefined;
}

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
export interface RequestOpts { method?: Method; body?: unknown; form?: FormData; signal?: AbortSignal; noRefresh?: boolean; idempotencyKey?: string }

let refreshing: Promise<boolean> | null = null;
async function refreshSession(fetchImpl: typeof fetch): Promise<boolean> {
  refreshing ??= (async () => {
    try {
      const csrf = csrfValue();
      const r = await fetchImpl(`${API_URL}/api/v1/auth/refresh`, { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json', ...(csrf ? { 'x-csrf-token': csrf } : {}) }, body: '{}' });
      if (r.ok) { const j = (await r.json().catch(() => null)) as { csrfToken?: unknown } | null; if (typeof j?.csrfToken === 'string') csrfToken = j.csrfToken; }
      return r.ok;
    } catch { return false; } finally { setTimeout(() => { refreshing = null; }, 0); }
  })();
  return refreshing;
}

export async function request<T>(path: string, opts: RequestOpts = {}, fetchImpl: typeof fetch = fetch): Promise<T> {
  const method = opts.method ?? (opts.body !== undefined || opts.form ? 'POST' : 'GET');
  const headers: Record<string, string> = {};
  if (method !== 'GET') { const c = csrfValue(); if (c) headers['x-csrf-token'] = c; }
  if (opts.idempotencyKey) headers['idempotency-key'] = opts.idempotencyKey;   // replay-safe creates (offline queue, docs/06 §1)
  let body: BodyInit | undefined;
  if (opts.form) body = opts.form;
  else if (opts.body !== undefined) { headers['content-type'] = 'application/json'; body = JSON.stringify(opts.body); }
  let res: Response;
  try {
    res = await fetchImpl(`${API_URL}/api/v1${path}`, { method, headers, body, credentials: 'include', signal: opts.signal });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new ApiError(0, { code: 'NETWORK', message: 'Cannot reach the server. Check your connection and try again.', retryable: true });
  }
  if (res.status === 401 && !opts.noRefresh && !path.startsWith('/auth/')) {
    if (await refreshSession(fetchImpl)) return request<T>(path, { ...opts, noRefresh: true }, fetchImpl);
  }
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  const json = text ? safeJson(text) : undefined;
  const fresh = (json as { csrfToken?: unknown } | undefined)?.csrfToken; if (typeof fresh === 'string') csrfToken = fresh;
  if (!res.ok) {
    const b = (json as { error?: ApiErrorBody } | undefined)?.error;
    throw new ApiError(res.status, b ?? { code: 'HTTP_' + res.status, message: `Request failed (${res.status})`, retryable: res.status >= 500 });
  }
  return json as T;
}
function safeJson(t: string): unknown { try { return JSON.parse(t); } catch { return undefined; } }

/** Fetches a non-JSON body (PDF, plain text) with the session cookie; one silent refresh on 401. */
export async function fetchBody(path: string, as: 'blob' | 'text', fetchImpl: typeof fetch = fetch, retried = false): Promise<Blob | string> {
  let res: Response;
  try { res = await fetchImpl(`${API_URL}/api/v1${path}`, { credentials: 'include' }); }
  catch { throw new ApiError(0, { code: 'NETWORK', message: 'Cannot reach the server. Check your connection and try again.', retryable: true }); }
  if (res.status === 401 && !retried && (await refreshSession(fetchImpl))) return fetchBody(path, as, fetchImpl, true);
  if (!res.ok) {
    const json = safeJson(await res.text()) as { error?: ApiErrorBody } | undefined;
    throw new ApiError(res.status, json?.error ?? { code: 'HTTP_' + res.status, message: `Request failed (${res.status})`, retryable: res.status >= 500 });
  }
  return as === 'blob' ? res.blob() : res.text();
}

/** POST that returns a binary body (speech audio). CSRF header + one silent refresh, same as request(). */
export async function postBlob(path: string, fetchImpl: typeof fetch = fetch, retried = false): Promise<Blob> {
  const csrf = csrfValue(); let res: Response;
  try { res = await fetchImpl(`${API_URL}/api/v1${path}`, { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json', ...(csrf ? { 'x-csrf-token': csrf } : {}) }, body: '{}' }); }
  catch { throw new ApiError(0, { code: 'NETWORK', message: 'Cannot reach the server. Check your connection and try again.', retryable: true }); }
  if (res.status === 401 && !retried && (await refreshSession(fetchImpl))) return postBlob(path, fetchImpl, true);
  if (!res.ok) {
    const json = safeJson(await res.text()) as { error?: ApiErrorBody } | undefined;
    throw new ApiError(res.status, json?.error ?? { code: 'HTTP_' + res.status, message: `Request failed (${res.status})`, retryable: res.status >= 500 });
  }
  return res.blob();
}

export const api = {
  get: <T>(p: string, signal?: AbortSignal) => request<T>(p, { signal }),
  post: <T>(p: string, body: unknown = {}) => request<T>(p, { method: 'POST', body }),
  patch: <T>(p: string, body: unknown) => request<T>(p, { method: 'PATCH', body }),
  put: <T>(p: string, body: unknown) => request<T>(p, { method: 'PUT', body }),
  del: <T = void>(p: string) => request<T>(p, { method: 'DELETE' }),
  upload: <T>(p: string, form: FormData) => request<T>(p, { method: 'POST', form }),
  blob: (p: string) => fetchBody(p, 'blob') as Promise<Blob>,
  text: (p: string) => fetchBody(p, 'text') as Promise<string>,
};
