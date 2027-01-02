// How OpenCode is started on a provider Bloom sets up: that provider, that model, or not at all.
import { basename } from 'node:path'
import { isPlainRecord } from '#shared/validation/plain-record'
import {
  isRoutingRuntime,
  MANAGED_PROVIDERS,
  type ManagedInferenceProvider,
  type ManagedModel
} from '#shared/inference-providers/inference-providers'
import {
  managedChoice,
  managedModelId,
  providerAndModel
} from '#shared/agent-session/options/model-catalog/model-origin'
import { hasReachedAppVersion } from '#shared/app-lifecycle/identity/app-version'
import { openCodeProjectRules } from './opencode-project-rules'
import { parseJsoncObject } from './opencode-config-text'
import { readOpenCodeInlineConfig } from '../opencode-inline-config'
import { readEnvironmentVariable } from '#shared/shell/launch/environment-overlay'
import { readProviderKey } from '../../inference-providers/provider-key-store'
import {
  configProblem,
  configuredModel,
  configuredProviders,
  leadsTo,
  ownKeyInOpenCode,
  readOpenCodeConfigs,
  type ConfigProblem,
  type OpenCodeConfigSource
} from './opencode-config-providers'

/** The first on which the rules below were proven; an older one could leave them unread. */
const RULES_SINCE = '2.6.7'

export class ProviderStartRefusal extends Error {
  override readonly name = 'ProviderStartRefusal'
}

export const modelRefusal = (provider: ManagedInferenceProvider, model: string): string =>
  provider.managed.models.length === 1
    ? `${provider.name} only runs ${provider.managed.models[0].name} in Bloom, so “${model}” was not started.`
    : `${provider.name} does not run “${model}”. Choose one of its models in the list.`

export const terminalRefusal = (provider: ManagedInferenceProvider): string =>
  `${provider.name} works in chats, not in a terminal. Start this one as a chat.`

const textTaskRefusal = (provider: ManagedInferenceProvider): string =>
  `${provider.name} works in chats, not for writing this text. Choose another model for it in Settings.`

const noKeyRefusal = (provider: ManagedInferenceProvider): string =>
  `This computer has no key of ${provider.name}. Add it in Settings, Providers.`

function problemWords(provider: ManagedInferenceProvider, { file, why }: ConfigProblem): string {
  const where = file ? basename(file) : 'the OpenCode config in the environment'
  const at = file ? ` (${file})` : ''
  const start = `${provider.name} was not started: `
  switch (why) {
    case 'unreadable':
      return `${start}Bloom could not read ${where}${at}, so it cannot promise that only ${provider.name} answers.`
    case 'takes-key':
      return `${start}${where}${at} asks for its key, which could then go to someone else. Remove “BLOOM_PROVIDER_KEY” there.`
    case 'reshapes':
      return `${start}${where}${at} changes how ${provider.name} is asked. Remove “${provider.id}” there.`
    case 'allows-others':
      return `${start}${where}${at} lets OpenCode use other providers. Remove that rule under “policies” or “enabled_providers”.`
    case 'shuts':
      return `${start}${where}${at} does not let OpenCode use it. Change “policies”, “enabled_providers” or “disabled_providers” there.`
  }
}

const record = (value: unknown): Record<string, unknown> => (isPlainRecord(value) ? value : {})
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])

const providerRule = (resource: string, effect: 'allow' | 'deny') => ({
  action: 'provider.use',
  resource,
  effect
})

