// Who answered, read only from what the provider itself says about this answer.
import { isPlainRecord } from '#shared/validation/plain-record'
import { isNonBlankString } from '#shared/validation/non-empty-string'
import type { ManagedInferenceProvider } from '#shared/inference-providers/inference-providers'
import type { AnswerProof } from '#shared/inference-providers/provider-accounts'

export type Proof = { proof: AnswerProof; provider: string | null; model: string | null }

const NOT_REPORTED: Proof = { proof: 'not-reported', provider: null, model: null }
const THIS_MODEL = 'deepseek-v4.1-flash-1214'

const record = (value: unknown): Record<string, unknown> => (isPlainRecord(value) ? value : {})
const text = (value: unknown): string | null =>
  isNonBlankString(value) ? value.trim().slice(0, 200) : null

const modelKey = (said: string): string =>
  (said.split('/').at(-1) ?? '').toLowerCase().replace('v4p1', 'v4.1')

/** Each host spells it its own way: `accounts/…/deepseek-v4p1-flash-1214`, `DeepSeek-V4.1-Flash-1214`.
 *  The id the relay sent is the one that has to come back; `-ultrafast` is another model. */
const isSentModel = (said: string, sent: string): boolean => modelKey(said) === modelKey(sent)

const ofModel = (said: string | null, provider: string | null, sent: string): Proof =>
  said === null
    ? { ...NOT_REPORTED, provider }
    : { proof: isSentModel(said, sent) ? 'confirmed' : 'different', provider, model: said }

/** RouterPlus repeats the asked model in the answer itself, so only its headers count. */
function routerPlusProof(headers: Headers, sent: string): Proof {
  const host = text(headers.get('x-tm-provider')) ?? text(headers.get('x-tm-served-by'))
  const other = text(headers.get('x-tm-upstream-model'))
  // It names the model only where a host ran one under another name.
  return host === null && other === null ? NOT_REPORTED : ofModel(other ?? sent, host, sent)
}

/** `finalProvider` is who answered; `resolvedProvider` is only who was meant to. */
function gatewayProof(part: unknown, sent: string): Proof | null {
  const { choices } = record(part)
  const choice: unknown = Array.isArray(choices) ? choices[0] : null
  const said = record(record(choice).delta ?? record(choice).message).provider_metadata
  const gateway = record(record(said).gateway)
  if (!isPlainRecord(gateway.routing)) {
    return null
  }
  const { routing } = gateway
  const provider = text(routing.finalProvider)
  const attempts = (Array.isArray(routing.modelAttempts) ? routing.modelAttempts : []).map(record)
  const ran = attempts.findLast(({ success }) => success !== false)
  // `originalModelId` is only the question again.
  const proof = ofModel(text(ran?.canonicalSlug) ?? text(routing.canonicalSlug), provider, sent)
  return provider === null
    ? { ...proof, proof: proof.proof === 'different' ? 'different' : 'not-reported' }
    : provider === 'token-pass'
      ? proof
      : { ...proof, proof: 'different' }
}

/** Relace is the one that gives no proof at all; every other one can, so there its silence counts. */
export const provesWhoAnswered = ({ id }: Pick<ManagedInferenceProvider, 'id'>): boolean =>
  id !== 'relace'

/** Relace does not say whether it repeats the question, so the same name proves nothing there. */
function answerModelProof(
  provider: ManagedInferenceProvider,
  part: unknown,
  sent: string
): Proof | null {
  const said = text(record(part).model)
  if (said === null) {
    return null
  }
  const proof = ofModel(said, provider.name, sent)
  return !provesWhoAnswered(provider) && proof.proof === 'confirmed'
    ? { ...proof, proof: 'not-reported' }
    : proof
}

/** A gateway that repeats the question proves nothing, but another name in its place does. */
function otherModelProof(part: unknown, sent: string): Proof | null {
  const proof = ofModel(text(record(part).model), null, sent)
  return proof.proof === 'different' ? proof : null
}

/** Follows one answer; `different` is final, whatever comes after it. */
export function answerProof(
  provider: ManagedInferenceProvider,
  headers: Headers,
  sent = provider.managed.models[0]?.id ?? THIS_MODEL
) {
  let proof = provider.id === 'routerplus' ? routerPlusProof(headers, sent) : NOT_REPORTED
  return {
    read(part: unknown): void {
      const next =
        provider.id === 'vercel-token-pass'
          ? (otherModelProof(part, sent) ?? gatewayProof(part, sent))
          : provider.id === 'routerplus'
            ? otherModelProof(part, sent)
            : answerModelProof(provider, part, sent)
      if (next && proof.proof !== 'different') {
        proof = next
      }
    },
    /** Words may pass once the model is known, where a provider names it at the start. */
    get now(): Proof {
      return proof
    }
  }
}

export type AnswerUse = {
  input: number
  cacheRead: number
  output: number
  /** In US dollars, where the provider says it. */
  costUsd: number | null
}

const count = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0

export function answerUse(part: unknown): AnswerUse | null {
  const { usage } = record(part)
  if (!isPlainRecord(usage)) {
    return null
  }
  const cost = typeof usage.cost === 'string' ? Number(usage.cost) : usage.cost
  const cacheRead = count(record(usage.prompt_tokens_details).cached_tokens)
  return {
    input: Math.max(0, count(usage.prompt_tokens) - cacheRead),
    cacheRead,
    output: count(usage.completion_tokens),
    costUsd: typeof cost === 'number' && Number.isFinite(cost) && cost >= 0 ? cost : null
  }
}
