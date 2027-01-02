import { Zap } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useIntlLocale, useTranslate, type Translate } from '@/i18n/use-translate'
import { uiDateTimeFormat } from '@/i18n/ui-intl-formatters'
import { useSystemHourCycle } from '@/i18n/use-system-hour-cycle'
import type { HourCycle } from '#shared/i18n/system-hour-cycle'
import { useNow } from '@/lib/window-activity/use-now'
import { cn } from '@/lib/class-names'
import { useUltraFastUntilForModel } from './ultra-fast-status'

/** "Ultra-fast until 7:00", in the person's own time. */
export function ultraFastUntilWords(
  t: Translate,
  until: number,
  locale: string,
  hourCycle?: HourCycle
): string {
  const time = uiDateTimeFormat(
    {
      hour: 'numeric',
      minute: '2-digit',
      ...(hourCycle ? { hourCycle } : {})
    },
    locale
  ).format(until)
  return t('inferenceProviders.ultraFastUntil', 'Ultra-fast until {{time}}', { time })
}

/** A small lightning sign behind a model while Ultra-fast is free and on; nothing otherwise. */
export function UltraFastSign({
  model,
  until,
  className
}: {
  model?: string | null
  until?: number | null
  className?: string
}): React.JSX.Element | null {
  const t = useTranslate()
  const locale = useIntlLocale()
  const hourCycle = useSystemHourCycle()
  const fromModel = useUltraFastUntilForModel(model)
  const at = until ?? fromModel
  const now = useNow(30_000, at !== null)
  if (at === null || at <= now) {
    return null
  }
  const words = ultraFastUntilWords(t, at, locale, hourCycle)
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          data-ultra-fast-sign=""
          role="img"
          aria-label={words}
          className={cn('inline-flex shrink-0 items-center text-muted-foreground', className)}
        >
          <Zap aria-hidden className="size-3" />
        </span>
      </TooltipTrigger>
      <TooltipContent side="top" sideOffset={4}>
        {words}
      </TooltipContent>
    </Tooltip>
  )
}

/** A small mark beside a model or account while Ultra-fast is free and on; nothing otherwise. */
export function UltraFastUntilMark({
  until,
  model,
  className
}: {
  /** Known directly, such as from the provider account state. */
  until?: number | null
  /** Or the model id whose account has it. */
  model?: string | null
  className?: string
}): React.JSX.Element | null {
  const t = useTranslate()
  const locale = useIntlLocale()
  const hourCycle = useSystemHourCycle()
  const fromModel = useUltraFastUntilForModel(model)
  const at = until ?? fromModel
  const now = useNow(30_000, at !== null)
  if (at === null || at <= now) {
    return null
  }
  return (
    <Badge
      variant="compactSubtle"
      data-ultra-fast-until=""
      className={cn('font-normal', className)}
    >
      {ultraFastUntilWords(t, at, locale, hourCycle)}
    </Badge>
  )
}
