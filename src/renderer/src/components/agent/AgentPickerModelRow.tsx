import { Check } from 'lucide-react'
import { ProviderLogo } from '@/components/agent/icons/ProviderLogo'
import { CommandItem } from '@/components/ui/command'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import type { InferenceProvider } from '#shared/inference-providers/inference-providers'

/** How the model in use came to be it, and how much context it works with. */
export type ChosenModel = { context: string | null; byStep: boolean }

/**
 * One model row in the agent picker, for every agent: the live chat's own list and every other
 * agent's catalog list render through it, so rows, highlight and check look the same.
 */
export function AgentPickerModelRow({
  value,
  source,
  label,
  detail,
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
  /** Marks a searched legacy model row with the shared Legacy tag. */
  legacy?: boolean
  current: boolean
  /** Said of the current row only. */
  chosen?: ChosenModel
  disabled?: boolean
  onSelect: () => void
}) {
  const t = useTranslate()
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
      {source ? <ProviderLogo provider={source} size={14} /> : null}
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
      {current && chosen?.context ? (
        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
          <span className="sr-only">{t('contextSize.title', 'Context')} </span>
          {chosen.context}
        </span>
      ) : null}
      {/* Reserve the check slot so selecting a model cannot rewrap its label. */}
      <span className="flex size-3.5 shrink-0 items-center justify-center">
        {current ? (
          <Check
            className={cn(
              'size-3.5',
              chosen && !chosen.byStep ? 'text-primary' : 'text-muted-foreground'
            )}
          />
        ) : null}
      </span>
    </CommandItem>
  )
}
