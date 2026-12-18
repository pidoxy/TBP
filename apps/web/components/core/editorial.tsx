/** Editorial "VIPMedical" design system primitives, built from the AidCare Figma file (fuHCkY7t08meZ6wW1NjPmf).
 *  Warm paper surfaces, ink text, periwinkle accent, Space Mono micro-labels, hairline borders, soft radii. */
import Link from 'next/link';
import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from 'react';
import { ArrowUpRight, ChevronRight } from 'lucide-react';
import { cx } from './ui';

/* ── Urgency ───────────────────────────────────────────────────────────── */
export type Urgency = 'EMERGENCY' | 'URGENT' | 'REFER' | 'MONITOR' | 'ROUTINE';

/** Text colour for an urgency level. REFER rides with URGENT (amber); unknown falls back to muted. */
export function urgencyColor(level?: string | null): string {
  switch ((level ?? '').toUpperCase()) {
    case 'EMERGENCY': return 'text-emergency';
    case 'URGENT':
    case 'REFER': return 'text-urgent';
    case 'MONITOR': return 'text-monitor';
    default: return 'text-muted';
  }
}
function urgencyDot(level?: string | null): string {
  switch ((level ?? '').toUpperCase()) {
    case 'EMERGENCY': return 'bg-emergency';
    case 'URGENT':
    case 'REFER': return 'bg-urgent';
    case 'MONITOR': return 'bg-monitor';
    default: return 'bg-muted';
  }
}

/** Mono urgency word, letter-spaced (as in list rows). */
export function UrgencyLabel({ level, className }: { level?: string | null; className?: string }) {
  return <span className={cx('font-mono text-[11.5px] uppercase tracking-[0.18em]', urgencyColor(level), className)}>{level ?? '—'}</span>;
}

/** Urgency pill: dot + mono word inside a hairline-bordered white pill. */
export function UrgencyPill({ level, className }: { level?: string | null; className?: string }) {
  return (
    <span className={cx('inline-flex shrink-0 items-center gap-2 rounded-full border border-line bg-white py-2 pl-3.5 pr-4', className)}>
      <span className={cx('size-[9px] rounded-full', urgencyDot(level))} aria-hidden="true" />
      <span className={cx('font-mono text-[11.5px] uppercase tracking-[0.18em]', urgencyColor(level))}>{level ?? '—'}</span>
    </span>
  );
}

/* ── Micro-label (Space Mono, uppercase, letter-spaced) ────────────────── */
export function MonoLabel({ children, tone = 'muted', className }: { children: ReactNode; tone?: 'muted' | 'accent'; className?: string }) {
  return <span className={cx('font-mono text-[11.5px] uppercase tracking-[0.18em]', tone === 'accent' ? 'text-accent' : 'text-muted', className)}>{children}</span>;
}

/* ── Buttons ───────────────────────────────────────────────────────────── */
type EButtonVariant = 'primary' | 'outline' | 'ghost';
const eBtnBase = 'inline-flex shrink-0 items-center justify-center gap-2.5 rounded-full px-6 py-3.5 text-[15px] font-medium leading-none transition-colors disabled:opacity-50 disabled:cursor-not-allowed';
function eBtnCls(variant: EButtonVariant) {
  return cx(eBtnBase,
    variant === 'primary' && 'bg-accent text-white hover:brightness-95',
    variant === 'outline' && 'border border-ink text-ink hover:bg-ink hover:text-white',
    variant === 'ghost' && 'text-ink hover:bg-surface');
}
type Common = { variant?: EButtonVariant; arrow?: boolean; className?: string; children: ReactNode };
export function EButton({ variant = 'primary', arrow, className, children, ...p }: Common & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button className={cx(eBtnCls(variant), className)} {...p}>{children}{arrow && <ArrowUpRight size={16} aria-hidden="true" className="shrink-0" />}</button>;
}
export function EButtonLink({ href, variant = 'primary', arrow, className, children, ...p }: Common & { href: string } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'>) {
  return <Link href={href} className={cx(eBtnCls(variant), className)} {...p}>{children}{arrow && <ArrowUpRight size={16} aria-hidden="true" className="shrink-0" />}</Link>;
}

