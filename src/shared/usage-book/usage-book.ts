// What the day-book tells the Stats & usage page: tokens per day, as each agent wrote them down.

/** The agents whose own logs on a computer tell tokens. */
export const USAGE_BOOK_AGENTS = ['claude', 'codex', 'opencode', 'muse'] as const
export type UsageBookAgent = (typeof USAGE_BOOK_AGENTS)[number]

/** One meaning for every agent: the four parts never overlap and add up to the total. */
export type UsageBookTokens = {
  /** Read for the first time, without what came from or went into the cache. */
  input: number
  /** With the reasoning in it. */
  output: number
  cacheRead: number
  cacheWrite: number
  /** The part of `output` that was reasoning. */
  reasoning: number
}

export type UsageBookTokenKind = keyof UsageBookTokens

/** What an agent never writes in its logs: not known, which is not zero. */
export const TOKENS_NOT_TOLD: Record<UsageBookAgent, readonly UsageBookTokenKind[]> = {
  claude: ['reasoning'],
  codex: [],
  opencode: [],
  muse: ['cacheWrite']
}

export const NO_BOOK_TOKENS: Readonly<UsageBookTokens> = {
  input: 0,
  output: 0,
  cacheRead: 0,
  cacheWrite: 0,
  reasoning: 0
}

export function bookTotal(tokens: UsageBookTokens): number {
  return tokens.input + tokens.output + tokens.cacheRead + tokens.cacheWrite
}

export function addBookTokens(a: UsageBookTokens, b: UsageBookTokens): UsageBookTokens {
  return {
    input: a.input + b.input,
    output: a.output + b.output,
    cacheRead: a.cacheRead + b.cacheRead,
    cacheWrite: a.cacheWrite + b.cacheWrite,
    reasoning: a.reasoning + b.reasoning
  }
}

/** A turn that worked on more than one item: its tokens count once, under this. */
export const SEVERAL_ITEMS = 'several'

export type UsageBookRow = UsageBookTokens & {
  agent: UsageBookAgent
  /** YYYY-MM-DD on the computer that did the work. */
  day: string
  model: string | null
  projectKey: string | null
  project: string | null
  botId: string | null
  itemUid: string | null
  requests: number
  /** How heavy this was against the same agent's other work; null where nothing tells. */
  weight: number | null
}

/** One period of one limit: how far it got before its reset. */
export type UsageBookLimitPeriod = {
  provider: string
  account: string
  limit: string
  resetsAt: number
  usedPercent: number
}

export type UsageBookFill = {
  /** Bytes of logs read, of those that changed. */
  doneBytes: number
  totalBytes: number
  /** The oldest day read so far; the newest logs are read first. */
  sinceDay: string | null
}

export type UsageBookView = {
  /** Agents the person lets Bloom read; null before the first look at those switches. */
  agentsOn: UsageBookAgent[] | null
  rows: UsageBookRow[]
  /** Weight per hour, in hours since 1970, for learning what a percent of a limit is. */
  hours: { agent: UsageBookAgent; hour: number; weight: number }[]
  pastLimits: UsageBookLimitPeriod[]
  fill: UsageBookFill | null
  /** When the logs were last read to the end; null while that has never happened. */
  readAt: number | null
  /** The oldest day in the book. */
  sinceDay: string | null
  failed: string | null
  /** Every bot that ever worked here, also those that are gone. */
  botNames: Record<string, string>
}

/** From a moment for each agent, or a number of days up to today. */
export type UsageBookPeriod =
  | { kind: 'since'; since: Partial<Record<UsageBookAgent, number>>; otherwise: number }
  | { kind: 'days'; days: number }

export type UsageBookNames = {
  bots: Record<string, string>
  /** By uid, the title. */
  items: Record<string, string>
}
