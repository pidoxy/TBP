import Head from 'next/head';
import Link from 'next/link';
import type { ReactNode, Ref } from 'react';
import { ArrowLeft } from 'lucide-react';
import { useLang } from '@/lib/lang';
import { Orb } from './icons';
import { cx } from './ui';

/** The forgot-password layout from the file, used for every page with one thing to do: back arrow top left, an optional picture, a centred
 *  navy title, grey text, one uppercase button and one small line under it. */
export function FocusPage({ head, title, text, mark, onBack, backHref = '/', children, small, footer, titleRef, busy, noindex, testId }: {
  head?: string; title: string; text?: ReactNode; mark?: 'orb' | ReactNode; onBack?(): void; backHref?: string; children?: ReactNode; small?: ReactNode; footer?: ReactNode; titleRef?: Ref<HTMLHeadingElement>; busy?: boolean; noindex?: boolean; testId?: string;
}) {
  const { t } = useLang(); const back = 'absolute left-3 top-4 grid h-11 w-11 place-items-center text-ink'; const arrow = <ArrowLeft size={24} strokeWidth={1.75} aria-hidden="true" />;
  return (
    <div className="relative flex min-h-screen flex-col bg-canvas text-ink">
      <Head><title>{`${head ?? title} · ComCare`}</title><meta name="viewport" content="width=device-width, initial-scale=1" />{noindex && <meta name="robots" content="noindex" />}</Head>
      {onBack ? <button type="button" onClick={onBack} aria-label={t('common.back')} className={back}>{arrow}</button> : <Link href={backHref} aria-label={t('common.back')} className={back}>{arrow}</Link>}
      <main data-testid={testId} className="mx-auto flex w-full max-w-[569px] flex-1 flex-col justify-center gap-6 px-4 pb-10 pt-20">
        {mark === 'orb' ? <Orb size={163} className={cx('self-center', busy && 'motion-safe:animate-[acorb_2.4s_ease-in-out_infinite]')} /> : mark && <div className="self-center">{mark}</div>}
        <h1 ref={titleRef} tabIndex={titleRef ? -1 : undefined} className="text-center text-[28px] font-medium leading-tight text-title outline-none sm:text-[32px]">{title}</h1>
        {text && <div className="text-center text-base leading-6 text-muted">{text}</div>}
        {children}
        {small && <div className="text-center text-sm leading-5 text-muted [&_a]:text-ink [&_a]:underline [&_button]:text-ink [&_button]:underline">{small}</div>}
      </main>
      {footer && <footer className="px-4 pb-6 text-center text-sm text-muted">{footer}</footer>}
    </div>
  );
}
/** Uppercase pill of those pages. */
export const capsCls = 'inline-flex min-h-[60px] w-full items-center justify-center gap-2 rounded-[32px] bg-brand-800 px-6 text-center text-base font-semibold uppercase leading-5 text-white hover:opacity-90 disabled:bg-off disabled:opacity-100';
/** One choice: the code field with its label inside. */
export const choiceCls = 'min-h-[52px] w-full rounded-[5px] border border-code bg-subtle-2 px-4 text-left text-base text-code-ink hover:border-brand-800';
