// What the page knows, put together from every computer: whose limit it is, and what used it.
import type {
  ProviderRateLimits,
  RateLimitWindow
} from '#shared/agent-usage/rate-limits/rate-limit-types'
import { hasUsageData } from '#shared/agent-usage/display/usage-provider-windows'
import {
  isRouterPlusSetup,
  splitOpenCodeModel
} from '#shared/agent-usage/rate-limits/routerplus-model-usage'
import {
  inferenceProvider,
  managedAccount,
  VERCEL_TOKEN_PASS,
  type InferenceProvider
} from '#shared/inference-providers/inference-providers'
import { knownPrice } from '#shared/agent-session/options/model-catalog/model-origin'
import type { UsageReadingPoint } from '#shared/agent-usage/rate-limits/usage-readings-types'
import { learnedUsdPerPercent } from '#shared/job-costs/job-limit-share'
import {
  addBookTokens,
  bookTotal,
  NO_BOOK_TOKENS,
  TOKENS_NOT_TOLD,
  type UsageBookAgent,
  type UsageBookLimitPeriod,
  type UsageBookRow,
  type UsageBookTokenKind,
  type UsageBookTokens
} from '#shared/usage-book/usage-book'
import {
  leadingLimit,
  type UsagePageAccount,
  type UsagePageAnswer,
  type UsagePageLimit
} from '#shared/usage-book/usage-page'

export type UsageComputer = {
  id: string
  name: string
  /** `older`: its version has no day-book. */
  state: 'reading' | 'ready' | 'older' | 'away'
  answer: UsagePageAnswer | null
}

export type UsageRowAt = UsageBookRow & { computerId: string }

/** One account of one agent, or an agent whose limit is not known. */
export type UsageSubject = {
  id: string
  provider: ProviderRateLimits['provider'] | 'opencode'
  /** Who ran OpenCode's work; null where the record names none, undefined for every other agent. */
  inference?: InferenceProvider | null
  /** Whose logs tell what used it; null for an agent that tells only its limit. */
  agent: UsageBookAgent | null
  reading: ProviderRateLimits | null
  limit: { name: string; window: RateLimitWindow } | null
  points: readonly UsageReadingPoint[]
  past: readonly UsageBookLimitPeriod[]
  computerIds: readonly string[]
  rows: readonly UsageRowAt[]
  /** What its accounts cost and have left, as each of its computers knows it. */
  accounts: readonly UsagePageAccount[]
  /** How much weight one percent of its limit has been; null while that cannot be told. */
  weightPerPercent: number | null
}

const AGENT_OF: Partial<Record<UsageSubject['provider'], UsageBookAgent>> = {
  claude: 'claude',
  codex: 'codex',
  muse: 'muse',
  routerplus: 'opencode',
  'token-pass': 'opencode',
  'opencode-go': 'opencode',
  opencode: 'opencode'
}
/** Only these have list prices to weigh one model and kind of token against another. */
const WEIGHED: ReadonlySet<string> = new Set(['claude', 'codex'])
const SAME_RESET_MS = 2 * 60_000
const HOUR_MS = 3_600_000

type Found = UsagePageLimit & { computerIds: string[]; past: UsageBookLimitPeriod[] }

/** One sign-in on two computers has one limit: it resets at the same minute on both. */
function sameAccount(a: ProviderRateLimits, b: ProviderRateLimits): boolean {
  if (a.provider !== b.provider) {
    return false
  }
  const [keyA, keyB] = [a, b].map(({ routerPlus }) => routerPlus?.accounts[0]?.maskedName)
  if (keyA || keyB) {
    return keyA === keyB
  }
  const [one, two] = [leadingLimit(a)?.window, leadingLimit(b)?.window]
  if (!one && !two) {
    // Told only in money: the same amount left is the same account. Without any reading nobody knows.
    return (
      !!a.prepaidBalance && JSON.stringify(a.prepaidBalance) === JSON.stringify(b.prepaidBalance)
    )
  }
  return (
    one?.resetsAt != null &&
    two?.resetsAt != null &&
    one.windowMinutes === two.windowMinutes &&
    Math.abs(one.resetsAt - two.resetsAt) < SAME_RESET_MS
  )
}

function foundLimits(computers: readonly UsageComputer[]): Found[] {
  const found: Found[] = []
  for (const { id, answer } of computers) {
    for (const limit of answer?.limits ?? []) {
      const past = (answer?.pastLimits ?? []).filter(
        (period) => period.provider === limit.reading.provider && period.limit === limit.name
      )
      const known = found.find((other) => sameAccount(other.reading, limit.reading))
      if (!known) {
        found.push({ ...limit, computerIds: [id], past })
        continue
      }
      known.computerIds.push(id)
      known.past = [...known.past, ...past]
      if (limit.points.length > known.points.length) {
        known.points = limit.points
      }
      if (limit.reading.updatedAt > known.reading.updatedAt) {
        known.reading = limit.reading
      }
    }
  }
  return found.toSorted((a, b) => Number(hasUsageData(b.reading)) - Number(hasUsageData(a.reading)))
}

