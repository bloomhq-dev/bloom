// The RouterPlus a person set up in OpenCode stays as it is. Where that setup sends a part of a chat
// to another provider, the chat says so.
import { isPlainRecord } from '#shared/validation/plain-record'
import { isNonBlankString } from '#shared/validation/non-empty-string'
import { BoundedMap } from '#shared/collections/bounded-map'
import {
  isRouterPlusSetup,
  splitOpenCodeModel
} from '#shared/agent-usage/rate-limits/routerplus-model-usage'
import { isRoutingRuntime } from '#shared/inference-providers/inference-providers'
import type { ProviderSwitch } from '#shared/inference-providers/provider-accounts'
import {
  configuredModel,
  readOpenCodeConfigs,
  type OpenCodeConfigSource
} from './opencode-config-providers'

export function providerSwitches(
  sources: readonly OpenCodeConfigSource[],
  model: string | null
): ProviderSwitch[] {
  const asked = splitOpenCodeModel(model ?? configuredModel(sources) ?? '')
  if (!asked || !isRouterPlusSetup(asked.providerId)) {
    return []
  }
  // A later file wins, as OpenCode merges them.
  const named = new Map<string | null, string>()
  for (const { config } of sources) {
    if (isNonBlankString(config?.small_model)) {
      named.set(null, config.small_model)
    }
    for (const agents of [config?.mode, config?.agent, config?.agents]) {
      for (const [name, entry] of Object.entries(isPlainRecord(agents) ? agents : {})) {
        if (isPlainRecord(entry) && isNonBlankString(entry.model)) {
          named.set(name, entry.model)
        }
      }
    }
  }
  return [...named].flatMap(([agent, said]) => {
    const providerId = splitOpenCodeModel(said.trim())?.providerId
    return providerId && providerId !== asked.providerId ? [{ agent, providerId }] : []
  })
}

const noted = new BoundedMap<string, ProviderSwitch[]>({ maxEntries: 500 })
export const switchesOfChat = (sessionId: string): ProviderSwitch[] => noted.peek(sessionId) ?? []

/** Read at each start, also of an OpenCode that ran on: these are the settings it has. */
export async function noteProviderSwitches(
  sessionId: string,
  input: Parameters<typeof readOpenCodeConfigs>[0] & { agent: string; model: string | null }
): Promise<void> {
  if (isRoutingRuntime(input.agent)) {
    const sources = await readOpenCodeConfigs(input).catch(() => [])
    noted.set(sessionId, providerSwitches(sources, input.model))
  }
}
