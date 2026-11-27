import { CircleCheck, Eye, ArrowUpRight, OctagonAlert, TriangleAlert } from 'lucide-react';
import { useT } from '@/lib/lang';
import type { Urgency } from '@/lib/types';
import { cx } from './ui';

/** Paper F01: five distinct urgency states, each with an icon and explicit label. */
export function UrgencyBadge({ urgency, className }: { urgency: Urgency; className?: string }) {
  const t = useT();
  const state = {
    ROUTINE: { icon: CircleCheck, color: 'text-ok-fg border-ok-line', label: 'result.routine' },
    MONITOR: { icon: Eye, color: 'text-monitor border-monitor', label: 'result.monitor' },
    REFER: { icon: ArrowUpRight, color: 'text-refer border-refer', label: 'result.refer' },
    URGENT: { icon: TriangleAlert, color: 'text-urgent border-urgent', label: 'result.urgent' },
    EMERGENCY: { icon: OctagonAlert, color: 'text-emergency border-emergency', label: 'result.emergency' },
  }[urgency];
  const Icon = state.icon;
  return <span className={cx('inline-flex items-center gap-2 rounded-md border bg-surface px-2.5 py-1 text-sm font-semibold', state.color, className)}><Icon size={16} aria-hidden="true" />{t(state.label as never)}</span>;
}
