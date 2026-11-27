import { cx } from './ui';
import { initials } from './AppShell';

export function Avatar({ first, last, size = 40, className }: { first?: string; last?: string; size?: number; className?: string }) {
  return <span aria-hidden="true" style={{ width: size, height: size, fontSize: size * 0.38 }} className={cx('inline-grid shrink-0 place-items-center rounded-full bg-brand-50 font-semibold text-brand-800', className)}>{initials(first, last)}</span>;
}
