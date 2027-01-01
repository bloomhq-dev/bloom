import { bookTotal, type UsageBookTokens } from '#shared/usage-book/usage-book'
import { limitStart, USAGE_PAGE_DAYS, type UsagePagePeriod } from '#shared/usage-book/usage-page'
import {
  percentOf,
  sumTokens,
  weightOf,
  type UsageRowAt,
  type UsageSubject
} from './usage-page-model'

const HOUR_MS = 3_600_000
const WEEK_DAYS = 7

/** A day, or the week that ends with it. */
export type UsageChartBar = {
  from: number
  to: number
  tokens: UsageBookTokens
  total: number
  /** Against the same agent's other work. */
  weight: number
  /** Of one week's or month's limit; null where nothing tells it. */
  percent: number | null
  /** From the meter itself, not worked out from tokens. */
  read: boolean
  running: boolean
}

export type UsageMeterPoint = { at: number; percent: number }

const startOfDay = (at: number): number => new Date(at).setHours(0, 0, 0, 0)
/** By the calendar, as a day can have 23 or 25 hours. */
function addDays(day: number, days: number): number {
  const date = new Date(day)
  return date.setDate(date.getDate() + days)
}
const dayAt = (day: string): number => new Date(`${day}T00:00:00`).getTime()

/** The meter since its last reset, one point where it moved; null without a limit that runs now. */
export function meterLine(
  { limit, points, reading }: UsageSubject,
  now: number
): { start: number; end: number; points: UsageMeterPoint[] } | null {
  const start = limit && limitStart(limit.window, now)
  if (!limit || !start || !reading) {
    return null
  }
  const line: UsageMeterPoint[] = [{ at: start, percent: 0 }]
  for (const [sec, percent] of points) {
    const at = sec * 1000
    if (at > start && at < now && percent >= line.at(-1)!.percent) {
      line.push({ at, percent })
    }
  }
  line.push({ at: now, percent: Math.max(limit.window.usedPercent, 0) })
  return { start, end: limit.window.resetsAt!, points: line }
}

/** What the meter stood at a week or month before now; null when that was not read. */
export function usedBefore({ limit, points }: UsageSubject, now: number): number | null {
  if (!limit || limit.window.windowMinutes > WEEK_DAYS * 24 * 60) {
    return null
  }
  const then = (now - limit.window.windowMinutes * 60_000) / 1000
  const point = points.findLast(([sec]) => sec <= then)
  // A reading of an earlier period, or from long before, says nothing about that moment.
  return point && then - point[0] < 24 * 3600 && (point[2] === null || point[2] > then)
    ? point[1]
    : null
}

export function rowsOfBars(
  rows: readonly UsageRowAt[],
  bars: readonly UsageChartBar[]
): readonly UsageRowAt[] {
  const from = bars[0]?.from ?? 0
  return rows.filter((row) => dayAt(row.day) >= from)
}

export function usageBars(
  subject: UsageSubject,
  rows: readonly UsageRowAt[],
  period: UsagePagePeriod,
  now: number,
  /** False for one of several computers: the meter counts them all. */
  whole = true
): UsageChartBar[] {
  const today = startOfDay(now)
  const byDay = Map.groupBy(rows, (row) => dayAt(row.day))
  const bar = (from: number, days: number): UsageChartBar => {
    const mine = Array.from(
      { length: days },
      (_, index) => byDay.get(addDays(from, index)) ?? []
    ).flat()
    const tokens = sumTokens(mine)
    return {
      from,
      to: addDays(from, days - 1),
      tokens,
      total: bookTotal(tokens),
      weight: weightOf(mine),
      percent: percentOf(subject, mine, true),
      read: false,
      running: false
    }
  }
  if (period !== 'quarter') {
    const line = period === 'now' ? meterLine(subject, now) : null
    const first = line
      ? startOfDay(line.start)
      : addDays(today, 1 - (period === 'now' ? WEEK_DAYS : USAGE_PAGE_DAYS.month))
    const bars: UsageChartBar[] = []
    for (let day = first; day <= today; day = addDays(day, 1)) {
      bars.push({ ...bar(day, 1), running: day === today })
    }
    return bars
  }
  // Weeks end where the limit's own week ends, so a bar is one week of the limit.
  const window = subject.limit?.window
  const weekly = window?.windowMinutes === WEEK_DAYS * 24 * 60
  const resetsAt =
    weekly && window.resetsAt !== null && window.resetsAt > now ? window.resetsAt : null
  const last =
    resetsAt === null ? addDays(today, 1 - WEEK_DAYS) : addDays(startOfDay(resetsAt), -WEEK_DAYS)
  const weeks = Array.from({ length: USAGE_PAGE_DAYS.quarter / WEEK_DAYS }, (_, index) => {
    const back = USAGE_PAGE_DAYS.quarter / WEEK_DAYS - 1 - index
    const week = bar(addDays(last, -back * WEEK_DAYS), WEEK_DAYS)
    const running = back === 0
    if (!weekly) {
      // A month's limit has no part per week to compare with.
      return { ...week, percent: null, running }
    }
    const reset = resetsAt === null ? null : addDays(resetsAt, -back * WEEK_DAYS)
    const peaks = subject.past
      .filter((each) => reset !== null && Math.abs(each.resetsAt - reset) < 84 * HOUR_MS)
      .map((each) => each.usedPercent)
    const percent = running ? window.usedPercent : peaks.length > 0 ? Math.max(...peaks) : null
    return percent === null || !whole
      ? { ...week, running }
      : { ...week, percent, read: true, running }
  })
  // Weeks the limit was read in tell what a percent is, for those before.
  const perPercent =
    subject.weightPerPercent ??
    Math.max(
      0,
      ...weeks.flatMap((week) => (week.read && week.percent ? [week.weight / week.percent] : []))
    )
  return weeks.map((week) =>
    week.percent === null && weekly && perPercent > 0
      ? { ...week, percent: Math.min(100, week.weight / perPercent) }
      : week
  )
}
