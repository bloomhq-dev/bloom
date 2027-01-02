import { isPlainRecord } from '#shared/validation/plain-record'

// What a person saw of a chat: everything there was at their last touch, but for what stayed unseen.

/** A part of a row, in pixels from its top. */
export type SeenSpan = [from: number, to: number]

/** A row that was not seen in full, or that still grows. */
export type OpenThing = {
  key: string
  /** Tells a row of an older page from one that is gone. */
  order: number
  /** Its content when it was measured: with the same content another height is only another width. */
  size: string | number
  height: number
  spans: SeenSpan[]
  /** How much of it there was at their last touch. Only for a row that grows. */
  stood?: number
}

/** `base` is the chat's own way to say what there was. */
export type ChatSeen<Base = unknown> = { base: Base; open: OpenThing[] }

/** About one line of text. */
export const LINE_PX = 24
/** Some lines that went by too fast do not make an answer unseen. */
const PART_PX = 120
/** The oldest ones over this count as seen: storage is small. */
const MOST_OPEN = 200

export function addSpan(spans: readonly SeenSpan[], [from, to]: SeenSpan): SeenSpan[] {
  if (to <= from) {
    return [...spans]
  }
  const merged: SeenSpan[] = []
  for (const span of [...spans, [from, to] as SeenSpan].sort((a, b) => a[0] - b[0])) {
    const last = merged.at(-1)
    if (last && span[0] <= last[1] + 1) {
      last[1] = Math.max(last[1], span[1])
    } else {
      merged.push([...span])
    }
  }
  return merged
}

/** Where the first unseen part from `start` on begins; null when there is none worth telling. */
export function unseenFrom(spans: readonly SeenSpan[], height: number, start = 0): number | null {
  if (spans.length === 0 && start === 0) {
    return 0
  }
  const least = Math.min(PART_PX, height / 2)
  let at = start
  for (const [from, to] of spans) {
    if (from - at > least && from <= height) {
      return at
    }
    at = Math.max(at, to)
  }
  return height - at > least ? at : null
}

/** The same row at another width. */
export function resized(thing: OpenThing, size: string | number, height: number): OpenThing {
  if (thing.size !== size || thing.height === height || thing.height <= 0) {
    return thing
  }
  const scale = height / thing.height
  return {
    ...thing,
    height,
    spans: thing.spans.map(([from, to]) => [from * scale, to * scale]),
    ...(thing.stood === undefined ? {} : { stood: thing.stood * scale })
  }
}

export const keptOpen = (open: readonly OpenThing[]): OpenThing[] => open.slice(-MOST_OPEN)

const isSpan = (value: unknown): value is SeenSpan =>
  Array.isArray(value) && typeof value[0] === 'number' && typeof value[1] === 'number'

function readOpen(value: unknown): OpenThing | null {
  return isPlainRecord(value) &&
    typeof value.key === 'string' &&
    typeof value.order === 'number' &&
    (typeof value.size === 'string' || typeof value.size === 'number') &&
    typeof value.height === 'number' &&
    Array.isArray(value.spans)
    ? {
        key: value.key,
        order: value.order,
        size: value.size,
        height: value.height,
        spans: value.spans.filter(isSpan),
        ...(typeof value.stood === 'number' ? { stood: value.stood } : {})
      }
    : null
}

/** Storage can hold anything. */
export function readChatSeen<Base>(
  value: unknown,
  readBase: (base: unknown) => Base | null
): ChatSeen<Base> | null {
  const base = isPlainRecord(value) ? readBase(value.base) : null
  return isPlainRecord(value) && base !== null && Array.isArray(value.open)
    ? { base, open: value.open.flatMap((thing) => readOpen(thing) ?? []) }
    : null
}
