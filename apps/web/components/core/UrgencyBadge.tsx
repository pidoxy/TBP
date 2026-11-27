import { CircleCheck, OctagonAlert, TriangleAlert } from 'lucide-react';
import { useT } from '@/lib/lang';
import type { Urgency } from '@/lib/types';
import { cx } from './ui';

/** Urgency as shape + word + colour (docs/15 §urgency palette): the same three words the health worker sees on the result,
 *  so one case never reads "Act now" on one screen and "Emergency" on another. URGENT and EMERGENCY are both "Act now". */
export function UrgencyBadge({ urgency, className }: { urgency: Urgency; className?: string }) {
  const t = useT();
  const state = {
    ROUTINE: { icon: CircleCheck, color: 'text-ok-fg border-ok-line', label: 'result.routine' },
    MONITOR: { icon: CircleCheck, color: 'text-ok-fg border-ok-line', label: 'result.monitor' },
    REFER: { icon: TriangleAlert, color: 'text-refer border-refer', label: 'result.refer' },
    URGENT: { icon: OctagonAlert, color: 'text-emergency border-emergency', label: 'result.actNow' },
    EMERGENCY: { icon: OctagonAlert, color: 'text-emergency border-emergency', label: 'result.actNow' },
  }[urgency];
  const Icon = state.icon;
  return <span className={cx('inline-flex items-center gap-2 rounded-md border bg-surface px-2.5 py-1 text-sm font-semibold', state.color, className)}><Icon size={16} aria-hidden="true" />{t(state.label as never)}</span>;
}
