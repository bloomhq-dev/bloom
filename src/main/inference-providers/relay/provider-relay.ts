// Bloom's loopback relay to the providers it sets up. OpenCode asks here with a token of its own start;
// Bloom adds the key, asks only the one model, and reads in the answer who really gave it.
import { createHash, randomBytes } from 'node:crypto'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import {
  accountFullTitle,
  accountTitle,
  managedAccount
} from '#shared/inference-providers/inference-providers'
import { BoundedMap } from '#shared/collections/bounded-map'
import { errorMessage } from '#shared/errors/error-message'
import { readFetchResponseTextWithinLimit } from '#shared/network/fetch-response-body'
import { readProviderKey } from '../provider-key-store'
import { keepAnswer, noteStopped, stoppedBy, type AnswerRecord } from './provider-answer-book'
import { noteAnswerLimits } from './provider-answer-limits'
import {
  DifferentAnswer,
  passAnswerOn,
  RefusedInAnswer,
  type ReadAnswer
} from './provider-answer-stream'
import { refusalWords } from './provider-refusal'
import {
  askProvider,
  providerRequestBody,
  ProviderRequestRefusal,
  type ProviderFetch
} from './provider-request'
import { UltraFastControl, type UltraFastOptions, type UltraSend } from './provider-ultra-fast'

const MAX_REQUEST_BYTES = 64 * 1024 * 1024
const MAX_REFUSAL_BYTES = 64 * 1024
const BODY_DEADLINE_MS = 60_000
/** Not every client gives up on a provider that says nothing any more. */
const QUIET_MS = 5 * 60_000
/** Each time may be paid, and OpenCode itself asks up to ten times more. */
const MOST_BROKEN = 3
/** How long work that nobody watches waits for a rate limit. */
const LONGEST_WAIT_MS = 10 * 60_000

type Grant = {
  session: string
  accountId: string
  /** A key the person gave OpenCode themselves, for a computer where Bloom has none. */
  ownKey: string | null
  /** A worker or a bot: nobody sees it wait, so it may not wait for hours. */
  worksAlone: () => boolean
  /** Since when each question is asked to wait. */
  waiting: BoundedMap<string, number>
  calls: Set<AbortController>
  /** Its OpenCode is gone; a question still being read then goes nowhere. */
  ended: boolean
  /** The last question whose answer broke off, and what it gets when it is asked again. */
  broken: { question: string; times: number; refusal: Refusal | null } | null
}

type ProviderRelayFor = { ownKey?: string | null; worksAlone?: () => boolean }
export type ProviderRelayGrant = { url: string; token: string; release: () => void }

class Refusal extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message)
  }
}

export const differentWords = (
  title: string,
  {
    provider,
    model,
    unproven = false
  }: Pick<AnswerRecord, 'provider' | 'model'> & { unproven?: boolean }
): string =>
  unproven
    ? `${title} stays stopped. Something else answered before, and ${title} no longer says who answers. You can let it go on anyway in Settings, Providers.`
    : `Something else answered for ${title}: ${[provider, model].filter(Boolean).join(', ') || 'unknown'}. The work stopped. Test this account in Settings, Providers before it is used again.`

const errorBody = (message: string): string =>
  JSON.stringify({ error: { message, type: 'bloom_provider_relay' } })

const UNKNOWN_MODEL =
  /model[^.]*(not found|does not exist|not available|not supported|unsupported|unavailable|unknown|invalid)|unknown model|model_not_found|invalid_model|unknown_model|model_unavailable/i

const unknownModelRefusal = (status: number, body: string): boolean =>
  status === 404 || ((status === 400 || status === 422) && UNKNOWN_MODEL.test(body))

const QUIET = new Error('The provider said nothing any more.')

/** In whole seconds, as the header has it; it may also name a date. */
function soonest(retryAfter: string | null, leftMs: number): string | null {
  const said = retryAfter?.trim()
  if (!said) {
    return null
  }
  const seconds = Number.isNaN(Number(said)) ? (Date.parse(said) - Date.now()) / 1000 : Number(said)
  return String(
    Math.ceil(Math.min(Number.isNaN(seconds) ? 0 : Math.max(0, seconds), leftMs / 1000))
  )
}

