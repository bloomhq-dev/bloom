import { parse as parseJsonc, type ParseError } from 'jsonc-parser'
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
