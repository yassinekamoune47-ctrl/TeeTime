import type { ReactNode } from 'react';
import { Sparkles } from 'lucide-react';

export function WorkspacePageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return <header className="hero-banner p-5 sm:p-7">
    <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-20 size-60 rounded-full border border-white/10 bg-white/5" />
    <div aria-hidden="true" className="pointer-events-none absolute -bottom-14 right-24 size-36 rounded-full bg-primary/20 blur-3xl" />
    <div className="relative flex flex-col justify-between gap-4 sm:flex-row sm:flex-wrap sm:items-end">
      <div className="min-w-0 space-y-2">
        <p className="inline-flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.24em] text-gold-highlight">
          <Sparkles size={13} aria-hidden /> TeeTime
        </p>
        <h1 className="page-title text-on-forest">{title}</h1>
        {description && <div className="max-w-2xl text-sm leading-relaxed text-on-forest-muted [&_a]:text-gold-highlight [&_a]:decoration-gold-highlight/60 [&_a:hover]:text-white">{description}</div>}
      </div>
      {actions && <div className="flex min-w-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  </header>;
}
