// The one paid request a person asks for: a few words, to see who really answers from this computer.
import { accountTitle, managedAccount } from '#shared/inference-providers/inference-providers'
import type { ProviderTest } from '#shared/inference-providers/provider-accounts'
import { readFetchResponseTextWithinLimit } from '#shared/network/fetch-response-body'
import { usedCost } from '../provider-cost'
import { readProviderKey } from '../provider-key-store'
import {
  keepAnswer,
  noteStopped,
  readAnswers,
  type AnswerRecord
} from '../relay/provider-answer-book'
import { noteAnswerLimits } from '../relay/provider-answer-limits'
import {
  DifferentAnswer,
  passAnswerOn,
  RefusedInAnswer,
  type ReadAnswer
} from '../relay/provider-answer-stream'
import { refusalWords } from '../relay/provider-refusal'
import { askProvider, providerRequestBody, type ProviderFetch } from '../relay/provider-request'

const TIMEOUT_MS = 45_000
const failures = new Map<string, ProviderTest>()

export async function testAccount(
  accountId: string,
  deps: { fetch?: ProviderFetch; readKey?: typeof readProviderKey } = {}
): Promise<void> {
  const account = managedAccount(accountId)
  const key = account && (await (deps.readKey ?? readProviderKey)(accountId))
  if (!account || !key) {
    throw new Error('This computer has no key of this account.')
  }
  const { provider } = account
  const title = accountTitle(account)
  const [model] = provider.managed.models
  const fail = (reason: string): void => {
    failures.set(accountId, { kind: 'failed', at: Date.now(), reason })
  }
  const question = {
    model: model.id,
    messages: [{ role: 'user', content: 'Reply with the word ready.' }],
    max_tokens: 64,
    // As OpenCode asks it, so the same way of telling who answered is tested.
    stream: true
  }
  const read: ReadAnswer = {
    proof: { proof: 'not-reported', provider: null, model: null },
    use: null,
    done: false
  }
  let response: Response
  try {
    response = await askProvider(
      provider,
      key,
      providerRequestBody(question, provider, model),
      AbortSignal.timeout(TIMEOUT_MS),
      deps.fetch
    )
    noteAnswerLimits(accountId, response.headers)
    if (!response.ok) {
      const said = await readFetchResponseTextWithinLimit(response, 64 * 1024).catch(() => '')
      fail(refusalWords(title, response.status, said, key).message)
      return
    }
  } catch {
    fail(`${title} could not be reached.`)
    return
  }
  let broken: string | null = null
  await passAnswerOn(
    response,
    { provider, key, stream: true, sent: model.id },
    { write: async () => undefined },
    read
  ).catch((error: unknown) => {
    if (error instanceof RefusedInAnswer) {
      broken = refusalWords(title, error.status, error.body, key).message
    } else if (!(error instanceof DifferentAnswer)) {
      broken = `${title} stopped in the middle of its answer.`
    }
  })
  const record: AnswerRecord = {
    at: Date.now(),
    session: null,
    accountId,
    address: new URL(provider.managed.baseUrl).host,
    asked: model.id,
    ...read.proof,
    requestId: response.headers.get('x-request-id'),
    status: response.status,
    complete: read.done,
    use: read.use
  }
  await noteStopped(record)
  await keepAnswer(record)
  if (broken !== null) {
    fail(broken)
  } else {
    failures.delete(accountId)
  }
}

/** The last test of each account on this computer, or something else that answered since. */
export async function lastTests(): Promise<ReadonlyMap<string, ProviderTest>> {
  const found = new Map<string, ProviderTest>()
  for (const answer of await readAnswers()) {
    if ((answer.session === null && answer.complete) || answer.proof === 'different') {
      found.set(answer.accountId, {
        kind: 'answered',
        at: answer.at,
        proof: answer.proof,
        provider: answer.provider,
        model: answer.model,
        costUsd: usedCost(answer)?.usd ?? null
      })
    }
  }
  for (const [accountId, failure] of failures) {
    if (failure.at >= (found.get(accountId)?.at ?? 0)) {
      found.set(accountId, failure)
    }
  }
  return found
}
