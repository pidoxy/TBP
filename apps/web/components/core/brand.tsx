import { useT } from '@/lib/lang';
import { cx } from './ui';

export const initials = (first?: string, last?: string) => `${(first ?? '').trim().charAt(0)}${(last ?? '').trim().charAt(0)}`.toUpperCase() || '?';

export function Logo({ className }: { className?: string }) {
  const t = useT();
  return <span className={cx('inline-flex font-sans text-2xl font-semibold leading-6 text-brand-800', className)}>{t('app.name')}</span>;
}
