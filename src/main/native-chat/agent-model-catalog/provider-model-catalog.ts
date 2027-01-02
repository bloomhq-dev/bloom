// The models of the providers Bloom sets up, in every list of OpenCode's models.
import type { AgentModelCatalogService } from './agent-model-catalog-service-contract'
import type { AgentSessionModelCatalogResult } from '#shared/agent-session/agent-session-wire'
import type { AgentSessionModelOption } from '#shared/agent-session/options/model-catalog/agent-session-model-option'
import {
  isRoutingRuntime,
  MANAGED_PROVIDERS
} from '#shared/inference-providers/inference-providers'
import {
  managedChoice,
  managedModelId
} from '#shared/agent-session/options/model-catalog/model-origin'
import {
  providerKeyPresent,
  providerKeysStatus
} from '../../inference-providers/provider-key-store'

const managedModels = (hasKey: (providerId: string) => boolean): AgentSessionModelOption[] =>
  MANAGED_PROVIDERS.filter(({ id }) => hasKey(id)).flatMap((provider) =>
    provider.managed.models.map((model) => ({
      id: managedModelId(provider, model),
      label: `${provider.name} / ${model.name}`,
      isDefault: false,
      efforts: []
    }))
  )

/** Adds what can start here, and leaves out what would be refused. */
export function withProviderModels(
  agent: string,
  models: readonly AgentSessionModelOption[],
  hasKey: (providerId: string) => boolean = providerKeyPresent
): AgentSessionModelOption[] {
  const ours = managedModels(hasKey)
  const ids = new Set(ours.map(({ id }) => id))
  return [
    ...models.filter(({ id }) => !ids.has(id) && managedChoice(agent, id).kind !== 'refused'),
    ...ours
  ]
}

/** A chat's OpenCode lists one provider's models only; the rest stay there to switch to. */
export function withOtherProviderModels(
  agent: string,
  live: readonly AgentSessionModelOption[],
  listed: readonly AgentSessionModelOption[]
): AgentSessionModelOption[] {
  const providerOf = (id: string): string | null => {
    const choice = managedChoice(agent, id)
    return choice.kind === 'unmanaged' ? null : choice.provider.id
  }
  const reached = new Set(live.map(({ id }) => providerOf(id)))
  return [
    ...live.filter(({ id }) => managedChoice(agent, id).kind !== 'refused'),
    ...listed
      .filter(({ id }) => !reached.has(providerOf(id)))
      .map((model) => ({ ...model, isDefault: false }))
  ]
}

export function withInferenceProviders(
  service: AgentModelCatalogService
): AgentModelCatalogService {
  // Lists are read without waiting, so what is in the files has to be known before.
  void providerKeysStatus().catch(() => undefined)
  const shown = (agent: string, result: AgentSessionModelCatalogResult) =>
    isRoutingRuntime(agent) && result.origin !== 'unknown'
      ? { ...result, models: withProviderModels(agent, result.models) }
      : result
  return {
    ...service,
    snapshot: (params) => shown(params.agent, service.snapshot(params)),
    prepareSaved: async (params) => shown(params.agent, await service.prepareSaved(params)),
    read: async (params) => shown(params.agent, await service.read(params)),
    demandAndRead: async (params) => shown(params.agent, await service.demandAndRead(params)),
    recordLiveListing: (sessionId, listing, source, launch) => {
      // Such a chat knows one provider; saved, its list would hide every other one.
      const onlyOurs =
        listing.models.length > 0 &&
        listing.models.every(({ id }) => managedChoice('opencode', id).kind !== 'unmanaged')
      if (!onlyOurs) {
        service.recordLiveListing(sessionId, listing, source, launch)
      }
    }
  }
}
