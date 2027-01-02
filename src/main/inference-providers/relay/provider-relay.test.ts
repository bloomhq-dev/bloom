import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ProviderRelay } from './provider-relay'
import { readAnswers } from './provider-answer-book'
import { testAccount } from '../checks/provider-test'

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
let answer: (signal: AbortSignal) => Response

const sse = (parts: unknown[], headers: Record<string, string> = {}, end = 'data: [DONE]\n\n') =>
  new Response(parts.map((part) => `data: ${JSON.stringify(part)}\n\n`).join('') + end, {
    headers: { 'content-type': 'text/event-stream', ...headers }
  })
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
  relay = new ProviderRelay({
    readKey: async () => KEY,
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

const open = (accountId: string) => relay.grant('chat-1', accountId)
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
    { plugins: [{ id: 'web' }] }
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
  ['not-reported', 'vercel-token-pass', 'nothing', () => sse([words(DEEPSEEK)])]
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
  answer = (signal) =>
    new Response(
      new ReadableStream({
        start(controller) {
          controller.enqueue(
            new TextEncoder().encode(`data: ${JSON.stringify(words(MODELS.relace))}\n\n`)
          )
          signal.addEventListener('abort', () => controller.error(new Error('aborted')))
        }
      }),
      { headers: { 'content-type': 'text/event-stream' } }
    )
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
