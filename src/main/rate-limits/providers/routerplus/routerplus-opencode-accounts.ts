import { homedir } from 'node:os'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { parse, type ParseError } from 'jsonc-parser'
import { isPlainRecord } from '#shared/validation/plain-record'
import {
  openLocalRegularFile,
  readLocalFileBounded
} from '../../../filesystem/local-file-io/local-regular-file-read'
import { getManagedDataAccountService } from '../../../managed-data-accounts/service'
import { resolveOpenCodeDataDirectory } from '../../../opencode/accounts/opencode-data-directory'
import { openCodeUserConfigFiles } from '../../../opencode/model-launch/opencode-model-config-files'
import { resolveLoginShellEnvironment } from '../../../shell-environment/login-shell-environment'

const ROUTERPLUS_API_HOST = 'api.routerplus.com'
const MAX_CONFIG_BYTES = 1_000_000
const MAX_KEY_BYTES = 4_096
const OPENCODE_LAYOUT = {
  app: 'opencode',
  names: ['opencode.json', 'opencode.jsonc'],
  homeFolders: ['.opencode']
}

type RouterPlusSetup = {
  providerId: string
  /** As written in OpenCode's settings: a key, or a `{file:…}` or `{env:…}` reference. */
  keyReference: string | null
  keyVariables: string[]
  configDirectory: string
  /** A model OpenCode may use there; RouterPlus names a key's rate limits per model. */
  model: string | null
}

/** One RouterPlus provider of OpenCode. The key never leaves the main process. */
export type RouterPlusKeySource = {
  providerId: string
  model: string | null
  apiKey: string | null
}

type Places = { environment: NodeJS.ProcessEnv; homeDirectory: string }

function places(): Places {
  return { environment: process.env, homeDirectory: homedir() }
}

async function readSmallFile(path: string, limit: number): Promise<string | null> {
  try {
    const { handle, stats } = await openLocalRegularFile(path)
    try {
      return (await readLocalFileBounded(handle, limit, stats.size)).toString('utf8')
    } finally {
      await handle.close()
    }
  } catch {
    return null
  }
}

function isRouterPlusAddress(value: unknown): boolean {
  if (typeof value !== 'string') {
    return false
  }
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && url.hostname === ROUTERPLUS_API_HOST
  } catch {
    return false
  }
}

function strings(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : []
}

function usableKey(value: string | null | undefined): string | null {
  const key = value?.trim()
  return key && /^[\x21-\x7e]+$/.test(key) ? key : null
}

/** OpenCode's own providers that point at RouterPlus, the default model's first. */
async function readRouterPlusSetups({
  environment,
  homeDirectory
}: Places): Promise<RouterPlusSetup[]> {
  const env = Object.fromEntries(
    Object.entries(environment).filter((entry): entry is [string, string] => entry[1] !== undefined)
  )
  const files = openCodeUserConfigFiles(
    { env, homePath: homeDirectory, directory: homeDirectory },
    OPENCODE_LAYOUT
  )
  type Merged = { options: Record<string, unknown>; fields: Record<string, unknown>; dir: string }
  const providers = new Map<string, Merged>()
  let defaultModel = ''
  let disabled: string[] = []
  for (const path of files) {
    const text = await readSmallFile(path, MAX_CONFIG_BYTES)
    const errors: ParseError[] = []
    const config: unknown = text && parse(text, errors, { allowTrailingComma: true })
    if (!isPlainRecord(config) || errors.length > 0) {
      continue
    }
    defaultModel = typeof config.model === 'string' ? config.model : defaultModel
    disabled = Array.isArray(config.disabled_providers)
      ? strings(config.disabled_providers)
      : disabled
    for (const [id, entry] of Object.entries(
      isPlainRecord(config.provider) ? config.provider : {}
    )) {
      if (!isPlainRecord(entry)) {
        continue
      }
      const earlier = providers.get(id)
      const options = isPlainRecord(entry.options) ? entry.options : {}
      providers.set(id, {
        fields: { ...earlier?.fields, ...entry },
        options: { ...earlier?.options, ...options },
        // `{file:…}` is relative to the file that holds the key.
        dir: 'apiKey' in options || !earlier ? dirname(path) : earlier.dir
      })
    }
  }
  return [...providers]
    .filter(([id, { options }]) => isRouterPlusAddress(options.baseURL) && !disabled.includes(id))
    .map(([providerId, { fields, options, dir }]) => {
      const isDefault = defaultModel.startsWith(`${providerId}/`)
      const named = [
        ...strings(fields.whitelist),
        ...Object.keys(isPlainRecord(fields.models) ? fields.models : {})
      ]
      return {
        isDefault,
        providerId,
        keyReference: typeof options.apiKey === 'string' ? options.apiKey : null,
        keyVariables: strings(fields.env),
        configDirectory: dir,
        model: isDefault ? defaultModel.slice(providerId.length + 1) : (named[0] ?? null)
      }
    })
    .sort((a, b) => Number(b.isDefault) - Number(a.isDefault))
}

