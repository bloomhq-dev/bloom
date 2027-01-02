import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ProviderRelay } from './provider-relay'
import {
  goOnWithoutProof,
  keepAnswer,
  readAnswers,
  type AnswerRecord
} from './provider-answer-book'
import { testAccount } from '../checks/provider-test'
import { accountsUsage } from '../provider-account-usage'
import { nameAccount } from '../provider-key-store'

const KEY = 'stand-in-key'
const DEEPSEEK = 'deepseek/deepseek-v4.1-flash-1214'
const MODELS: Record<string, string> = {
  relace: 'deepseek-ai/DeepSeek-V4.1-Flash-1214',
  'vercel-token-pass': DEEPSEEK,
  routerplus: DEEPSEEK,
  'fireworks-nexus': 'deepseek-v4p1-flash-1214'
}

/** A new account for every case, as one that was stopped stays so. */
let made = 0
function account(providerId: string): string {
  const id = `${providerId}--${String(++made).padStart(6, '0')}`
  MODELS[id] = MODELS[providerId]
  return id
}

let folder: string
let relay: ProviderRelay
let sent: { url: string; headers: Headers; body: Record<string, unknown>; signal: AbortSignal }[]
let answer: (signal: AbortSignal) => Response | Promise<Response>
let readKey: () => Promise<string>

const STREAM = { 'content-type': 'text/event-stream' }
const asText = (parts: unknown[], end = 'data: [DONE]\n\n') =>
  parts.map((part) => `data: ${JSON.stringify(part)}\n\n`).join('') + end
const sse = (parts: unknown[], headers: Record<string, string> = {}, end?: string) =>
  new Response(asText(parts, end), { headers: { ...STREAM, ...headers } })
/** Says these parts, and then nothing more until somebody hangs up. */
const unfinished = (signal: AbortSignal, parts: unknown[]) =>
  new Response(
    new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(asText(parts, '')))
        signal.addEventListener('abort', () => controller.error(new Error('aborted')))
      }
    }),
    { headers: STREAM }
  )
const words = (model: string, text = 'hello') => ({
  model,
  choices: [{ delta: { content: text } }]
})
const usage = {
  prompt_tokens: 10,
  completion_tokens: 2,
  prompt_tokens_details: { cached_tokens: 4 }
}

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'bloom-relay-'))
  vi.stubEnv('ORCA_BLOOD_USER_DIR', folder)
  sent = []
  readKey = async () => KEY
  relay = new ProviderRelay({
    quietMs: 500,
    readKey: () => readKey(),
    fetch: async (url, init) => {
      const body = JSON.parse(String(init.body))
      sent.push({ url, headers: new Headers(init.headers), body, signal: init.signal! })
      return answer(init.signal!)
    }
  })
})
afterEach(async () => {
  await relay.close()
  // A record still under way would otherwise land outside this folder.
  await readAnswers()
  vi.unstubAllEnvs()
  await rm(folder, { recursive: true, force: true })
})

const open = (accountId: string, chat = 'chat-1') => relay.grant(chat, accountId)
const ask = (
  { url, token }: { url: string; token: string },
  accountId: string,
  more: Record<string, unknown> = {},
  headers: Record<string, string> = {}
) =>
  fetch(`${url}/chat/completions`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', ...headers },
    body: JSON.stringify({ model: MODELS[accountId], messages: [], stream: true, ...more })
  })

it('lets in only the token of a running chat, and no browser page', async () => {
  answer = () => sse([words(MODELS.relace)])
  const grant = await open('relace')
  expect((await ask({ ...grant, token: 'guess' }, 'relace')).status).toBe(401)
  expect((await ask(grant, 'relace', {}, { origin: 'http://127.0.0.1' })).status).toBe(403)
  const rebound = await new Promise((resolve) => {
    const { port } = new URL(grant.url)
    request(
      { port, host: '127.0.0.1', path: '/v1/models', headers: { host: `evil.example:${port}` } },
      (res) => resolve(res.resume().statusCode)
    ).end()
  })
  expect(rebound).toBe(403)
  grant.release()
  expect((await ask(grant, 'relace')).status).toBe(401)
  expect(sent).toEqual([])
})

