import type { ReactNode } from 'react';

export function WorkspacePageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return <header className="flex flex-col justify-between gap-4 rounded-2xl border border-border bg-card p-5 shadow-sm sm:flex-row sm:items-center sm:p-6">
    <div className="min-w-0 space-y-1">
      <h2 className="break-words font-serif text-2xl font-semibold text-brand-green sm:text-3xl">{title}</h2>
      {description && <div className="text-sm leading-relaxed text-muted-foreground">{description}</div>}
    </div>
    {actions && <div className="flex min-w-0 flex-wrap items-center gap-2">{actions}</div>}
  </header>;
}
