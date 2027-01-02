import { Check } from 'lucide-react'
import React from 'react'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { useUsageReadingSurface } from '../usage/UsageReadingTooltip'

export function AccountSwitchRowItem({
  label,
  detail: words,
  active,
  paused = false,
  factsDiffer = false,
  children,
  action,
  footer,
  className,
  ...props
}: Omit<React.ComponentProps<typeof DropdownMenuItem>, 'children'> & {
  label: string
  /** Secondary line: plan, organisation, and what automatic switching does with it. */
  detail?: string | null
  /** Another row has the same name, so the second line tells them apart. */
  factsDiffer?: boolean
  active: boolean
  paused?: boolean
  /** Usage shown in the fixed-width right column so rows line up. */
  children?: React.ReactNode
  /** Rendered beside the item, not inside it, so its own menu item stays separately focusable. */
  action?: React.ReactNode
  footer?: React.ReactNode
}): React.JSX.Element {
  const t = useTranslate()
  const inSurface = useUsageReadingSurface()
  const detail = [words, paused ? t('accounts.switcher.paused', 'paused') : null]
    .filter(Boolean)
    .join(' · ')
  const fullName = detail ? `${label}\n${detail}` : label
  return (
    // Why the wrapper owns the fill: the row and its action are two menu items that must hover as one.
    <div
      data-current={active ? 'true' : undefined}
      data-paused={paused ? 'true' : undefined}
      className="flex flex-wrap items-center rounded-[8px] data-[current=true]:bg-worktree-sidebar-accent data-[current=true]:has-[[data-current]:focus-visible]:inset-ring data-[current=true]:has-[[data-current]:focus-visible]:inset-ring-muted-foreground not-data-[current=true]:hover:has-[[role=menuitem]:not([data-disabled])]:bg-black/8 not-data-[current=true]:has-[[data-highlighted]]:bg-black/8 dark:not-data-[current=true]:hover:has-[[role=menuitem]:not([data-disabled])]:bg-white/14 dark:not-data-[current=true]:has-[[data-highlighted]]:bg-white/14"
    >
      <DropdownMenuItem
        // Why: a title on the whole row would open beside the usage tooltip, so there the name has it.
        title={inSurface ? undefined : fullName}
        {...props}
        aria-current={active ? 'true' : undefined}
        data-current={active ? 'true' : undefined}
        variant="account-row"
        className={cn('min-h-11 min-w-0 flex-1 gap-2 @max-[360px]/accounts:flex-wrap', className)}
      >
        <span className="flex w-4 shrink-0 justify-center">
          {active ? (
            <>
              <Check className="size-3.5 text-worktree-sidebar-accent-foreground!" />
              <span className="sr-only">
                {t('auto.components.status.bar.StatusBar.ff0fbe9311', 'Active')}
              </span>
            </>
          ) : null}
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span
            title={inSurface ? fullName : undefined}
            className={cn('min-w-0 truncate font-medium', inSurface && 'pointer-events-auto')}
          >
            {label}
          </span>
          {detail ? (
            <span
              className={cn(
                'text-xs leading-[1.35] [overflow-wrap:anywhere]',
                factsDiffer ? 'text-foreground' : 'text-muted-foreground'
              )}
            >
              {detail}
            </span>
          ) : null}
        </span>
        {/* Why: a disabled (current) row drops hit testing, which would hide its meters' hover reasons. */}
        {children ? (
          <div className="pointer-events-auto @container/usage flex min-h-7 w-[230px] shrink-0 flex-col justify-center text-xs transition-[height] duration-150 ease-out [interpolate-size:allow-keywords] motion-reduce:transition-none @max-[360px]/accounts:w-full @max-[360px]/accounts:pl-6">
            {children}
          </div>
        ) : null}
      </DropdownMenuItem>
      {action ? <div className="shrink-0">{action}</div> : null}
      {footer ? <div className="basis-full pr-2.5 pb-1.5 pl-[34px]">{footer}</div> : null}
    </div>
  )
}