it('asks only the one model, and lets nobody name another provider', async () => {
  answer = () => sse([words(MODELS.relace)])
  const grant = await open('relace')
  for (const more of [
    { model: 'relace/auto' },
    { models: ['other'] },
    { provider: { only: ['other'] } },
    { providerOptions: {} },
    { plugins: [{ id: 'web' }] },
    { tools: [{ type: 'provider', id: 'gateway.perplexitySearch' }] }
  ]) {
    expect((await ask(grant, 'relace', more)).status).toBe(400)
  }
  expect((await fetch(`${grant.url}/embeddings`, { method: 'POST' })).status).toBe(401)
  expect(sent).toEqual([])
})

it('adds the key and the pin of the Token Pass itself', async () => {
  answer = () => sse([words(DEEPSEEK)])
  await (await ask(await open('vercel-token-pass'), 'vercel-token-pass', { user: 'x' })).text()
  expect(sent[0].url).toBe('https://ai-gateway.vercel.sh/v1/chat/completions')
  expect(sent[0].headers.get('authorization')).toBe(`Bearer ${KEY}`)
  expect(sent[0].body).toEqual({
    model: DEEPSEEK,
    messages: [],
    stream: true,
    stream_options: { include_usage: true },
    providerOptions: { gateway: { only: ['token-pass'] } }
  })
})

const gateway = (finalProvider: string, canonicalSlug: string) => ({
  choices: [
    {
      delta: {
        provider_metadata: {
          gateway: { routing: { finalProvider, modelAttempts: [{ success: true, canonicalSlug }] } }
        }
      }
    }
  ]
})
it.each<[string, string, string, () => Response]>([
  ['not-reported', 'relace', 'the same name from Relace', () => sse([words(MODELS.relace)])],
  ['different', 'relace', 'another name from Relace', () => sse([words('other-model')])],
  [
    'confirmed',
    'fireworks-nexus',
    'the long name at Fireworks',
    () => sse([words('accounts/fireworks/models/deepseek-v4p1-flash-1214')])
  ],
  [
    'different',
    'fireworks-nexus',
    'the ultra-fast one at Fireworks',
    () => sse([words('accounts/fireworks/routers/deepseek-v4p1-flash-1214-ultrafast')])
  ],
  ['not-reported', 'routerplus', 'only an echo', () => sse([words(DEEPSEEK)])],
  [
    'confirmed',
    'routerplus',
    'its host in a header',
    () => sse([words(DEEPSEEK)], { 'x-tm-provider': 'fireworks' })
  ],
  [
    'different',
    'routerplus',
    'another model in a header',
    () =>
      sse([words(DEEPSEEK)], {
        'x-tm-provider': 'fireworks',
        'x-tm-upstream-model': 'deepseek-v4.1-flash'
      })
  ],
  [
    'confirmed',
    'vercel-token-pass',
    'the pass',
    () => sse([words(DEEPSEEK), gateway('token-pass', DEEPSEEK)])
  ],
  [
    'different',
    'vercel-token-pass',
    'ordinary credits',
    () => sse([words(DEEPSEEK), gateway('deepseek', DEEPSEEK)])
  ],
  ['not-reported', 'vercel-token-pass', 'nothing', () => sse([words(DEEPSEEK)])],
  [
    'not-reported',
    'vercel-token-pass',
    'only the question again',
    () =>
      sse([
        words(DEEPSEEK),
        {
          choices: [
            {
              delta: {
                provider_metadata: {
                  gateway: { routing: { finalProvider: 'token-pass', originalModelId: DEEPSEEK } }
                }
              }
            }
          ]
        }
      ])
  ],
  [
    'different',
    'routerplus',
    'another name beside a good header',
    () => sse([words('other-model')], { 'x-tm-provider': 'fireworks' })
  ],
  [
    'different',
    'vercel-token-pass',
    'another name without routing',
    () => sse([words('other-model')])
  ],
  [
    'different',
    'fireworks-nexus',
    'a stream that calls itself text',
    () => sse([words('other-model')], { 'content-type': 'text/plain' })
  ],
  [
    'different',
    'fireworks-nexus',
    'lines that end in another way',
    () => new Response(asText([words('other-model')]).replaceAll('\n', '\r'), { headers: STREAM })
  ],
  [
    'different',
    'fireworks-nexus',
    'a mark before the first line',
    () => new Response(`\uFEFF${asText([words('other-model')])}`, { headers: STREAM })
  ]
])('says %s for %s on %s', async (proof, providerId, _what, given) => {
  const accountId = account(providerId)
  answer = given
  const grant = await open(accountId)
  const text = await (await ask(grant, accountId)).text()
  expect((await readAnswers()).at(-1)).toMatchObject({ proof, accountId, session: 'chat-1' })
  if (proof === 'different') {
    expect(text).toContain('Something else answered')
    answer = () => sse([words(MODELS[accountId])])
    expect((await ask(grant, accountId)).status).toBe(400)
    expect(sent).toHaveLength(1)
  } else {
    expect(text).toContain('hello')
  }
})

