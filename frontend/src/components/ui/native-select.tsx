import type { ComponentProps } from 'react'
import { ChevronDown } from 'lucide-react'
import { cn } from '@/lib/utils'

export function NativeSelect({ className, multiple, ...props }: ComponentProps<'select'>) {
  return <span className="relative block min-w-0">
    <select
      {...props}
      multiple={multiple}
      className={cn(
        'w-full min-w-0 rounded-xl border border-input/70 bg-surface px-3 text-base text-foreground shadow-xs outline-none motion-safe:transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/25 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm',
        multiple ? 'min-h-24 py-2' : 'h-10 appearance-none pr-9',
        className,
      )}
    />
    {!multiple && <ChevronDown aria-hidden className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />}
  </span>
}
