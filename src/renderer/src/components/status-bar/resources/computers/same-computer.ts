// Two server programs on one computer are both paired, so it would stand in the list twice. They say nothing of
// each other, and an older one tells no name of its computer, but both read the same CPU counters: running totals
// since that computer started. If the totals of one fall between two readings of the other, both for the work
// done and for all time, and for a stretch that is tiny against the totals, it is one computer.
import type { HostLoad } from '#shared/diagnostics/host-load'
import { createListenerSet } from '#shared/collections/listener-set'

export type LoadMoment = HostLoad & {
  /** When it was asked and when the answer was in, on this computer's clock. */
  sentAt: number
  at: number
}

/** A server may answer with a reading of up to a second old. */
const REUSED_FOR_MS = 1_000
/** Counters of waiting time may step back a little. */
const SLACK_MS = 500
/** The stretch against the totals: two computers that differ agree this well only by a rare chance. */
const TINY = 1 / 500

/** Null while it is not certain, as shortly after a start. */
export function isSameComputer(a: readonly LoadMoment[], b: readonly LoadMoment[]): boolean | null {
  const lastA = a.at(-1)
  const lastB = b.at(-1)
  if (!lastA || !lastB) {
    return null
  }
  if (lastA.totalMemory !== lastB.totalMemory) {
    return false
  }
  return lastA.at > lastB.at ? liesWithin(b, a) : liesWithin(a, b)
}

/** Whether the newest reading of `inner` that stands between two of `outer` fits there. */
function liesWithin(inner: readonly LoadMoment[], outer: readonly LoadMoment[]): boolean | null {
  const after = outer.at(-1)
  const middle = after && inner.findLast(({ at }) => at + REUSED_FOR_MS <= after.sentAt)
  const before = middle && outer.findLast(({ at }) => at + REUSED_FOR_MS <= middle.sentAt)
  if (!after || !middle || !before) {
    return null
  }
  let isTiny = true
  for (const total of ['cpuBusyMs', 'cpuTotalMs'] as const) {
    const passed = after[total] - before[total]
    if (passed < 0) {
      // It started again in between.
      return null
    }
    if (middle[total] < before[total] - SLACK_MS || middle[total] > after[total] + SLACK_MS) {
      return false
    }
    isTiny &&= passed + 2 * SLACK_MS <= before[total] * TINY
  }
  return isTiny ? true : null
}

export type ServerPair = readonly [string, string]

const KEY = 'bloom.sameComputer.v1'
/** One look is enough for this long: then only one of the two servers is read. */
const TRUSTED_FOR_MS = 60 * 60_000

const pairOf = (a: string, b: string): string => (a < b ? `${a}\n${b}` : `${b}\n${a}`)
const changes = createListenerSet()
const judgedAt = new Map<string, number>()
let pairs: readonly ServerPair[] | null = null

/** Kept in this app's own storage, so a known pair is one line from the start, also with one of them off. */
export function readSamePairs(): readonly ServerPair[] {
  if (pairs === null) {
    try {
      const kept: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
      pairs = Array.isArray(kept)
        ? kept.filter(
            (pair): pair is [string, string] =>
              Array.isArray(pair) && pair.length === 2 && pair.every((id) => typeof id === 'string')
          )
        : []
    } catch {
      pairs = []
    }
  }
  return pairs
}

export const subscribeToSamePairs = changes.subscribe

/** Whether these two were compared lately, with a certain answer. */
export function isPairJudged(a: string, b: string, now = Date.now()): boolean {
  return now - (judgedAt.get(pairOf(a, b)) ?? Number.NEGATIVE_INFINITY) < TRUSTED_FOR_MS
}

export function judgePair(a: string, b: string, isSame: boolean, now = Date.now()): void {
  const key = pairOf(a, b)
  judgedAt.set(key, now)
  const known = readSamePairs()
  const isKnown = known.some(([one, other]) => pairOf(one, other) === key)
  if (isKnown === isSame) {
    return
  }
  pairs = isSame ? [...known, [a, b]] : known.filter(([one, other]) => pairOf(one, other) !== key)
  try {
    localStorage.setItem(KEY, JSON.stringify(pairs))
  } catch {}
  changes.notify()
}

/** The ids as one group for each computer, each group and the groups in the order of `ids`. */
export function groupSameComputers(
  ids: readonly string[],
  known: readonly ServerPair[]
): string[][] {
  const groups: string[][] = []
  for (const id of ids) {
    const isWith = (group: readonly string[]): boolean =>
      known.some(([a, b]) => (a === id && group.includes(b)) || (b === id && group.includes(a)))
    const joined = groups.filter(isWith)
    if (joined.length === 0) {
      groups.push([id])
      continue
    }
    joined[0].push(...joined.slice(1).flat(), id)
    for (const extra of joined.slice(1)) {
      groups.splice(groups.indexOf(extra), 1)
    }
  }
  return groups.map((group) => ids.filter((id) => group.includes(id)))
}
