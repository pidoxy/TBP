import { useEffect, useState } from 'react';
import { Square, Volume2 } from 'lucide-react';
import { useT } from '@/lib/lang';
import { speech } from '@/lib/speechClient';
import type { SpeechState } from '@/lib/speech';
import { cx } from './ui';

/** Listen / Stop pill for one result (sits in the urgency band). Never autoplays; leaving the page or starting another reply stops it. */
export function SpeakButton({ messageId, className }: { messageId: string; className?: string }) {
  const t = useT(); const [st, setSt] = useState<SpeechState>({ id: null, status: 'idle' });
  useEffect(() => { const c = speech(); const off = c.subscribe(setSt); setSt(c.state); return () => { off(); if (c.state.id === messageId) c.stop(); }; }, [messageId]);
  const mine = st.id === messageId; const status = mine ? st.status : 'idle';
  const base = 'inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full border-[1.5px] px-3 text-sm font-bold';
  if (status === 'loading') return <button type="button" aria-busy="true" onClick={() => speech().stop()} className={cx(base, 'border-ink/25 bg-white text-ink-2', className)}><span className="h-3.5 w-3.5 rounded-full border-[2.5px] border-line border-t-brand-800 motion-safe:animate-[acspin_.9s_linear_infinite]" />{t('speech.loading')}</button>;
  if (status === 'playing') return <button type="button" aria-pressed="true" onClick={() => speech().stop()} className={cx(base, 'border-ink bg-ink text-white', className)}><Square size={12} fill="currentColor" aria-hidden="true" />{t('speech.stop')}</button>;
  return (
    <span className="inline-flex flex-col items-end gap-1">
      <button type="button" aria-label={t('result.listenAria')} onClick={() => void speech().play(messageId, t('speech.failed'))} className={cx(base, 'border-ink/25 bg-white text-ink', className)}><Volume2 size={18} aria-hidden="true" />{t('speech.listen')}</button>
      {status === 'error' && <span role="alert" className="max-w-[10rem] rounded bg-white/90 px-1 text-right text-xs font-semibold text-act-fg">{st.error}</span>}
    </span>
  );
}
