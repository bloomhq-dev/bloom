import { Check } from 'lucide-react'
import { ProviderLogo } from '@/components/agent/icons/ProviderLogo'
import { CommandItem } from '@/components/ui/command'
import { CareLotus } from '@/components/care-dial/CareLotus'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import type { CareStep } from '#shared/care-dial/care-dial'
import type { InferenceProvider } from '#shared/inference-providers/inference-providers'

/** How the model in use came to be it: by a step, or null for the person's own pick. */
export type ChosenModel = { step: CareStep | null }

/**
 * One model row in the agent picker, for every agent: the live chat's own list and every other
 * agent's catalog list render through it, so rows, highlight and check look the same.
 */
export function AgentPickerModelRow({
  value,
  source,
  label,
  detail,
  line,
  legacy,
  current,
  chosen,
  disabled,
  onSelect
}: {
  value: string
  /** Who runs it, where that is not the agent. */
  source?: InferenceProvider
  label: string
  /** Tells apart rows that share a name (one model from two providers). */
  detail?: string
  /** A menu row, with what its maker says of it (empty for nothing). Its sign stands in front. */
  line?: string
  /** Marks a searched legacy model row with the shared Legacy tag. */
  legacy?: boolean
  current: boolean
  /** Said of the current row only. */
  chosen?: ChosenModel
  disabled?: boolean
  onSelect: () => void
}) {
  const t = useTranslate()
  const check = (
    <Check
      className={cn(
        'size-3.5',
        chosen && chosen.step === null ? 'text-primary' : 'text-muted-foreground'
      )}
    />
  )
  const logo = source ? <ProviderLogo provider={source} size={14} /> : null
  if (line !== undefined) {
    const says = [line, line ? undefined : detail].filter(Boolean).join(' ')
    return (
      <CommandItem
        value={value}
        keywords={[label, line, detail ?? ''].filter(Boolean)}
        selection="palette"
        disabled={disabled}
        data-current={current}
        aria-current={current || undefined}
        title={[label, says].filter(Boolean).join(' · ')}
        onSelect={onSelect}
        onMouseDown={(event) => event.preventDefault()}
      >
        <span className="flex w-9 shrink-0 justify-center">
          {!current ? null : chosen?.step ? (
            <CareLotus step={chosen.step} className="h-3 w-4" />
          ) : (
            check
          )}
        </span>
        <span className={cn('flex min-w-0 items-center gap-2 pr-3', source && 'py-1')}>
          {logo}
          {/* A provider's name can push out the model's, so those two may take a second line. */}
          <span className={source ? 'line-clamp-2 whitespace-normal' : 'truncate'}>{label}</span>
        </span>
        {says ? <span className="truncate text-2xs text-muted-foreground">{says}</span> : null}
      </CommandItem>
    )
  }
  return (
    <CommandItem
      value={value}
      keywords={detail ? [label, detail] : [label]}
      selection="palette"
      className={source ? 'h-auto min-h-8' : undefined}
      disabled={disabled}
      data-current={current}
      aria-current={current || undefined}
      onSelect={onSelect}
      // Keep focus in search; a pick that leaves the picker open keeps typing and Shift+Tab working.
      onMouseDown={(event) => event.preventDefault()}
    >
      {logo}
      <span
        className={cn('flex min-w-0 flex-1 items-baseline gap-2', source && 'my-1 leading-4')}
        title={detail ? `${label} ${detail}` : label}
      >
        <span
          className={cn(
            'min-w-0',
            // The model's end tells two providers' rows apart, so it never gives way.
            source ? 'line-clamp-2 whitespace-normal [overflow-wrap:anywhere]' : 'truncate'
          )}
        >
          {label}
        </span>
        {/* The name gives way first, so long shared names keep their providers apart. */}
        {detail ? (
          <span className="min-w-0 shrink-[0.2] truncate text-xs text-muted-foreground">
            {detail}
          </span>
        ) : null}
      </span>
      {legacy ? (
        <span
          data-legacy-tag=""
          className="shrink-0 rounded-[4px] bg-foreground/7 px-[5px] py-px text-[10.5px] leading-[14px] text-muted-foreground"
        >
          {t('agentPicker.legacyTag', 'Legacy')}
        </span>
      ) : null}
      {/* Reserve the check slot so selecting a model cannot rewrap its label. */}
      <span className="flex size-3.5 shrink-0 items-center justify-center">
        {current ? check : null}
      </span>
    </CommandItem>
  )
}
