import { PersonIcon } from './icons';
import { cx } from './ui';

/** The 40 px person circle from the chat. */
export const Avatar = ({ size = 40, className }: { size?: number; className?: string }) => <span aria-hidden="true" style={{ width: size, height: size }} className={cx('inline-grid shrink-0 place-items-center rounded-full border border-card bg-surface text-person', className)}><PersonIcon size={size * 0.36} /></span>;