it('passes no word of another model on', async () => {
  answer = () => sse([words('other-model', 'secret words')])
  const other = account('relace')
  const response = await ask(await open(other), other)
  expect(response.status).toBe(400)
  expect(await response.text()).not.toContain('secret words')
})

it('stops the account for every later chat until a test is good', async () => {
  const other = account('fireworks-nexus')
  answer = () => sse([words('other-model')])
  await (await ask(await open(other), other)).text()
  answer = () => sse([words(MODELS[other])])
  expect((await ask(await open(other), other)).status).toBe(400)
  await testAccount(other, { readKey: async () => KEY, fetch: async () => answer(null!) })
  const again = await ask(await open(other), other)
  expect(again.status).toBe(200)
  await again.text()
})

it('lets the chat itself go on too after a good test', async () => {
  const other = account('fireworks-nexus')
  const grant = await open(other)
  answer = () => sse([words('other-model')])
  await (await ask(grant, other)).text()
  answer = () => sse([words(MODELS[other])])
  await testAccount(other, { readKey: async () => KEY, fetch: async () => answer(null!) })
  const again = await ask(grant, other)
  expect(again.status).toBe(200)
  await again.text()
})

it.each<[string, () => Response]>([
  ['a page', () => new Response('<html>', { headers: { 'content-type': 'text/html' } })],
  ['an empty answer', () => Response.json({})],
  ['only an end', () => sse([])],
  ['an error and an end', () => sse([{ error: { message: 'no' } }])]
])('takes %s for no good test', async (_what, given) => {
  const other = account('fireworks-nexus')
  answer = () => sse([words('other-model')])
  await (await ask(await open(other), other)).text()
  await testAccount(other, { readKey: async () => KEY, fetch: async () => given() })
  expect((await ask(await open(other), other)).status).toBe(400)
  expect(sent).toHaveLength(1)
})

it('stops every chat on the account at once, also a question still being read', async () => {
  const other = account('fireworks-nexus')
  answer = (signal) => unfinished(signal, [words(MODELS[other])])
  const running = await ask(await open(other, 'chat-2'), other)
  const held = Promise.withResolvers<string>()
  const keyAsked = vi.fn(() => held.promise)
  readKey = keyAsked
  const reading = ask(await open(other, 'chat-3'), other)
  await vi.waitFor(() => expect(keyAsked).toHaveBeenCalled())
  readKey = async () => KEY
  answer = () => sse([words('other-model')])
  await (await ask(await open(other), other)).text()
  held.resolve(KEY)
  expect((await reading).status).toBe(400)
  expect(await running.text()).toContain('Something else answered')
  expect(sent).toHaveLength(2)
})

it('sends nothing for a chat that ended while its question was read', async () => {
  const grant = await open('relace')
  readKey = async () => {
    grant.release()
    return KEY
  }
  expect((await ask(grant, 'relace')).status).toBe(401)
  expect(sent).toEqual([])
})

it('says that an answer broke off or went quiet, and never ends it as if it were whole', async () => {
  const grant = await open('relace')
  answer = () => sse([words(MODELS.relace)], {}, '')
  expect(await (await ask(grant, 'relace')).text()).toContain('stopped in the middle')
  answer = (signal) => unfinished(signal, [words(MODELS.relace)])
  expect(await (await ask(grant, 'relace')).text()).toContain('stopped in the middle')
  expect(await readAnswers()).toMatchObject([{ complete: false }, { complete: false }])
  answer = () => sse([words(MODELS.relace)], {}, 'data: [DONE]')
  await (await ask(grant, 'relace')).text()
  expect((await readAnswers()).at(-1)).toMatchObject({ complete: true })
})

