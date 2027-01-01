import { estimateCostUsd, longContextTurnTokens } from '../../claude-usage/claude-model-pricing'
import { readClaudeUsageScanFile } from '../../claude-usage/transcript-record-parser'
import type { JsonlFileCheckpoint } from '../../usage/source-input/jsonl/jsonl-file-checkpoint'
import type { AgentLogReading } from './agent-log'

type ClaudeResume = { checkpoint: JsonlFileCheckpoint }

/** A helper's log names its chat itself; a fork keeps the message ids of the chat it came from. */
export async function readClaudeLog(path: string, resume: unknown): Promise<AgentLogReading> {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: only this function writes it, and the reader checks every field of a checkpoint.
  const known = resume as ClaudeResume | null
  const scan = await readClaudeUsageScanFile(
    path,
    known && {
      ...known.checkpoint,
      lineCount: 0,
      ownedTokenMaxima: [],
      projections: [],
      encounterOrder: []
    }
  )
  return {
    requests: scan.turns.map((turn) => {
      const longContext = longContextTurnTokens(turn.model, turn)
      return {
        key:
          turn.dedupeKey ??
          [
            turn.sessionId,
            turn.timestamp,
            turn.inputTokens,
            turn.outputTokens,
            turn.cacheReadTokens,
            turn.cacheWriteTokens
          ].join('|'),
        at: Date.parse(turn.timestamp),
        session: turn.sessionId,
        model: turn.model,
        cwd: turn.cwd,
        input: turn.inputTokens,
        output: turn.outputTokens,
        cacheRead: turn.cacheReadTokens,
        cacheWrite: turn.cacheWriteTokens,
        reasoning: 0,
        weight: estimateCostUsd(turn.model, longContext ? { ...turn, longContext } : turn)
      }
    }),
    resume: scan.checkpoint && ({ checkpoint: scan.checkpoint } satisfies ClaudeResume)
  }
}
