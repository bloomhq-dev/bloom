// Small readings of one message at the gate: what of it goes on, and how the gate itself answers.
import { createHash, randomBytes } from 'node:crypto'
import type { ServerResponse } from 'node:http'
import { isPlainRecord } from '#shared/validation/plain-record'
import { RelayRefusal } from '../tool-relay/bot-tool-relay-requests'
import { eventData, eventsOf, isEventStream, readWhole, type RpcMessage } from './service-messages'

export const OWN_PART = /~bloom-[A-Za-z0-9_-]{16}$/

/**
 * The service's session number with a part of the gate's own, so that a wider yes counts for one chat
 * also when a service gives everybody the same number. Kept in the number itself, so a chat that
 * outlives this app keeps its session.
 */
export const agentSession = (given: string, had: string | undefined): string =>
  had !== undefined && had.replace(OWN_PART, '') === given
    ? had
    : `${given}~bloom-${randomBytes(12).toString('base64url')}`

/** A number an agent makes up, without room for words: a text becomes a number made from it. */
export const plainNumber = (value: unknown): number | undefined =>
  typeof value === 'number'
    ? value
    : typeof value === 'string'
      ? createHash('sha256').update(value).digest().readUIntBE(0, 6)
      : undefined

/** `params` with only these fields, as numbers, when there are any. */
export function only(params: unknown, names: readonly string[]): { params?: RpcMessage } {
  const kept = Object.entries(isPlainRecord(params) ? params : {}).flatMap(([name, value]) => {
    const plain = names.includes(name) ? plainNumber(value) : undefined
    return plain === undefined ? [] : [[name, plain] as const]
  })
  return kept.length > 0 ? { params: Object.fromEntries(kept) } : {}
}

export const plainError = (error: unknown) => ({
  code: isPlainRecord(error) && typeof error.code === 'number' ? error.code : -32603,
  message: 'The agent did not do this.'
})

export function parseMessage(body: Buffer): RpcMessage {
  let message: unknown
  try {
    message = JSON.parse(body.toString('utf8'))
  } catch {
    throw new RelayRefusal(400, 'This is no JSON.')
  }
  // Several calls in one body would each need their own answer; agents send them one by one.
  if (!isPlainRecord(message)) {
    throw new RelayRefusal(400, 'Send one message at a time.')
  }
  const { jsonrpc, id, method, params, result, error } = message
  if (method !== undefined && typeof method !== 'string') {
    throw new RelayRefusal(400, 'The method is no text.')
  }
  return Object.fromEntries(
    Object.entries({ jsonrpc, id, method, params, result, error }).filter(
      ([, value]) => value !== undefined
    )
  )
}

const progressTokenOf = ({ params }: RpcMessage): unknown =>
  isPlainRecord(params) && isPlainRecord(params._meta) ? params._meta.progressToken : undefined

/** A question of the agent's own; the number of an answer belongs to the service. */
export const withPlainId = (message: RpcMessage): RpcMessage =>
  message.method === undefined || message.id === undefined
    ? message
    : { ...message, id: plainNumber(message.id) ?? null }

/** The numbers an agent made up itself, put back in what the service answers to `asked`. */
export function withOwnNumbers(answer: RpcMessage, asked: RpcMessage): RpcMessage {
  const { id, params } = answer
  if (answer.method === undefined && id !== undefined && id === plainNumber(asked.id)) {
    return { ...answer, id: asked.id }
  }
  const token = progressTokenOf(asked)
  return answer.method === 'notifications/progress' &&
    isPlainRecord(params) &&
    token !== undefined &&
    params.progressToken === plainNumber(token)
    ? { ...answer, params: { ...params, progressToken: token } }
    : answer
}

/** Only what the gate looks at and the owner sees goes on; a call can carry more than its arguments. */
export function onlyJudged({ jsonrpc, id, method, params }: RpcMessage): RpcMessage {
  const { name, arguments: args } = isPlainRecord(params) ? params : {}
  const token = plainNumber(progressTokenOf({ params }))
  return {
    jsonrpc,
    ...(id === undefined ? {} : { id }),
    method,
    params: {
      name,
      ...(args === undefined ? {} : { arguments: args }),
      ...(token !== undefined ? { _meta: { progressToken: token } } : {})
    }
  }
}

export const idOf = ({ id }: RpcMessage) =>
  typeof id === 'string' || typeof id === 'number' ? id : null

export function answerJson(res: ServerResponse, message: unknown): void {
  res.writeHead(200, { 'content-type': 'application/json' })
  res.end(JSON.stringify(message))
}

/** As the tool's own answer, which every agent reads; a protocol error many only log. */
export function answerInWords(res: ServerResponse, message: RpcMessage, text: string): void {
  if (idOf(message) === null) {
    res.writeHead(202)
    res.end()
    return
  }
  answerJson(res, {
    jsonrpc: '2.0',
    id: idOf(message),
    result: { content: [{ type: 'text', text }], isError: true }
  })
}

export async function resultOf(response: Response, id: string): Promise<RpcMessage | null> {
  const from = (value: unknown): RpcMessage | null =>
    isPlainRecord(value) && value.id === id && isPlainRecord(value.result) ? value.result : null
  if (!isEventStream(response)) {
    try {
      return from(JSON.parse(await readWhole(response)))
    } catch (error) {
      if (error instanceof SyntaxError) {
        return null
      }
      throw error
    }
  }
  for await (const event of eventsOf(response)) {
    const { data } = eventData(event)
    const result = data.trim() ? from(JSON.parse(data)) : null
    if (result) {
      return result
    }
  }
  return null
}

export function argumentTexts(value: unknown, depth = 0): string[] {
  return depth > 6
    ? []
    : isPlainRecord(value) || Array.isArray(value)
      ? Object.values(value).flatMap((each) => argumentTexts(each, depth + 1))
      : [String(value)]
}