/** Until the agent took what it has, or went away. */
const roomIn = (res: ServerResponse): Promise<void> =>
  new Promise((resolve) => {
    const go = (): void => {
      res.off('drain', go)
      res.off('close', go)
      resolve()
    }
    res.on('drain', go)
    res.on('close', go)
  })

async function readBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  let size = 0
  const timer = setTimeout(() => req.destroy(), BODY_DEADLINE_MS)
  try {
    for await (const chunk of req) {
      const bytes = Buffer.from(chunk)
      size += bytes.length
      if (size > MAX_REQUEST_BYTES) {
        throw new Refusal(413, 'This question is too large to send.')
      }
      chunks.push(bytes)
    }
  } finally {
    clearTimeout(timer)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new Refusal(400, 'This is not a question Bloom can read.')
  }
}

export class ProviderRelay {
  private listening: Promise<{ server: Server; port: number }> | null = null
  private readonly grants = new Map<string, Grant>()
  readonly ultraFast: UltraFastControl

  constructor(
    private readonly deps: {
      fetch?: ProviderFetch
      readKey?: typeof readProviderKey
      keep?: typeof keepAnswer
      quietMs?: number
      nexusBaseUrl?: string
      ultraFast?: UltraFastOptions
    } = {}
  ) {
    this.ultraFast = new UltraFastControl({
      ...deps.ultraFast,
      fetch: deps.ultraFast?.fetch ?? deps.fetch,
      baseUrl: deps.ultraFast?.baseUrl ?? deps.nexusBaseUrl
    })
  }

  /** For one start of OpenCode on one account. It ends with that OpenCode, or with Bloom. */
  async grant(
    session: string,
    accountId: string,
    { ownKey = null, worksAlone = () => false }: ProviderRelayFor = {}
  ): Promise<ProviderRelayGrant> {
    const { port } = await this.listen()
    const token = randomBytes(32).toString('base64url')
    const grant: Grant = {
      session,
      accountId,
      ownKey,
      calls: new Set(),
      ended: false,
      broken: null,
      worksAlone,
      waiting: new BoundedMap({ maxEntries: 50 })
    }
    this.grants.set(token, grant)
    return {
      url: `http://127.0.0.1:${port}/v1`,
      token,
      release: () => {
        this.grants.delete(token)
        this.end(grant)
      }
    }
  }

  async close(): Promise<void> {
    const open = await this.listening?.catch(() => null)
    this.listening = null
    this.grants.forEach((grant) => this.end(grant))
    this.grants.clear()
    open?.server.closeAllConnections()
    open?.server.close()
  }

  private end(grant: Grant): void {
    grant.ended = true
    grant.calls.forEach((call) => call.abort())
  }

  /** Every chat on this account, not only the one that found out. */
  private stopAccount(accountId: string, said: string): void {
    for (const grant of this.grants.values()) {
      if (grant.accountId === accountId) {
        grant.calls.forEach((call) => call.abort(new Refusal(400, said)))
      }
    }
  }

