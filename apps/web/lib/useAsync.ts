import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from './api';

/** Tiny data-loading hook: runs `fn(signal)` on mount/deps change; exposes reload(). */
export function useAsync<T>(fn: (signal: AbortSignal) => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(true);
  const seq = useRef(0);
  const run = useCallback(async () => {
    const id = ++seq.current; const ctl = new AbortController();
    setLoading(true); setError(null);
    try { const r = await fn(ctl.signal); if (id === seq.current) setData(r); }
    catch (e) { if ((e as Error).name !== 'AbortError' && id === seq.current) setError(e instanceof ApiError ? e : new ApiError(0, { code: 'UNKNOWN', message: (e as Error).message })); }
    finally { if (id === seq.current) setLoading(false); }
    return () => ctl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => { void run(); return () => { seq.current++; }; }, [run]);
  return { data, error, loading, reload: run, setData };
}
