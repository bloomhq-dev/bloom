// One line for each request: what was asked and what answered. Never a word of the chat.
import { appendFile, readFile, rename, stat } from 'node:fs/promises'
import { join } from 'node:path'
import type { AnswerProof } from '#shared/inference-providers/provider-accounts'
import { ensureOrcaUserDir, orcaUserDir } from '../../credentials/orca-user-directory'
import type { AnswerUse } from './provider-answer-proof'

export type AnswerRecord = {
  at: number
  /** The chat, or null for a test. */
  session: string | null
  accountId: string
  /** Where the request went. */
  address: string
  asked: string
  proof: AnswerProof
  provider: string | null
  model: string | null
  requestId: string | null
  status: number
  /** False for one that was broken off. */
  complete: boolean
  use: AnswerUse | null
}

const MAX_BYTES = 8 * 1024 * 1024
const path = (): string => join(orcaUserDir(), 'inference-provider-answers.jsonl')
const earlier = (): string => `${path()}.1`

let writing: Promise<unknown> = Promise.resolve()

export function keepAnswer(answer: AnswerRecord): Promise<void> {
  const work = writing.then(async () => {
    await ensureOrcaUserDir()
    const size = await stat(path()).then(
      (found) => found.size,
      () => 0
    )
    if (size > MAX_BYTES) {
      await rename(path(), earlier())
    }
    await appendFile(path(), `${JSON.stringify(answer)}\n`, { mode: 0o600 })
  })
  writing = work.catch(() => undefined)
  return work
}

/** Oldest first. A line cut short by a crash is left out. */
export async function readAnswers(): Promise<AnswerRecord[]> {
  await writing
  const texts = await Promise.all(
    [earlier(), path()].map((file) => readFile(file, 'utf8').catch(() => ''))
  )
  return texts.flatMap((text) =>
    text.split('\n').flatMap((line) => {
      try {
        // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: only keepAnswer writes here.
        return line ? [JSON.parse(line) as AnswerRecord] : []
      } catch {
        return []
      }
    })
  )
}

let stopped: Map<string, AnswerRecord> | null = null

/** The accounts whose last proof was of something else. Only a good test lets it go on. */
async function stoppedAccounts(): Promise<Map<string, AnswerRecord>> {
  if (!stopped) {
    const found = new Map<string, AnswerRecord>()
    for (const answer of await readAnswers()) {
      noteIn(found, answer)
    }
    stopped ??= found
  }
  return stopped
}

function noteIn(into: Map<string, AnswerRecord>, answer: AnswerRecord): void {
  if (answer.proof === 'different') {
    into.set(answer.accountId, answer)
  } else if (answer.session === null && answer.status === 200 && answer.complete) {
    into.delete(answer.accountId)
  }
}

export async function noteStopped(answer: AnswerRecord): Promise<void> {
  noteIn(await stoppedAccounts(), answer)
}

export const stoppedBy = async (accountId: string): Promise<AnswerRecord | null> =>
  (await stoppedAccounts()).get(accountId) ?? null
