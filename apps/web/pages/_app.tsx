import '@/styles/globals.css';
import type { AppProps } from 'next/app';
import { AuthProvider } from '@/lib/auth';
import { LangProvider } from '@/lib/lang';
import { useEffect } from 'react';

// Analytics (GA) is intentionally NOT loaded here: it must wait for consent and never carry health content (FR-SITE-02, WP-32).
// /chc is the Lagos Life game (framed by another site): no sign-in check, no offline worker, nothing tied to our cookies.
// Paper review contains static synthetic designs and needs no authentication or offline worker.
const STANDALONE = new Set(['/chc', '/design/paper']);

export default function App({ Component, pageProps, router }: AppProps) {
  // Offline emergency guidance (FR-OFF-03). Production only: the dev server would otherwise serve stale chunks from the cache.
  const standalone = STANDALONE.has(router.pathname);
  useEffect(() => { if (!standalone && process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => undefined); }, [standalone]);
  if (standalone) return <Component {...pageProps} />;
  return (
    <LangProvider>
      <AuthProvider>
        <Component {...pageProps} />
      </AuthProvider>
    </LangProvider>
  );
}
