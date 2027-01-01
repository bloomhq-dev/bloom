import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type RefObject
} from 'react'
import type { Worktree } from '#shared/worktree/types'
import type { Repo } from '#shared/repository/repo-types'
import {
  answerCardHasFocus,
  focusAnswerCard,
  followToRowCard,
  isInRowCard,
  openRowCard
} from '@/components/bots/answer-card/answer-card'
import { readThreadChatAhead } from '@/lib/agent-session/open/read-chat-ahead'
import { ThreadHoverCard } from '../threads/unified/ThreadHoverCard'
import { useThreadRowFacts } from '../threads/unified/thread-row-facts'
import { useUnifiedThreads } from '../threads/unified/unified-threads-store'
import type { ThreadListRow } from '../threads/unified/unified-thread-rows'
import { WorkspaceRowHoverCard } from '../threads/unified/WorkspaceRowHoverCard'
import type { BloodControl } from './blood-paint'

type Point = {
  clientX: number
  clientY: number
  buttons: number
  /** What a pointer that leaves goes to. */
  relatedTarget?: EventTarget | null
}
/** The row the pointer is on, once there with what opens its card. */
type Pointed = { key: string; trigger: Element | null; at: Point }
/** `over`: what the pointer is on now, `isRow` when that is another row. */
type Crossing = { over: () => void; isRow: boolean; stop: () => void }
type Row = Extract<ThreadListRow, { kind: 'thread' | 'workspace' }>

export type BloodCardsHandle = {
  /** The pointer is on this row, or on none. */
  over: (control: BloodControl | null, point: Point) => void
  /** Whether a row's card may still open or close with the pointer. */
  holds: () => boolean
  /** Moves the focus into the open card of the row that has it; false when none takes answers. */
  enter: () => boolean
  /** Closes the card at once, as a click or a scroll does; `held`: while the mouse button is down. */
  dismiss: (held?: boolean) => void
}

/** Orca's cards open by the pointer on their trigger, which here lies unseen where Blood drew the row. */
function point(trigger: Element, type: string, at?: PointerEventInit): void {
  trigger.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType: 'mouse', ...at }))
}

/** Passing over a bot makes no row; Orca's card waits longer than this. */
const RESTS_MS = 80

