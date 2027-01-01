import { createReadStream } from 'node:fs'
import { basename } from 'node:path'
import { estimateCostUsd } from '../../codex-usage/codex-usage-cost-estimate'
import {
  parseCodexUsageRecord,
  type CodexUsageParseContext
} from '../../codex-usage/codex-usage-record-parser'
import { splitTranscriptStreamLines } from '../../native-chat/transcript-streaming/transcript-stream-lines'
import {
  isDeterministicZstdDecodeError,
  isZstdTranscriptPath,
  zstdTranscriptStream
} from '../../native-chat/transcript-streaming/transcript-zstd-decompression'
import {
  buildJsonlFileCheckpoint,
  openJsonlFileReader,
  resolveJsonlFileCheckpoint,
  validateJsonlFileReader,
  type JsonlFileCheckpoint
} from '../../usage/source-input/jsonl/jsonl-file-checkpoint'
import { releaseJsonlReadStream } from '../../usage/source-input/jsonl/jsonl-file-snapshot'
import { visitJsonlLinesFromOffset } from '../../usage/source-input/jsonl/jsonl-line-offsets'
import type { BookRequest } from '../usage-book-file'
import type { AgentLogReading } from './agent-log'

/** `chat`: whose log this is, from its first line. A fork's copied history names the other chat. */
type CodexState = { context: CodexUsageParseContext; chat: string | null }
type CodexResume = CodexState & { checkpoint: JsonlFileCheckpoint }

const newState = (path: string): CodexState => ({
  chat: null,
  context: {
    sessionId: basename(path).replace(/\.jsonl(\.zst)?$/, ''),
    rootSessionId: null,
    sessionCwd: null,
    currentCwd: null,
    currentModel: null,
    previousTotals: null
  }
})

function readLine(line: string, state: CodexState, requests: BookRequest[]): boolean {
  const { context } = state
  const event = parseCodexUsageRecord(line, context)
  if (state.chat === null && line.includes('"session_meta"')) {
    state.chat = context.rootSessionId ?? context.sessionId
  }
  if (!event) {
    return false
  }
  requests.push({
    key: event.eventKey,
    at: Date.parse(event.timestamp),
    session: state.chat ?? context.sessionId,
    model: event.model,
    cwd: event.cwd,
    input: event.inputTokens - event.cachedInputTokens - event.cacheWriteTokens,
    output: event.outputTokens,
    cacheRead: event.cachedInputTokens,
    cacheWrite: event.cacheWriteTokens,
    reasoning: event.reasoningOutputTokens,
    weight: estimateCostUsd(event.model, event)
  })
  return true
}

async function readCompressedLog(path: string): Promise<AgentLogReading> {
  const state = newState(path)
  const requests: BookRequest[] = []
  const raw = createReadStream(path)
  const decoded = zstdTranscriptStream(raw)
  try {
    for await (const { line } of splitTranscriptStreamLines(decoded)) {
      readLine(line, state, requests)
    }
  } catch (error) {
    // A broken archive stays broken; what came before the break is real.
    if (!isDeterministicZstdDecodeError(error)) {
      throw error
    }
  } finally {
    decoded.destroy()
    await releaseJsonlReadStream(raw)
  }
  return { requests, resume: null }
}

export async function readCodexLog(path: string, resume: unknown): Promise<AgentLogReading> {
  if (isZstdTranscriptPath(path)) {
    return readCompressedLog(path)
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: only this function writes it, and the reader checks every field of a checkpoint.
  let known = resume as CodexResume | null
  for (;;) {
    const reader = await openJsonlFileReader(path)
    try {
      const from = known && (await resolveJsonlFileCheckpoint(path, known.checkpoint, reader))
      const state =
        from && known ? { chat: known.chat, context: { ...known.context } } : newState(path)
      const requests: BookRequest[] = []
      const start = from?.parsedBytes ?? 0
      let parsedBytes = start
      let resumeAt = state
      await visitJsonlLinesFromOffset(
        path,
        start,
        (line, endOffset, terminated) => {
          if (terminated) {
            parsedBytes = endOffset
            resumeAt = state
          } else {
            // Read for its figures; the next time starts before it, so nothing is added to twice.
            resumeAt = { chat: state.chat, context: { ...state.context } }
          }
          readLine(line, state, requests)
        },
        reader
      )
      const checkpoint = await buildJsonlFileCheckpoint(path, parsedBytes, null, reader)
      if (!(await validateJsonlFileReader(reader, from))) {
        known = null
        continue
      }
      return { requests, resume: checkpoint && ({ ...resumeAt, checkpoint } satisfies CodexResume) }
    } finally {
      await reader.handle.close()
    }
  }
}
