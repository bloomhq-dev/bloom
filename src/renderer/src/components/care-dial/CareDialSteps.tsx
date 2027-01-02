import { Settings2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { appStoreActions } from '@/store/actions'
import { CARE_STEPS, type CareStep } from '#shared/care-dial/care-dial'
import type { ChatCareDial } from './chat-care-dial'
import { focusModelSearch } from './care-dial-focus'
import { CareLotus } from './CareLotus'
import { careDialTitle, careStepName, careStepUse } from './care-dial-words'

/** The browser's own Tab order stays; arrows go through the steps, and typing goes to the search. */
function onKeys(event: React.KeyboardEvent<HTMLElement>): void {
  const plain = !event.ctrlKey && !event.metaKey && !event.altKey && !event.nativeEvent.isComposing
  if (plain && (event.key === 'ArrowRight' || /^\S$/u.test(event.key))) {
    if (focusModelSearch(event.currentTarget) && event.key === 'ArrowRight') {
      event.preventDefault()
    }
    return
  }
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

/** One line where it fits; else it breaks between the two and never inside one. */
const StepUse = ({ parts: [runs, workers] }: { parts: [string, string] }): React.JSX.Element => (
  <>
    <span className="inline-block">{runs},</span> <span className="inline-block">{workers}</span>
  </>
)

/** The menu's narrow side: three steps, each with what it runs, and the way to the settings. */
export function CareDialSteps({
  care,
  disabledReason,
  onTurn,
  onClose
}: {
  care: ChatCareDial
  disabledReason: string | null
  onTurn: (step: CareStep) => void
  onClose: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const { agent, step, missing } = care
  return (
    <div
      role="group"
      aria-label={careDialTitle(t)}
      data-care-dial=""
      className="relative flex shrink-0 flex-col gap-0.5 border-b border-border bg-foreground/3 p-1.5 @lg/menu:w-48 @lg/menu:border-r @lg/menu:border-b-0"
      onKeyDown={onKeys}
    >
      <div className="flex h-7 items-center px-2 text-xs font-medium text-muted-foreground">
        {careDialTitle(t)}
      </div>
      {agent === null ? (
        <p className="px-2 pb-1 text-xs text-muted-foreground">
          {t('careDial.withoutSteps', '{{agent}} has no Light, Balanced or Thorough.', {
            agent: care.agentWithoutSteps
          })}
        </p>
      ) : (
        CARE_STEPS.map((candidate) => {
          const gone = missing.includes(candidate)
          return (
            <Button
              key={candidate}
              type="button"
              variant="ghost"
              data-care-step={candidate}
              aria-pressed={candidate === step}
              disabled={disabledReason !== null || gone}
              className="h-auto w-full justify-start gap-2 px-2 py-1.5 text-left font-normal whitespace-normal aria-pressed:bg-primary/12"
              onClick={() => onTurn(candidate)}
              onKeyDown={(event) => {
                // As in the model list: Enter picks and is done, a click leaves the menu open.
                if (event.key === 'Enter') {
                  event.preventDefault()
                  onTurn(candidate)
                  onClose()
                }
              }}
            >
              <CareLotus step={candidate} className="h-[17px] w-[22px]" />
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] leading-[18px] font-medium">
                  {careStepName(candidate, t)}
                </span>
                <span className="block text-2xs leading-[15px] text-pretty text-muted-foreground">
                  {gone ? (
                    t('careDial.missing', 'Its model is not available here.')
                  ) : (
                    <StepUse parts={careStepUse(agent, candidate, t)} />
                  )}
                </span>
              </span>
            </Button>
          )
        })
      )}
      {disabledReason ? (
        <p className="px-2 py-1 text-xs text-muted-foreground">{disabledReason}</p>
      ) : null}
      <Button
        type="button"
        variant="ghost-muted-inset"
        size="xs"
        className="absolute top-1.5 right-1.5 justify-start gap-2 @lg/menu:static @lg/menu:mt-auto @lg/menu:h-8 @lg/menu:w-full @lg/menu:px-2"
        onClick={() => {
          onClose()
          appStoreActions.openTeamPage()
        }}
      >
        <Settings2 className="size-3.5" />
        {t('careDial.options', 'Options')}
      </Button>
    </div>
  )
}