/** Every place OpenCode takes an id, an address or a body from, filled in, so no file fills it. */
function managedOpenCodeConfig(
  inline: Record<string, unknown>,
  provider: ManagedInferenceProvider,
  model: ManagedModel,
  input: { withKey: boolean; otherModels: readonly string[]; rules: readonly string[] }
): Record<string, unknown> {
  const { baseUrl, body, keyVariable, models } = provider.managed
  const allowed = Object.fromEntries(
    models.map(({ id, name, context, output, images, price }) => [
      id,
      {
        name,
        modelID: id,
        body: { ...body, model: id },
        settings: { baseURL: baseUrl },
        capabilities: { tools: true, input: images ? ['text', 'image'] : ['text'] },
        limit: { context, output },
        cost: { input: price.input, output: price.output, cache: { read: price.cacheRead } }
      }
    ])
  )
  const others = input.otherModels.filter((id) => !Object.hasOwn(allowed, id))
  return {
    ...inline,
    ...(input.rules.length > 0
      ? { instructions: [...input.rules, ...list(inline.instructions)] }
      : {}),
    model: managedModelId(provider, model),
    providers: {
      ...record(inline.providers),
      [provider.id]: {
        name: provider.name,
        package: '@opencode/ai/providers/openai-compatible',
        settings: {
          baseURL: baseUrl,
          ...(input.withKey ? { apiKey: `{env:${keyVariable}}` } : {})
        },
        ...(Object.keys(body).length > 0 ? { body } : {}),
        models: {
          ...allowed,
          ...Object.fromEntries(others.map((id) => [id, { disabled: true }]))
        }
      }
    },
    policies: [
      ...list(inline.policies),
      providerRule('*', 'deny'),
      providerRule(provider.id, 'allow')
    ]
  }
}

const modelsIn = (sources: readonly OpenCodeConfigSource[], id: string): string[] => [
  ...new Set(
    sources.flatMap(({ config }) =>
      configuredProviders(config ?? {}).flatMap(([name, entry]) =>
        name === id ? Object.keys(record(entry.models)) : []
      )
    )
  )
]

/** Every id under which these configs reach a provider whose allow list holds there too. */
const restrictedIds = (
  sources: readonly OpenCodeConfigSource[]
): ReadonlyMap<string, ManagedInferenceProvider> =>
  new Map(
    sources.flatMap(({ config }) =>
      configuredProviders(config ?? {}).flatMap(([id, entry]) =>
        MANAGED_PROVIDERS.filter(
          (provider) => id.toLowerCase() === provider.id || leadsTo(entry, provider)
        ).map((provider) => [id, provider] as const)
      )
    )
  )

/** Keeps a provider with an allow list out of a chat that runs on another one. */
function withRestrictedProvidersShut(
  inline: Record<string, unknown>,
  sources: readonly OpenCodeConfigSource[],
  named: Iterable<string>,
  version: string | null
): Record<string, unknown> {
  const ids = [...new Set([...MANAGED_PROVIDERS.map(({ id }) => id), ...named])]
  if (!version || !hasReachedAppVersion(version, RULES_SINCE)) {
    // OpenCode 1.x replaces this list instead of adding to it, so everyone's entries go along.
    const off = [...sources.map(({ config }) => config), inline].flatMap((config) =>
      list(config?.disabled_providers)
    )
    return { ...inline, disabled_providers: [...new Set([...off, ...ids])] }
  }
  const shut = [...named].map((id): [string, unknown] => [
    id,
    {
      ...record(record(inline.providers)[id]),
      models: Object.fromEntries(modelsIn(sources, id).map((model) => [model, { disabled: true }]))
    }
  ])
  return {
    ...inline,
    ...(shut.length > 0
      ? { providers: { ...record(inline.providers), ...Object.fromEntries(shut) } }
      : {}),
    policies: [...list(inline.policies), ...ids.map((id) => providerRule(id, 'deny'))]
  }
}

type ProviderStart = {
  /** Null for a provider the person set up in OpenCode. */
  providerId: string | null
  env: Record<string, string>
}

const NOTHING: ProviderStart = { providerId: null, env: {} }

