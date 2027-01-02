// What each provider last said is left, kept for the next start. Amounts and times, never a key.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import type { ProviderAccountState } from '#shared/inference-providers/provider-accounts'
import { parseJsonOrNull } from '#shared/json/parse-json-or-null'
import { lazyZodSchema } from '#shared/schema/lazy-zod-schema'
import { orcaUserDir } from '../../credentials/orca-user-directory'
import { writePlainJson } from '../plain-json-file'

type Limits = NonNullable<ProviderAccountState['limits']>

const LimitsFile = lazyZodSchema(() =>
  z.object({
    accounts: z.record(
      z.string(),
      z.object({
        at: z.number(),
        limits: z.array(
          z.object({
            left: z.number(),
            of: z.number().nullable(),
            unit: z.enum(['usd', 'requests-per-minute', 'tokens-per-minute', 'percent']),
            resetsAt: z.number().nullable()
          })
        )
      })
    )
  })
)
const path = (): string => join(orcaUserDir(), 'inference-provider-limits.json')

/** A missing or damaged file costs the numbers until the next check. */
async function readAll(): Promise<Record<string, Limits>> {
  const text = await readFile(path(), 'utf8').catch(() => '')
  return LimitsFile.safeParse(parseJsonOrNull(text)).data?.accounts ?? {}
}

let writing: Promise<unknown> = Promise.resolve()

/** Null takes them away, as with another key. */
export function keepLimits(accountId: string, limits: Limits | null): Promise<void> {
  const work = writing.then(async () => {
    const { [accountId]: before, ...others } = await readAll()
    if (limits || before) {
      await writePlainJson(path(), {
        accounts: limits ? { ...others, [accountId]: limits } : others
      })
    }
  })
  writing = work.catch(() => undefined)
  return work
}

export async function keptLimits(accountId: string): Promise<Limits | null> {
  await writing
  return (await readAll())[accountId] ?? null
}
