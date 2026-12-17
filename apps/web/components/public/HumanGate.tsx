import { useEffect, useRef, useState } from 'react';
import { exchangeToken, humanConfig, loadTurnstile, storedPass } from '@/lib/humanCheck';
import { useLang } from '@/lib/lang';

/** Bot check for public triage (FR-PUB-04). Renders nothing when protection is off or a pass is already held. Otherwise shows the
 *  Turnstile widget (usually solved with no click) and calls onPass once the pass is in hand. `onError` lets the page say what to
 *  do next; a red flag is still answered without a pass, so a blocked check never hides an emergency answer. */
export function HumanGate({ onPass, onError }: { onPass(pass: string): void; onError?(): void }) {
  const { lang, t } = useLang(); const el = useRef<HTMLDivElement>(null); const [show, setShow] = useState(false);
  const cb = useRef({ onPass, onError }); cb.current = { onPass, onError };
  useEffect(() => {
    let id: string | null = null; let gone = false; let ts: { remove(id: string): void } | null = null;
    void (async () => {
      const c = await humanConfig(); const held = storedPass();
      if (!c) return; if (held) return cb.current.onPass(held);
      setShow(true);
      try {
        const turnstile = await loadTurnstile(); ts = turnstile;
        if (gone || !el.current) return;
        id = turnstile.render(el.current, {
          sitekey: c.siteKey, language: lang === 'pcm' ? 'en' : lang, appearance: 'interaction-only', theme: 'light',
          callback: (token: string) => { void exchangeToken(token).then((p) => cb.current.onPass(p), () => cb.current.onError?.()); },
          'error-callback': () => cb.current.onError?.(),
        });
      } catch { cb.current.onError?.(); }
    })();
    return () => { gone = true; if (id && ts) ts.remove(id); };
  }, [lang]);
  if (!show) return null;
  return <div><p className="sr-only">{t('pub.human')}</p><div ref={el} /></div>;
}
