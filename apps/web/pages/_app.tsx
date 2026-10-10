import '@/styles/globals.css';
import type { AppProps } from 'next/app';
import { AuthProvider } from '@/lib/auth';
import { LangProvider } from '@/lib/lang';
import { useEffect } from 'react';

// Analytics (GA) is intentionally NOT loaded here: it must wait for consent and never carry health content (FR-SITE-02, WP-32).
export default function App({ Component, pageProps }: AppProps) {
  // Offline emergency guidance (FR-OFF-03). Production only: the dev server would otherwise serve stale chunks from the cache.
  useEffect(() => { if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => undefined); }, []);
  return (
    <LangProvider>
      <AuthProvider>
        <Component {...pageProps} />
      </AuthProvider>
    </LangProvider>
  );
}
