import type { ReactNode } from 'react';

export function Card({
  title,
  right,
  children,
  className = '',
  bodyClassName = '',
}: {
  title?: ReactNode;
  right?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section
      className={`rounded-2xl border border-slate-800/80 bg-pitch-850/70 shadow-lg shadow-black/20 ${className}`}
    >
      {title && (
        <header className="flex items-center justify-between gap-2 border-b border-slate-800/70 px-4 py-2.5">
          <h2 className="text-sm font-semibold tracking-wide text-slate-200">{title}</h2>
          {right}
        </header>
      )}
      <div className={`px-4 py-3 ${bodyClassName}`}>{children}</div>
    </section>
  );
}

export function Spinner({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 py-6 text-slate-400" role="status" aria-live="polite">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-600 border-t-sky-400" />
      <span className="text-sm">{label}</span>
    </div>
  );
}

export function Empty({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="py-6 text-center">
      <p className="text-sm font-medium text-slate-300">{title}</p>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div
      role="alert"
      className="rounded-xl border border-rose-900/60 bg-rose-950/40 px-3 py-2.5 text-sm text-rose-200"
    >
      <p>{message}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-2 rounded-lg bg-rose-500/20 px-3 py-1 text-xs font-semibold text-rose-100 ring-1 ring-rose-500/40 hover:bg-rose-500/30"
        >
          Try again
        </button>
      )}
    </div>
  );
}

export function Badge({ children, tone = 'slate' }: { children: ReactNode; tone?: string }) {
  const tones: Record<string, string> = {
    slate: 'bg-slate-700/40 text-slate-200 ring-slate-600/50',
    green: 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/40',
    amber: 'bg-amber-500/15 text-amber-300 ring-amber-500/40',
    sky: 'bg-sky-500/15 text-sky-300 ring-sky-500/40',
    rose: 'bg-rose-500/15 text-rose-300 ring-rose-500/40',
  };
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${tones[tone] ?? tones.slate}`}
    >
      {children}
    </span>
  );
}
