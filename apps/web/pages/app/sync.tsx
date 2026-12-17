import { useRouter } from 'next/router';
import { AppShell, Splash } from '@/components/core/AppShell';
import { BtnRow, bullets, ChatPage, Panel, Section, smallBtn } from '@/components/core/chat';
import { pillCls } from '@/components/core/ui';
import { useRequireAuth } from '@/lib/auth';
import { useT } from '@/lib/lang';
import type { QueuedOp } from '@/lib/offline/queue';
import { useOfflineQueue } from '@/lib/offline/useOfflineQueue';

/** Sync (FR-OFF-02): what is waiting on this device, what the server refused, and a manual retry. Items send by themselves when the device
 *  comes back online (the shell's SyncStatus replays the queue). */
const when = (ms: number) => new Date(ms).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export default function Sync() {
  const t = useT(); const router = useRouter(); const { me, loading } = useRequireAuth();
  const { online, syncing, last, pending, failed, sync, retry, discard } = useOfflineQueue();
  if (loading || !me) return <Splash />;
  const waiting = pending.length + failed.length;
  const line = (op: QueuedOp) => <><span>{op.label}</span>, {when(op.createdAt)}</>;
  return (
    <AppShell title={t('sync.title')}>
      <ChatPage title={t('sync.title')}
        pills={<button type="button" disabled={!online || syncing || pending.length === 0} aria-busy={syncing || undefined} onClick={() => void sync()} className={`${pillCls(true)} disabled:bg-off`}>{syncing ? t('sync.syncing') : t('sync.now')}</button>}
        panel={<Panel title={t('panel.title')}>
          <div role="status" className="flex flex-col gap-5"><p>{online ? t('sync.online') : t('sync.offline')}</p><p>{waiting ? t('sync.waitingCount', { n: waiting }) : t('sync.allSent')}</p></div>
          {last?.stoppedBy && waiting > 0 && <p>{t(`sync.stopped.${last.stoppedBy}`)}</p>}
        </Panel>}>
        <div className="flex flex-col gap-10 xl:pl-12">
          {router.query.queued && <p role="status" className="text-base leading-5">{t('sync.queuedPatient')}</p>}
          {failed.length > 0 && (
            <Section title={t('sync.failed')}><ul className={bullets}>{failed.map((op) => (
              <li key={op.id}>{line(op)}<p className="mt-1">{op.error?.code === 'DEPENDENCY_FAILED' ? t('sync.dependency') : op.error?.message}</p>
                <div className="my-4 flex"><BtnRow>
                  <button type="button" className={smallBtn} onClick={() => void retry(op.id).then(sync)}>{t('sync.retry')}</button>
                  <button type="button" className={smallBtn} onClick={() => { if (window.confirm(t('sync.discardConfirm'))) void discard(op.id); }}>{t('sync.discard')}</button>
                </BtnRow></div></li>))}</ul></Section>)}
          <Section title={t('sync.waiting')}><ul className={bullets}>{pending.map((op) => <li key={op.id}>{line(op)}</li>)}{pending.length === 0 && <li>{t('common.none')}</li>}</ul></Section>
          <Section title={t('sync.safeTitle')}><ul className={bullets}>{t('sync.safeBody').split(/(?<=\.)\s+/).map((s) => <li key={s}>{s}</li>)}</ul></Section>
        </div>
      </ChatPage>
    </AppShell>
  );
}
