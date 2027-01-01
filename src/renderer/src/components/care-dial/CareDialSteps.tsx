import { Check, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { limitName } from '@/components/job-costs/job-cost-words'
import { CARE_STEPS, type CareAgent, type CareStep } from '#shared/care-dial/care-dial'
import { careDialTitle, careStepName, careStepWords } from './care-dial-words'

const LIMITS = ['session', 'weekly', 'monthly'] as const

/** Which limit the estimates will be a share of; only this computer's sign-in is known here. */
function useLimitName(agent: CareAgent, here: boolean): string | null {
  const t = useTranslate()
  const limit = useAppStoreKey('rateLimits', (limits) =>
    here ? (LIMITS.find((name) => limits[agent]?.[name]) ?? null) : null
  )
  return limit && limitName({ limit }, t)
}

/** Steps through the window's rows; the browser's own Tab order stays. */
function moveFocus(event: React.KeyboardEvent<HTMLElement>): void {
  const by = { ArrowDown: 1, ArrowUp: -1 }[event.key]
  if (!by) {
    return
  }
  const rows = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')]
  const { activeElement } = document
  const at = activeElement instanceof HTMLButtonElement ? rows.indexOf(activeElement) : -1
  event.preventDefault()
  rows[(at + by + rows.length) % rows.length]?.focus()
}

/** The dial's small window: three steps, and the way to choose the model oneself. */
export function CareDialSteps({
  agent,
  here,
  step,
  ownModel,
  missing,
  disabledReason,
  onTurn,
  onChooseModel
}: {
  agent: CareAgent
  /** The chat runs on this computer. */
  here: boolean
  /** Null for an own choice. */
  step: CareStep | null
  /** The model in use, named at the last row while it is an own choice. */
  ownModel: string | null
  /** Steps whose model this agent does not list here. */
  missing: readonly CareStep[]
  disabledReason: string | null
  onTurn: (step: CareStep) => void
  /** Gets the button that was pressed. */
  onChooseModel: (from: HTMLElement) => void
}): React.JSX.Element {
  const t = useTranslate()
  const limit = useLimitName(agent, here)
  const noEstimate = t('careDial.noEstimate', 'no estimate yet')
  return (
    <div role="group" aria-label={careDialTitle(t)} className="flex flex-col" onKeyDown={moveFocus}>
      <div className="flex items-baseline justify-between gap-3 px-3 pt-2.5 pb-1">
        <span className="text-xs font-semibold text-muted-foreground">{careDialTitle(t)}</span>
        <span className="truncate text-2xs text-muted-foreground">
          {limit
            ? t('careDial.limitNoEstimate', '{{limit}}: no estimate yet', { limit })
            : noEstimate}
        </span>
      </div>
      <div className="flex flex-col p-1">
        {CARE_STEPS.map((candidate) => {
          const gone = missing.includes(candidate)
          return (
            <Button
              key={candidate}
              type="button"
              variant="ghost"
              data-care-step={candidate}
              aria-pressed={candidate === step}
              disabled={disabledReason !== null || gone}
              className="h-auto w-full items-start justify-start gap-2 px-2 py-1.5 text-left font-normal whitespace-normal aria-pressed:bg-accent"
              onClick={() => onTurn(candidate)}
            >
              <span className="flex h-[18px] w-3.5 shrink-0 items-center">
                {candidate === step ? <Check className="size-3.5 text-muted-foreground" /> : null}
              </span>
              {/* Estimates get the right-hand side of this row. */}
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] leading-[18px] font-medium">
                  {careStepName(candidate, t)}
                </span>
                <span className="block text-xs text-muted-foreground">
                  {gone
                    ? t('careDial.missing', 'Its model is not available here.')
                    : careStepWords(candidate, t)}
                </span>
              </span>
            </Button>
          )
        })}
      </div>
      {disabledReason ? (
        <p className="px-3 pb-2 text-xs text-muted-foreground">{disabledReason}</p>
      ) : null}
      <div className="border-t border-border p-1">
        <Button
          type="button"
          variant="ghost"
          aria-pressed={step === null}
          className="h-auto w-full justify-start gap-2 px-2 py-1.5 text-left text-[13px] font-normal aria-pressed:bg-accent"
          onClick={(event) => onChooseModel(event.currentTarget)}
        >
          <span className="flex w-3.5 shrink-0 items-center">
            {step === null ? <Check className="size-3.5 text-muted-foreground" /> : null}
          </span>
          <span className="shrink-0">{t('careDial.chooseModel', 'Choose the model yourself')}</span>
          <span className="min-w-0 flex-1 truncate text-right text-xs text-muted-foreground">
            {step === null ? ownModel : null}
          </span>
          {/* In a span: a button's own icon child would move the texts off the steps' edge. */}
          <span className="shrink-0 text-muted-foreground">
            <ChevronRight className="size-3.5" />
          </span>
        </Button>
      </div>
    </div>
  )
}
