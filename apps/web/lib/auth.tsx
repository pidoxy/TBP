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

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    try { setMe(await api.get<Me>('/auth/me')); }
    catch (e) { if (e instanceof ApiError && (e.status === 401 || e.status === 0)) setMe(null); else throw e; }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void reload().catch(() => setLoading(false)); }, [reload]);

  const value = useMemo<AuthState>(() => ({
    me, loading, reload,
    async signIn(email, password) { await api.post('/auth/login', { email, password }); await reload(); },
    // The offline queue holds patient details on this device: it goes with the session (FR-OFF-02, docs/08).
    async signOut() { try { await api.post('/auth/logout'); } finally { setCsrf(undefined); setMe(null); await offlineQueue().clear().catch(() => undefined); } },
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