const providerIdOf = (model: string | null): string | null =>
  model === null ? null : (splitOpenCodeModel(model)?.providerId ?? null)

/** Accounts of Bloom whose key is the one the row's own limits were read with, by computer. */
function sameKeyAccounts(
  computers: readonly UsageComputer[],
  reading: ProviderRateLimits,
  computerIds: readonly string[]
): ReadonlySet<string> {
  if (reading.provider !== 'routerplus') {
    return new Set()
  }
  return new Set(
    computers
      .filter(({ id }) => computerIds.includes(id))
      .flatMap(({ id, answer }) => {
        // That computer's own setup: another computer may call another key by the same name.
        const own = answer?.limits.find((limit) => limit.reading.provider === 'routerplus')
        const setup = own?.reading.routerPlus?.accounts[0]?.providerId
        return (answer?.accounts ?? [])
          .filter(({ sameKeyAs }) => sameKeyAs !== undefined && sameKeyAs === setup)
          .map(({ accountId }) => `${id}|${accountId}`)
      })
  )
}

/** Whether this limit is about this work: each provider keeps its own, also for one model. */
function isOfReading(model: string | null, reading: ProviderRateLimits): boolean {
  const providerId = providerIdOf(model)
  if (reading.provider === 'routerplus') {
    return isRouterPlusModel(model, reading)
  }
  if (reading.provider === 'token-pass') {
    return managedAccount(providerId)?.provider === VERCEL_TOKEN_PASS
  }
  // A key without a plan belongs to OpenCode's own pay-as-you-go models.
  const goId = reading.apiSpend ? 'opencode' : 'opencode-go'
  return reading.provider === 'opencode-go' && providerId === goId
}

function isRouterPlusModel(model: string | null, reading: ProviderRateLimits | null): boolean {
  const providerId = providerIdOf(model)
  return (
    !!providerId &&
    (isRouterPlusSetup(providerId) ||
      !!reading?.routerPlus?.accounts.some((account) => account.providerId === providerId))
  )
}

/** A model without a list price weighs as the same agent's other work does, token for token. */
function withWeights(rows: readonly UsageRowAt[]): UsageRowAt[] {
  const units = (row: UsageBookTokens): number =>
    row.input + 1.25 * row.cacheWrite + 0.1 * row.cacheRead + 5 * row.output
  let weight = 0
  let weighed = 0
  for (const row of rows) {
    if (row.weight !== null) {
      weight += row.weight
      weighed += units(row)
    }
  }
  const perUnit = weighed > 0 ? weight / weighed : 1
  return rows.map((row) => (row.weight === null ? { ...row, weight: units(row) * perUnit } : row))
}

export const weightOf = (rows: readonly UsageBookRow[]): number =>
  rows.reduce((sum, row) => sum + (row.weight ?? 0), 0)

export const isFirstRead = (answer: UsagePageAnswer | null): boolean =>
  answer !== null && answer.fill !== null && answer.readAt === null

/** `rowsAreOfPeriod`: the rows are the work since this limit last began. */
function percentWeight(
  subject: Omit<UsageSubject, 'weightPerPercent'>,
  computers: readonly UsageComputer[],
  rowsAreOfPeriod: boolean
): number | null {
  const { agent, limit, points, computerIds, rows } = subject
  if (!agent || !WEIGHED.has(agent) || !limit) {
    return null
  }
  // Half of the work would make a percent look twice as light.
  if (computers.some(({ id, answer }) => computerIds.includes(id) && isFirstRead(answer))) {
    return null
  }
  const spent = computers
    .filter(({ id }) => computerIds.includes(id))
    .flatMap(({ answer }) => answer?.hours ?? [])
    .filter((hour) => hour.agent === agent)
    .map(({ hour, weight }) => ({ at: (hour + 0.5) * HOUR_MS, usd: weight }))
  const learned = learnedUsdPerPercent(
    points,
    spent,
    limit.window.windowMinutes < 24 * 60 ? 'session' : 'weekly'
  )
  const { usedPercent } = limit.window
  const now = rowsAreOfPeriod && usedPercent > 0 ? weightOf(rows) / usedPercent : 0
  // Work Bloom did not see only makes a percent look lighter, so the heaviest is nearest. That also
  // keeps what is known from coming to more than was used.
  const best = Math.max(learned ?? 0, now)
  return best > 0 ? best : null
}

