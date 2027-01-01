import { createListenerSet } from '#shared/collections/listener-set'
import { HEIGHT_PANELS, type HeightPanel } from './share-panel-heights'

const KEY = 'bloom-panel-heights'
/** Where only the player's page was kept, without its header and controls. */
const OLD_PLAYER_KEY = 'bloom-player-height'
const AROUND_OLD_PLAYER = 76

type Heights = Partial<Record<HeightPanel, number>>

const isHeight = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0

function read(): Heights {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    if (typeof saved === 'object' && saved !== null) {
      const values = new Map<string, unknown>(Object.entries(saved))
      return Object.fromEntries(
        HEIGHT_PANELS.flatMap((id) => {
          const value = values.get(id)
          return isHeight(value) ? [[id, value]] : []
        })
      )
    }
    const page = Number(localStorage.getItem(OLD_PLAYER_KEY))
    return isHeight(page) ? { player: page + AROUND_OLD_PLAYER } : {}
  } catch {
    return {}
  }
}

let heights = read()
let emptyTerminal: number | null = null
const listeners = createListenerSet()

export const subscribePanelHeights = listeners.subscribe
export const keptPanelHeight = (id: HeightPanel): number | null => heights[id] ?? null

/** Null goes back to the automatic height. */
export function keepPanelHeights(next: Partial<Record<HeightPanel, number | null>>): void {
  const all: Partial<Record<HeightPanel, number | null>> = { ...heights, ...next }
  heights = Object.fromEntries(Object.entries(all).filter(([, height]) => height !== null))
  try {
    localStorage.setItem(KEY, JSON.stringify(heights))
  } catch {
    // Only a restart would miss it.
  }
  listeners.notify()
}

/** How high the Terminal panel's list is while nothing is open in it. */
export const emptyTerminalHeight = (): number | null => emptyTerminal
export function setEmptyTerminalHeight(height: number | null): void {
  emptyTerminal = height
  listeners.notify()
}
