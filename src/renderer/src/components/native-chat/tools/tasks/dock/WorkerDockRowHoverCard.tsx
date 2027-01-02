import { useCallback, useRef, useState } from 'react'
import { focusAnswerCard } from '@/components/bots/answer-card/answer-card'
import { useAnswerCardHold } from '@/components/bots/answer-card/use-answer-card-hold'
import { cn } from '@/lib/class-names'
import { useTranslate } from '@/i18n/use-translate'
import { HoverCard, HoverCardContent, HoverCardTrigger } from '@/components/ui/hover-card'
import { UltraFastSign } from '@/components/inference-providers/UltraFastUntilMark'
import type {
  WorkflowRunAgent,
  WorkflowRunView
} from '#shared/agent-status/presentation/workflow-run-view'
import { useWorkerDockCardCrossing } from './worker-dock-card-crossing'
import { WorkerDockGlyph } from './WorkerDockGlyph'
import { failedCountText, WORKFLOW_GLYPH, workflowPhaseTitle } from './worker-dock-workflow-words'

export type WorkerDockRowDetails = {
  title: string
  state: string
  /** The state is a failure. */
  failed?: boolean
  /** Repeated here because Stop covers it in the row. */
  time?: React.ReactNode
  /** What it does now, or said last. */
  doing?: string
  note?: string
  failure?: string
  /** What it runs on and has used. */
  facts?: string
  /** The model id, for a free Ultra-fast sign behind the facts. */
  ultraFastModel?: string | null
  run?: WorkflowRunView
}

const MAX_ERRORS = 3

/** The failed agents the card names: the first few of the run, by phase. */
function workflowErrors(run: WorkflowRunView): Map<number | null, WorkflowRunAgent[]> {
  const named = new Map<number | null, WorkflowRunAgent[]>()
  let room = MAX_ERRORS
  for (const phase of run.phases) {
    const agents = [...phase.agents, ...phase.rest].filter((agent) => agent.error).slice(0, room)
    room -= agents.length
    named.set(phase.index, agents)
  }
  return named
}

function AgentError({ agent }: { agent: WorkflowRunAgent }) {
  return (
    <div>
      <p className="truncate text-muted-foreground">{agent.label}</p>
      <p className="line-clamp-3">{agent.error}</p>
    </div>
  )
}

function WorkerDockRowDetailsCard({ details }: { details: WorkerDockRowDetails }) {
  const t = useTranslate()
  const { title, state, failed, time, doing, note, failure, facts, ultraFastModel, run } = details
  const errors = run ? workflowErrors(run) : null
  const named = errors ? [...errors.values()].flat() : []
  // A failed run's own errors are the news; its counts are in the row beside the card.
  const phases = failed && named.length > 0 ? [] : (run?.phases ?? [])
  const reason = named.some((agent) => agent.error === failure) ? '' : failure
  return (
    <div className="flex flex-col gap-2">
      <div>
        <p className="line-clamp-3 font-medium text-foreground">{title}</p>
        <p className="text-muted-foreground tabular-nums">
          {/* The card's one red: what went wrong reads as plain text under it. */}
          <span className={cn(failed && 'text-destructive')}>{state}</span>
          {/* `time` can render nothing (a row with no known time), so the dot shows only beside text. */}
          <span className="not-empty:before:content-['_·_']">{time}</span>
        </p>
        {facts ? (
          <p className="text-muted-foreground tabular-nums">
            {facts}
            <UltraFastSign model={ultraFastModel} className="ml-0.5 align-baseline" />
          </p>
        ) : null}
      </div>
      {reason ? <p className="line-clamp-6">{reason}</p> : null}
      {phases.length === 0
        ? named.map((agent) => <AgentError key={agent.index} agent={agent} />)
        : null}
      {note ? <p className="line-clamp-4">{note}</p> : null}
      {doing ? <p className="line-clamp-4">{doing}</p> : null}
      {phases.length > 0 ? (
        <ul className="flex flex-col gap-1">
          {phases.map((phase) => {
            const agents = errors?.get(phase.index) ?? []
            return (
              <li key={phase.index ?? 'unphased'} className="flex gap-1.5">
                <span className="flex h-4 shrink-0 items-center">
                  <WorkerDockGlyph glyph={WORKFLOW_GLYPH[phase.state]} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex gap-1.5">
                    <span className="min-w-0 flex-1 truncate">{workflowPhaseTitle(t, phase)}</span>
                    <span className="shrink-0 text-muted-foreground tabular-nums">
                      {phase.failed > agents.length
                        ? `${failedCountText(t, phase.failed)} · `
                        : null}
                      {phase.total ? `${phase.done}/${phase.total}` : null}
                    </span>
                  </p>
                  {agents.map((agent) => (
                    <div key={agent.index} className="pt-1">
                      <AgentError agent={agent} />
                    </div>
                  ))}
                </div>
              </li>
            )
          })}
        </ul>
      ) : null}
    </div>
  )
}

