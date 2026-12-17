import { useEffect, useState, type ButtonHTMLAttributes, type Ref, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { ChevronDown, Eye, X } from 'lucide-react';
import type { ApiError } from '@/lib/api';
import { EyeOffIcon } from './icons';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

/** Buttons as drawn: a solid indigo pill for the action, underlined Poppins Medium text for anything secondary. `sm` is the 30 px chat pill with a 44 px touch area. */
export function Button({ variant = 'primary', size = 'md', loading, className, children, disabled, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'danger' | 'ghost'; size?: 'md' | 'cta' | 'sm' | 'xl'; loading?: boolean }) {
  return (
    <button aria-busy={loading || undefined} className={cx(buttonCls(variant, size), className)} disabled={disabled || loading} {...p}>
      {loading && <Spinner small />}{children}
    </button>
  );
}
/** The same look for links. */
export function buttonCls(variant: 'primary' | 'secondary' | 'danger' | 'ghost' = 'primary', size: 'md' | 'cta' | 'sm' | 'xl' = 'md') {
  const solid = 'rounded-[32px] bg-brand-800 text-white hover:opacity-90 disabled:bg-off disabled:opacity-100'; const text = 'text-[#111111] underline underline-offset-2 disabled:text-muted disabled:no-underline';
  const v = { primary: solid, danger: solid, secondary: text, ghost: text }[variant]; const link = v === text;
  const h = { sm: cx("relative min-h-[30px] after:absolute after:-inset-y-[7px] after:inset-x-0 after:content-['']", link ? 'text-sm' : 'px-4 text-xs'), md: cx('min-h-12 text-base', link ? 'px-2' : 'px-7'), cta: cx('min-h-[60px] text-base', link ? 'px-2' : 'px-8 font-semibold'), xl: 'min-h-16 px-8 text-[22px]' }[size];
  return cx('inline-flex items-center justify-center gap-2 text-center font-medium leading-tight disabled:cursor-not-allowed', h, v);
}
/** Filters: the current one is the chat pill, the rest are plain text. */
export const pillCls = (on: boolean) => cx("relative inline-flex min-h-[30px] shrink-0 items-center gap-2 rounded-full px-4 text-xs font-medium after:absolute after:-inset-y-[7px] after:inset-x-0 after:content-['']", on ? 'bg-brand-800 text-white' : 'text-ink hover:bg-brand-50');

export function Spinner({ small }: { small?: boolean }) {
  return <span role="status" aria-label="Loading" className={cx('inline-block rounded-full border-2 border-current border-t-transparent motion-safe:animate-[acspin_.9s_linear_infinite]', small ? 'h-4 w-4' : 'h-6 w-6')} />;
}

interface FieldProps { code?: boolean; label: string; hint?: string; error?: string; optionalLabel?: string; children: ReactNode; htmlFor: string; action?: ReactNode }
export function Field({ label, hint, error, optionalLabel, children, htmlFor, action, code }: FieldProps) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div className="flex items-center justify-between gap-3">
        <label htmlFor={htmlFor} className={code ? 'text-sm text-title' : 'text-base text-muted'}>{label}{optionalLabel && <span className="ml-1 text-sm">({optionalLabel})</span>}</label>{action}
      </div>
      {children}
      {error ? <p role="alert" className="text-sm text-error">{error}</p> : hint ? <p className="text-sm text-muted">{hint}</p> : null}
    </div>
  );
}
const inputCls = 'min-h-14 w-full rounded-md border border-line-strong bg-surface px-4 py-2 text-base text-ink-2 placeholder:text-hint focus:border-brand-800 focus-visible:outline-2 focus-visible:outline-brand-800 focus-visible:outline-offset-1 aria-[invalid=true]:border-error disabled:bg-subtle disabled:text-muted';
/** `code` is the field of the forgot-password pages: 5 px corners, blue-grey line. */
const codeCls = 'rounded-[5px]! border-code! bg-subtle-2! text-code-ink!';
export const Input = ({ className, code, ...p }: InputHTMLAttributes<HTMLInputElement> & { ref?: Ref<HTMLInputElement>; code?: boolean }) => <input className={cx(inputCls, code && codeCls, className)} {...p} />;
export const Select = ({ className, ...p }: SelectHTMLAttributes<HTMLSelectElement>) => <span className="relative block"><select className={cx(inputCls, 'appearance-none pr-11', className)} {...p} /><ChevronDown size={20} aria-hidden="true" className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-ink" /></span>;
export const Textarea = ({ className, code, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement> & { ref?: Ref<HTMLTextAreaElement>; code?: boolean }) => <textarea className={cx(inputCls, 'min-h-24 py-3', code && codeCls, className)} {...p} />;

/** Password with the design's eye and "Hide" control on the label row. */
export function PasswordField({ label, hint, error, showLabel, hideLabel, code, ...p }: InputHTMLAttributes<HTMLInputElement> & { code?: boolean; id: string; label: string; hint?: string; error?: string; showLabel: string; hideLabel: string }) {
  const [shown, setShown] = useState(false);
  return (
    <Field code={code} label={label} hint={hint} error={error} htmlFor={p.id} action={
      <button type="button" aria-pressed={shown} aria-controls={p.id} onClick={() => setShown((s) => !s)} className="-my-2 inline-flex min-h-11 items-center gap-2 text-lg text-muted">
        {shown ? <EyeOffIcon /> : <Eye size={22} aria-hidden="true" />}{shown ? hideLabel : showLabel}
      </button>}>
      <Input code={code} type={shown ? 'text' : 'password'} {...p} />
    </Field>
  );
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx('bg-surface', className)}>{children}</div>;
}

export function Alert({ kind = 'error', children }: { kind?: 'error' | 'info' | 'success' | 'warning'; children: ReactNode }) {
  return <div role={kind === 'error' ? 'alert' : 'status'} className={cx('text-base leading-6', kind === 'error' ? 'text-error' : 'text-ink')}>{children}</div>;
}
export const ErrorAlert = ({ error }: { error: ApiError | Error | null }) => (error ? <Alert>{error.message}</Alert> : null);

export const Badge = ({ children }: { children: ReactNode; tone?: string }) => <span className="inline-flex shrink-0 items-center gap-1.5 font-ui text-sm text-muted">{children}</span>;

export function Modal({ title, onClose, children }: { title: string; onClose(): void; children: ReactNode }) {
  useEffect(() => { const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 p-0 sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={title} className="max-h-[92vh] w-full overflow-y-auto rounded-t-lg bg-surface p-6 sm:max-w-xl sm:rounded-lg sm:p-8">
        <div className="mb-4 flex items-center justify-between"><h2 className="text-2xl font-normal text-panel-title">{title}</h2><button aria-label="Close" onClick={onClose} className="grid h-11 w-11 place-items-center rounded-full text-ink hover:bg-brand-50"><X size={22} aria-hidden="true" /></button></div>
        {children}
      </div>
    </div>
  );
}

export function EmptyState({ title, body, action }: { title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-16 text-center">
      <p className="text-base text-ink">{title}</p>
      {body && <p className="max-w-xs text-base text-muted">{body}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cx('rounded-sm bg-brand-50 motion-safe:animate-pulse', className)} />;
}
