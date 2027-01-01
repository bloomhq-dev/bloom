import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'

/** A name, a softer remark and a value, with the bar for how much is used under them. */
export function UsageMeterRow({
  label,
  remark,
  value,
  usedPercent,
  high = false,
  passedPercent = null,
  blocked = null
}: {
  label: string
  remark?: React.ReactNode
  value: string | null
  /** Null while it is not known: then there is no bar, which would read as nothing used. */
  usedPercent: number | null
  high?: boolean
  passedPercent?: number | null
  /** Why this limit does not count now, such as a week that is used up. */
  blocked?: string | null
}): React.JSX.Element {
  const t = useTranslate()
  const passed =
    passedPercent === null
      ? null
      : t('statusBar.usage.passed', '{{percent}}% of the time has passed', {
          percent: Math.round(passedPercent)
        })
  const bar =
    usedPercent === null ? null : (
      <div className="py-1.5">
        <div className="relative h-1 rounded-full bg-foreground/12">
          <div
            className={cn(
              'h-full rounded-full',
              high ? 'bg-agent-question' : 'bg-muted-foreground'
            )}
            style={{ width: `${usedPercent}%` }}
          />
          {passedPercent === null ? null : (
            <span
              data-studio-usage-passed=""
              className="absolute -top-[3px] h-2.5 w-0.5 -translate-x-1/2 rounded-full bg-foreground/70"
              style={{ left: `${passedPercent}%` }}
            />
          )}
        </div>
      </div>
    )
  return (
    <div
      title={blocked ?? undefined}
      className={cn(bar === null && 'pb-3', blocked && 'opacity-60')}
    >
      <div className="flex min-w-0 items-baseline gap-2 leading-5">
        <span className="shrink-0">{label}</span>
        <span className="ml-auto min-w-0 truncate text-xs text-muted-foreground tabular-nums">
          {remark}
        </span>
        {value === null ? null : (
          <span
            className={cn('shrink-0 font-medium tabular-nums', high && 'text-agent-question-text')}
          >
            {value}
          </span>
        )}
        {high ? (
          <span className="sr-only">{t('statusBar.usage.nearlyUsedUp', 'nearly used up')}</span>
        ) : null}
        {passed ? <span className="sr-only">{passed}</span> : null}
      </div>
      {bar && passed ? (
        <Tooltip>
          <TooltipTrigger asChild>{bar}</TooltipTrigger>
          <TooltipContent side="top" sideOffset={2}>
            {passed}
          </TooltipContent>
        </Tooltip>
      ) : (
        bar
      )}
    </div>
  )
}
