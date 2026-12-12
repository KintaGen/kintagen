// Small building blocks shared by the GC-MS results, styled like the LD50 results.
import React from 'react';

/** A results card: title, caption and optional actions on the right. */
export function Section({
  title,
  caption,
  actions,
  children,
  id,
  sectionRef,
}: {
  title: React.ReactNode;
  caption?: React.ReactNode;
  actions?: React.ReactNode;
  children?: React.ReactNode;
  id?: string;
  sectionRef?: React.Ref<HTMLElement>;
}) {
  return (
    <section id={id} ref={sectionRef} className="scroll-mt-4 min-w-0 space-y-4 rounded-lg bg-gray-800 p-3 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 max-w-3xl">
          <h3 className="font-semibold text-white">{title}</h3>
          {caption && <div className="mt-1 text-xs text-gray-400">{caption}</div>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children}
    </section>
  );
}

/** A sub-heading inside a section. */
export function SubHeader({ title, caption, actions }: { title: React.ReactNode; caption?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0 max-w-3xl">
        <h4 className="text-sm font-semibold text-gray-100">{title}</h4>
        {caption && <div className="mt-0.5 text-xs text-gray-400">{caption}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Chip({ label, value, sub, tone = 'plain', title }: {
  label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: 'plain' | 'warn' | 'good'; title?: string;
}) {
  const colour = tone === 'warn' ? 'text-amber-300' : tone === 'good' ? 'text-emerald-300' : 'text-gray-100';
  return (
    <div className="rounded-lg border border-gray-700 bg-gray-900/60 px-3 py-2" title={title}>
      <div className="text-[11px] uppercase tracking-wide text-gray-400">{label}</div>
      <div className={`text-sm font-semibold ${colour}`}>{value}</div>
      {sub && <div className="text-xs text-gray-400">{sub}</div>}
    </div>
  );
}

export function ExportButton({ onClick, children, disabled }: { onClick: () => void; children: React.ReactNode; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="rounded-md border border-gray-600 px-3 py-1.5 text-sm text-gray-200 hover:border-gray-400 disabled:opacity-40"
    >
      {children}
    </button>
  );
}

export function Segmented<T extends string | number>({ options, value, onChange, label }: {
  options: { value: T; label: string; title?: string }[]; value: T; onChange: (v: T) => void; label?: string;
}) {
  return (
    <div className="flex items-center gap-2 text-xs">
      {label && <span className="text-gray-400">{label}</span>}
      <div className="flex flex-wrap gap-1 rounded-md bg-gray-900 p-1">
        {options.map((o) => (
          <button
            key={String(o.value)}
            type="button"
            title={o.title}
            onClick={() => onChange(o.value)}
            className={`rounded px-2.5 py-1 ${
              o.value === value ? 'bg-blue-600 font-semibold text-white' : 'text-gray-300 hover:bg-gray-800'
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Dot({ color }: { color: string }) {
  return <span className="mr-2 inline-block h-2.5 w-2.5 flex-shrink-0 rounded-full align-middle" style={{ backgroundColor: color }} aria-hidden />;
}

export function Notes({ items, tone = 'warn' }: { items: string[]; tone?: 'warn' | 'plain' }) {
  if (!items.length) return null;
  return (
    <div
      className={`space-y-1 rounded-md border p-3 text-xs ${
        tone === 'warn' ? 'border-amber-800/60 bg-amber-950/30 text-amber-200' : 'border-gray-700 bg-gray-900/40 text-gray-300'
      }`}
    >
      {items.map((n, i) => <p key={`${i}-${n.slice(0, 20)}`}>{n}</p>)}
    </div>
  );
}
