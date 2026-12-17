import { useT } from '@/lib/lang';
import type { Urgency } from '@/lib/types';

const KEY = { ROUTINE: 'result.routine', MONITOR: 'result.monitor', REFER: 'result.refer', URGENT: 'result.actNow', EMERGENCY: 'result.actNow' } as const;

/** The urgency word, the same on every screen, so one case never reads "Act now" here and "Emergency" there. URGENT and EMERGENCY are both "Act now". */
export function UrgencyWord({ urgency }: { urgency: Urgency }) { const t = useT(); return <>{t(KEY[urgency])}</>; }