/** What the OpenCode process gets on top of its environment; throws a line that names the provider. */
export async function openCodeProviderStart(input: {
  agent: string
  /** Null for the model OpenCode is set to. */
  model: string | null
  version: string | null
  env: Readonly<Record<string, string>>
  homePath: string
  directory: string
  surface?: 'chat' | 'terminal' | 'text-task'
  readKey?: typeof readProviderKey
}): Promise<ProviderStart> {
  const { agent, version, env } = input
  if (!isRoutingRuntime(agent)) {
    return NOTHING
  }
  const sources = await readOpenCodeConfigs(input)
  const asked = input.model ?? configuredModel(sources)
  const choice = managedChoice(agent, asked)
  const carried = readEnvironmentVariable(env, 'OPENCODE_CONFIG_CONTENT', process.platform)
  // OpenCode takes comments there too; written out again they go, and nothing else does.
  const inline = readOpenCodeInlineConfig(carried) ?? parseJsoncObject(carried ?? '')
  if (choice.kind === 'refused') {
    throw new ProviderStartRefusal(modelRefusal(choice.provider, choice.model))
  }
  if (choice.kind === 'unmanaged') {
    const named = restrictedIds(sources)
    const slash = asked?.indexOf('/') ?? -1
    const reached = asked && slash > 0 ? named.get(asked.slice(0, slash)) : undefined
    if (asked && reached) {
      throw new ProviderStartRefusal(modelRefusal(reached, asked))
    }
    // Nothing leads there: the start stays as it was before Bloom knew providers.
    if (!inline || (named.size === 0 && !readEnvironmentVariable(env, 'RELACE_API_KEY'))) {
      return NOTHING
    }
    const shut = withRestrictedProvidersShut(inline, sources, [...named.keys()], version)
    return { providerId: null, env: { OPENCODE_CONFIG_CONTENT: JSON.stringify(shut) } }
  }
  const { provider, model } = choice
  if (input.surface === 'terminal') {
    throw new ProviderStartRefusal(terminalRefusal(provider))
  }
  if (input.surface === 'text-task') {
    throw new ProviderStartRefusal(textTaskRefusal(provider))
  }
  if (!version || !hasReachedAppVersion(version, RULES_SINCE)) {
    throw new ProviderStartRefusal(
      `${provider.name} needs OpenCode ${RULES_SINCE} or newer on this computer. ${providerAndModel(provider.name, model.name)} was not started.`
    )
  }
  const standing = sources.filter(({ project }) => !project)
  const problem = configProblem(standing, provider)
  if (problem || !inline) {
    throw new ProviderStartRefusal(
      problemWords(provider, problem ?? { file: null, why: 'unreadable' })
    )
  }
  const key = await (input.readKey ?? readProviderKey)(provider.id)
  if (!key && !ownKeyInOpenCode(sources, provider)) {
    throw new ProviderStartRefusal(noKeyRefusal(provider))
  }
  const config = managedOpenCodeConfig(inline, provider, model, {
    withKey: key !== null,
    otherModels: modelsIn(standing, provider.id),
    rules: await openCodeProjectRules(input)
  })
  return {
    providerId: provider.id,
    env: {
      OPENCODE_CONFIG_CONTENT: JSON.stringify(config),
      // A project's plugins, tool servers, agents and commands would run with the key in reach.
      OPENCODE_CONFIG_PROJECT_DISABLE: '1',
      ...(key ? { [provider.managed.keyVariable]: key } : {})
    }
  }
}

/** Asked before a worker gets a workspace: may this model start here, and is there a key for it? */
export async function providerRefusalHere(
  agent: string | undefined,
  model: string | undefined,
  place: { env: Readonly<Record<string, string>>; homePath: string },
  readKey: typeof readProviderKey = readProviderKey
): Promise<string | null> {
  const choice = managedChoice(agent, model)
  if (choice.kind !== 'allowed') {
    return choice.kind === 'refused' ? modelRefusal(choice.provider, choice.model) : null
  }
  const { provider } = choice
  const key = await readKey(provider.id).catch((error: Error) => error)
  if (key instanceof Error) {
    return key.message
  }
  return key ||
    ownKeyInOpenCode(await readOpenCodeConfigs({ ...place, directory: place.homePath }), provider)
    ? null
    : noKeyRefusal(provider)
}

/** The variables a process of another provider, or of another program, must never inherit. */
export const PROVIDER_KEY_VARIABLES: readonly string[] = MANAGED_PROVIDERS.map(
  ({ managed }) => managed.keyVariable
)

/** Whether this pick needs another OpenCode process: a process reaches one provider Bloom sets up,
 *  or none of them. The model it runs tells which, also for a process an earlier app started. */
export function needsOtherProviderStart(
  agent: string,
  running: string | undefined,
  picked: string | undefined
): boolean {
  if (!isRoutingRuntime(agent) || !running || !picked) {
    return false
  }
  const provider = (model: string) => {
    const choice = managedChoice(agent, model)
    return choice.kind === 'unmanaged' ? null : choice.provider.id
  }
  return provider(running) !== provider(picked)
}