/**
 * A home folder copied to a new computer brings its old logs along, and both then tell the same
 * work. All figures of one model on one day being equal is no chance, so that day counts once.
 */
function withoutCopies(computers: readonly UsageComputer[]): UsageComputer[] {
  const seen = new Set<string>()
  return computers.map((computer) => {
    const { answer } = computer
    if (!answer) {
      return computer
    }
    const days = Map.groupBy(answer.rows, (row) => [row.agent, row.day, row.model].join('|'))
    const rows = [...days].flatMap(([day, mine]) => {
      const requests = mine.reduce((sum, row) => sum + row.requests, 0)
      const figures = [day, requests, ...Object.values(sumTokens(mine))].join('|')
      const isCopy = seen.has(figures)
      seen.add(figures)
      return isCopy ? [] : mine
    })
    const hours = answer.hours.filter(({ agent, hour, weight }) => {
      const figures = [agent, hour, weight].join('|')
      const isCopy = seen.has(figures)
      seen.add(figures)
      return !isCopy
    })
    return { ...computer, answer: { ...answer, rows, hours } }
  })
}

export function usageSubjects(
  asked: readonly UsageComputer[],
  rowsAreOfPeriod: boolean
): UsageSubject[] {
  const computers = withoutCopies(asked)
  const rows: UsageRowAt[] = computers.flatMap(({ id, answer }) =>
    (answer?.rows ?? []).map((row) => ({ ...row, computerId: id }))
  )
  const accountsOf = (mine: readonly UsageRowAt[]): UsagePageAccount[] => {
    const used = new Set(mine.map((row) => `${row.computerId}|${providerIdOf(row.model)}`))
    return computers.flatMap(({ id, answer }) =>
      (answer?.accounts ?? []).filter(({ accountId }) => used.has(`${id}|${accountId}`))
    )
  }
  const taken = new Set<UsageRowAt>()
  const take = (wanted: (row: UsageRowAt) => boolean): UsageRowAt[] => {
    const mine = rows.filter((row) => !taken.has(row) && wanted(row))
    mine.forEach((row) => taken.add(row))
    return mine
  }
  const found = foundLimits(computers)
  const subjects: Omit<UsageSubject, 'weightPerPercent' | 'accounts'>[] = found.map(
    ({ reading, points, past, computerIds }, index) => {
      const agent = AGENT_OF[reading.provider] ?? null
      const sameKey = sameKeyAccounts(computers, reading, computerIds)
      return {
        id: `${reading.provider}:${index}`,
        provider: reading.provider,
        agent,
        reading,
        limit: leadingLimit(reading),
        points,
        past,
        computerIds,
        rows: take(
          (row) =>
            row.agent === agent &&
            computerIds.includes(row.computerId) &&
            (agent !== 'opencode' ||
              isOfReading(row.model, reading) ||
              sameKey.has(`${row.computerId}|${providerIdOf(row.model)}`))
        )
      }
    }
  )
  for (const agent of ['claude', 'codex', 'muse'] as const) {
    addWithoutLimit(
      agent,
      agent,
      take((row) => row.agent === agent)
    )
  }
  addWithoutLimit(
    'routerplus',
    'opencode',
    take((row) => isRouterPlusModel(row.model, null))
  )
  const others = Map.groupBy(
    take(() => true),
    (row) => providerIdOf(row.model)
  )
  // Work that names no provider comes last, and is never added to one.
  for (const [id, mine] of [...others].sort(
    ([a], [b]) => Number(a === null) - Number(b === null)
  )) {
    addWithoutLimit('opencode', 'opencode', mine, id === null ? null : inferenceProvider(id))
  }

  function addWithoutLimit(
    provider: UsageSubject['provider'],
    agent: UsageBookAgent,
    mine: UsageRowAt[],
    inference?: InferenceProvider | null
  ): void {
    if (mine.length > 0) {
      subjects.push({
        id: `${provider}:none${inference === undefined ? '' : `:${inference?.id ?? ''}`}`,
        provider,
        inference,
        agent,
        reading: null,
        limit: null,
        points: [],
        past: [],
        computerIds: [...new Set(mine.map((row) => row.computerId))],
        rows: mine
      })
    }
  }

  return subjects.map((found) => {
    const subject = { ...found, accounts: accountsOf(found.rows) }
    const weighed =
      subject.agent && WEIGHED.has(subject.agent)
        ? { ...subject, rows: withWeights(subject.rows) }
        : subject
    return { ...weighed, weightPerPercent: percentWeight(weighed, computers, rowsAreOfPeriod) }
  })
}

