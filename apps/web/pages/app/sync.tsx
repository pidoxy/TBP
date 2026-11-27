import { useRouter } from 'next/router';
import { CloudOff, RefreshCw, TriangleAlert, Wifi } from 'lucide-react';
import { AppShell, Splash } from '@/components/core/AppShell';
import { Button, cx } from '@/components/core/ui';
import { useRequireAuth } from '@/lib/auth';
import { useT } from '@/lib/lang';
import type { QueuedOp } from '@/lib/offline/queue';
import { useOfflineQueue } from '@/lib/offline/useOfflineQueue';

/** Sync (FR-OFF-02, Figma 09 "Sync" and "Sync · could not send"): what is waiting on this device, what the server refused, and a
 *  manual retry. Items send by themselves when the device comes back online (the header SyncStatus replays the queue). */
const when = (ms: number) => new Date(ms).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export default function Sync() {
  const t = useT(); const router = useRouter(); const { me, loading } = useRequireAuth();
  const { online, syncing, last, pending, failed, sync, retry, discard } = useOfflineQueue();
  if (loading || !me) return <Splash />;
  const waiting = pending.length + failed.length;
  const Status = online ? Wifi : CloudOff;

  return (
    <AppShell title={t('sync.title')}>
      <h1 className="mb-4 text-2xl font-semibold">{t('sync.title')}</h1>
      {router.query.queued && <p role="status" className="mb-4 font-semibold text-ok-fg">{t('sync.queuedPatient')}</p>}

      <div role="status" className="flex items-start gap-3 rounded-md bg-subtle px-4 py-3">
        <Status size={22} aria-hidden="true" className="mt-0.5 shrink-0 text-ink-2" />
        <div>
          <p className="font-semibold">{online ? t('sync.online') : t('sync.offline')}</p>
          <p className="text-[15px] text-ink-2">{waiting ? t('sync.waitingCount', { n: waiting }) : t('sync.allSent')}</p>
        </div>
      </div>
      {last?.stoppedBy && waiting > 0 && <p className="mt-3 text-[15px] text-ink-2">{t(`sync.stopped.${last.stoppedBy}`)}</p>}

      {failed.length > 0 && (
        <section className="mt-6">
          <h2 className="mb-1 flex items-center gap-2 text-lg font-semibold"><TriangleAlert size={20} aria-hidden="true" className="text-refer-fg" />{t('sync.failed')}</h2>
          <ul className="divide-y divide-line border-y border-line">
            {failed.map((op) => (
              <Item key={op.id} op={op} status={t('sync.statusFailed')} tone="failed">
                <p className="mt-1 text-[15px] text-ink-2">{op.error?.code === 'DEPENDENCY_FAILED' ? t('sync.dependency') : op.error?.message}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button size="sm" variant="secondary" onClick={() => void retry(op.id).then(sync)}>{t('sync.retry')}</Button>
                  <Button size="sm" variant="ghost" onClick={() => { if (window.confirm(t('sync.discardConfirm'))) void discard(op.id); }}>{t('sync.discard')}</Button>
                </div>
              </Item>))}
          </ul>
        </section>)}

      {pending.length > 0 && (
        <section className="mt-6">
          <h2 className="mb-1 text-lg font-semibold">{t('sync.waiting')}</h2>
          <ul className="divide-y divide-line border-y border-line">
            {pending.map((op) => <Item key={op.id} op={op} status={t('sync.statusWaiting')} tone="waiting" />)}
          </ul>
        </section>)}

      {waiting > 0 && (
        <>
          <div className="mt-6">
            <h2 className="text-base font-semibold">{t('sync.safeTitle')}</h2>
            <p className="text-[15px] text-ink-2">{t('sync.safeBody')}</p>
          </div>
          <div className="mt-6"><Button size="cta" className="w-full sm:w-auto" loading={syncing} disabled={!online || pending.length === 0} onClick={() => void sync()}><RefreshCw size={18} aria-hidden="true" />{syncing ? t('sync.syncing') : t('sync.now')}</Button></div>
        </>)}
    </AppShell>
  );
}

function Item({ op, status, tone, children }: { op: QueuedOp; status: string; tone: 'waiting' | 'failed'; children?: React.ReactNode }) {
  return (
    <li className="py-3">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{op.label}</p>
          <p className="text-sm text-muted">{when(op.createdAt)}</p>
        </div>
        <span className={cx('shrink-0 rounded-md px-2.5 py-0.5 text-sm font-semibold', tone === 'failed' ? 'bg-refer-tint text-refer-fg' : 'bg-line text-ink-2')}>{status}</span>
      </div>
      {children}
    </li>
  );
}
