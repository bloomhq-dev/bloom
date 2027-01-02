// Bloom's loopback relay to the providers it sets up. OpenCode asks here with a token of its own start;
// Bloom adds the key, asks only the one model, and reads in the answer who really gave it.
import { randomBytes } from 'node:crypto'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { accountTitle, managedAccount } from '#shared/inference-providers/inference-providers'
import { errorMessage } from '#shared/errors/error-message'
import { readFetchResponseTextWithinLimit } from '#shared/network/fetch-response-body'
import { readProviderKey } from '../provider-key-store'
import { keepAnswer, noteStopped, stoppedBy, type AnswerRecord } from './provider-answer-book'
import { noteAnswerLimits } from './provider-answer-limits'
import { DifferentAnswer, passAnswerOn, type ReadAnswer } from './provider-answer-stream'
import { refusalWords } from './provider-refusal'
import {
  askProvider,
  providerRequestBody,
  ProviderRequestRefusal,
  type ProviderFetch
} from './provider-request'

const MAX_REQUEST_BYTES = 64 * 1024 * 1024
const MAX_REFUSAL_BYTES = 64 * 1024
const BODY_DEADLINE_MS = 60_000

type Grant = {
  session: string
  accountId: string
  /** A key the person gave OpenCode themselves, for a computer where Bloom has none. */
  ownKey: string | null
  calls: Set<AbortController>
  /** Set once something else answered: this start asks nothing more. */
  stopped: string | null
}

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
  { provider, model }: Pick<AnswerRecord, 'provider' | 'model'>
): string =>
  `Something else answered for ${title}: ${[provider, model].filter(Boolean).join(', ') || 'unknown'}. The work stopped. Test this account in Settings, Providers before it is used again.`

const errorBody = (message: string): string =>
  JSON.stringify({ error: { message, type: 'bloom_provider_relay' } })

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

  constructor(
    private readonly deps: {
      fetch?: ProviderFetch
      readKey?: typeof readProviderKey
      keep?: typeof keepAnswer
    } = {}
  ) {}

  /** For one start of OpenCode on one account. It ends with that OpenCode, or with Bloom. */
  async grant(
    session: string,
    accountId: string,
    ownKey: string | null = null
  ): Promise<ProviderRelayGrant> {
    const { port } = await this.listen()
    const token = randomBytes(32).toString('base64url')
    const grant: Grant = { session, accountId, ownKey, calls: new Set(), stopped: null }
    this.grants.set(token, grant)
    return {
      url: `http://127.0.0.1:${port}/v1`,
      token,
      release: () => {
        this.grants.delete(token)
        grant.calls.forEach((call) => call.abort())
      }
    }
  }

  async close(): Promise<void> {
    const open = await this.listening?.catch(() => null)
    this.listening = null
    for (const grant of this.grants.values()) {
      grant.calls.forEach((call) => call.abort())
    }
    this.grants.clear()
    open?.server.closeAllConnections()
    open?.server.close()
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
    const earlier = grant.stopped === null ? await stoppedBy(accountId) : null
    const stopped = grant.stopped ?? (earlier && differentWords(title, earlier))
    if (stopped) {
      throw new Refusal(400, stopped)
    }
    const [model] = provider.managed.models
    const body = providerRequestBody(await readBody(req), provider, model)
    // Read for each question, so a key taken out of this computer stops a running chat too.
    const key =
      (await (this.deps.readKey ?? readProviderKey)(accountId).catch((error: unknown) => {
        throw new Refusal(401, errorMessage(error))
      })) ?? grant.ownKey
    if (!key) {
      throw new Refusal(401, `This computer has no key of ${title} any more.`)
    }
    const call = new AbortController()
    res.once('close', () => call.abort())
    if (res.destroyed) {
      return
    }
    grant.calls.add(call)
    const read: ReadAnswer = {
      proof: { proof: 'not-reported', provider: null, model: null },
      use: null,
      done: false
    }
    let response: Response | null = null
    // Said only once it is written down, so an answer the agent has is never without its record.
    let finish = (): void => void res.end()
    try {
      response = await askProvider(provider, key, body, call.signal, this.deps.fetch)
      noteAnswerLimits(accountId, response.headers)
      if (!response.ok) {
        const said = await readFetchResponseTextWithinLimit(response, MAX_REFUSAL_BYTES).catch(
          () => ''
        )
        const { status, message } = refusalWords(title, response.status, said, key)
        const retryAfter = response.headers.get('retry-after')
        finish = () => this.fail(res, status, message, retryAfter)
        return
      }
      const type = response.headers.get('content-type') ?? 'application/json'
      await passAnswerOn(
        response,
        provider,
        {
          write: async (text) => {
            if (!res.headersSent) {
              res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' })
            }
            if (!res.write(text) && !res.destroyed) {
              await new Promise<void>((resolve) => {
                res.once('drain', resolve)
                res.once('close', resolve)
              })
            }
          }
        },
        read
      )
    } catch (error) {
      if (error instanceof DifferentAnswer) {
        const said = (grant.stopped = differentWords(title, read.proof))
        finish = () => this.fail(res, 400, said)
        grant.calls.forEach((other) => other !== call && other.abort())
      } else if (!call.signal.aborted) {
        finish = () =>
          this.fail(
            res,
            502,
            `${title} could not be reached, or stopped in the middle of its answer.`
          )
      }
    } finally {
      grant.calls.delete(call)
      if (response) {
        const record: AnswerRecord = {
          at: Date.now(),
          session: grant.session,
          accountId,
          address: new URL(provider.managed.baseUrl).host,
          asked: model.id,
          ...read.proof,
          requestId: response.headers.get('x-request-id'),
          status: response.status,
          complete: read.done,
          use: read.use
        }
        if (record.proof === 'different') {
          await noteStopped(record).catch(() => undefined)
        }
        await (this.deps.keep ?? keepAnswer)(record).catch(() => undefined)
      }
      finish()
    }
  }
}

let relay: ProviderRelay | null = null
export const providerRelay = (): ProviderRelay => (relay ??= new ProviderRelay())
