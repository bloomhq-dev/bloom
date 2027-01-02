// Passes an answer on while reading who gives it. Nothing passes after it turned out to be another.
import { StringDecoder } from 'node:string_decoder'
import { isPlainRecord } from '#shared/validation/plain-record'
import type { ManagedInferenceProvider } from '#shared/inference-providers/inference-providers'
import { answerProof, answerUse, type AnswerUse, type Proof } from './provider-answer-proof'
import { serverSentEvents } from './server-sent-events'

/** One event holds a part of an answer; a whole one without streaming holds all of it. */
const MAX_EVENT = 32 * 1024 * 1024

export class DifferentAnswer extends Error {
  override readonly name = 'DifferentAnswer'
}

/** A refusal inside an answer that had begun well. */
export class RefusedInAnswer extends Error {
  override readonly name = 'RefusedInAnswer'
  constructor(
    readonly status: number,
    readonly body: string
  ) {
    super('The provider refused in the middle of its answer.')
  }
}

export type ReadAnswer = { proof: Proof; use: AnswerUse | null; done: boolean }

type Sink = {
  write: (text: string) => Promise<void>
  /** Each time the provider lets something be heard. */
  heard?: () => void
}

const statusOf = (error: unknown): number => {
  const code = isPlainRecord(error) ? Number(error.code ?? error.status) : Number.NaN
  return Number.isInteger(code) && code >= 400 && code < 600 ? code : 502
}

export async function passAnswerOn(
  response: Response,
  {
    provider,
    key,
    stream,
    sent
  }: { provider: ManagedInferenceProvider; key: string; stream: boolean; sent?: string },
  sink: Sink,
  /** Filled while reading, so a broken-off answer still says what was known. */
  read: ReadAnswer
): Promise<void> {
  const proof = answerProof(provider, response.headers, sent)
  const type = response.headers.get('content-type') ?? ''
  const streamed = /text\/event-stream/i.test(type) || (stream && !/json/i.test(type))
  const keyInJson = JSON.stringify(key).slice(1, -1)
  let answered = false
  let finished = false
  /** Written again from what was read, so the agent cannot read anything else in it. */
  const look = (json: string): string => {
    const again = JSON.stringify(JSON.parse(json)).replaceAll(keyInJson, '…')
    const part: unknown = JSON.parse(again)
    proof.read(part)
    read.proof = proof.now
    read.use = answerUse(part) ?? read.use
    if (read.proof.proof === 'different') {
      throw new DifferentAnswer()
    }
    if (isPlainRecord(part)) {
      if (part.error !== undefined && part.error !== null) {
        throw new RefusedInAnswer(statusOf(part.error), again)
      }
      const choices: unknown[] = Array.isArray(part.choices) ? part.choices : []
      answered ||= choices.length > 0
      finished ||= choices.some((choice) => isPlainRecord(choice) && !!choice.finish_reason)
    }
    return again
  }
  read.proof = proof.now
  if (read.proof.proof === 'different') {
    await response.body?.cancel().catch(() => undefined)
    throw new DifferentAnswer()
  }
  const reader = response.body?.getReader()
  const decoder = new StringDecoder('utf8')
  const events = serverSentEvents(MAX_EVENT)
  const whole: string[] = []
  let size = 0
  let ended = false
  const passEvents = async (found: readonly string[]): Promise<void> => {
    for (const data of found) {
      if (data.trim() === '[DONE]') {
        ended = true
        await sink.write('data: [DONE]\n\n')
      } else {
        await sink.write(`data: ${look(data)}\n\n`)
      }
    }
  }
  try {
    while (reader) {
      const { done, value } = await reader.read()
      sink.heard?.()
      const text = done ? decoder.end() : decoder.write(Buffer.from(value))
      if (streamed) {
        const found = [...events.push(text), ...(done ? events.end() : [])]
        await passEvents(found)
        if (found.length === 0 && /^:/m.test(text)) {
          // The provider's sign of life, so the agent does not give up either.
          await sink.write(':\n\n')
        }
      } else {
        size += text.length
        if (size > MAX_EVENT) {
          throw new Error('The answer is too large.')
        }
        whole.push(text)
      }
      if (done || ended) {
        break
      }
    }
    const json = streamed ? null : look(whole.join(''))
    read.done = answered && (!streamed || ended || finished)
    if (!read.done) {
      throw new Error('The answer stopped before its end.')
    }
    if (json !== null) {
      await sink.write(json)
    }
  } finally {
    await reader?.cancel().catch(() => undefined)
  }
}