/** Before a computer has answered. */
export const NO_ANSWER: UsagePageAnswer = {
  agentsOn: null,
  rows: [],
  hours: [],
  pastLimits: [],
  fill: null,
  readAt: null,
  sinceDay: null,
  failed: null,
  botNames: {},
  names: { bots: {}, items: {} },
  limits: []
}

/** One computer's limits as the pop-up shows them now, with an agent that has no reading too. */
export function withConnected(
  answer: UsagePageAnswer,
  connected: readonly ProviderRateLimits[]
): UsagePageAnswer {
  return {
    ...answer,
    limits: connected.map((reading) => {
      const name = leadingLimit(reading)?.name ?? null
      const known = answer.limits.find((limit) => limit.reading.provider === reading.provider)
      const newest = known && known.reading.updatedAt > reading.updatedAt ? known.reading : reading
      return { reading: newest, name, points: known?.name === name ? known.points : [] }
    })
  }
}

export function sumTokens(rows: readonly UsageBookRow[]): UsageBookTokens {
  return rows.reduce<UsageBookTokens>(addBookTokens, NO_BOOK_TOKENS)
}

/** What an agent does not tell is not zero. Codex names what it wrote into the cache only sometimes. */
export function notTold(
  agent: UsageBookAgent,
  tokens: UsageBookTokens
): readonly UsageBookTokenKind[] {
  return agent === 'codex' && tokens.cacheWrite === 0 && bookTotal(tokens) > 0
    ? ['cacheWrite']
    : TOKENS_NOT_TOLD[agent]
}

export const USAGE_GROUPINGS = ['bot', 'project', 'item', 'model', 'computer'] as const
export type UsageGrouping = (typeof USAGE_GROUPINGS)[number]

export type UsageGroup = {
  /** Null for the work that is under none. */
  key: string | null
  rows: UsageRowAt[]
  tokens: UsageBookTokens
  /** Of the limit in the running period, else of all this agent did in the time shown. */
  percent: number | null
}

const KEY_OF: Record<UsageGrouping, (row: UsageRowAt) => string | null> = {
  bot: (row) => row.botId,
  item: (row) => row.itemUid,
  model: (row) => row.model,
  computer: (row) => row.computerId,
  // One project has an id of its own on every computer.
  project: (row) => row.project
}

/** Of a limit when that is known; else of all work shown. Null for an agent nothing can weigh. */
export function percentOf(
  subject: UsageSubject,
  rows: readonly UsageRowAt[],
  ofLimit: boolean
): number | null {
  if (!subject.agent || !WEIGHED.has(subject.agent)) {
    return null
  }
  if (ofLimit) {
    return subject.weightPerPercent === null ? null : weightOf(rows) / subject.weightPerPercent
  }
  const all = weightOf(subject.rows)
  return all > 0 ? (weightOf(rows) / all) * 100 : null
}

export function groupUsage(
  subject: UsageSubject,
  rows: readonly UsageRowAt[],
  by: UsageGrouping,
  ofLimit: boolean
): UsageGroup[] {
  const groups = Map.groupBy(rows, KEY_OF[by])
  return [...groups]
    .map(([key, mine]) => ({
      key,
      rows: mine,
      tokens: sumTokens(mine),
      percent: percentOf(subject, mine, ofLimit)
    }))
    .sort(
      (a, b) =>
        Number(a.key === null) - Number(b.key === null) ||
        (b.percent ?? 0) - (a.percent ?? 0) ||
        bookTotal(b.tokens) - bookTotal(a.tokens)
    )
}

/** What the providers themselves said these answers cost. `all` is false where an answer was broken
 *  off before they said it, so it was this much at least; null where Bloom did not see each request. */
export function reportedCost({
  rows,
  accounts
}: UsageSubject): { usd: number; all: boolean } | null {
  const asked = rows.reduce((sum, row) => sum + row.requests, 0)
  const answered = accounts.reduce((sum, { requests }) => sum + requests, 0)
  return accounts.length > 0 && answered >= asked
    ? {
        usd: accounts.reduce((sum, { usd }) => sum + usd, 0),
        all: accounts.every(({ reported }) => reported)
      }
    : null
}

/** At the provider's published prices; null as soon as one model has none here. */
export function listCost(rows: readonly UsageBookRow[]): { usd: number; of: string } | null {
  let usd = 0
  let of: string | null = null
  for (const row of rows) {
    const known = knownPrice(row.model)
    if (!known) {
      return null
    }
    const { price } = known
    usd +=
      ((row.input + row.cacheWrite) * price.input +
        row.cacheRead * price.cacheRead +
        row.output * price.output) /
      1e6
    of = known.of
  }
  return of === null ? null : { usd, of }
}

export const canBeWeighed = (subject: UsageSubject): boolean =>
  subject.agent !== null && WEIGHED.has(subject.agent)
