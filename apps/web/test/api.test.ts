import { describe, expect, it, vi } from 'vitest';
import { ApiError, readCookie, request } from '../lib/api';
import { makeT } from '../lib/i18n';

const res = (status: number, body?: unknown) => new Response(body === undefined ? null : JSON.stringify(body), { status });

describe('readCookie', () => {
  it('finds prefixed and plain cookie names', () => {
    expect(readCookie('aid_csrf', '__Host-aid_csrf=abc; other=1')).toBe('abc');
    expect(readCookie('aid_csrf', 'x=1; aid_csrf=tok%20en')).toBe('tok en');
    expect(readCookie('aid_csrf', 'x=1')).toBeUndefined();
  });
});

describe('request', () => {
  it('sends credentials, JSON body and the CSRF header on writes only', async () => {
    (globalThis as any).document = { cookie: 'aid_csrf=csrf123' };
    const f = vi.fn().mockImplementation(async () => res(200, { ok: true }));
    await request('/patients', { method: 'POST', body: { a: 1 } }, f as never);
    const [url, init] = f.mock.calls[0]!;
    expect(url).toMatch(/\/api\/v1\/patients$/);
    expect(init).toMatchObject({ method: 'POST', credentials: 'include', body: '{"a":1}' });
    expect(init.headers['x-csrf-token']).toBe('csrf123'); expect(init.headers['content-type']).toBe('application/json');
    await request('/patients', {}, f as never);
    expect(f.mock.calls[1]![1].headers['x-csrf-token']).toBeUndefined();
  });

  it('parses the error envelope into ApiError with field details', async () => {
    const f = vi.fn().mockResolvedValue(res(422, { error: { code: 'VALIDATION_FAILED', message: 'Validation failed', details: [{ path: 'email', issue: 'Invalid email' }], retryable: false } }));
    const e = (await request('/x', { method: 'POST', body: {} }, f as never).catch((x) => x)) as ApiError;
    expect(e).toBeInstanceOf(ApiError);
    expect(e).toMatchObject({ status: 422, code: 'VALIDATION_FAILED' }); expect(e.fieldError('email')).toBe('Invalid email'); expect(e.fieldError('nope')).toBeUndefined();
  });

  it('turns network failures into a retryable ApiError', async () => {
    const e = await request('/x', {}, vi.fn().mockRejectedValue(new TypeError('fetch failed')) as never).catch((x) => x);
    expect(e).toMatchObject({ status: 0, code: 'NETWORK', retryable: true });
  });

  it('on 401 refreshes the session once and retries; no refresh loop for /auth routes', async () => {
    (globalThis as any).document = { cookie: 'aid_csrf=c' };
    const f = vi.fn()
      .mockResolvedValueOnce(res(401, { error: { code: 'AUTH_REQUIRED', message: 'x' } }))   // original
      .mockResolvedValueOnce(res(204))                                                       // /auth/refresh
      .mockResolvedValueOnce(res(200, { items: [] }));                                       // retry
    expect(await request('/patients', {}, f as never)).toEqual({ items: [] });
    expect(f.mock.calls.map((c) => String(c[0]).split('/api/v1')[1])).toEqual(['/patients', '/auth/refresh', '/patients']);
    const g = vi.fn().mockResolvedValue(res(401, { error: { code: 'AUTH_REQUIRED', message: 'Invalid email or password' } }));
    const e = (await request('/auth/login', { method: 'POST', body: {} }, g as never).catch((x) => x)) as ApiError;
    expect(e.status).toBe(401); expect(g).toHaveBeenCalledTimes(1);
  });

  it('gives up with the original 401 when refresh fails', async () => {
    const f = vi.fn()
      .mockResolvedValueOnce(res(401, { error: { code: 'AUTH_REQUIRED', message: 'Authentication required' } }))
      .mockResolvedValueOnce(res(401, { error: { code: 'AUTH_REQUIRED', message: 'Session expired' } }));
    await new Promise((r) => setTimeout(r, 5));                       // let the previous in-flight refresh slot clear
    const e = await request('/patients', {}, f as never).catch((x) => x);
    expect(e).toMatchObject({ status: 401, code: 'AUTH_REQUIRED' });
  });

  it('returns undefined for 204', async () => {
    expect(await request('/auth/logout', { method: 'POST', body: {} }, vi.fn().mockResolvedValue(res(204)) as never)).toBeUndefined();
  });
});

describe('i18n t()', () => {
  it('interpolates and falls back to the key', () => {
    const t = makeT();
    expect(t('auth.signup.done.body', { email: 'a@b.c' })).toBe('We sent a verification link to a@b.c. Open it to activate your account.');
    expect(makeT('pcm')('nav.team')).toBe('Team');
  });
});

describe('CSRF across subdomains', () => {
  it('echoes the token returned by login/me when its cookie belongs to another host', async () => {
    const { request, setCsrf } = await import('../lib/api');
    const seen: Record<string, string>[] = [];
    const f = (async (_u: string, init?: RequestInit) => { seen.push({ ...(init?.headers as Record<string, string>) }); return new Response(JSON.stringify({ user: { id: 'u' }, csrfToken: 'tok-123' }), { status: 200, headers: { 'content-type': 'application/json' } }); }) as unknown as typeof fetch;
    setCsrf(undefined);
    await request('/auth/login', { method: 'POST', body: { email: 'a@b.c', password: 'x' } }, f);       // no token yet: nothing to echo
    await request('/patients', { method: 'POST', body: { firstName: 'A' } }, f);                           // token captured from the login response
    expect(seen[0]!['x-csrf-token']).not.toBe('tok-123'); expect(seen[1]!['x-csrf-token']).toBe('tok-123');
    setCsrf(undefined);
  });
});
