// What the config files OpenCode is about to merge say about the providers Bloom sets up itself.
import { access } from 'node:fs/promises'
import { join, win32 } from 'node:path'
import { isPlainRecord } from '#shared/validation/plain-record'
import { isNonBlankString } from '#shared/validation/non-empty-string'
import { readEnvironmentVariable } from '#shared/shell/launch/environment-overlay'
import {
  PROVIDER_RELAY_TOKEN_VARIABLE,
  type ManagedInferenceProvider
} from '#shared/inference-providers/inference-providers'
import { openCodeModelConfigFiles, openCodeUserConfigFiles } from './opencode-model-config-files'
import { parseJsoncObject, parseOpenCodeConfig, readConfigText } from './opencode-config-text'

type ConfigObject = Record<string, unknown>

export type OpenCodeConfigSource = {
  /** A path, or null for the config Bloom's own environment carries. */
  file: string | null
  /** Above every project, so the person's own and not a repository's. */
  own: boolean
  /** From the chat's folder or one above it, which a managed provider starts without. */
  project?: boolean
  /** Null when OpenCode may read what Bloom could not. */
  config: ConfigObject | null
  /** Asks for the token Bloom gives this process, which could then travel anywhere. */
  takesKey?: boolean
}

const TOKEN_VARIABLE = PROVIDER_RELAY_TOKEN_VARIABLE.toLowerCase()

const OPENCODE_LAYOUT = {
  app: 'opencode',
  names: ['opencode.json', 'opencode.jsonc'],
  homeFolders: ['.opencode']
}

/** The administrator's folder, whose rules OpenCode puts above everyone's. */
function systemConfigFiles(homePath: string): string[] {
  const folder =
    process.platform === 'darwin'
      ? '/Library/Application Support/opencode'
      : process.platform === 'win32'
        ? win32.join(win32.parse(homePath).root, 'ProgramData', 'opencode')
        : '/etc/opencode'
  return OPENCODE_LAYOUT.names.map((name) => join(folder, name))
}

export async function readOpenCodeConfigs(input: {
  env: Readonly<Record<string, string>>
  homePath: string
  directory: string
}): Promise<OpenCodeConfigSource[]> {
  const own = new Set(openCodeUserConfigFiles(input, OPENCODE_LAYOUT))
  const system = systemConfigFiles(input.homePath)
  const read = await Promise.all(
    [...system, ...openCodeModelConfigFiles(input)].map(async (file) => {
      const text = await readConfigText(file)
      const there =
        text !== null ||
        (await access(file).then(
          () => true,
          () => false
        ))
      return there
        ? [
            {
              file,
              own: own.has(file),
              project: !own.has(file) && !system.includes(file),
              config: text?.trim()
                ? await parseOpenCodeConfig(text, { ...input, file })
                : text === null
                  ? null
                  : {},
              takesKey: text?.toLowerCase().includes(TOKEN_VARIABLE) === true
            }
          ]
        : []
    })
  )
  const inline = readEnvironmentVariable(input.env, 'OPENCODE_CONFIG_CONTENT', process.platform)
  return [
    ...read.flat(),
    ...(inline?.trim() ? [{ file: null, own: true, config: parseJsoncObject(inline) }] : [])
  ]
}

/** Both spellings: OpenCode 1.x `provider`, 2.x `providers`. */
export const configuredProviders = (config: ConfigObject): [string, ConfigObject][] =>
  [config.provider, config.providers].flatMap((listed) =>
    isPlainRecord(listed)
      ? Object.entries(listed).map(([id, entry]): [string, ConfigObject] => [
          id,
          isPlainRecord(entry) ? entry : {}
        ])
      : []
  )

const settingsOf = (entry: ConfigObject): ConfigObject => ({
  ...(isPlainRecord(entry.options) ? entry.options : {}),
  ...(isPlainRecord(entry.settings) ? entry.settings : {})
})

function baseUrlOf(entry: ConfigObject): string | null {
  const settings = settingsOf(entry)
  const said = settings.baseURL ?? settings.baseUrl ?? entry.api
  return isNonBlankString(said) ? said.trim().replace(/\/+$/, '') : null
}

const isRelaceAddress = (said: string): boolean =>
  URL.canParse(said.trim()) &&
  /(^|\.)relace\.ai\.?$/.test(new URL(said.trim()).hostname.toLowerCase())

/** An endpoint of the provider under any id, so its allow list cannot be walked around. A model or
 *  one of its variants can name an address too, so every value counts. */
export function leadsTo(entry: unknown, provider: ManagedInferenceProvider): boolean {
  // Only Relace is one owner's whole host; Vercel's gateway also serves its ordinary credits.
  if (provider.id !== 'relace') {
    return false
  }
  return typeof entry === 'string'
    ? isRelaceAddress(entry)
    : typeof entry === 'object' &&
        entry !== null &&
        Object.values(entry).some((value) => leadsTo(value, provider))
}

