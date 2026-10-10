import { CircleCheck, OctagonAlert, TriangleAlert } from 'lucide-react';
import { useT } from '@/lib/lang';
import type { Urgency } from '@/lib/types';
import { cx } from './ui';

/** Urgency as shape + word + fill (octagon / triangle / circle), readable in greyscale. */
export function UrgencyBadge({ urgency, className }: { urgency: Urgency; className?: string }) {
  const t = useT();
  if (urgency === 'URGENT' || urgency === 'EMERGENCY') return <span className={cx('inline-flex items-center gap-1 rounded-full bg-act px-2.5 py-0.5 text-sm font-bold text-white', className)}><OctagonAlert size={15} aria-hidden="true" />{t('result.actNow')}</span>;
  if (urgency === 'REFER') return <span className={cx('inline-flex items-center gap-1 rounded-full bg-refer px-2.5 py-0.5 text-sm font-bold text-refer-on', className)}><TriangleAlert size={15} aria-hidden="true" />{t('result.refer')}</span>;
  return <span className={cx('inline-flex items-center gap-1 rounded-full border-[1.5px] border-ok-line bg-ok-tint px-2.5 py-0.5 text-sm font-bold text-ok-fg', className)}><CircleCheck size={15} aria-hidden="true" />{t(urgency === 'ROUTINE' ? 'result.routine' : 'result.monitor')}</span>;
}
