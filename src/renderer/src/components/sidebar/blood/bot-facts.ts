import type { ReactNode } from 'react'
import type { FeedFold, LineIs } from './blood-feed'
import type { BadgeArt, LineMark, RowArt } from './bot-art'

export type RowFacts = FeedFold & {
  line: string
  age: string
  needs: string
  working: boolean
  active: boolean
  unread: boolean
  dimmed: boolean
  menuName: string
  art: RowArt | null
  badge: BadgeArt
}

export type LineFacts = FeedFold & {
  /** A link is as wide as its words; what stands behind them follows. */
  link: boolean
  height: number
  /** Where its title starts, from the row's left edge. */
  text: number
  title: string
  value: string
  loud: boolean
  needs: string
  /** Its signs in words, for who does not see them. */
  state: string
  marks: LineMark[]
  /** What stands at its end, from there on. */
  endMarks: LineMark[]
  endWidth: number
  /** The computer it runs on, before its time or ring; none for this one. */
  signMarks: LineMark[]
  signWidth: number
  /** A small turning ring among its marks. */
  ringX: number
  ringY: number
  ring: number
  working: boolean
  active: boolean
  bold: boolean
  quiet: boolean
  dimmed: boolean
  size: number
  is: LineIs
}

/** The tree lines past a line, from the list's left edge: `rails` go on below it, `branch` leads to it. */
export type LineTree = {
  rails: number[]
  branch: { x: number; to: number; last: boolean } | null
}

/** Where a line stands: the room over it, how far in, and the room it keeps under it. */
export type LinePlace = {
  key: string
  gap: number
  left: number
  below?: number
  /** Beside the line before it, after a dot. */
  beside?: boolean
  tree?: LineTree
}
export type ListFacts = { places: LinePlace[]; dimmed: boolean; under: number }

export type BotAct = {
  open: () => void
  /** The pointer rests on it: fetches what `open` will show. */
  readAhead?: () => void
  fold?: () => void
  review?: () => void
  /** Orca's own row, for its menu, a new name or its hover card. */
  row?: () => ReactNode
  /** A bot or group of the list that has no row of its own there, such as one under its server's main row. */
  entryId?: string
  hasCard?: boolean
}

type Said = { row: RowFacts; line: LineFacts; list: ListFacts; face: RowArt }
export type SaidKind = keyof Said

const keyOf = (kind: SaidKind, id: string): string => `${kind} ${id}`

/** What the data components last said. Nothing is told on unless a value changed. */
export function createBotFactsBook() {
  const said: { [K in SaidKind]: Map<string, Said[K]> } = {
    row: new Map(),
    line: new Map(),
    list: new Map(),
    face: new Map()
  }
  const texts = new Map<string, string>()
  const acts = new Map<string, BotAct>()
  let listener: (() => void) | null = null
  let waiting = false
  /** Has the listener look again. */
  const changed = (): void => {
    if (!waiting) {
      waiting = true
      // One commit can hold many rows.
      queueMicrotask(() => {
        waiting = false
        listener?.()
      })
    }
  }
  return {
    say<K extends SaidKind>(kind: K, id: string, facts: Said[K]): void {
      const text = JSON.stringify(facts)
      if (texts.get(keyOf(kind, id)) !== text) {
        texts.set(keyOf(kind, id), text)
        said[kind].set(id, facts)
        changed()
      }
    },
    forget(kind: SaidKind, id: string): void {
      if (texts.delete(keyOf(kind, id))) {
        said[kind].delete(id)
        changed()
      }
    },
    get: <K extends SaidKind>(kind: K, id: string): Said[K] | undefined => said[kind].get(id),
    act: (id: string, act: BotAct): void => void acts.set(id, act),
    /** The pointer rests on it. */
    restOn: (id: string): BotAct | undefined => {
      const act = acts.get(id)
      act?.readAhead?.()
      return act
    },
    actOf: (id: string): BotAct | undefined => acts.get(id),
    endAct: (id: string): void => void acts.delete(id),
    changed,
    listen(next: () => void): () => void {
      listener = next
      return () => {
        listener = null
      }
    }
  }
}
export type BotFactsBook = ReturnType<typeof createBotFactsBook>
