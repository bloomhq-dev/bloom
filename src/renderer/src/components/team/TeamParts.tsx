// The pieces of the page: a titled section, a card of rows, and a row with its control at the right edge.
import type { ReactNode } from 'react'
import { cn } from '@/lib/class-names'

export function TeamSection({
  title,
  note,
  action,
  children
}: {
  title: string
  /** Softer, beside the title. */
  note?: string | null
  action?: ReactNode
  children: ReactNode
}): React.JSX.Element {
  return (
    <section className="pt-4.5">
      <div className="flex min-h-7 flex-wrap items-center gap-x-2">
        <h2 className="text-[13px] font-medium text-muted-foreground">{title}</h2>
        {note ? <span className="text-xs text-muted-foreground">{note}</span> : null}
        {action ? <div className="ml-auto">{action}</div> : null}
      </div>
      {children}
    </section>
  )
}

export const TeamCard = ({ children }: { children: ReactNode }): React.JSX.Element => (
  <div className="mt-1 divide-y divide-border overflow-hidden rounded-lg border border-border">
    {children}
  </div>
)

/** The control has one width in every row, so the left and the right edges are straight; under the
 *  texts when the page is narrow. */
export function TeamRow({
  picture,
  children,
  control,
  dimmed = false
}: {
  picture?: ReactNode
  children: ReactNode
  control: ReactNode
  dimmed?: boolean
}): React.JSX.Element {
  return (
    <div className="flex min-h-13 flex-wrap items-center gap-x-3 gap-y-1.5 px-3.5 py-2">
      <div className={cn('flex min-w-0 flex-1 items-center gap-3', dimmed && 'opacity-60')}>
        {picture}
        <div className="min-w-0 flex-1">{children}</div>
      </div>
      <div className="w-72 shrink-0 @max-[40rem]/rail-page:w-full">{control}</div>
    </div>
  )
}