  private listen(): Promise<{ server: Server; port: number }> {
    this.listening ??= new Promise((resolve, reject) => {
      const server = createServer((req, res) => void this.handle(req, res))
      // A long answer stays open; only slow request headers are cut.
      server.requestTimeout = 0
      server.headersTimeout = 10_000
      server.once('error', (error) => {
        this.listening = null
        reject(error)
      })
      server.listen(0, '127.0.0.1', () => {
        const address = server.address()
        server.unref()
        resolve({ server, port: address && typeof address === 'object' ? address.port : 0 })
      })
    })
    return this.listening
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    try {
      // A browser page can reach loopback too; OpenCode sends no Origin and names this address.
      if (
        req.headers.origin !== undefined ||
        req.headers.host !== `127.0.0.1:${req.socket.localPort}`
      ) {
        throw new Refusal(403, 'Not allowed.')
      }
      const token = /^Bearer (\S+)$/i.exec(req.headers.authorization ?? '')?.[1]
      const grant = token === undefined ? undefined : this.grants.get(token)
      const account = managedAccount(grant?.accountId)
      if (!grant || !account) {
        throw new Refusal(401, 'This chat may not ask here any more. Send a new message.')
      }
      if (req.method === 'GET' && req.url === '/v1/models') {
        const data = account.provider.managed.models.map(({ id }) => ({ id, object: 'model' }))
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ object: 'list', data }))
        return
      }
      if (req.method !== 'POST' || req.url !== '/v1/chat/completions') {
        throw new Refusal(404, 'Bloom does not pass this on.')
      }
      await this.pass(req, res, grant)
    } catch (error) {
      const refused = error instanceof Refusal || error instanceof ProviderRequestRefusal
      const status = error instanceof Refusal ? error.status : refused ? 400 : 502
      this.fail(res, status, refused ? error.message : 'Bloom could not pass this on.')
    }
  }

  private fail(res: ServerResponse, status: number, message: string, retryAfter?: string | null) {
    if (res.destroyed) {
      return
    }
    if (res.headersSent) {
      // Too late for a status, so the stream itself says it and ends there.
      res.end(`data: ${errorBody(message)}\n\n`)
      return
    }
    res.writeHead(status, {
      'content-type': 'application/json',
      ...(retryAfter ? { 'retry-after': retryAfter } : {})
    })
    res.end(errorBody(message))
  }

  private async pass(req: IncomingMessage, res: ServerResponse, grant: Grant): Promise<void> {
    const account = managedAccount(grant.accountId)!
    const { provider, accountId } = account
    const title = accountTitle(account)
    const refuseStopped = async (): Promise<void> => {
      const earlier = await stoppedBy(accountId)
      if (earlier) {
        throw new Refusal(400, differentWords(title, earlier))
      }
    }
    await refuseStopped()
    const [model] = provider.managed.models
    const body = providerRequestBody(await readBody(req), provider, model)
    const question = createHash('sha256').update(JSON.stringify(body)).digest('base64')
    const before = grant.broken?.question === question ? grant.broken : null
    if (before?.refusal) {
      // OpenCode asks again after any failure inside an answer; only a status of its own stops it.
      grant.broken = null
      throw before.refusal
    }
    const waitLeft = (): number =>
      (grant.waiting.peek(question) ?? Date.now()) + LONGEST_WAIT_MS - Date.now()
    const waitedLong = (): Refusal => {
      grant.waiting.delete(question)
      return new Refusal(
        400,
        `${accountFullTitle(account)} kept asking to wait for ten minutes, so the work stopped. No other account or provider took over.`
      )
    }
    if (waitLeft() <= 0 && grant.worksAlone()) {
      throw waitedLong()
    }
    const breakOff = (status: number, message: string): void => {
      const times = (before?.times ?? 0) + 1
      const final = status === 401 || status === 402
      const refusal = final
        ? new Refusal(status, message)
        : times >= MOST_BROKEN
          ? new Refusal(400, `${message} That was ${times} times, so the work stopped.`)
          : null
      grant.broken = { question, times, refusal }
    }
    // Read for each question, so a key taken out of this computer stops a running chat too.
    const key =
      (await (this.deps.readKey ?? readProviderKey)(accountId).catch((error: unknown) => {
        throw new Refusal(400, errorMessage(error))
      })) ?? grant.ownKey
    if (!key) {
      // A 401 would read as a key the provider refused.
      throw new Refusal(400, `This computer has no key of ${title} any more.`)
    }
    const call = new AbortController()
    res.once('close', () => call.abort())
    if (res.destroyed) {
      return
    }
    grant.calls.add(call)
    try {
      // Again: something else may have answered another chat while this question was read.
      await refuseStopped()
      if (grant.ended) {
        throw new Refusal(401, 'This chat may not ask here any more. Send a new message.')
      }
    } catch (error) {
      grant.calls.delete(call)
      throw error
    }
    const read: ReadAnswer = {
      proof: { proof: 'not-reported', provider: null, model: null },
      use: null,
      done: false
    }
    let response: Response | null = null
    let sentModel = model.id
    let bodyToSend = body
    let ultraSend: UltraSend | null = null
    let sentAt = Date.now()
    let sentRequest = false
    const quiet = setTimeout(() => call.abort(QUIET), this.deps.quietMs ?? QUIET_MS)
    const recordOf = (): AnswerRecord => ({
      at: Date.now(),
      sentAt,
      session: grant.session,
      accountId,
      address: new URL(provider.managed.baseUrl).host,
      asked: sentModel,
      ...read.proof,
      requestId: response?.headers.get('x-request-id') ?? null,
      status: response?.status ?? null,
      complete: read.done,
      use: read.use,
      ...(ultraSend?.charged ? { ultraFastPrice: true as const } : {})
    })
    // Said only once it is written down, so an answer the agent has is never without its record.
    let finish = (): void => void res.end()
    try {
      const decision = await this.ultraFast.decide(accountId, provider, key)
      if (decision) {
        sentModel = decision.model
        bodyToSend = { ...body, model: decision.model }
        ultraSend = decision.send
      }
      if (call.signal.aborted || res.destroyed) {
        return
      }
      sentAt = Date.now()
      sentRequest = true
      const ask = async (): Promise<Response> => {
        const reply = await askProvider(provider, key, bodyToSend, call.signal, this.deps.fetch)
        noteAnswerLimits(accountId, reply.headers)
        return reply
      }
      let reply = await ask()
      let said: string | null = null
      if (!reply.ok) {
        said = await readFetchResponseTextWithinLimit(reply, MAX_REFUSAL_BYTES).catch(() => '')
        if (
          ultraSend &&
          (reply.status === 429 || reply.status >= 500 || unknownModelRefusal(reply.status, said))
        ) {
          this.ultraFast.noteFailure(accountId, key, ultraSend)
          ultraSend = null
          sentModel = model.id
          bodyToSend = body
          sentAt = Date.now()
          reply = await ask()
          said = reply.ok
            ? null
            : await readFetchResponseTextWithinLimit(reply, MAX_REFUSAL_BYTES).catch(() => '')
        }
      }
      response = reply
      if (!reply.ok) {
        const { status, message } = refusalWords(title, reply.status, said ?? '', key)
        const retryAfter = reply.headers.get('retry-after')
        finish = () => this.fail(res, status, message, retryAfter)
        if (status !== 429) {
          grant.waiting.delete(question)
          return
        }
        if (grant.waiting.peek(question) === undefined) {
          grant.waiting.set(question, Date.now())
        }
        if (grant.worksAlone()) {
          const left = waitLeft()
          const long = left <= 0 ? waitedLong() : null
          // OpenCode waits as long as it is told, up to 15 minutes each time.
          const wait = soonest(retryAfter, left)
          finish = () =>
            long ? this.fail(res, long.status, long.message) : this.fail(res, status, message, wait)
        }
        return
      }
      grant.waiting.delete(question)
      quiet.refresh()
      await passAnswerOn(
        reply,
        { provider, key, stream: body.stream === true, sent: sentModel },
        {
          heard: () => void quiet.refresh(),
          write: async (text) => {
            if (!res.headersSent) {
              const type = text.startsWith('{') ? 'application/json' : 'text/event-stream'
              res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' })
            }
            if (!res.write(text) && !res.destroyed) {
              await roomIn(res)
              quiet.refresh()
            }
          }
        },
        read
      )
      if (before) {
        grant.broken = null
      }
    } catch (error) {
      if (error instanceof DifferentAnswer) {
        const said = differentWords(title, read.proof)
        finish = () => this.fail(res, 400, said)
        grant.calls.delete(call)
        await noteStopped(recordOf()).catch(() => undefined)
        this.stopAccount(accountId, said)
      } else if (error instanceof RefusedInAnswer) {
        const { status, message } = refusalWords(title, error.status, error.body, key)
        if (res.headersSent) {
          breakOff(status, message)
        }
        finish = () => this.fail(res, status, message)
      } else if (call.signal.reason instanceof Refusal) {
        const { status, message } = call.signal.reason
        finish = () => this.fail(res, status, message)
      } else if (!call.signal.aborted || call.signal.reason === QUIET) {
        const said = `${title} could not be reached, or stopped in the middle of its answer.`
        if (response) {
          breakOff(502, said)
        }
        finish = () => this.fail(res, 502, said)
      }
    } finally {
      clearTimeout(quiet)
      grant.calls.delete(call)
      // Also without an answer: it was sent, and the provider may count it.
      if (sentRequest) {
        await (this.deps.keep ?? keepAnswer)(recordOf()).catch(() => undefined)
      }
      finish()
    }
  }
}

let relay: ProviderRelay | null = null
export const providerRelay = (): ProviderRelay => (relay ??= new ProviderRelay())
