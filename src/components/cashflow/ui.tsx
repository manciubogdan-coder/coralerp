// Small shared pieces of the cash flow screens: tiles, chips, panels and URL-kept filters.
import React from 'react';
import { useSearchParams } from 'react-router-dom';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';

export const ALL = '__toate';
/** Filters live in the address, so a reload or a shared link shows the same list. */
export function useUrlState() {
  const [params, setParams] = useSearchParams();
  const get = (k: string) => params.get(k) || '';
  const set = (values: Record<string, string>) => setParams(p => { const next = new URLSearchParams(p); Object.entries(values).forEach(([k, v]) => v && v !== ALL ? next.set(k, v) : next.delete(k)); return next; }, { replace: true });
  return { get, set, params };
}

export function Tile({ label, value, sub, neg, className, children }: { label: string; value?: React.ReactNode; sub?: React.ReactNode; neg?: boolean; className?: string; children?: React.ReactNode }) {
  return <div className={cn('rounded-lg border bg-card p-3 flex flex-col gap-1 min-w-0', className)}>
    <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</span>
    {value != null && <span className={cn('font-mono text-xl tabular-nums', neg && 'text-destructive')}>{value}</span>}
    {children}
    {sub && <span className="text-xs text-muted-foreground leading-snug">{sub}</span>}
  </div>;
}

const TONES = { ok: 'border-primary/50 text-primary', bad: 'border-destructive/60 text-destructive', warn: 'border-amber-500/60 text-amber-600 dark:text-amber-400', plain: 'text-muted-foreground' };
export const Chip = ({ tone = 'plain', title, children }: { tone?: keyof typeof TONES; title?: string; children: React.ReactNode }) =>
  <span title={title} className={cn('inline-block rounded border px-1.5 py-px text-[11px] leading-4 whitespace-nowrap', TONES[tone])}>{children}</span>;

export function Panel({ title, hint, actions, children, className }: { title: string; hint?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return <section className={cn('rounded-lg border bg-card', className)}>
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b px-4 py-3">
      <h2 className="font-semibold">{title}</h2>
      {hint && <span className="text-sm text-muted-foreground min-w-0 flex-1 basis-60">{hint}</span>}
      {actions && <div className="ml-auto flex flex-wrap items-end gap-2">{actions}</div>}
    </div>
    {children}
  </section>;
}

export const Note = ({ children }: { children: React.ReactNode }) => <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">{children}</div>;
export const Field = ({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) => <label className={cn('flex flex-col gap-1 text-xs text-muted-foreground', className)}>{label}{children}</label>;

export function Pick({ label, value, onChange, options, all, className }: { label: string; value: string; onChange: (v: string) => void; options: string[][]; all?: string; className?: string }) {
  return <Field label={label} className={className}>
    <Select value={value || (all ? ALL : options[0]?.[0])} onValueChange={onChange}>
      <SelectTrigger aria-label={label} className="h-9 min-w-36 text-foreground"><SelectValue /></SelectTrigger>
      <SelectContent className="max-h-72 overflow-y-auto">{all && <SelectItem value={ALL}>{all}</SelectItem>}{options.map(([v, t]) => <SelectItem key={v} value={v}>{t}</SelectItem>)}</SelectContent>
    </Select>
  </Field>;
}

export const TH = 'px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground whitespace-nowrap';
export const TD = 'px-3 py-2 align-top';
export const NUM = 'text-right font-mono tabular-nums whitespace-nowrap';
export const nativeSelect = 'h-8 rounded-md border bg-background px-2 text-sm text-foreground';
