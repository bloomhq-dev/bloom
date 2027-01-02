// The messages between an agent and a service, read whole at the gate: one JSON answer, or a stream
// of events. What is not plain JSON never goes on to the agent, so nothing passes unread.
import { once } from 'node:events'
import type { ServerResponse } from 'node:http'
import { isPlainRecord } from '#shared/validation/plain-record'
import { RelayRefusal } from '../tool-relay/bot-tool-relay-requests'
import { writeUpstreamHeaders } from '../tool-relay/bot-tool-relay-upstream'

const MAX_MESSAGE_BYTES = 32 * 1024 * 1024

export type RpcMessage = Record<string, unknown>

/** Changes one message on its way to the agent. */
export type OnMessage = (message: RpcMessage) => Promise<unknown> | unknown

async function changed(value: unknown, onMessage: OnMessage): Promise<unknown> {
  if (Array.isArray(value)) {
    return Promise.all(value.map((each) => changed(each, onMessage)))
  }
  return isPlainRecord(value) ? onMessage(value) : value
}

export async function readWhole(response: Response): Promise<string> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of response.body ?? []) {
    size += chunk.byteLength
    if (size > MAX_MESSAGE_BYTES) {
      throw new RelayRefusal(502, 'The service sent too much at once.')
    }
    chunks.push(Buffer.from(chunk))
  }
  return Buffer.concat(chunks).toString('utf8')
}

/** Each whole event of a stream, without its closing blank line. */
export async function* eventsOf(response: Response): AsyncGenerator<string> {
  const decoder = new TextDecoder()
  let text = ''
  for await (const chunk of response.body ?? []) {
    text += decoder.decode(chunk, { stream: true })
    if (text.length > MAX_MESSAGE_BYTES) {
      throw new RelayRefusal(502, 'The service sent too much at once.')
    }
    // A lone CR at the end may be half of a CRLF.
    const held = text.endsWith('\r') ? '\r' : ''
    const events = (held ? text.slice(0, -1) : text).replace(/\r\n?/g, '\n').split('\n\n')
    text = (events.pop() ?? '') + held
    yield* events
  }
}

export function eventData(event: string): { data: string; rest: string[] } {
  const data: string[] = []
  const rest: string[] = []
  for (const line of event.replace(/^\uFEFF/, '').split('\n')) {
    if (line === 'data' || line.startsWith('data:')) {
      data.push(line.slice(5).replace(/^ /, ''))
    } else if (line) {
      rest.push(line)
    }
  }
  return { data: data.join('\n'), rest }
}

const mediaType = (response: Response): string =>
  (response.headers.get('content-type') ?? '').split(';')[0]!.trim().toLowerCase()

export const isEventStream = (response: Response): boolean =>
  mediaType(response) === 'text/event-stream'

/** Hands the service's answer on, each message through `onMessage`. */
export async function passMessagesOn(
  res: ServerResponse,
  upstream: Response,
  onMessage: OnMessage,
  signal: AbortSignal,
  /** The agent's session, which it gets instead of the service's own number. */
  session?: string
): Promise<void> {
  if (session !== undefined) {
    res.setHeader('mcp-session-id', session)
    upstream.headers.delete('mcp-session-id')
  }
  if (isEventStream(upstream)) {
    writeUpstreamHeaders(res, upstream)
    for await (const event of eventsOf(upstream)) {
      const { data, rest } = eventData(event)
      const lines = [...rest]
      if (data.trim()) {
        lines.push(`data: ${JSON.stringify(await changed(JSON.parse(data), onMessage))}`)
      } else if (/^data/m.test(event)) {
        lines.push('data: ')
      }
      if (lines.length > 0 && !res.write(`${lines.join('\n')}\n\n`)) {
        await once(res, 'drain', { signal })
      }
    }
    res.end()
    return
  }
  const text = await readWhole(upstream)
  if (!text.trim()) {
    writeUpstreamHeaders(res, upstream)
    res.end()
    return
  }
  let message: unknown
  try {
    message = JSON.parse(text)
  } catch {
    // An error page in words; the agent needs its status only.
    throw new RelayRefusal(
      upstream.ok ? 502 : upstream.status,
      'The service gave an answer Bloom can’t read.'
    )
  }
  const out = JSON.stringify(await changed(message, onMessage))
  writeUpstreamHeaders(res, upstream)
  res.end(out)
}
