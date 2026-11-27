import type { ReactNode } from 'react';

export function WorkspacePageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return <header className="page-panel flex flex-col justify-between gap-4 p-4 sm:flex-row sm:flex-wrap sm:items-center sm:p-6">
    <div className="min-w-0 space-y-1">
      <h1 className="page-title text-brand-green">{title}</h1>
      {description && <div className="page-description">{description}</div>}
    </div>
    {actions && <div className="flex min-w-0 flex-wrap items-center gap-2">{actions}</div>}
  </header>;
}