const PROVIDER_KEYS = new Set([
  'name',
  'npm',
  'package',
  'env',
  'models',
  'options',
  'settings',
  'api'
])
const SETTING_KEYS = new Set(['baseURL', 'baseUrl', 'apiKey'])
const MODEL_KEYS = new Set(['name', 'limit', 'cost', 'capabilities', 'disabled'])

/** Anything here could change where a request goes or what answers it. */
function reshapes(entry: ConfigObject, provider: ManagedInferenceProvider): boolean {
  const url = baseUrlOf(entry)
  const pkg = entry.package ?? entry.npm
  const models = isPlainRecord(entry.models) ? Object.values(entry.models) : []
  return (
    Object.keys(entry).some((key) => !PROVIDER_KEYS.has(key)) ||
    Object.keys(settingsOf(entry)).some((key) => !SETTING_KEYS.has(key)) ||
    (url !== null && url !== provider.managed.baseUrl) ||
    (pkg !== undefined && !String(pkg).endsWith('openai-compatible')) ||
    models.some(
      (model) => isPlainRecord(model) && Object.keys(model).some((key) => !MODEL_KEYS.has(key))
    )
  )
}

type ProviderRule = { resource: string; allow: boolean }

/** Every rule on providers, in the order in which OpenCode reads them out of one file. */
function providerRules(config: ConfigObject): ProviderRule[] {
  const earlier = isPlainRecord(config.experimental) ? config.experimental.policies : undefined
  const named = (list: unknown, allow: boolean): ProviderRule[] =>
    Array.isArray(list)
      ? list.filter((id) => typeof id === 'string').map((resource) => ({ resource, allow }))
      : []
  return [
    ...(Array.isArray(config.enabled_providers) ? [{ resource: '*', allow: false }] : []),
    ...named(config.enabled_providers, true),
    ...named(config.disabled_providers, false),
    ...[earlier, config.policies].flatMap((list) =>
      (Array.isArray(list) ? list : []).flatMap((rule) =>
        isPlainRecord(rule) &&
        rule.action === 'provider.use' &&
        typeof rule.resource === 'string' &&
        (rule.effect === 'allow' || rule.effect === 'deny')
          ? [{ resource: rule.resource, allow: rule.effect === 'allow' }]
          : []
      )
    )
  ]
}

const covers = (resource: string, id: string): boolean =>
  new RegExp(
    `^${resource
      .replace(/[.+^${}()|[\]\\]/g, '\\$&')
      .replaceAll('*', '.*')
      .replaceAll('?', '.')}$`,
    's'
  ).test(id)

/** Each of these files goes above Bloom's own rules, and in one file the last match wins. */
function rulesProblem(config: ConfigObject, accountId: string): 'allows-others' | 'shuts' | null {
  const rules = providerRules(config)
  if (rules.some(({ resource, allow }) => allow && resource !== accountId)) {
    return 'allows-others'
  }
  const last = rules.findLast(({ resource }) => covers(resource, accountId))
  return last && !last.allow ? 'shuts' : null
}

export type ConfigProblem = {
  file: string | null
  why: 'unreadable' | 'takes-key' | 'reshapes' | 'allows-others' | 'shuts'
}

/** The first file with which Bloom could not promise that only this provider answers. */
export function configProblem(
  sources: readonly OpenCodeConfigSource[],
  provider: ManagedInferenceProvider,
  accountId: string
): ConfigProblem | null {
  for (const { file, config, takesKey } of sources) {
    if (takesKey) {
      return { file, why: 'takes-key' }
    }
    if (!config) {
      return { file, why: 'unreadable' }
    }
    if (configuredProviders(config).some(([id, e]) => id === accountId && reshapes(e, provider))) {
      return { file, why: 'reshapes' }
    }
    const why = rulesProblem(config, accountId)
    // Bloom's own rules come after what its environment already carried, so that shuts nothing.
    if (why && (file !== null || why !== 'shuts')) {
      return { file, why }
    }
  }
  return null
}

/** The key the person gave OpenCode themselves for this provider; a project's does not count. */
export const ownKeyInOpenCode = (
  sources: readonly OpenCodeConfigSource[],
  accountId: string
): string | null =>
  sources
    .flatMap(({ own, config }) => (own && config ? configuredProviders(config) : []))
    .flatMap(([id, entry]) => {
      const { apiKey } = settingsOf(entry)
      // One that OpenCode still has to fill in is no key yet.
      return id === accountId && isNonBlankString(apiKey) && !apiKey.includes('{')
        ? [apiKey.trim()]
        : []
    })
    .at(-1) ?? null

/** The model OpenCode takes by itself when nobody names one. */
export const configuredModel = (sources: readonly OpenCodeConfigSource[]): string | null =>
  sources.reduce<string | null>(
    (model, { config }) => (isNonBlankString(config?.model) ? config.model.trim() : model),
    null
  )