/* ── Card ──────────────────────────────────────────────────────────────── */
export function ECard({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={cx('overflow-clip rounded-[20px] border border-line bg-raised', className)}>{children}</section>;
}
/** Card header row: title + optional action (e.g. a "VIEW ALL" mono link). */
export function ECardHeader({ title, action }: { title: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-center justify-between border-b border-line px-6 py-5">
      <h2 className="text-[19px] font-semibold leading-tight text-ink">{title}</h2>
      {action}
    </div>
  );
}

/* ── Stat tile ─────────────────────────────────────────────────────────── */
export function StatTile({ label, value, note, noteTone = 'monitor' }: { label: ReactNode; value: ReactNode; note?: ReactNode; noteTone?: 'monitor' | 'urgent' | 'muted' }) {
  return (
    <div className="flex flex-1 flex-col gap-2.5 rounded-[20px] border border-line bg-raised px-6 py-5.5">
      <MonoLabel>{label}</MonoLabel>
      <p className="text-[38px] font-medium leading-none tracking-[-0.03em] text-ink">{value}</p>
      {note != null && <p className={cx('text-[13px] leading-snug', noteTone === 'urgent' ? 'text-urgent' : noteTone === 'muted' ? 'text-muted' : 'text-monitor')}>{note}</p>}
    </div>
  );
}

/* ── Avatar monogram ───────────────────────────────────────────────────── */
export function Monogram({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cx('grid size-11 shrink-0 place-items-center rounded-full border border-line bg-surface text-[15px] font-medium text-ink', className)}>{children}</span>;
}

/* ── List row (patient / consultation) ─────────────────────────────────── */
export function ListRow({ href, monogram, title, meta, right, onClick }: {
  href?: string; monogram: ReactNode; title: ReactNode; meta?: ReactNode; right?: ReactNode; onClick?: () => void;
}) {
  const inner = (
    <>
      <Monogram>{monogram}</Monogram>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-[19px] font-semibold leading-tight text-ink">{title}</span>
        {meta != null && <span className="truncate text-[13px] leading-snug text-ink-2">{meta}</span>}
      </span>
      {right}
      <ChevronRight size={16} aria-hidden="true" className="shrink-0 text-muted" />
    </>
  );
  const cls = 'flex w-full items-center gap-4 px-5 py-4 text-left transition-colors hover:bg-surface';
  if (href) return <Link href={href} className={cls}>{inner}</Link>;
  return <button type="button" onClick={onClick} className={cls}>{inner}</button>;
}

/** Hairline divider between list rows. */
export const RowDivider = () => <div className="h-px w-full bg-line" aria-hidden="true" />;

/* ── Page scaffold (header + body) ─────────────────────────────────────── */
export function PageHeader({ title, subtitle, search, action }: {
  title: ReactNode; subtitle?: ReactNode;
  search?: { value: string; onChange: (v: string) => void; onSubmit?: () => void; placeholder?: string; label?: string };
  action?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-4 border-b border-line bg-canvas px-5 py-5 sm:px-9">
      <div className="flex flex-col gap-0.5">
        <h1 className="text-[26px] font-medium leading-tight tracking-[-0.02em] text-ink">{title}</h1>
        {subtitle != null && <p className="text-[15px] leading-normal text-ink-2">{subtitle}</p>}
      </div>
      {(search || action) && (
        <div className="flex items-center gap-3">
          {search && (
            <form role="search" onSubmit={(e) => { e.preventDefault(); search.onSubmit?.(); }} className="min-w-0">
              <input type="search" aria-label={search.label ?? 'Search'} placeholder={search.placeholder} value={search.value} onChange={(e) => search.onChange(e.target.value)}
                className="h-[52px] w-full min-w-0 rounded-[12px] border border-line bg-white px-5 text-[15px] text-ink placeholder:text-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent sm:w-[300px]" />
            </form>
          )}
          {action}
        </div>
      )}
    </header>
  );
}

/** Scrollable body with the design's 36px / 32px padding and a max content width. */
export function PageBody({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx('min-h-0 flex-1 overflow-y-auto bg-canvas px-5 py-6 sm:px-9 sm:py-8', className)}>{children}</div>;
}

/* ── Progress row (e.g. languages today) ───────────────────────────────── */
export function ProgressRow({ label, pct }: { label: ReactNode; pct: number }) {
  const w = Math.max(0, Math.min(100, pct));
  return (
    <div className="flex w-full flex-col gap-1.5">
      <div className="flex items-center justify-between">
        <span className="text-[15px] font-medium text-ink">{label}</span>
        <span className="font-mono text-[11px] tracking-[0.1em] text-muted">{w}%</span>
      </div>
      <div className="h-1.5 w-full overflow-clip rounded-full bg-surface">
        <div className="h-full rounded-full bg-accent" style={{ width: `${w}%` }} />
      </div>
    </div>
  );
}