async function readEnvironmentValue(
  name: string,
  environment: NodeJS.ProcessEnv
): Promise<string | undefined> {
  // A host started from the Dock or as a service has the user's exports only in this copy.
  return (
    environment[name] ||
    (await resolveLoginShellEnvironment({ cachedOnly: true }).catch(() => null))?.[name]
  )
}

async function resolveKeyReference(
  { keyReference, configDirectory }: RouterPlusSetup,
  { environment, homeDirectory }: Places
): Promise<string | null> {
  const reference = keyReference?.trim()
  const named = reference && /^\{(file|env):([^}]+)\}$/.exec(reference)
  if (!named) {
    return usableKey(reference)
  }
  const target = named[2].trim()
  if (named[1] === 'env') {
    return usableKey(await readEnvironmentValue(target, environment))
  }
  const path = target.startsWith('~/')
    ? join(homeDirectory, target.slice(2))
    : isAbsolute(target)
      ? target
      : resolve(configDirectory, target)
  return usableKey(await readSmallFile(path, MAX_KEY_BYTES))
}

async function readSignInKey(
  providerId: string,
  { environment, homeDirectory }: Places
): Promise<string | null> {
  const dataEnvironment = { ...environment }
  try {
    const accounts = getManagedDataAccountService()
    accounts.restoreOriginalEnvironment(dataEnvironment)
    Object.assign(dataEnvironment, accounts.launchEnvironment('opencode'))
  } catch {
    // Without Bloom's own OpenCode accounts, OpenCode's usual folder is the one.
  }
  const directory = resolveOpenCodeDataDirectory(dataEnvironment, homeDirectory)
  const text = await readSmallFile(join(directory, 'auth.json'), MAX_CONFIG_BYTES)
  const entry: unknown = text && parse(text)?.[providerId]
  return isPlainRecord(entry) && entry.type === 'api' && typeof entry.key === 'string'
    ? usableKey(entry.key)
    : null
}

async function resolveKey(setup: RouterPlusSetup, from: Places): Promise<string | null> {
  const configured = await resolveKeyReference(setup, from)
  if (configured) {
    return configured
  }
  for (const name of setup.keyVariables) {
    const key = usableKey(await readEnvironmentValue(name, from.environment))
    if (key) {
      return key
    }
  }
  return readSignInKey(setup.providerId, from)
}

/** Every RouterPlus key OpenCode uses on this computer; one key under two names counts once. */
export async function readRouterPlusKeySources(from = places()): Promise<RouterPlusKeySource[]> {
  const sources: RouterPlusKeySource[] = []
  for (const setup of await readRouterPlusSetups(from)) {
    const apiKey = await resolveKey(setup, from)
    if (!apiKey || !sources.some((source) => source.apiKey === apiKey)) {
      sources.push({ providerId: setup.providerId, model: setup.model, apiKey })
    }
  }
  return sources
}

/** OpenCode's names for RouterPlus, without reading a key. */
export async function readRouterPlusProviderIds(from = places()): Promise<string[]> {
  return (await readRouterPlusSetups(from)).map(({ providerId }) => providerId)
}

export async function hasRouterPlusSetup(): Promise<boolean> {
  return (await readRouterPlusProviderIds()).length > 0
}