it('tells a refusal inside an answer plainly, without the key', async () => {
  const error = { code: 402, message: `no money for ${KEY}` }
  answer = () => sse([words(MODELS.relace, `hello ${KEY}`), { error }])
  const text = await (await ask(await open('relace'), 'relace')).text()
  expect(text).toContain('is used up')
  expect(text).not.toContain(KEY)
})

it('stops a used-up account for good, and never repeats the key', async () => {
  answer = () =>
    new Response(
      JSON.stringify({ error: { code: 'insufficient_quota', message: `no money for ${KEY}` } }),
      { status: 429 }
    )
  const router = account('routerplus')
  const response = await ask(await open(router), router)
  const text = await response.text()
  // Not 429: OpenCode would go on trying.
  expect(response.status).toBe(402)
  expect(text).toContain('is used up')
  expect(text).not.toContain(KEY)
})

it('ends the question at the provider when the agent stops', async () => {
  answer = (signal) => unfinished(signal, [words(MODELS.relace)])
  const response = await ask(await open('relace'), 'relace')
  const reader = response.body!.getReader()
  await reader.read()
  await reader.cancel()
  await vi.waitFor(() => expect(sent[0].signal.aborted).toBe(true))
  await vi.waitFor(async () =>
    expect((await readAnswers()).at(-1)).toMatchObject({ complete: false })
  )
})

it('writes down counts and cost, and no word of the chat or the key', async () => {
  answer = () =>
    sse([words(DEEPSEEK, 'private answer'), { choices: [], usage: { ...usage, cost: 0.002 } }], {
      'x-tm-provider': 'fireworks'
    })
  const messages = [{ role: 'user', content: 'private question' }]
  const router = account('routerplus')
  const grant = await open(router)
  await (await ask(grant, router, { messages })).text()
  const [kept] = await readAnswers()
  expect(kept.use).toEqual({ input: 6, cacheRead: 4, output: 2, costUsd: 0.002 })
  const file = await readFile(join(folder, 'inference-provider-answers.jsonl'), 'utf8')
  expect(file).not.toMatch(/private|stand-in-key/)
  expect(file).not.toContain(grant.token)
})

it('counts a request that was given up, and says the cost is not all known', async () => {
  const router = account('routerplus')
  await nameAccount(router, 'Work')
  const grant = await open(router)
  answer = () => sse([words(DEEPSEEK), { choices: [], usage: { ...usage, cost: 0.002 } }])
  await (await ask(grant, router)).text()
  answer = (signal) =>
    new Promise((_resolve, reject) =>
      signal.addEventListener('abort', () => reject(new Error('aborted')))
    )
  const stop = new AbortController()
  const given = fetch(`${grant.url}/chat/completions`, {
    method: 'POST',
    signal: stop.signal,
    headers: { authorization: `Bearer ${grant.token}` },
    body: JSON.stringify({ model: DEEPSEEK, messages: [], stream: true })
  }).catch(() => null)
  await vi.waitFor(() => expect(sent).toHaveLength(2))
  stop.abort()
  await given
  await vi.waitFor(async () => expect(await readAnswers()).toHaveLength(2))
  expect(await accountsUsage({ kind: 'days', days: 1 })).toMatchObject([
    { accountId: router, requests: 2, usd: 0.002, reported: false }
  ])
})

