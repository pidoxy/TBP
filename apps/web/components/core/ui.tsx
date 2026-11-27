import { useEffect, type ButtonHTMLAttributes, type Ref, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { X } from 'lucide-react';
import type { ApiError } from '@/lib/api';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

/** Paper F01: 48 px primary controls, 44 px compact targets. Loading keeps width and sets aria-busy. */
export function Button({ variant = 'primary', size = 'md', loading, className, children, disabled, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'danger' | 'ghost'; size?: 'md' | 'cta' | 'sm'; loading?: boolean }) {
  const v = {
    primary: 'border border-brand-800 bg-brand-800 text-white hover:bg-brand-700 active:bg-brand-950 disabled:bg-subtle disabled:text-muted',
    secondary: 'bg-surface text-brand-800 border border-line-strong hover:bg-brand-50 disabled:text-muted disabled:border-line',
    danger: 'border border-act bg-act text-white hover:bg-act-fg disabled:bg-subtle disabled:text-muted',
    ghost: 'text-brand-800 hover:bg-brand-50 disabled:text-muted',
  }[variant];
  const h = { md: 'min-h-12 px-4', cta: 'min-h-12 px-4 text-base', sm: 'min-h-11 px-3 text-[15px]' }[size];
  return (
    <button aria-busy={loading || undefined} className={cx('inline-flex items-center justify-center gap-2 rounded-md font-semibold transition-colors duration-100 disabled:cursor-not-allowed', h, v, className)} disabled={disabled || loading} {...p}>
      {loading && <Spinner small />}{children}
    </button>
  );
}

export function Spinner({ small }: { small?: boolean }) {
  return <span role="status" aria-label="Loading" className={cx('inline-block rounded-full border-2 border-current border-t-transparent motion-safe:animate-[acspin_.9s_linear_infinite]', small ? 'h-4 w-4' : 'h-6 w-6')} />;
}

interface FieldProps { label: string; hint?: string; error?: string; optionalLabel?: string; children: ReactNode; htmlFor: string }
export function Field({ label, hint, error, optionalLabel, children, htmlFor }: FieldProps) {
  return (
    <div className="paper-field flex flex-col gap-2" data-invalid={!!error || undefined}>
      <label htmlFor={htmlFor} className="text-sm font-semibold text-muted">{label}{optionalLabel && <span className="ml-1 font-normal text-muted">({optionalLabel})</span>}</label>
      {children}
      {error ? <p role="alert" className="text-sm font-medium text-act-fg">{error}</p> : hint ? <p className="text-sm text-muted">{hint}</p> : null}
    </div>
  );
}
const inputCls = 'min-h-12 w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-base text-ink placeholder:text-muted focus:border-brand-800 focus:outline-none focus-visible:outline-2 focus-visible:outline-brand-800 focus-visible:outline-offset-3 aria-[invalid=true]:border-act disabled:bg-canvas disabled:text-muted';
export const Input = ({ className, ...p }: InputHTMLAttributes<HTMLInputElement> & { ref?: Ref<HTMLInputElement> }) => <input className={cx(inputCls, className)} {...p} />;
export const Select = ({ className, ...p }: SelectHTMLAttributes<HTMLSelectElement>) => <select className={cx(inputCls, className)} {...p} />;
export const Textarea = ({ className, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement> & { ref?: Ref<HTMLTextAreaElement> }) => <textarea className={cx(inputCls, 'min-h-24', className)} {...p} />;

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx('border-b border-line bg-surface py-5', className)}>{children}</div>;
}

/** Neutral Paper surfaces keep state labels and icons legible. */
export function Alert({ kind = 'error', children }: { kind?: 'error' | 'info' | 'success' | 'warning'; children: ReactNode }) {
  const s = {
    error: 'border-act/40 bg-act-tint text-act-fg', info: 'border-info-fg/25 bg-info-bg text-info-fg',
    success: 'border-ok-line/30 bg-ok-tint text-ok-fg', warning: 'border-refer/60 bg-refer-tint text-refer-fg',
  }[kind];
  return <div role={kind === 'error' ? 'alert' : 'status'} className={cx('rounded-md border px-4 py-3 text-[15px] leading-snug', s)}>{children}</div>;
}
export const ErrorAlert = ({ error }: { error: ApiError | Error | null }) => (error ? <Alert>{error.message}</Alert> : null);

export type BadgeTone = 'slate' | 'green' | 'amber' | 'red' | 'blue' | 'draft';
export function Badge({ children, tone = 'slate' }: { children: ReactNode; tone?: BadgeTone }) {
  const t = {
    slate: 'bg-line text-ink-2', green: 'bg-ok-tint text-ok-fg', amber: 'bg-refer-tint text-refer-fg',
    red: 'bg-act-tint text-act-fg', blue: 'bg-info-bg text-info-fg', draft: 'bg-draft-bg text-draft-fg',
  }[tone];
  return <span className={cx('inline-flex items-center gap-1 rounded-md px-2.5 py-0.5 text-sm font-semibold', t)}>{children}</span>;
}

export function Modal({ title, onClose, children }: { title: string; onClose(): void; children: ReactNode }) {
  useEffect(() => { const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/50 p-0 sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={title} className="max-h-[92vh] w-full overflow-y-auto rounded-t-md bg-surface p-5  sm:max-w-xl sm:rounded-md">
        <div className="mb-4 flex items-center justify-between"><h2 className="text-xl font-semibold text-ink">{title}</h2><button aria-label="Close" onClick={onClose} className="grid h-11 w-11 place-items-center rounded-md text-muted hover:bg-canvas"><X size={22} aria-hidden="true" /></button></div>
        {children}
      </div>
    </div>
  );
}

export function EmptyState({ title, body, action }: { title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-lg border border-line bg-surface px-6 py-10 text-center">
      <p className="text-lg font-semibold text-ink">{title}</p>
      {body && <p className="max-w-xs text-base text-ink-2">{body}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cx('rounded-md bg-line motion-safe:animate-pulse', className)} />;
}

export const urgencyTone = (u?: string | null): 'green' | 'amber' | 'red' | 'slate' => (u === 'ROUTINE' || u === 'MONITOR' ? 'green' : u === 'REFER' ? 'amber' : u === 'URGENT' || u === 'EMERGENCY' ? 'red' : 'slate');
