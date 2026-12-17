import { useEffect, useState } from 'react';
import { Square } from 'lucide-react';
import { useT } from '@/lib/lang';
import { speech } from '@/lib/speechClient';
import type { SpeechState } from '@/lib/speech';
import { buttonCls, cx } from './ui';

/** Listen / Stop pill for one result (beside the orb). Never autoplays; leaving the page or starting another reply stops it. */
export function SpeakButton({ messageId, className }: { messageId: string; className?: string }) {
  const t = useT(); const [st, setSt] = useState<SpeechState>({ id: null, status: 'idle' });
  useEffect(() => { const c = speech(); const off = c.subscribe(setSt); setSt(c.state); return () => { off(); if (c.state.id === messageId) c.stop(); }; }, [messageId]);
  const mine = st.id === messageId; const status = mine ? st.status : 'idle';
  const base = buttonCls('primary', 'sm');
  if (status === 'loading') return <button type="button" aria-busy="true" onClick={() => speech().stop()} className={cx(base, className)}><span className="h-3.5 w-3.5 rounded-full border-[2.5px] border-white/40 border-t-white motion-safe:animate-[acspin_.9s_linear_infinite]" />{t('speech.loading')}</button>;
  if (status === 'playing') return <button type="button" aria-pressed="true" onClick={() => speech().stop()} className={cx(base, className)}><Square size={12} fill="currentColor" aria-hidden="true" />{t('speech.stop')}</button>;
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button type="button" aria-label={t('result.listenAria')} onClick={() => void speech().play(messageId, t('speech.failed'))} className={cx(base, className)}>{t('speech.listen')}</button>
      {status === 'error' && <span role="alert" className="max-w-[10rem] text-xs text-error">{st.error}</span>}
    </span>
  );
}
