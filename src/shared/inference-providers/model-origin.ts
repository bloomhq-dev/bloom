import { splitOpenCodeModel } from '../agent-usage/rate-limits/routerplus-model-usage'
import {
  inferenceProvider,
  isRoutingRuntime,
  managedProvider,
  type InferencePrice,
  type InferenceProvider,
  type ManagedInferenceProvider,
  type ManagedModel
} from './inference-providers'

/** Which program asked, who ran the model and which model; null is not known, and never a guess. */
export type ModelOrigin = {
  runtime: string
  provider: InferenceProvider | null
  /** As that provider spells it. */
  model: string | null
}

/** Reads the `<provider>/<model>` every record already holds, so old records need no rewriting. */
export function modelOrigin(runtime: string, model: string | null | undefined): ModelOrigin {
  const said = model?.trim() || null
  const split = said && isRoutingRuntime(runtime) ? splitOpenCodeModel(said) : null
  return split
    ? { runtime, provider: inferenceProvider(split.providerId), model: split.model || null }
    : { runtime, provider: null, model: said }
}

export type ManagedChoice =
  | { kind: 'unmanaged' }
  | { kind: 'allowed'; provider: ManagedInferenceProvider; model: ManagedModel }
  | { kind: 'refused'; provider: ManagedInferenceProvider; model: string }

/** What Bloom does with a model it is asked to start. Refused is refused: nothing takes its place. */
export function managedChoice(
  runtime: string | null | undefined,
  model: string | null | undefined
): ManagedChoice {
  const split = isRoutingRuntime(runtime) && model ? splitOpenCodeModel(model.trim()) : null
  // Case counts for OpenCode, so a look-alike would reach a provider without the setup made here.
  const provider = managedProvider(split?.providerId.toLowerCase())
  if (!split || !provider) {
    return { kind: 'unmanaged' }
  }
  const allowed =
    split.providerId === provider.id
      ? provider.managed.models.find(({ id }) => id === split.model)
      : undefined
  return allowed
    ? { kind: 'allowed', provider, model: allowed }
    : { kind: 'refused', provider, model: split.model }
}

export const managedModelId = (provider: ManagedInferenceProvider, model: ManagedModel): string =>
  `${provider.id}/${model.id}`

/** "Relace — DeepSeek V4.1 Flash 1214" */
export const providerAndModel = (provider: string, model: string): string =>
  `${provider} — ${model}`

/** Null where no price is published here: that is not free, it is not available. */
export function knownPrice(model: string | null): { price: InferencePrice; of: string } | null {
  const choice = managedChoice('opencode', model)
  return choice.kind === 'allowed'
    ? { price: choice.model.price, of: choice.provider.managed.pricesOf }
    : null
}
