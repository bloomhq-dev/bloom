// The last setup a person chose themselves, per agent program and host: "Your own" in the chat menu.
import { useCallback, useMemo, useSyncExternalStore } from 'react'
import * as z from 'zod'
import { createListenerSet } from '#shared/collections/listener-set'

const KEY = 'bloom.care.ownSetups.v1:'

const setupSchema = z.object({
  model: z.string().min(1),
  effort: z.string().optional().catch(undefined),
  ultracode: z.boolean().optional().catch(undefined),
  /** Only a size this chat had of its own; null is the one the agent gives the model itself. */
  context: z.number().nullable().optional().catch(undefined)
})
const setupsSchema = z.record(z.string(), setupSchema)

export type OwnSetup = z.infer<typeof setupSchema>
export type OwnSetups = Readonly<Record<string, OwnSetup>>

export type OwnSetupsControl = {
  setups: OwnSetups
  remember: (agent: string, setup: OwnSetup) => void
}

const NONE: OwnSetups = {}
const changed = createListenerSet()
const read = new Map<string, { raw: string | null; setups: OwnSetups }>()

function stored(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function parse(raw: string | null): OwnSetups {
  try {
    const parsed = raw === null ? null : setupsSchema.safeParse(JSON.parse(raw))
    return parsed?.success ? parsed.data : NONE
  } catch {
    return NONE
  }
}

/** One object per stored text, so a reader renders again only for a real change. */
function setupsOf(key: string): OwnSetups {
  const raw = stored(key)
  const kept = read.get(key)
  if (kept?.raw === raw) {
    return kept.setups
  }
  const setups = parse(raw)
  read.set(key, { raw, setups })
  return setups
}

export const sameOwnSetup = (a: OwnSetup | undefined, b: OwnSetup): boolean =>
  a?.model === b.model &&
  a.effort === b.effort &&
  Boolean(a.ultracode) === Boolean(b.ultracode) &&
  a.context === b.context

export function useOwnSetups(environmentId: string | null): OwnSetupsControl {
  const key = `${KEY}${environmentId ?? 'local'}`
  const setups = useSyncExternalStore(changed.subscribe, () => setupsOf(key))
  const remember = useCallback(
    (agent: string, setup: OwnSetup): void => {
      const before = setupsOf(key)
      if (sameOwnSetup(before[agent], setup)) {
        return
      }
      try {
        localStorage.setItem(key, JSON.stringify({ ...before, [agent]: setup }))
      } catch {
        // Full or blocked storage: the row just stays away.
      }
      changed.notify()
    },
    [key]
  )
  return useMemo(() => ({ setups, remember }), [setups, remember])
}