type CardSide = 'left' | 'right' | 'top'

const SIDE_GAP = 12
const CARD_WIDTH = 256
const WORKER_CARD_WIDTH = 360
// Its gap from the row and the window's edge.
const BESIDE = 12 + 8

const CHAT_LOOK = ['--chat-font-family', '--chat-font-size', '--chat-ui-font-size'] as const

type CardPlace = { side: CardSide; offset: number; look: React.CSSProperties }

/** Beside the list where it fits, else over the rows above; in the row's own chat font and size,
 *  which the card, drawn outside the chat, does not inherit. */
function cardPlace(row: HTMLElement, width: number): CardPlace {
  const own = row.getBoundingClientRect()
  // A workflow's agent rows are indented, so the card clears the edge of the row that holds them.
  const { left, right } = (row.closest('[data-worker-dock-row]') ?? row).getBoundingClientRect()
  const room = width + BESIDE
  const chat = getComputedStyle(row)
  const look = Object.fromEntries(
    CHAT_LOOK.flatMap((name) => {
      const value = chat.getPropertyValue(name)
      return value ? [[name, value]] : []
    })
  )
  if (window.innerWidth - right >= room) {
    return { side: 'right', offset: right - own.right + SIDE_GAP, look }
  }
  return left >= room
    ? { side: 'left', offset: own.left - left + SIDE_GAP, look }
    : { side: 'top', offset: 4, look }
}

/** The rest of a one-line row, beside the list on hover or keyboard focus. `details` are read-only: opening
 *  the row shows them all, and the row's own label and description already say them. A worker's card can
 *  be gone into, by pointer or with Right Arrow, for a question is answered in it. */
export function WorkerDockRowHoverCard({
  details,
  worker,
  children
}: {
  /** Null when the row already shows everything. */
  details: WorkerDockRowDetails | null
  worker?: ((close: () => void) => React.ReactNode) | null
  children: React.ReactNode
}): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const [{ side, offset, look }, setPlace] = useState<CardPlace>({
    side: 'right',
    offset: SIDE_GAP,
    look: {}
  })
  const trigger = useRef<HTMLAnchorElement>(null)
  const isWorker = Boolean(worker)
  const change = useCallback(
    (next: boolean): void => {
      if (next && trigger.current) {
        setPlace(cardPlace(trigger.current, isWorker ? WORKER_CARD_WIDTH : CARD_WIDTH))
      }
      setOpen(next)
    },
    [isWorker]
  )
  const hold = useAnswerCardHold(change)
  const crossing = useWorkerDockCardCrossing(hold.onOpenChange)
  const place = {
    side,
    align: side === 'top' ? ('end' as const) : ('start' as const),
    sideOffset: offset,
    collisionPadding: 8
  }
  // Over the list, the card would block the rows under it; beside it, the pointer can go in to scroll.
  const reachable = side !== 'top'
  return (
    <HoverCard
      open={open && (isWorker || details !== null)}
      onOpenChange={(next) => {
        const apply = worker ? hold.onOpenChange : change
        if (!(next && crossing.waits(() => apply(true)))) {
          apply(next)
        }
      }}
      openDelay={400}
      // A worker's: shorter than the next row's card takes to open, long enough to cross the gap.
      closeDelay={worker ? 250 : reachable ? 120 : 0}
    >
      <HoverCardTrigger
        asChild
        ref={trigger}
        aria-keyshortcuts={worker ? 'ArrowRight' : undefined}
        onPointerEnter={crossing.on}
        onPointerMove={crossing.on}
        onPointerLeave={(event) => {
          if (event.pointerType !== 'touch' && crossing.start(event, open)) {
            // It closes the card itself once the pointer goes elsewhere.
            event.preventDefault()
          }
        }}
        onKeyDown={(event) => {
          const { altKey, ctrlKey, metaKey, shiftKey } = event
          const isPlain = !(altKey || ctrlKey || metaKey || shiftKey)
          if (worker && open && isPlain && event.key === 'ArrowRight' && focusAnswerCard()) {
            event.preventDefault()
            event.stopPropagation()
          }
        }}
      >
        {children}
      </HoverCardTrigger>
      {worker ? (
        <HoverCardContent
          {...place}
          variant="workspace-details"
          // Portal clicks still bubble to the row through React.
          onClick={(event) => event.stopPropagation()}
          {...hold.content}
        >
          {worker(() => setOpen(false))}
        </HoverCardContent>
      ) : details ? (
        <HoverCardContent
          aria-hidden="true"
          {...place}
          variant="chat-row-details"
          className={cn(!reachable && 'pointer-events-none')}
        >
          <div className="native-chat-appearance text-xs leading-4" style={look}>
            <WorkerDockRowDetailsCard details={details} />
          </div>
        </HoverCardContent>
      ) : null}
    </HoverCard>
  )
}
