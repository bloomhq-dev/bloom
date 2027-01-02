// Passes an answer on while reading who gives it. Nothing passes after it turned out to be another.
import { StringDecoder } from 'node:string_decoder'
import type { ManagedInferenceProvider } from '#shared/inference-providers/inference-providers'
import { answerProof, answerUse, type AnswerUse, type Proof } from './provider-answer-proof'

/** One event holds a part of an answer; a whole one without streaming holds all of it. */
const MAX_EVENT = 32 * 1024 * 1024

export class DifferentAnswer extends Error {
  override readonly name = 'DifferentAnswer'
}

export type ReadAnswer = { proof: Proof; use: AnswerUse | null; done: boolean }

const parsed = (json: string): unknown => {
  try {
    return JSON.parse(json)
  } catch {
    return null
  }
}

const dataOf = (event: string): string =>
  event
    .split(/\r?\n/)
    .flatMap((line) => (line.startsWith('data:') ? [line.slice(5).trim()] : []))
    .join('\n')

export async function passAnswerOn(
  response: Response,
  provider: ManagedInferenceProvider,
  sink: { write: (text: string) => Promise<void> },
  /** Filled while reading, so a broken-off answer still says what was known. */
  read: ReadAnswer
): Promise<void> {
  const proof = answerProof(provider, response.headers)
  read.proof = proof.now
  const streamed = /text\/event-stream/i.test(response.headers.get('content-type') ?? '')
  const look = (json: string): void => {
    const part = parsed(json)
    proof.read(part)
    read.proof = proof.now
    read.use = answerUse(part) ?? read.use
    if (read.proof.proof === 'different') {
      throw new DifferentAnswer()
    }
  }
  if (read.proof.proof === 'different') {
    throw new DifferentAnswer()
  }
  const reader = response.body?.getReader()
  const decoder = new StringDecoder('utf8')
  let waiting = ''
  try {
    while (reader) {
      const { done, value } = await reader.read()
      waiting += done ? decoder.end() : decoder.write(Buffer.from(value))
      if (waiting.length > MAX_EVENT) {
        throw new Error('One part of the answer is too large.')
      }
      if (streamed) {
        const end = Math.max(waiting.lastIndexOf('\n\n') + 2, waiting.lastIndexOf('\n\r\n') + 3)
        const whole = end > 2 ? waiting.slice(0, end) : ''
        waiting = waiting.slice(whole.length)
        for (const event of whole.split(/(?<=\n\r?\n)/)) {
          const data = dataOf(event)
          if (data === '[DONE]') {
            read.done = true
          } else if (data) {
            look(data)
          }
          if (event) {
            await sink.write(event)
          }
        }
      }
      if (done) {
        break
      }
    }
    if (waiting.trim()) {
      look(streamed ? dataOf(waiting) : waiting)
      await sink.write(waiting)
      read.done ||= !streamed
    }
  } finally {
    await reader?.cancel().catch(() => undefined)
  }
}
