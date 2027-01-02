import { AgentVariantIcon } from '@/components/agent/icons/AgentVariantIcon'
import { Button } from '@/components/ui/button'
import { SlidingGround } from '@/components/ui/sliding-ground'
import { useTranslate } from '@/i18n/use-translate'
import { CARE_STEPS, type CareStep } from '#shared/care-dial/care-dial'
import type { CareSide } from './chat-care-dial'
import { focusModelSearch } from './care-dial-focus'
import { CareLotus } from './CareLotus'
import { careDialTitle, careStepName, careStepUse, ownSetupUse } from './care-dial-words'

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

function StepRow({
  step,
  sign,
  name,
  use,
  pressed,
  disabled,
  onTurn,
  onClose
}: {
  step: CareStep | 'own'
  sign: React.ReactNode
  name: string
  use: string
  pressed: boolean
  disabled: boolean
  onTurn: () => void
  onClose: () => void
}): React.JSX.Element {
  return (
    <Button
      type="button"
      variant="ghost-muted-inset"
      size="choice-row"
      data-care-step={step}
      aria-pressed={pressed}
      disabled={disabled}
      title={use}
      // One line each where the menu is one column, the uses under each other.
      className="col-span-3 grid h-7 min-h-0 grid-cols-subgrid gap-0 rounded-md py-0 pr-2 pl-0 hover:bg-foreground/7 aria-pressed:hover:bg-transparent has-[>svg]:px-0 @xl/menu:h-9 @xl/menu:grid-cols-[2.25rem_minmax(0,1fr)] @xl/menu:content-center dark:hover:bg-foreground/8 dark:aria-pressed:hover:bg-transparent"
      onClick={onTurn}
      onKeyDown={(event) => {
        // As in the model list: Enter picks and is done, a click leaves the menu open.
        if (event.key === 'Enter') {
          event.preventDefault()
          onTurn()
          onClose()
        }
      }}
    >
      <span className="flex justify-center @xl/menu:row-span-2">{sign}</span>
      <span className="truncate pr-3 text-[13px] leading-4 font-medium text-foreground @xl/menu:pr-0">
        {name}
      </span>
      <span className="truncate text-2xs leading-[15px] text-muted-foreground">{use}</span>
    </Button>
  )
}

/** The menu's left column: three steps, each with what it runs, and the person's last own choice. */
export function CareDialSteps({
  side,
  disabledReason,
  onNotePick,
  onClose
}: {
  side: CareSide
  disabledReason: string | null
  onNotePick: () => void
  onClose: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const { agent, step, missing, own } = side
  const gone = t('careDial.missing', 'Its model is not available here.')
  return (
    <div
      role="group"
      aria-label={careDialTitle(t)}
      data-care-dial=""
      className="h-full border-b border-border p-1 @xl/menu:border-r @xl/menu:border-b-0"
      onKeyDown={onKeys}
    >
      <div
        // Another agent's steps are other places, so the ground does not slide between them.
        key={agent}
        className="relative isolate grid grid-cols-[2.25rem_auto_minmax(0,1fr)] @xl/menu:flex @xl/menu:flex-col"
      >
        <SlidingGround
          of='[aria-pressed="true"]'
          at={step ?? (own?.inUse ? 'own' : null)}
          className="rounded-md bg-worktree-sidebar-accent"
        />
        {CARE_STEPS.map((candidate) => (
          <StepRow
            key={candidate}
            step={candidate}
            sign={<CareLotus step={candidate} className="h-[15px] w-5" />}
            name={careStepName(candidate, t)}
            use={missing.includes(candidate) ? gone : careStepUse(agent, candidate, t).join(', ')}
            pressed={candidate === step}
            disabled={disabledReason !== null || missing.includes(candidate)}
            onTurn={() => {
              onNotePick()
              side.turn(candidate)
            }}
            onClose={onClose}
          />
        ))}
        {own ? (
          <StepRow
            step="own"
            sign={<AgentVariantIcon agent={agent} size={14} />}
            name={t('careDial.own.name', 'Your own')}
            use={own.missing ? gone : ownSetupUse(agent, own.setup)}
            pressed={own.inUse}
            disabled={disabledReason !== null || own.missing}
            onTurn={() => {
              onNotePick()
              own.turn()
            }}
            onClose={onClose}
          />
        ) : null}
      </div>
      {disabledReason ? (
        <p className="px-2 py-1 text-xs text-muted-foreground">{disabledReason}</p>
      ) : null}
    </div>
  )
}
