#!/usr/bin/env node
/** Post-deploy smoke test (docs/deploy). No credentials needed.
 *  node scripts/smoke-prod.mjs https://aidcare.pidoxy.com https://api.aidcare.pidoxy.com
 *  Exit code 1 if anything is wrong. */
const [web, api] = process.argv.slice(2).map((u) => u?.replace(/\/$/, ''));
if (!web || !api) { console.error('usage: smoke-prod.mjs <web-origin> <api-origin>'); process.exit(2); }
let failed = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) failed++; };
const get = (u, init) => fetch(u, { redirect: 'manual', ...init });

// Web: security headers and the pages that must exist
const home = await get(`${web}/`); ok(home.status === 200, `web / responds 200 (${home.status})`);
const login = await get(`${web}/login`); const h = Object.fromEntries(login.headers);
ok(login.status === 200, 'web /login responds 200');
ok((h['content-security-policy'] ?? '').includes(`connect-src`) && (h['content-security-policy'] ?? '').includes(new URL(api).origin), 'CSP allows the API origin');
ok(h['x-frame-options'] === 'DENY' && h['x-content-type-options'] === 'nosniff', 'clickjacking and sniffing protections set');
ok((h['strict-transport-security'] ?? '').includes('max-age='), 'HSTS set');
ok((h['permissions-policy'] ?? '').includes('microphone=(self)'), 'microphone allowed for this site only');
ok((await get(`${web}/no-such-page`)).status === 404, 'unknown page is a real 404');

// API: health, CORS for the web origin only, no cookies for a failed login, no stack traces
const health = await get(`${api}/health`); ok(health.status === 200, `api /health 200 (${health.status})`);
const pre = await get(`${api}/api/v1/auth/login`, { method: 'OPTIONS', headers: { origin: web, 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type' } });
ok(pre.headers.get('access-control-allow-origin') === web && pre.headers.get('access-control-allow-credentials') === 'true', 'CORS allows exactly the web origin, with credentials');
const evil = await get(`${api}/api/v1/auth/login`, { method: 'OPTIONS', headers: { origin: 'https://evil.example', 'access-control-request-method': 'POST' } });
ok(!evil.headers.get('access-control-allow-origin'), 'CORS refuses other origins');
const bad = await get(`${api}/api/v1/auth/login`, { method: 'POST', headers: { origin: web, 'content-type': 'application/json' }, body: JSON.stringify({ email: 'nobody@example.test', password: 'wrong-password-123' }) });
ok(bad.status === 401 || bad.status === 429, `bad login is refused (${bad.status})`);
ok(!(bad.headers.get('set-cookie') ?? '').includes('aid_at'), 'a failed login sets no session cookie');
const body = await bad.text(); ok(!/node_modules|at \w+\.\w+ \(|stack/i.test(body), 'error responses contain no stack traces');
const unauth = await get(`${api}/api/v1/patients`, { headers: { origin: web } }); ok(unauth.status === 401, 'patient data needs a session (401)');
const engine = await get(`${api}/v1/triage/turn`, { method: 'POST' }).catch(() => ({ status: 0 })); ok(engine.status === 404 || engine.status === 0, 'the engine is not reachable through the public API host');

console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed'); process.exit(failed ? 1 : 0);
