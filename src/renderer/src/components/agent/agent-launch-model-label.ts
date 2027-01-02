import { isPiModelOptionId } from '#shared/agent-session/options/catalog-providers/agent-session-option-catalog-pi'
import { labelFromModelId } from '#shared/agent-session/options/model-catalog/model-id-label'
import {
  isKnownProvider,
  type InferenceProvider
} from '#shared/inference-providers/inference-providers'
import { modelOrigin, providerAndModel } from '#shared/inference-providers/model-origin'
import type { AgentPickerEntry } from '#shared/agent-launch/picker/agent-launch-picker'
import { getAgentSessionOptionLaunchCatalog } from '#shared/agent-session/options/agent-session-option-catalog'

/** A model's name as the agent's catalog lists it, else its id. */
export function launchModelLabel(agent: string, model: string | undefined): string | undefined {
  const routed = model ? routedModelWords(agent, { id: model, label: model }) : null
  if (routed) {
    return pickerRowLabel(routed.name, routed.source)
  }
  return (
    getAgentSessionOptionLaunchCatalog(agent)?.models.find((entry) => entry.id === model)?.label ??
    model
  )
}

type NamedModel = { id: string; label: string }

// Cache the full catalog between keystrokes, even when search hides the other provider.
const ambiguousPiModels = new WeakMap<readonly NamedModel[], ReadonlySet<string>>()
const piNameKey = (label: string) => `name:${label.trim().replace(/\s+/gu, ' ')}`
const piModelKey = (id: string) => `id:${id.slice(id.indexOf('/') + 1)}`

function ambiguousPiKeys(models: readonly NamedModel[]): ReadonlySet<string> {
  const first = new Map<string, string>()
  const shared = new Set<string>()
  for (const { id, label } of models) {
    if (!isPiModelOptionId(id)) {
      continue
    }
    // Pi can give the same model two names, or give different models the same name.
    for (const key of [piNameKey(label), piModelKey(id)]) {
      const other = first.get(key)
      if (other && other !== id) {
        shared.add(key)
      } else {
        first.set(key, id)
      }
    }
  }
  return shared
}

export function piModelProviderDetail(
  entry: Pick<AgentPickerEntry, 'agent' | 'catalog'>,
  model: NamedModel
): string | undefined {
  if (
    entry.agent !== 'pi' ||
    entry.catalog.origin === 'unknown' ||
    model.label.trim() === model.id ||
    !isPiModelOptionId(model.id)
  ) {
    return undefined
  }
  const { models } = entry.catalog
  let shared = ambiguousPiModels.get(models)
  if (!shared) {
    shared = ambiguousPiKeys(models)
    ambiguousPiModels.set(models, shared)
  }
  if (shared.has(piNameKey(model.label))) {
    return model.id
  }
  return shared.has(piModelKey(model.id)) ? model.id.slice(0, model.id.indexOf('/')) : undefined
}

/** Who runs a model of an agent that leaves the choice to the person, and the model's own name. */
export function routedModelWords(
  agent: string,
  model: NamedModel
): { source: InferenceProvider; name: string } | null {
  const { provider, model: id } = modelOrigin(agent, model.id)
  if (!provider || !id) {
    return null
  }
  const at = model.label.indexOf(' / ')
  const listed = at > 0 ? model.label.slice(at + 3) : model.label
  const own = at > 0 ? model.label.slice(0, at).trim() : ''
  return {
    // A name the person gave their own provider says more than its id.
    source: isKnownProvider(provider.id) || !own ? provider : { ...provider, name: own },
    name: listed === model.id ? labelFromModelId(id.slice(id.lastIndexOf('/') + 1)) : listed
  }
}

/** A listed name split from the provider some agents put before it ("Amazon Bedrock / Pixtral"). */
export function pickerModelName(
  entry: Pick<AgentPickerEntry, 'agent' | 'catalog'>,
  model: NamedModel
): { name: string; provider?: string; source?: InferenceProvider } {
  const routed = routedModelWords(entry.agent, model)
  if (routed) {
    return { name: routed.name, provider: routed.source.name, source: routed.source }
  }
  const at = model.id.includes('/') ? model.label.indexOf(' / ') : -1
  return at > 0
    ? { name: model.label.slice(at + 3), provider: model.label.slice(0, at) }
    : { name: model.label, provider: piModelProviderDetail(entry, model) }
}

/** "Relace — DeepSeek V4.1 Flash 1214" where somebody else than the agent runs it. */
export const pickerRowLabel = (name: string, source: InferenceProvider | undefined): string =>
  source ? providerAndModel(source.name, name) : name

/** What tells a row apart, each part once: OpenCode is both an agent and a provider. */
export const rowDetail = (...parts: (string | undefined)[]): string | undefined =>
  [...new Set(parts.filter(Boolean))].join(' · ') || undefined
