import { useEffect, useState } from 'react';
import { useT } from '@/lib/lang';
import { speech } from '@/lib/speechClient';
import type { SpeechState } from '@/lib/speech';
import { Button } from './ui';

/** Listen / Stop for one result. Never autoplays; leaving the page or starting another reply stops it. */
export function SpeakButton({ messageId }: { messageId: string }) {
  const t = useT(); const [st, setSt] = useState<SpeechState>({ id: null, status: 'idle' });
  useEffect(() => { const c = speech(); const off = c.subscribe(setSt); setSt(c.state); return () => { off(); if (c.state.id === messageId) c.stop(); }; }, [messageId]);
  const mine = st.id === messageId; const status = mine ? st.status : 'idle';
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      {status === 'idle' || status === 'error'
        ? <Button variant="secondary" type="button" onClick={() => void speech().play(messageId, t('speech.failed'))}>🔊 {t('speech.listen')}</Button>
        : <Button variant="secondary" type="button" onClick={() => speech().stop()}>{status === 'loading' ? `⏳ ${t('speech.loading')}` : `⏹ ${t('speech.stop')}`}</Button>}
      {mine && st.status === 'error' && <span role="alert" className="text-sm text-red-800">{st.error}</span>}
    </div>
  );
}
