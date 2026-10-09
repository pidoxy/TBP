import { useEffect, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import type { ApiError } from '@/lib/api';

const cx = (...c: (string | false | undefined)[]) => c.filter(Boolean).join(' ');

export function Button({ variant = 'primary', loading, className, children, disabled, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'danger' | 'ghost'; loading?: boolean }) {
  const v = {
    primary: 'bg-emerald-800 text-white hover:bg-emerald-900 disabled:bg-emerald-800/50',
    secondary: 'bg-white text-emerald-900 border border-emerald-800/30 hover:bg-emerald-50 disabled:opacity-50',
    danger: 'bg-red-700 text-white hover:bg-red-800 disabled:bg-red-700/50',
    ghost: 'text-emerald-900 hover:bg-emerald-50 disabled:opacity-50',
  }[variant];
  return (
    <button className={cx('inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 py-2 text-base font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2', v, className)} disabled={disabled || loading} {...p}>
      {loading && <Spinner small />}{children}
    </button>
  );
}

export function Spinner({ small }: { small?: boolean }) {
  return <span role="status" aria-label="Loading" className={cx('inline-block animate-spin rounded-full border-2 border-current border-t-transparent', small ? 'h-4 w-4' : 'h-6 w-6')} />;
}

interface FieldProps { label: string; hint?: string; error?: string; optionalLabel?: string; children: ReactNode; htmlFor: string }
export function Field({ label, hint, error, optionalLabel, children, htmlFor }: FieldProps) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={htmlFor} className="text-sm font-medium text-slate-800">{label}{optionalLabel && <span className="ml-1 font-normal text-slate-500">({optionalLabel})</span>}</label>
      {children}
      {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : hint ? <p className="text-sm text-slate-500">{hint}</p> : null}
    </div>
  );
}
const inputCls = 'min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-600/30 aria-[invalid=true]:border-red-600';
export const Input = ({ className, ...p }: InputHTMLAttributes<HTMLInputElement>) => <input className={cx(inputCls, className)} {...p} />;
export const Select = ({ className, ...p }: SelectHTMLAttributes<HTMLSelectElement>) => <select className={cx(inputCls, className)} {...p} />;
export const Textarea = ({ className, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea className={cx(inputCls, 'min-h-24', className)} {...p} />;

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx('rounded-xl border border-slate-200 bg-white p-5 shadow-sm', className)}>{children}</div>;
}

export function Alert({ kind = 'error', children }: { kind?: 'error' | 'info' | 'success' | 'warning'; children: ReactNode }) {
  const s = { error: 'border-red-300 bg-red-50 text-red-900', info: 'border-sky-300 bg-sky-50 text-sky-900', success: 'border-emerald-300 bg-emerald-50 text-emerald-900', warning: 'border-amber-300 bg-amber-50 text-amber-900' }[kind];
  return <div role={kind === 'error' ? 'alert' : 'status'} className={cx('rounded-lg border px-4 py-3 text-sm', s)}>{children}</div>;
}
export const ErrorAlert = ({ error }: { error: ApiError | Error | null }) => (error ? <Alert>{error.message}</Alert> : null);

export function Badge({ children, tone = 'slate' }: { children: ReactNode; tone?: 'slate' | 'green' | 'amber' | 'red' | 'blue' }) {
  const t = { slate: 'bg-slate-100 text-slate-700', green: 'bg-emerald-100 text-emerald-800', amber: 'bg-amber-100 text-amber-900', red: 'bg-red-100 text-red-800', blue: 'bg-sky-100 text-sky-800' }[tone];
  return <span className={cx('inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold', t)}>{children}</span>;
}

export function Modal({ title, onClose, children }: { title: string; onClose(): void; children: ReactNode }) {
  useEffect(() => { const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={title} className="max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:max-w-xl sm:rounded-2xl">
        <div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-semibold text-slate-900">{title}</h2><button aria-label="Close" onClick={onClose} className="rounded p-2 text-slate-500 hover:bg-slate-100">✕</button></div>
        {children}
      </div>
    </div>
  );
}

export const urgencyTone = (u?: string | null): 'green' | 'amber' | 'red' | 'slate' => (u === 'ROUTINE' || u === 'MONITOR' ? 'green' : u === 'REFER' ? 'amber' : u === 'URGENT' || u === 'EMERGENCY' ? 'red' : 'slate');
