// What the config files OpenCode is about to merge say about the providers Bloom sets up itself.
import { access } from 'node:fs/promises'
import { isPlainRecord } from '#shared/validation/plain-record'
import { isNonBlankString } from '#shared/validation/non-empty-string'
import { readEnvironmentVariable } from '#shared/shell/launch/environment-overlay'
import type { ManagedInferenceProvider } from '#shared/inference-providers/inference-providers'
import {
  openCodeModelConfigFiles,
  openCodeUserConfigFiles
} from '../opencode/model-launch/opencode-model-config-files'
import { parseJsoncObject, readConfigText } from '../opencode/model-launch/opencode-config-text'

type ConfigObject = Record<string, unknown>

export type OpenCodeConfigSource = {
  /** A path, or null for the config Bloom's own environment carries. */
  file: string | null
  /** Above every project, so the person's own and not a repository's. */
  own: boolean
  /** Null when OpenCode may read what Bloom could not. */
  config: ConfigObject | null
}

const OPENCODE_LAYOUT = {
  app: 'opencode',
  names: ['opencode.json', 'opencode.jsonc'],
  homeFolders: ['.opencode']
}

export async function readOpenCodeConfigs(input: {
  env: Readonly<Record<string, string>>
  homePath: string
  directory: string
}): Promise<OpenCodeConfigSource[]> {
  const own = new Set(openCodeUserConfigFiles(input, OPENCODE_LAYOUT))
  const read = await Promise.all(
    openCodeModelConfigFiles(input).map(async (file) => {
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
              config: text?.trim() ? parseJsoncObject(text) : text === null ? null : {}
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

export function baseUrlOf(entry: ConfigObject): string | null {
  const settings = settingsOf(entry)
  const said = settings.baseURL ?? settings.baseUrl ?? entry.api
  return isNonBlankString(said) ? said.trim().replace(/\/+$/, '') : null
}

/** An endpoint of the provider under any id, so its allow list cannot be walked around. */
export function leadsTo(entry: ConfigObject, provider: ManagedInferenceProvider): boolean {
  const said = baseUrlOf(entry)
  const host = said && URL.canParse(said) ? new URL(said).hostname.toLowerCase() : null
  // Only Relace is one owner's whole host; Vercel's gateway also serves its ordinary credits.
  return provider.id === 'relace' && (host === 'relace.ai' || !!host?.endsWith('.relace.ai'))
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

const policiesOf = (config: ConfigObject): unknown[] => {
  const earlier = isPlainRecord(config.experimental) ? config.experimental.policies : undefined
  return [earlier, config.policies].flatMap((list) => (Array.isArray(list) ? list : []))
}

/** The last matching rule wins in OpenCode, and a project's comes after Bloom's. */
const allowsOthers = (config: ConfigObject, provider: ManagedInferenceProvider): boolean =>
  policiesOf(config).some(
    (rule) =>
      isPlainRecord(rule) &&
      rule.action === 'provider.use' &&
      rule.effect === 'allow' &&
      rule.resource !== provider.id
  )

export type ConfigProblem = {
  file: string | null
  why: 'unreadable' | 'reshapes' | 'allows-others'
}

/** The first file with which Bloom could not promise that only this provider answers. */
export function configProblem(
  sources: readonly OpenCodeConfigSource[],
  provider: ManagedInferenceProvider
): ConfigProblem | null {
  for (const { file, config } of sources) {
    if (!config) {
      return { file, why: 'unreadable' }
    }
    if (
      configuredProviders(config).some(([id, e]) => id === provider.id && reshapes(e, provider))
    ) {
      return { file, why: 'reshapes' }
    }
    if (allowsOthers(config, provider)) {
      return { file, why: 'allows-others' }
    }
  }
  return null
}

/** Whether the person gave OpenCode a key of this provider themselves; a project's does not count. */
export const ownKeyInOpenCode = (
  sources: readonly OpenCodeConfigSource[],
  provider: ManagedInferenceProvider
): boolean =>
  sources.some(
    ({ own, config }) =>
      own &&
      config &&
      configuredProviders(config).some(
        ([id, entry]) => id === provider.id && isNonBlankString(settingsOf(entry).apiKey)
      )
  )

/** The model OpenCode takes by itself when nobody names one. */
export const configuredModel = (sources: readonly OpenCodeConfigSource[]): string | null =>
  sources.reduce<string | null>(
    (model, { config }) => (isNonBlankString(config?.model) ? config.model.trim() : model),
    null
  )