it('keeps every count, and the stop of an account, when its book grows too long', async () => {
  const router = account('routerplus')
  await nameAccount(router, 'Work')
  const book = join(folder, 'inference-provider-answers.jsonl')
  const one: AnswerRecord = {
    at: Date.now(),
    session: 'chat-1',
    accountId: router,
    address: 'api.routerplus.com',
    asked: DEEPSEEK,
    proof: 'confirmed',
    provider: 'x'.repeat(200),
    model: DEEPSEEK,
    requestId: null,
    status: 200,
    complete: true,
    use: { input: 1, cacheRead: 0, output: 1, costUsd: 0.5 }
  }
  const many = 20_000
  await keepAnswer({ ...one, proof: 'different' })
  // A test that proves nothing may not hide the stop before it.
  await keepAnswer({ ...one, session: null, proof: 'not-reported' })
  for (let round = 0; round < 3; round++) {
    const text = await readFile(book, 'utf8')
    const line = JSON.stringify({ ...one, requestId: `round-${round}` })
    await writeFile(book, text + `${line}\n`.repeat(many))
    await keepAnswer({ ...one, requestId: `last-${round}` })
  }
  const requests = 3 * many + 5
  const counted = { accountId: router, requests, usd: requests / 2, reported: true }
  expect(await accountsUsage({ kind: 'days', days: 1 })).toMatchObject([counted])
  expect((await readAnswers()).filter(({ proof }) => proof === 'different')).toHaveLength(1)
})

it('asks no third or fourth time for what OpenCode would keep repeating', async () => {
  const grant = await open('relace')
  const parts = [words(MODELS.relace), { error: { code: 402, message: 'no money' } }]
  answer = () => sse(parts)
  expect(await (await ask(grant, 'relace')).text()).toContain('is used up')
  expect((await ask(grant, 'relace')).status).toBe(402)
  expect(sent).toHaveLength(1)
  answer = () => sse([words(MODELS.relace)], {}, '')
  for (let time = 0; time < 3; time++) {
    await (await ask(grant, 'relace')).text()
  }
  const last = await ask(grant, 'relace')
  expect(last.status).toBe(400)
  expect(await last.text()).toContain('the work stopped')
  expect(sent).toHaveLength(4)
})

it.each(['routerplus', 'vercel-token-pass', 'fireworks-nexus'])(
  'keeps %s stopped after a test that proves nothing, until a person goes on',
  async (providerId) => {
    const other = account(providerId)
    const grant = await open(other)
    answer = () => sse([words('other-model')])
    await (await ask(grant, other)).text()
    await expect(goOnWithoutProof(other)).rejects.toThrow(/Test this account first/)
    const silent = async () => sse([{ choices: [{ delta: { content: 'ready' } }] }])
    await testAccount(other, { readKey: async () => KEY, fetch: silent })
    const refused = await ask(grant, other)
    expect(refused.status).toBe(400)
    expect(await refused.text()).toContain('no longer says who answers')
    await goOnWithoutProof(other)
    answer = () => sse([words(MODELS[other])])
    const again = await ask(grant, other)
    expect(again.status).toBe(200)
    await again.text()
    expect(sent).toHaveLength(2)
  }
)

it('lets Relace go on after a good test, as it never says who answers', async () => {
  const other = account('relace')
  const grant = await open(other)
  answer = () => sse([words('other-model')])
  await (await ask(grant, other)).text()
  answer = () => sse([words(MODELS[other])])
  await testAccount(other, { readKey: async () => KEY, fetch: async () => answer(null!) })
  const again = await ask(grant, other)
  expect(again.status).toBe(200)
  await again.text()
})

it('ends the work of a worker or bot after ten minutes of waiting, and lets a person wait', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    const router = account('routerplus')
    await nameAccount(router, 'Work')
    answer = () =>
      new Response('{"error":{"message":"slow down"}}', {
        status: 429,
        headers: { 'retry-after': '900' }
      })
    const worker = await relay.grant('worker', router, { worksAlone: () => true })
    const person = await open(router)
    const first = await ask(worker, router)
    expect([first.status, first.headers.get('retry-after')]).toEqual([429, '600'])
    await first.text()
    expect((await ask(person, router)).headers.get('retry-after')).toBe('900')
    vi.setSystemTime(Date.now() + 4 * 60_000)
    expect((await ask(worker, router)).headers.get('retry-after')).toBe('360')
    vi.setSystemTime(Date.now() + 6 * 60_000)
    const asked = sent.length
    const last = await ask(worker, router)
    expect(last.status).toBe(400)
    expect(await last.text()).toContain('RouterPlus · Work kept asking to wait for ten minutes')
    expect(sent).toHaveLength(asked)
    expect((await ask(person, router)).status).toBe(429)
    // A later question starts its own ten minutes.
    expect((await ask(worker, router, { messages: [{ role: 'user' }] })).status).toBe(429)
  } finally {
    vi.useRealTimers()
  }
})
