// What a provider says in an answer about what is left this minute. Only what it says, with the time.
import type { ProviderLimit } from '#shared/inference-providers/provider-accounts'

const limits = new Map<string, { at: number; limits: ProviderLimit[] }>()

const HEADERS = [
  ['x-tm-remaining-rpm', 'requests-per-minute'],
  ['x-tm-remaining-tpm', 'tokens-per-minute']
] as const

export function noteAnswerLimits(accountId: string, headers: Headers): void {
  const found = HEADERS.flatMap(([name, unit]): ProviderLimit[] => {
    const said = headers.get(name)
    const left = said === null || said.trim() === '' ? Number.NaN : Number(said)
    return Number.isFinite(left) && left >= 0 ? [{ left, of: null, unit, resetsAt: null }] : []
  })
  if (found.length > 0) {
    limits.set(accountId, { at: Date.now(), limits: found })
  }
}

/** A minute later it says nothing any more. */
export function answerLimits(accountId: string, now = Date.now()): ProviderLimit[] {
  const known = limits.get(accountId)
  return known && now - known.at < 60_000 ? known.limits : []
}
