import { splitOpenCodeModel } from '../../../agent-usage/rate-limits/routerplus-model-usage'
import { labelFromModelId } from './model-id-label'
import {
  inferenceProvider,
  isKnownProvider,
  isRoutingRuntime,
  managedAccount,
  rememberAccountNames,
  type InferencePrice,
  type InferenceProvider,
  type ManagedInferenceProvider,
  type ManagedModel
} from '../../../inference-providers/inference-providers'

/** Which program asked, who ran the model and which model; null is not known, and never a guess. */
type ModelOrigin = {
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

type Managed = { provider: ManagedInferenceProvider; accountId: string }
type ManagedChoice =
  | { kind: 'unmanaged' }
  | (Managed & { kind: 'allowed'; model: ManagedModel })
  | (Managed & { kind: 'refused'; model: string })

/** What Bloom does with a model it is asked to start. Refused is refused: nothing takes its place. */
export function managedChoice(
  runtime: string | null | undefined,
  model: string | null | undefined
): ManagedChoice {
  const split = isRoutingRuntime(runtime) && model ? splitOpenCodeModel(model.trim()) : null
  // Case counts for OpenCode, so a look-alike would reach a provider without the setup made here.
  const key = split?.providerId.toLowerCase()
  const account = managedAccount(key) ?? managedAccount(key?.split('--')[0])
  if (!split || !account) {
    return { kind: 'unmanaged' }
  }
  const { provider, accountId } = account
  const allowed =
    split.providerId === accountId
      ? provider.managed.models.find(({ id }) => id === split.model)
      : undefined
  return allowed
    ? { kind: 'allowed', provider, accountId, model: allowed }
    : { kind: 'refused', provider, accountId, model: split.model }
}

export const managedModelId = (accountId: string, model: ManagedModel): string =>
  `${accountId}/${model.id}`

/** OpenCode 2 lists "Relace / DeepSeek", OpenCode 1 "Relace/DeepSeek"; a bare id names nobody. */
function providerInLabel({ id, label }: { id: string; label: string }, model: string) {
  return (
    /^(.+?) \/ (.+)$/.exec(label) ??
    (label === id || label === model ? null : /^([^/]+)\/(.+)$/.exec(label))
  )
}

/** Who runs a model of an agent that leaves the choice to the person, and the model's own name. */
export function routedModelWords(
  agent: string,
  model: { id: string; label: string }
): { source: InferenceProvider; name: string } | null {
  const { provider, model: id } = modelOrigin(agent, model.id)
  if (!provider || !id) {
    return null
  }
  const [, own = '', listed = model.label] = providerInLabel(model, id) ?? []
  return {
    // A name the person gave their own provider says more than its id.
    source:
      !own || (isKnownProvider(provider.id) && !managedAccount(provider.id))
        ? provider
        : { ...provider, name: own },
    name: listed === model.id ? labelFromModelId(id.slice(id.lastIndexOf('/') + 1)) : listed
  }
}

/** "Relace — DeepSeek V4.1 Flash 1214" */
export const providerAndModel = (provider: string, model: string): string =>
  `${provider} — ${model}`

/** Null where no price is published here: that is not free, it is not available. */
export function knownPrice(model: string | null): { price: InferencePrice; of: string } | null {
  const choice = managedChoice('opencode', model)
  return choice.kind === 'allowed' && choice.model.price
    ? { price: choice.model.price, of: choice.provider.managed.pricesOf }
    : null
}

/** A list names its accounts, "RouterPlus · Work / …", which a bare id elsewhere cannot. */
export function rememberListedAccounts(
  agent: string,
  models: readonly { id: string; label: string }[]
): void {
  rememberAccountNames(
    models.flatMap(({ id, label }) => {
      const choice = managedChoice(agent, id)
      const name = / · (.+?) \/ /.exec(label)?.[1]
      return choice.kind === 'allowed' && name ? [{ accountId: choice.accountId, name }] : []
    })
  )
}
