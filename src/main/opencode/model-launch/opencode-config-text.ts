import { realpath } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { parse as parseJsonc, type ParseError } from 'jsonc-parser'
import { readEnvironmentVariable } from '#shared/shell/launch/environment-overlay'
import {
  openLocalRegularFile,
  readLocalFileBounded
} from '../../filesystem/local-file-io/local-regular-file-read'
import { MAX_HASHED_CONFIG_BYTES } from '../../native-chat/agent-model-catalog/agent-model-catalog-input-stamp'
import { assertJsonTextStructureWithinLimits } from '#shared/json-stream/json-text-structure-limit'
import { isPlainRecord } from '#shared/validation/plain-record'

const CONFIG_JSON_LIMITS = { structuralTokens: 64 * 1024, nestingDepth: 32 } as const

export function parseJsoncObject(text: string): Record<string, unknown> | null {
  const clean = text.startsWith('\uFEFF') ? text.slice(1) : text
  if (Buffer.byteLength(clean, 'utf8') > MAX_HASHED_CONFIG_BYTES) {
    return null
  }
  try {
    assertJsonTextStructureWithinLimits(clean, CONFIG_JSON_LIMITS)
    const errors: ParseError[] = []
    const parsed: unknown = parseJsonc(clean, errors, { allowTrailingComma: true })
    return errors.length === 0 && isPlainRecord(parsed) ? parsed : null
  } catch {
    return null
  }
}

export async function readConfigText(path: string): Promise<string | null> {
  const opened = await openLocalRegularFile(path).catch(() => null)
  if (!opened) {
    return null
  }
  try {
    return opened.stats.size <= MAX_HASHED_CONFIG_BYTES
      ? (
          await readLocalFileBounded(opened.handle, MAX_HASHED_CONFIG_BYTES, opened.stats.size)
        ).toString('utf8')
      : null
  } catch {
    return null
  } finally {
    await opened.handle.close().catch(() => undefined)
  }
}

const quoted = (value: string): string => JSON.stringify(value).slice(1, -1)

/** What OpenCode reads once it filled in `{env:…}` and `{file:…}`; null where Bloom cannot tell. */
export async function parseOpenCodeConfig(
  text: string,
  place: { file: string; env: Readonly<Record<string, string>>; homePath: string }
): Promise<Record<string, unknown> | null> {
  const withEnv = (escape: boolean): string =>
    text.replace(/\{env:([^}]+)\}/g, (_all, name: string) => {
      const value = readEnvironmentVariable(place.env, name, process.platform) ?? ''
      return escape ? quoted(value) : value
    })
  // OpenCode puts a value in as it is, and quotes it only where that breaks the file.
  for (const filled of new Set([withEnv(false), withEnv(true)])) {
    let whole = ''
    let from = 0
    for (const { 0: reference, index } of filled.matchAll(/\{file:[^}]+\}/g)) {
      const lineStart = filled.lastIndexOf('\n', index - 1) + 1
      const commented = filled.slice(lineStart, index).trimStart().startsWith('//')
      const named = reference.slice(6, -1)
      const path = named.startsWith('~/')
        ? join(place.homePath, named.slice(2))
        : resolve(dirname(place.file), named)
      // A process's own files hold its environment, and with it the key.
      if (!commented && (await realpath(path).catch(() => path)).startsWith('/proc/')) {
        return null
      }
      const value = commented ? reference : quoted(((await readConfigText(path)) ?? '').trim())
      whole += filled.slice(from, index) + value
      from = index + reference.length
    }
    const parsed = parseJsoncObject(whole + filled.slice(from))
    if (parsed) {
      return parsed
    }
  }
  return null
}
