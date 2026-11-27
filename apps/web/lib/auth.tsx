import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useRouter } from 'next/router';
import { api, setCsrf, ApiError } from './api';
import { offlineQueue } from './offline/queue';
import type { Me, Role } from './types';

interface AuthState {
  me: Me | null;
  loading: boolean;
  signIn(email: string, password: string): Promise<void>;
  signOut(): Promise<void>;
  reload(): Promise<void>;
  can(permission: string): boolean;
}
const Ctx = createContext<AuthState | null>(null);

/** Last signed-in profile, so the workspace still opens without signal (FR-OFF-01). Only used when the network is down
 *  (status 0): a 401 always signs out. Cleared on sign-out together with the offline queue. */
const ME_KEY = 'aidcare.me';
const cachedMe = (): Me | null => { try { const v = localStorage.getItem(ME_KEY); return v ? (JSON.parse(v) as Me) : null; } catch { return null; } };
const storeMe = (m: Me | null) => { try { if (m) localStorage.setItem(ME_KEY, JSON.stringify(m)); else localStorage.removeItem(ME_KEY); } catch { /* private mode */ } };

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    try { const m = await api.get<Me>('/auth/me'); storeMe(m); setMe(m); }
    catch (e) {
      if (e instanceof ApiError && e.status === 0) setMe(cachedMe());
      else if (e instanceof ApiError && e.status === 401) { storeMe(null); setMe(null); }
      else throw e;
    }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void reload().catch(() => setLoading(false)); }, [reload]);

  const value = useMemo<AuthState>(() => ({
    me, loading, reload,
    async signIn(email, password) { await api.post('/auth/login', { email, password }); await reload(); },
    // The offline queue holds patient details on this device: it goes with the session (FR-OFF-02, docs/08).
    async signOut() { try { await api.post('/auth/logout'); } finally { setCsrf(undefined); setMe(null); storeMe(null); await offlineQueue().clear().catch(() => undefined); } },
    can: (p) => !!me?.permissions.includes(p),
  }), [me, loading, reload]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth outside AuthProvider');
  return v;
}

/** Redirects to /login (remembering where the user was going) or to /app when the role isn't allowed. */
export function useRequireAuth(roles?: Role[]): AuthState {
  const auth = useAuth();
  const router = useRouter();
  const allowed = !roles || (auth.me && roles.includes(auth.me.user.role));
  useEffect(() => {
    if (auth.loading) return;
    if (!auth.me) void router.replace(`/login?next=${encodeURIComponent(router.asPath)}`);
    else if (!allowed) void router.replace('/app');
  }, [auth.loading, auth.me, allowed, router]);
  return auth;
}

export const safeNext = (n: unknown): string => (typeof n === 'string' && n.startsWith('/') && !n.startsWith('//') ? n : '/app');
