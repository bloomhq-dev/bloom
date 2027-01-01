import {
  parseMuseUsageLine,
  type MuseUsageParseContext
} from '../../muse-usage/muse-usage-record-parser'
import { visitJsonlLinesFromOffset } from '../../usage/source-input/jsonl/jsonl-line-offsets'
import type { BookRequest } from '../usage-book-file'
import type { AgentLogReading } from './agent-log'

/** Read whole each time: two records of one log can be the same, and only their order tells them apart. */
export async function readMuseLog(path: string, sessionId: string): Promise<AgentLogReading> {
  const context: MuseUsageParseContext = { sessionId, cwd: null, currentModel: null }
  const seen = new Map<string, number>()
  const requests: BookRequest[] = []
  await visitJsonlLinesFromOffset(path, 0, (line) => {
    for (const event of parseMuseUsageLine(line, context)) {
      const nth = seen.get(event.eventKey) ?? 0
      seen.set(event.eventKey, nth + 1)
      requests.push({
        key: `${event.eventKey}#${nth}`,
        at: Date.parse(event.timestamp),
        session: sessionId,
        model: event.model,
        cwd: event.cwd,
        input: event.inputTokens - event.cachedInputTokens,
        output: event.outputTokens,
        cacheRead: event.cachedInputTokens,
        cacheWrite: 0,
        reasoning: event.reasoningOutputTokens,
        weight: null
      })
    }
  })
  return { requests, resume: null }
}
