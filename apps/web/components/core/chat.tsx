import Link from 'next/link';
import type { FormEvent, ReactNode } from 'react';
import { Avatar } from './Avatar';
import { SendIcon } from './icons';
import { Spinner, cx } from './ui';

/** The one in-app layout, from the AidCare Figma chat frames: the orb with its pill, avatar and card rows, plain headings with bullets,
 *  the cyan Summary on the right (under the answer on phones) and the grey message bar at the foot. Every signed-in page is built from it. */
export function ChatPage({ title, pills, right, top, panel, bar, children, busy }: { title?: string; pills?: ReactNode; right?: ReactNode; top?: ReactNode; panel?: ReactNode; bar?: ReactNode; children: ReactNode; busy?: boolean }) {
  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-[1158px] flex-col px-4 pb-8 pt-4 sm:px-8 xl:min-h-full xl:pb-4 xl:pr-[42px] xl:pt-[38px]">
          {title && <h1 className="sr-only">{title}</h1>}
          {top && <><OrbRow pills={pills} right={right} busy={busy} /><div className="mt-6 xl:ml-[13px] xl:pr-[45px]">{top}</div></>}
          <div className={cx('flex flex-1 flex-col gap-8 xl:flex-row', top && 'mt-6')}>
            <div className={cx('min-w-0 flex-1 xl:ml-[13px]')}>
              {!top && <><OrbRow pills={pills} right={right} busy={busy} className="mb-6 xl:-ml-[13px] xl:mt-6" /></>}
              {children}
            </div>
            {panel && <div className={cx('shrink-0 self-stretch', top ? 'xl:w-[387px]' : 'xl:w-[408px]')}>{panel}</div>}
          </div>
        </div>
      </div>
      {bar && <footer className="z-10 shrink-0 bg-surface px-4 py-4 sm:px-8 xl:pb-10"><div className="mx-auto w-full max-w-[760px]">{bar}</div></footer>}
    </>
  );
}

export function OrbRow({ pills, right, busy, className }: { pills?: ReactNode; right?: ReactNode; busy?: boolean; className?: string }) {
  return (
    <div className={cx('flex items-center gap-x-4', className)}>
      <span aria-hidden="true" className={cx('grid size-10 shrink-0 place-items-center rounded-full border border-line bg-raised', busy && 'motion-safe:animate-pulse')}>
        <span className="size-2.5 rounded-full bg-accent" />
      </span>
      {pills && <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-3">{pills}</div>}
      {right && <div className="ml-auto shrink-0 text-right text-[15px] leading-snug max-sm:max-w-[45%]">{right}</div>}
    </div>
  );
}

/** "Session will end in 10:00" in the file: a plain label and a Medium value. */
export const RightText = ({ label, children }: { label: string; children: ReactNode }) => <>{label}: <span className="font-medium text-brand-800">{children}</span></>;

const cardCls = 'flex min-h-[58px] min-w-0 flex-1 items-center gap-4 rounded-lg border border-card bg-surface px-5 py-3 text-left text-sm leading-5 text-ink';

/** Avatar and bordered card: what a person said, or one row of a list (then the whole card is the link or button). */
export function PersonCard({ children, right, href, onClick, expanded, label }: { children: ReactNode; right?: ReactNode; href?: string; onClick?(): void; expanded?: boolean; label?: string }) {
  const inner = <><span className="min-w-0 flex-1 break-words">{children}</span>{right && <span className="shrink-0 text-muted">{right}</span>}</>;
  return (
    <div className="flex items-center gap-4 xl:gap-6">
      <Avatar />
      {href ? <Link href={href} className={cx(cardCls, 'hover:bg-brand-50')}>{inner}</Link>
        : onClick ? <button type="button" onClick={onClick} aria-expanded={expanded} aria-label={label} className={cx(cardCls, 'hover:bg-brand-50')}>{inner}</button>
          : <div className={cardCls}>{inner}</div>}
    </div>
  );
}

/** A heading with rows under it. */
export function Group({ title, children, as: H = 'h2', action }: { title: string; children: ReactNode; as?: 'h1' | 'h2'; action?: ReactNode }) {
  return (
    <section aria-label={title} className="mb-6">
      <div className="mb-4 flex min-h-5 items-center justify-between gap-3 pl-14 xl:pl-16"><H className="text-base font-normal leading-5">{title}</H>{action}</div>
      <ul className="flex flex-col gap-3">{children}</ul>
    </section>
  );
}

/** The answer: a plain heading, then bullets. 40 px between sections as drawn. */
export const Section = ({ title, children, as: H = 'h2', ...p }: { title: string; children: ReactNode; as?: 'h2' | 'h3' } & Omit<React.HTMLAttributes<HTMLDivElement>, 'title'>) => (
  <div {...p}><H className="font-mono text-[11px] uppercase tracking-[0.2em] text-muted">{title}</H><div className="mt-3">{children}</div></div>);
export const bullets = 'list-disc space-y-3 pl-[26px] text-base leading-5';

/** The cyan Summary: a centred title and plain paragraphs. */
export function Panel({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <aside aria-label={title} className="min-h-full rounded-[20px] border border-line bg-raised px-6 pb-7 pt-6 text-[15px] leading-relaxed text-ink-2 xl:sticky xl:top-[38px] xl:min-h-[min(677px,calc(100dvh-250px))]">
      <h2 className="font-mono text-[11px] uppercase tracking-[0.2em] text-muted">{title}</h2>
      {children && <div className="mt-4 flex flex-col gap-4 break-words">{children}</div>}
    </aside>
  );
}

export const barCls = 'flex min-h-14 items-center gap-1 rounded-2xl bg-subtle px-2 py-1.5 focus-within:outline-2 focus-within:outline-brand-800';
/** The message bar doing one job: search, invite or a note. */
export function TextBar({ label, value, onChange, onSubmit, type = 'search', leading, busy, sendLabel }: { label: string; value: string; onChange(s: string): void; onSubmit?(): void; type?: 'search' | 'email' | 'text'; leading?: ReactNode; busy?: boolean; sendLabel?: string }) {
  const submit = (e: FormEvent) => { e.preventDefault(); onSubmit?.(); };
  return (
    <form role={type === 'search' ? 'search' : undefined} onSubmit={submit} className={barCls} noValidate>
      {leading}
      <input type={type} aria-label={label} placeholder={label} value={value} onChange={(e) => onChange(e.target.value)} className="h-11 min-w-0 flex-1 bg-transparent px-3 text-base text-ink placeholder:text-hint focus:outline-none" />
      <button type="submit" aria-label={sendLabel ?? label} disabled={busy} className="grid h-11 w-11 shrink-0 place-items-center rounded-md text-ink hover:bg-brand-50">{busy ? <Spinner small /> : <SendIcon size={22} />}</button>
    </form>
  );
}

/** "Download as PDF" in the file: small square buttons in a row under the answer. */
export const smallBtn = "relative inline-flex min-h-[27px] items-center rounded-[5px] bg-brand-800 px-2.5 py-0.5 text-base leading-5 text-white after:absolute after:-inset-y-[9px] after:inset-x-0 after:content-[''] hover:opacity-90 disabled:bg-off disabled:opacity-100";
export const BtnRow = ({ children }: { children: ReactNode }) => <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-5">{children}</div>;
export const linkCls = 'inline-flex min-h-11 items-center text-base text-ink underline underline-offset-2';