/** Orca's own hover cards for the rows Blood draws. */
export function BloodCards({
  ref,
  rows,
  ids,
  repoOf,
  namesHomeHosts,
  controls,
  botOf,
  botTrigger,
  onLeft
}: {
  ref: RefObject<BloodCardsHandle | null>
  rows: readonly ThreadListRow[]
  /** The key of each thread row, by its place in the feed. */
  ids: readonly { id: string }[]
  repoOf: (worktree: Worktree) => Repo | undefined
  namesHomeHosts: boolean
  controls: readonly BloodControl[]
  /** What names a bot or a line under it, wherever its row is. */
  botOf: (control: BloodControl) => string | null
  /** Makes the row of a bot, or of a line under it, where Blood drew it. */
  botTrigger: (control: BloodControl) => Element | null
  /** The card may close now. */
  onLeft: () => void
}): React.JSX.Element {
  // The one before stays a moment, so the pointer can cross a row on its way to the card.
  const [shown, setShown] = useState<readonly string[]>([])
  const now = useRef<Pointed | null>(null)
  /** The pointer left a row for its card, and what it is over meanwhile. */
  const crossing = useRef<Crossing | null>(null)
  useEffect(() => () => crossing.current?.stop(), [])

  /** Orca keeps or closes the card by where the pointer went, so this says it. */
  const leave = (
    last: Pointed,
    { clientX, clientY, relatedTarget = null }: Omit<Point, 'buttons'>
  ): void => {
    now.current = null
    if (last.trigger) {
      point(last.trigger, 'pointerout', { clientX, clientY, relatedTarget })
      onLeft()
    }
  }
  /** Whether the pointer is on its way to the open card, which keeps its row until then. */
  const keepsCard = (last: Pointed, isRow: boolean, at: Point, over: () => void): boolean => {
    if (crossing.current) {
      crossing.current.over = over
      crossing.current.isRow = isRow
      return true
    }
    const card = last.trigger && openRowCard()
    if (!card || isInRowCard(at.relatedTarget ?? null)) {
      return false
    }
    const next: Crossing = { over, isRow, stop: () => {} }
    const stop = followToRowCard(
      card,
      { x: last.at.clientX, y: last.at.clientY },
      { x: at.clientX, y: at.clientY },
      {
        isOverRow: () => next.isRow,
        onEnd: (end) => {
          crossing.current = null
          leave(last, end)
          if (end.rested) {
            next.over()
          }
        }
      }
    )
    if (stop) {
      next.stop = stop
      crossing.current = next
    }
    return stop !== null
  }

  useImperativeHandle(ref, () => {
    function over(control: BloodControl | null, at: Point): void {
      const row = control?.row
      const id = row?.kind === 'thread' ? ids[row.at]?.id : undefined
      const key = id ?? (control && botOf(control))
      const last = now.current
      const card = openRowCard()
      // Whatever row the pointer comes over meanwhile.
      if (card && last?.key !== key && answerCardHasFocus(card)) {
        return
      }
      if (last && last.key === key) {
        crossing.current?.stop()
        crossing.current = null
        last.at = at
        if (last.trigger) {
          point(last.trigger, 'pointermove', at)
        }
        return
      }
      if (last && keepsCard(last, key !== null, at, () => over(control, at))) {
        return
      }
      if (last) {
        leave(last, at)
      }
      if (!control || key === null) {
        return
      }
      if (id !== undefined) {
        const pointed: Pointed = { key, trigger: null, at }
        now.current = pointed
        setTimeout(() => {
          const line = now.current === pointed && rows.find((each) => each.key === id)
          if (line && line.kind === 'thread') {
            readThreadChatAhead(line.thread)
          }
        }, RESTS_MS)
        setShown((old) => [...old.filter((one) => one !== id).slice(-1), id])
        // Back on a row that is still there; a new one reports itself.
        const there = triggers.current.get(id)
        if (there) {
          enter(id, there)
        }
        return
      }
      const mine: Pointed = { key, trigger: null, at }
      now.current = mine
      const show = (): void => {
        if (now.current !== mine || botOf(control) !== key) {
          return
        }
        const trigger = botTrigger(control)
        mine.trigger = trigger
        if (trigger) {
          point(trigger, 'pointerover', mine.at)
          point(trigger, 'pointermove', mine.at)
        }
      }
      setTimeout(show, RESTS_MS)
    }
    return {
      over,
      enter: () => Boolean(now.current?.trigger) && focusAnswerCard(),
      holds: () => Boolean(now.current?.trigger),
      dismiss: (held = false) => {
        crossing.current?.stop()
        crossing.current = null
        const trigger = now.current?.trigger
        if (trigger) {
          // Not the main button, which would take hold of the row for a drag.
          point(trigger, 'pointerdown', { button: 2 })
          if (!held) {
            // Else Orca keeps the order of the bots as during a press.
            point(trigger, 'pointerup', { button: 2 })
          }
          point(trigger, 'pointerout')
        }
        now.current = null
        if (trigger) {
          onLeft()
        }
        setShown((old) => (old.length > 0 ? [] : old))
      }
    }
  })

  const triggers = useRef(new Map<string, Element>())
  const enter = useCallback((id: string, trigger: Element): void => {
    const row = now.current
    if (row?.key === id && row.trigger !== trigger) {
      row.trigger = trigger
      point(trigger, 'pointerover', row.at)
      point(trigger, 'pointermove', row.at)
    }
  }, [])
  const onTrigger = useCallback(
    (id: string, trigger: Element): (() => void) => {
      triggers.current.set(id, trigger)
      enter(id, trigger)
      return () => {
        triggers.current.delete(id)
      }
    },
    [enter]
  )

  return (
    <div className="pointer-events-none invisible absolute inset-0 overflow-hidden">
      {shown.map((id) => {
        const row = rows.find(
          (each): each is Row =>
            each.key === id && (each.kind === 'thread' || each.kind === 'workspace')
        )
        const control = controls.find(
          (each) => each.row?.kind === 'thread' && ids[each.row.at]?.id === id
        )
        if (!row || !control) {
          return null
        }
        const [left, top, width, height] = control.rect
        const trigger = (
          <Trigger
            id={id}
            onTrigger={onTrigger}
            className="absolute"
            style={{ left, top, width, height }}
          />
        )
        return row.kind === 'thread' ? (
          <ThreadCard key={id} row={row} namesHomeHosts={namesHomeHosts}>
            {trigger}
          </ThreadCard>
        ) : (
          <WorkspaceRowHoverCard
            key={id}
            worktree={row.worktree}
            repo={repoOf(row.worktree)}
            title={row.worktree.displayName}
          >
            {trigger}
          </WorkspaceRowHoverCard>
        )
      })}
    </div>
  )
}

function ThreadCard({
  row: { thread, archived, snoozed },
  namesHomeHosts,
  children
}: {
  row: Extract<Row, { kind: 'thread' }>
  namesHomeHosts: boolean
  children: React.ReactElement
}): React.JSX.Element {
  const woke = useUnifiedThreads((state) => state.records.get(thread.paneKey)?.wokeAt !== undefined)
  const facts = useThreadRowFacts(
    thread,
    archived,
    namesHomeHosts,
    snoozed ? 'snoozed' : woke ? 'woke' : undefined
  )
  return (
    <ThreadHoverCard thread={thread} facts={facts} suppressed={false}>
      {children}
    </ThreadHoverCard>
  )
}

/** Says when it is there, for the pointer is on its row by then. */
function Trigger({
  id,
  onTrigger,
  ref,
  ...props
}: ComponentProps<'div'> & {
  id: string
  onTrigger: (id: string, trigger: Element) => () => void
}): React.JSX.Element {
  const holder = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const trigger = holder.current?.parentElement
    return trigger ? onTrigger(id, trigger) : undefined
  }, [id, onTrigger])
  return (
    <div ref={ref} {...props}>
      <span ref={holder} />
    </div>
  )
}
