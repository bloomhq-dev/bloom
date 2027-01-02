// What a computer tells about the accounts it keeps a key of. Never the key, not even a part of it.
export type ProviderHealth = {
  at: number
  /** `reachable`: it answered, but its free check says nothing about the key. */
  answer:
    | 'good'
    | 'reachable'
    | 'unreachable'
    | 'key-refused'
    | 'model-missing'
    | 'no-credit'
    | 'busy'
}

/** `confirmed` only from what the provider itself said about this answer, never from the question. */
export type AnswerProof = 'confirmed' | 'not-reported' | 'different'

type ProviderAnswer = {
  at: number
  proof: AnswerProof
  /** Who and what the answer named, in its own words; null where it named nothing. */
  provider: string | null
  model: string | null
}

export type ProviderTest =
  | (ProviderAnswer & { kind: 'answered'; costUsd: number | null })
  | { kind: 'failed'; at: number; reason: string }

/** What the provider said is left, and when it said so. Nothing in here is counted by Bloom. */
export type ProviderLimit = {
  left: number
  of: number | null
  unit: 'usd' | 'requests-per-minute' | 'tokens-per-minute' | 'percent'
  resetsAt: number | null
}

export type ProviderAccountState = {
  accountId: string
  providerId: string
  name: string
  /** `unreadable`: saved under another sign-in of this computer, so it has to be entered again. */
  key: 'saved' | 'none' | 'unreadable'
  health: ProviderHealth | null
  test: ProviderTest | null
  limits: { at: number; limits: ProviderLimit[] } | null
  /** When Ultra-fast ends on this computer's clock, while the provider says it is free now. */
  ultraFastUntil?: number | null
  /** Something else answered, so nothing starts. `unproven`: a test since could not settle it. */
  stopped?: { unproven: boolean } | null
}

export type ProviderAccountsStatus = {
  openCode: { state: 'good' | 'old' | 'missing'; version: string | null; needed: string }
  accounts: ProviderAccountState[]
}

/** A part of a chat that OpenCode's own settings send to another provider; null is its title. */
export type ProviderSwitch = { agent: string | null; providerId: string }
