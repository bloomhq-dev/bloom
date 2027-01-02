// One line for each request: what was asked and what answered. Never a word of the chat.
import { appendFile, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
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
  /** Null for one that was sent and never answered. */
  status: number | null
  /** False for one that was broken off. */
  complete: boolean
  use: AnswerUse | null
  /** On a line that holds an hour of older ones together: how many. */
  requests?: number
}

const MAX_BYTES = 8 * 1024 * 1024
const path = (): string => join(orcaUserDir(), 'inference-provider-answers.jsonl')
const earlier = (): string => `${path()}.1`
/** What is older still: each hour added up, and what last stopped or tested each account. */
const added = (): string => `${path()}.2`

let writing: Promise<unknown> = Promise.resolve()

export function keepAnswer(answer: AnswerRecord): Promise<void> {
  const work = writing.then(async () => {
    await ensureOrcaUserDir()
    const size = await stat(path()).then(
      (found) => found.size,
      () => 0
    )
    if (size > MAX_BYTES) {
      await addUp()
      await rename(path(), earlier())
    }
    await appendFile(path(), `${JSON.stringify(answer)}\n`, { mode: 0o600 })
  })
  writing = work.catch(() => undefined)
  return work
}

const textOf = (file: string): Promise<string> => readFile(file, 'utf8').catch(() => '')
const firstLine = (text: string): string => text.slice(0, Math.max(0, text.indexOf('\n')))

/** A line cut short by a crash is left out. */
const linesOf = (text: string): AnswerRecord[] =>
  text.split('\n').flatMap((line) => {
    try {
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: only this file writes here.
      return line ? [JSON.parse(line) as AnswerRecord] : []
    } catch {
      return []
    }
  })

const judges = (answer: AnswerRecord): boolean =>
  answer.proof === 'different' || (answer.session === null && answer.complete)

/** Everything before the newest file. The added-up one starts with the line of the file it took in,
 *  so a stop between the two renames counts nothing twice. */
async function readEarlier(): Promise<AnswerRecord[]> {
  const [old, recent] = await Promise.all([added(), earlier()].map(textOf))
  const taken = firstLine(old)
  return [
    ...linesOf(old.slice(taken.length)),
    ...(taken && taken === firstLine(recent) ? [] : linesOf(recent))
  ]
}

async function addUp(): Promise<void> {
  const recent = await textOf(earlier())
  if (!recent) {
    return
  }
  const last = new Map<string, AnswerRecord>()
  const hours = new Map<string, AnswerRecord>()
  const answers = await readEarlier()
  for (const answer of answers) {
    if (judges(answer)) {
      last.set(answer.accountId, answer)
    }
  }
  for (const answer of answers) {
    const { accountId, at, status, use } = answer
    if (last.get(accountId) === answer || (status !== 200 && status !== null)) {
      continue
    }
    const cost = use === null ? 'unknown' : use.costUsd === null ? 'estimate' : 'reported'
    const key = [accountId, Math.floor(at / 3_600_000), cost].join('|')
    const sum = hours.get(key)
    hours.set(key, {
      ...answer,
      session: 'earlier',
      proof: 'not-reported',
      provider: null,
      model: null,
      requestId: null,
      use: use && {
        input: use.input + (sum?.use?.input ?? 0),
        cacheRead: use.cacheRead + (sum?.use?.cacheRead ?? 0),
        output: use.output + (sum?.use?.output ?? 0),
        costUsd: use.costUsd === null ? null : use.costUsd + (sum?.use?.costUsd ?? 0)
      },
      requests: (answer.requests ?? 1) + (sum?.requests ?? 0)
    })
  }
  const kept = [...hours.values(), ...last.values()].sort((a, b) => a.at - b.at)
  const fresh = `${added()}.tmp`
  try {
    await writeFile(
      fresh,
      [firstLine(recent), ...kept.map((each) => JSON.stringify(each)), ''].join('\n'),
      { mode: 0o600 }
    )
    await rename(fresh, added())
  } finally {
    await rm(fresh, { force: true }).catch(() => undefined)
  }
}

/** Oldest first. */
export function readAnswers(): Promise<AnswerRecord[]> {
  // In turn with the writing, so no answer is missed or seen twice while files change places.
  const work = writing.then(async () => [
    ...(await readEarlier()),
    ...linesOf(await textOf(path()))
  ])
  writing = work.catch(() => undefined)
  return work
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
