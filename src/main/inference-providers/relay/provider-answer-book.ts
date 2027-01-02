// One line for each request: what was asked and what answered. Never a word of the chat.
import { appendFile, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { AnswerProof } from '#shared/inference-providers/provider-accounts'
import { ensureOrcaUserDir, orcaUserDir } from '../../credentials/orca-user-directory'
import { managedAccount } from '#shared/inference-providers/inference-providers'
import { provesWhoAnswered, type AnswerUse } from './provider-answer-proof'

export type AnswerRecord = {
  at: number
  /** When the request went out, when it differs from `at` (the answer's end). */
  sentAt?: number
  /** The chat, or null for a test. */
  session: string | null
  accountId: string
  /** Where the request went. */
  address: string
  /** The model id the relay really sent, ordinary or Ultra-fast. */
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
  /** Sent as Ultra-fast and later found to be outside a drop: counted at the Ultra-fast price. */
  ultraFastPrice?: true
  /** On a line that holds an hour of older ones together: how many. */
  requests?: number
  /** No request, but the person who let a stopped account go on without proof. */
  released?: true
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

const isGoodTest = (answer: AnswerRecord): boolean =>
  answer.session === null &&
  answer.status === 200 &&
  answer.complete &&
  answer.proof !== 'different'

const lifts = (answer: AnswerRecord): boolean => {
  const provider = managedAccount(answer.accountId)?.provider
  return (
    answer.released === true ||
    (isGoodTest(answer) &&
      (answer.proof === 'confirmed' || (provider !== undefined && !provesWhoAnswered(provider))))
  )
}

/** What a stop is read from: of each kind the last one is kept, whatever else is added up. */
const judgement = (answer: AnswerRecord): string | null =>
  answer.proof === 'different'
    ? 'different'
    : lifts(answer)
      ? 'lifts'
      : isGoodTest(answer)
        ? 'unproven'
        : null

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
    const kind = judgement(answer)
    if (kind) {
      last.set(`${answer.accountId}|${kind}`, answer)
    }
  }
  const judging = new Set(last.values())
  for (const answer of answers) {
    const { accountId, at, status, use } = answer
    if (judging.has(answer) || (status !== 200 && status !== null)) {
      continue
    }
    const cost = use === null ? 'unknown' : use.costUsd === null ? 'estimate' : 'reported'
    const key = [
      accountId,
      Math.floor(at / 3_600_000),
      cost,
      answer.asked,
      answer.ultraFastPrice ? 'ultra-fast-price' : ''
    ].join('|')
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

/** An Ultra-fast answer outside any drop, counted at its own price; keeps its place and counts once. */
export function chargeUltraFastAnswers(
  accountId: string,
  ultraFastId: string,
  from: number,
  to: number
): Promise<void> {
  const work = writing.then(async () => {
    const text = await textOf(path())
    if (!text) {
      return
    }
    let changed = false
    const lines = text.split('\n').map((line) => {
      try {
        // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: only this file writes here.
        const answer = JSON.parse(line) as AnswerRecord
        const sentAt = answer.sentAt ?? answer.at
        if (
          answer.accountId === accountId &&
          answer.asked === ultraFastId &&
          answer.ultraFastPrice !== true &&
          sentAt >= from &&
          sentAt <= to
        ) {
          changed = true
          return JSON.stringify({ ...answer, ultraFastPrice: true })
        }
      } catch {
        // A cut line stays as it is.
      }
      return line
    })
    if (!changed) {
      return
    }
    const fresh = `${path()}.tmp`
    try {
      await writeFile(fresh, lines.join('\n'), { mode: 0o600 })
      await rename(fresh, path())
    } finally {
      await rm(fresh, { force: true }).catch(() => undefined)
    }
  })
  writing = work.catch(() => undefined)
  return work
}

/** `unproven`: a test answered since, but the provider did not say who it was. */
type StoppedAccount = AnswerRecord & { unproven: boolean }

let stopped: Map<string, StoppedAccount> | null = null

/** The accounts whose last proof was of something else. A test that proves who answers lets it go
 *  on, or a person who takes it without proof. */
async function stoppedAccounts(): Promise<Map<string, StoppedAccount>> {
  if (!stopped) {
    const found = new Map<string, StoppedAccount>()
    for (const answer of await readAnswers()) {
      noteIn(found, answer)
    }
    stopped ??= found
  }
  return stopped
}

function noteIn(into: Map<string, StoppedAccount>, answer: AnswerRecord): void {
  const { accountId } = answer
  const before = into.get(accountId)
  if (answer.proof === 'different') {
    into.set(accountId, { ...answer, unproven: false })
  } else if (lifts(answer)) {
    into.delete(accountId)
  } else if (before && isGoodTest(answer)) {
    into.set(accountId, { ...before, unproven: true })
  }
}

export async function noteStopped(answer: AnswerRecord): Promise<void> {
  noteIn(await stoppedAccounts(), answer)
}

export const stoppedBy = async (accountId: string): Promise<StoppedAccount | null> =>
  (await stoppedAccounts()).get(accountId) ?? null

/** A person's own choice, and only once a test could not settle it. */
export async function goOnWithoutProof(accountId: string): Promise<void> {
  const before = await stoppedBy(accountId)
  if (!before) {
    return
  }
  if (!before.unproven) {
    throw new Error('Test this account first. It may show who answers.')
  }
  const { address, asked } = before
  const answer: AnswerRecord = {
    at: Date.now(),
    session: null,
    accountId,
    address,
    asked,
    proof: 'not-reported',
    provider: null,
    model: null,
    requestId: null,
    // Nothing was asked, so nothing is counted.
    status: 0,
    complete: false,
    use: null,
    released: true
  }
  await keepAnswer(answer)
  await noteStopped(answer)
}
