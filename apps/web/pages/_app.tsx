import '@/styles/globals.css';
import type { AppProps } from 'next/app';
import { AuthProvider } from '@/lib/auth';

// Analytics (GA) is intentionally NOT loaded here: it must wait for consent and never carry health content (FR-SITE-02, WP-32).
export default function App({ Component, pageProps }: AppProps) {
  return (
    <AuthProvider>
      <Component {...pageProps} />
    </AuthProvider>
  );
}
