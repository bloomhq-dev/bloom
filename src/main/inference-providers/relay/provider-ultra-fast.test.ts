import { mkdtemp, rm } from 'node:fs/promises'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ProviderRelay } from './provider-relay'
import { readAnswers } from './provider-answer-book'
import { accountsUsage } from '../provider-account-usage'
import { nameAccount } from '../provider-key-store'

const KEY = 'stand-in-key'
const NEXUS = 'deepseek-v4p1-flash-1214'
const ULTRAFAST = 'deepseek-v4p1-flash-1214-ultrafast'
const NEXUS_REMOTE_ACCOUNT = 'stand-in-account'
const MODELS: Record<string, string> = { 'fireworks-nexus': NEXUS }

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
let standIn: Server
let standInUrl: string
let nexusAnswer: (req: IncomingMessage, res: ServerResponse) => void
let nexusCalls: { url: string; authorization: string | undefined }[]
let monotonicNow: number

const sendJson = (
  res: ServerResponse,
  status: number,
  body: unknown,
  headers: Record<string, string> = {}
): void => {
  res.writeHead(status, { 'content-type': 'application/json', ...headers })
  res.end(JSON.stringify(body))
}

const statusWindow = (end: number, readTime = end - 60 * 60_000) => ({
  featureAvailable: true,
  readTime: new Date(readTime).toISOString(),
  activeWindow: {
    windowId: 'drop-1',
    source: 'DAILY_DRAW',
    startTime: new Date(readTime - 60 * 60_000).toISOString(),
    endTime: new Date(end).toISOString()
  }
})

const verifyOk = (req: IncomingMessage, res: ServerResponse): boolean => {
  if (req.url !== '/verifyApiKey') {
    return false
  }
  sendJson(res, 200, { ok: true }, { 'x-fireworks-account-id': `accounts/${NEXUS_REMOTE_ACCOUNT}` })
  return true
}

const nexusStatus = (respond: (req: IncomingMessage, res: ServerResponse) => void): void => {
  nexusAnswer = (req, res) => {
    if (verifyOk(req, res)) {
      return
    }
    if (req.url === `/v1/accounts/${NEXUS_REMOTE_ACCOUNT}/nexusUltrafastStatus`) {
      respond(req, res)
      return
    }
    sendJson(res, 404, { error: { message: 'no stand-in route' } })
  }
}

const nexusReturns = (body: unknown, status = 200): void => {
  nexusStatus((_req, res) => sendJson(res, status, body))
}

const statusCalls = (): number =>
  nexusCalls.filter(({ url }) => url.endsWith('/nexusUltrafastStatus')).length

const ordinaryCost = (6 * 0.15 + 4 * 0.003 + 2 * 0.6) / 1e6
const ultraFastCost = (6 * 0.375 + 4 * 0.0075 + 2 * 1.5) / 1e6

const STREAM = { 'content-type': 'text/event-stream' }
const asText = (parts: unknown[], end = 'data: [DONE]\n\n') =>
  parts.map((part) => `data: ${JSON.stringify(part)}\n\n`).join('') + end
const sse = (parts: unknown[], headers: Record<string, string> = {}, end?: string) =>
  new Response(asText(parts, end), { headers: { ...STREAM, ...headers } })
const words = (model: string, text = 'hello') => ({
  model,
  choices: [{ delta: { content: text } }]
})
const usage = {
  prompt_tokens: 10,
  completion_tokens: 2,
  prompt_tokens_details: { cached_tokens: 4 }
}

const open = (accountId: string, chat = 'chat-1') => relay.grant(chat, accountId)
const ask = (
  { url, token }: { url: string; token: string },
  accountId: string,
  more: Record<string, unknown> = {}
) =>
  fetch(`${url}/chat/completions`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ model: MODELS[accountId], messages: [], stream: true, ...more })
  })

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'bloom-ultrafast-'))
  vi.stubEnv('ORCA_BLOOD_USER_DIR', folder)
  sent = []
  readKey = async () => KEY
  nexusCalls = []
  monotonicNow = 0
  nexusAnswer = (_req, res) => sendJson(res, 404, { error: { message: 'no stand-in route' } })
  standIn = createServer((req, res) => {
    nexusCalls.push({ url: req.url ?? '', authorization: req.headers.authorization })
    nexusAnswer(req, res)
  })
  await new Promise<void>((resolve) => standIn.listen(0, '127.0.0.1', resolve))
  const address = standIn.address()
  const port = address && typeof address === 'object' ? address.port : 0
  standInUrl = `http://127.0.0.1:${port}`
  relay = new ProviderRelay({
    quietMs: 500,
    nexusBaseUrl: standInUrl,
    ultraFast: {
      waitMs: 60,
      lookMs: 120_000,
      restMs: 300_000,
      monotonic: () => monotonicNow
    },
    readKey: () => readKey(),
    fetch: async (url, init) => {
      if (url.startsWith(standInUrl)) {
        return fetch(url, init)
      }
      const body = JSON.parse(String(init.body))
      sent.push({ url, headers: new Headers(init.headers), body, signal: init.signal! })
      return answer(init.signal!)
    }
  })
})

afterEach(async () => {
  await relay.close()
  await readAnswers()
  standIn.closeAllConnections()
  await new Promise<void>((resolve) => standIn.close(() => resolve()))
  vi.unstubAllEnvs()
  await rm(folder, { recursive: true, force: true })
})

it('sends Ultra-fast only while Nexus says the drop is on, at the ordinary price', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    const now = Date.parse('2027-01-02T12:00:00Z')
    vi.setSystemTime(now)
    const end = now + 2 * 60 * 60_000
    nexusReturns(statusWindow(end, now))
    const nexus = account('fireworks-nexus')
    await nameAccount(nexus, 'Nexus')
    answer = () => sse([words(ULTRAFAST), { choices: [], usage }])
    const response = await ask(await open(nexus), nexus)
    expect(response.status).toBe(200)
    await response.text()
    expect(sent).toHaveLength(1)
    expect(sent[0].body.model).toBe(ULTRAFAST)
    expect(sent[0].url).toBe('https://api.fireworks.ai/inference/v1/chat/completions')
    expect((await readAnswers())[0]).toMatchObject({
      asked: ULTRAFAST,
      proof: 'confirmed',
      status: 200
    })
    expect((await readAnswers())[0].ultraFastPrice).toBeUndefined()
    expect(nexusCalls.every(({ authorization }) => authorization === `Bearer ${KEY}`)).toBe(true)
    expect(relay.ultraFast.until(nexus)).toBe(end)
    expect(await accountsUsage({ kind: 'days', days: 1 })).toMatchObject([
      { accountId: nexus, requests: 1 }
    ])
    expect((await accountsUsage({ kind: 'days', days: 1 }))[0].usd).toBeCloseTo(ordinaryCost, 12)
  } finally {
    vi.useRealTimers()
  }
})

it.each<[string, () => unknown]>([
  ['feature off', () => ({ featureAvailable: false, readTime: new Date().toISOString() })],
  ['no active window', () => ({ featureAvailable: true, readTime: new Date().toISOString() })],
  [
    'ends within five minutes',
    () => {
      const now = Date.now()
      return statusWindow(now + 4 * 60_000, now)
    }
  ],
  [
    'no end time',
    () => {
      const now = Date.now()
      return {
        featureAvailable: true,
        readTime: new Date(now).toISOString(),
        activeWindow: { windowId: 'drop-1', startTime: new Date(now).toISOString() }
      }
    }
  ]
])('keeps the ordinary id when the status says %s', async (_what, body) => {
  nexusReturns(body())
  const nexus = account('fireworks-nexus')
  answer = () => sse([words(NEXUS)])
  const response = await ask(await open(nexus), nexus)
  expect(response.status).toBe(200)
  await response.text()
  expect(sent[0].body.model).toBe(NEXUS)
})

it('accepts snake_case names in the status', async () => {
  const now = Date.now()
  nexusReturns({
    feature_available: true,
    read_time: new Date(now).toISOString(),
    active_window: {
      window_id: 'drop-1',
      start_time: new Date(now - 60_000).toISOString(),
      end_time: new Date(now + 2 * 60 * 60_000).toISOString()
    }
  })
  const nexus = account('fireworks-nexus')
  answer = () => sse([words(ULTRAFAST)])
  const response = await ask(await open(nexus), nexus)
  expect(response.status).toBe(200)
  await response.text()
  expect(sent[0].body.model).toBe(ULTRAFAST)
})

it('compares the end with readTime, also when this computer clock is hours off', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    const now = Date.parse('2027-01-02T12:00:00Z')
    vi.setSystemTime(now)
    const readTime = now - 5 * 60 * 60_000
    const end = readTime + 2 * 60 * 60_000
    nexusReturns(statusWindow(end, readTime))
    const nexus = account('fireworks-nexus')
    answer = () => sse([words(ULTRAFAST)])
    await (await ask(await open(nexus), nexus)).text()
    expect(sent[0].body.model).toBe(ULTRAFAST)
    expect(relay.ultraFast.until(nexus)).toBe(now + 2 * 60 * 60_000)
  } finally {
    vi.useRealTimers()
  }
})

it.each<[string, (req: IncomingMessage, res: ServerResponse) => void]>([
  ['401', (_req, res) => sendJson(res, 401, { error: 'no' })],
  ['404', (_req, res) => sendJson(res, 404, { error: 'no' })],
  ['500', (_req, res) => sendJson(res, 500, { error: 'no' })],
  [
    'rubbish',
    (_req, res) => {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end('not json at all')
    }
  ],
  ['nothing', () => undefined]
])('uses the ordinary id without an error when the status gives %s', async (_what, respond) => {
  nexusStatus(respond)
  const nexus = account('fireworks-nexus')
  answer = () => sse([words(NEXUS)])
  const started = Date.now()
  const response = await ask(await open(nexus), nexus)
  const text = await response.text()
  expect(response.status).toBe(200)
  expect(text).toContain('hello')
  expect(sent[0].body.model).toBe(NEXUS)
  expect(Date.now() - started).toBeLessThan(1_500)
  expect(statusCalls()).toBe(1)
})

it('looks at the status at most once every two minutes while requests are made', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    const now = Date.parse('2027-01-02T12:00:00Z')
    vi.setSystemTime(now)
    nexusStatus((_req, res) => sendJson(res, 200, statusWindow(Date.now() + 2 * 60 * 60_000)))
    const nexus = account('fireworks-nexus')
    answer = () => sse([words(ULTRAFAST)])
    const grant = await open(nexus)
    for (let index = 0; index < 3; index++) {
      await (
        await ask(grant, nexus, { messages: [{ role: 'user', content: String(index) }] })
      ).text()
    }
    expect(statusCalls()).toBe(1)
    vi.setSystemTime(now + 2 * 60_000)
    await (await ask(grant, nexus, { messages: [{ role: 'user', content: 'later' }] })).text()
    expect(statusCalls()).toBe(2)
  } finally {
    vi.useRealTimers()
  }
})

it('falls back once to the ordinary id on 429, rests, then uses Ultra-fast again', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    const now = Date.parse('2027-01-02T12:00:00Z')
    vi.setSystemTime(now)
    nexusStatus((_req, res) => sendJson(res, 200, statusWindow(Date.now() + 2 * 60 * 60_000)))
    const nexus = account('fireworks-nexus')
    let tries = 0
    answer = () => {
      tries += 1
      return tries === 1
        ? new Response('{"error":{"message":"slow down"}}', { status: 429 })
        : sse([words(NEXUS)])
    }
    const grant = await open(nexus)
    const response = await ask(grant, nexus)
    expect(response.status).toBe(200)
    await response.text()
    expect(sent.map(({ body }) => body.model)).toEqual([ULTRAFAST, NEXUS])
    expect((await readAnswers()).at(-1)).toMatchObject({ asked: NEXUS, proof: 'confirmed' })

    answer = () => sse([words(NEXUS)])
    const before = sent.length
    await (await ask(grant, nexus, { messages: [{ role: 'user', content: 'rest' }] })).text()
    expect(sent[before].body.model).toBe(NEXUS)

    vi.setSystemTime(now + 5 * 60_000 + 1)
    answer = () => sse([words(ULTRAFAST)])
    await (await ask(grant, nexus, { messages: [{ role: 'user', content: 'again' }] })).text()
    expect(sent.at(-1)!.body.model).toBe(ULTRAFAST)
  } finally {
    vi.useRealTimers()
  }
})

it.each<[string, () => Response]>([
  ['500', () => new Response('{"error":{"message":"busy"}}', { status: 500 })],
  [
    'an unknown model',
    () =>
      new Response('{"error":{"code":"model_not_found","message":"model not found"}}', {
        status: 404
      })
  ]
])('falls back once to the ordinary id on %s before an answer began', async (_what, failure) => {
  nexusStatus((_req, res) =>
    sendJson(res, 200, statusWindow(Date.now() + 2 * 60 * 60_000, Date.now()))
  )
  const nexus = account('fireworks-nexus')
  let tries = 0
  answer = () => {
    tries += 1
    return tries === 1 ? failure() : sse([words(NEXUS)])
  }
  const response = await ask(await open(nexus), nexus)
  expect(response.status).toBe(200)
  await response.text()
  expect(sent.map(({ body }) => body.model)).toEqual([ULTRAFAST, NEXUS])
  expect((await readAnswers()).at(-1)).toMatchObject({ asked: NEXUS, proof: 'confirmed' })
})

it('never sends again what already began to answer', async () => {
  nexusStatus((_req, res) =>
    sendJson(res, 200, statusWindow(Date.now() + 2 * 60 * 60_000, Date.now()))
  )
  const nexus = account('fireworks-nexus')
  answer = () => sse([words(ULTRAFAST), { error: { code: 500, message: 'broke' } }])
  const response = await ask(await open(nexus), nexus)
  await response.text()
  expect(sent.map(({ body }) => body.model)).toEqual([ULTRAFAST])
})

it('refuses the Ultra-fast id when the agent asks for it itself', async () => {
  const nexus = account('fireworks-nexus')
  const response = await ask(await open(nexus), nexus, { model: ULTRAFAST })
  expect(response.status).toBe(400)
  expect(sent).toEqual([])
})

it('says different when Ultra-fast was sent and the ordinary id came back', async () => {
  nexusStatus((_req, res) =>
    sendJson(res, 200, statusWindow(Date.now() + 2 * 60 * 60_000, Date.now()))
  )
  const nexus = account('fireworks-nexus')
  answer = () => sse([words(NEXUS)])
  const response = await ask(await open(nexus), nexus)
  expect(response.status).toBe(400)
  expect(await response.text()).toContain('Something else answered')
  expect((await readAnswers()).at(-1)).toMatchObject({ asked: ULTRAFAST, proof: 'different' })
})

it('goes back to the ordinary id on the next request when the drop ends in the middle of a chat', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    const now = Date.parse('2027-01-02T12:00:00Z')
    vi.setSystemTime(now)
    const end = now + 10 * 60_000
    let serverNow = now
    nexusStatus((_req, res) => sendJson(res, 200, statusWindow(end, serverNow)))
    const nexus = account('fireworks-nexus')
    const grant = await open(nexus)
    answer = () => sse([words(ULTRAFAST)])
    await (await ask(grant, nexus)).text()
    expect(sent[0].body.model).toBe(ULTRAFAST)

    vi.setSystemTime(now + 6 * 60_000)
    monotonicNow += 6 * 60_000
    serverNow = now + 6 * 60_000
    answer = () => sse([words(NEXUS)])
    await (await ask(grant, nexus, { messages: [{ role: 'user', content: 'later' }] })).text()
    expect(sent[1].body.model).toBe(NEXUS)
    const records = await readAnswers()
    expect(records[0]).toMatchObject({ asked: ULTRAFAST })
    expect(records[0].ultraFastPrice).toBeUndefined()
    expect(records[1]).toMatchObject({ asked: NEXUS })
  } finally {
    vi.useRealTimers()
  }
})

it('gives a helper agent and a title the same choice as the chat', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    const now = Date.parse('2027-01-02T12:00:00Z')
    vi.setSystemTime(now)
    const end = now + 10 * 60_000
    let serverNow = now
    nexusStatus((_req, res) => sendJson(res, 200, statusWindow(end, serverNow)))
    const nexus = account('fireworks-nexus')
    const chat = await open(nexus, 'chat-1')
    const helper = await open(nexus, 'helper-1')
    const title = await open(nexus, 'title-1')
    answer = () => sse([words(ULTRAFAST)])
    for (const [grant, content] of [
      [chat, 'chat'],
      [helper, 'helper'],
      [title, 'title']
    ] as const) {
      await (await ask(grant, nexus, { messages: [{ role: 'user', content }] })).text()
    }
    expect(sent.map(({ body }) => body.model)).toEqual([ULTRAFAST, ULTRAFAST, ULTRAFAST])

    vi.setSystemTime(now + 6 * 60_000)
    monotonicNow += 6 * 60_000
    serverNow = now + 6 * 60_000
    answer = () => sse([words(NEXUS)])
    for (const [grant, content] of [
      [chat, 'chat later'],
      [helper, 'helper later'],
      [title, 'title later']
    ] as const) {
      await (await ask(grant, nexus, { messages: [{ role: 'user', content }] })).text()
    }
    expect(sent.slice(3).map(({ body }) => body.model)).toEqual([NEXUS, NEXUS, NEXUS])
    expect(statusCalls()).toBe(2)
  } finally {
    vi.useRealTimers()
  }
})

it('does not call old window requests contradicted when a new drop began', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  try {
    const now = Date.parse('2027-01-02T12:00:00Z')
    vi.setSystemTime(now)
    const firstEnd = now + 10 * 60_000
    const secondStart = firstEnd + 60_000
    const secondEnd = secondStart + 2 * 60 * 60_000
    let second = false
    nexusStatus((_req, res) =>
      sendJson(
        res,
        200,
        second
          ? {
              featureAvailable: true,
              readTime: new Date(secondStart).toISOString(),
              activeWindow: {
                windowId: 'drop-2',
                source: 'DAILY_DRAW',
                startTime: new Date(secondStart).toISOString(),
                endTime: new Date(secondEnd).toISOString()
              }
            }
          : statusWindow(firstEnd, now)
      )
    )
    const nexus = account('fireworks-nexus')
    const grant = await open(nexus)
    answer = () => sse([words(ULTRAFAST)])
    await (await ask(grant, nexus)).text()
    expect(sent[0].body.model).toBe(ULTRAFAST)

    vi.setSystemTime(secondStart)
    monotonicNow += secondStart - now
    second = true
    await (await ask(grant, nexus, { messages: [{ role: 'user', content: 'new drop' }] })).text()
    expect(sent[1].body.model).toBe(ULTRAFAST)
    const [first] = await readAnswers()
    expect(first).toMatchObject({ asked: ULTRAFAST })
    expect(first.ultraFastPrice).toBeUndefined()
    expect(warn).not.toHaveBeenCalled()
  } finally {
    warn.mockRestore()
    vi.useRealTimers()
  }
})

it('stops in time when the computer clock is set back while a drop is on', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    const now = Date.parse('2027-01-02T12:00:00Z')
    vi.setSystemTime(now)
    const end = now + 10 * 60_000
    let serverNow = now
    nexusStatus((_req, res) => sendJson(res, 200, statusWindow(end, serverNow)))
    const nexus = account('fireworks-nexus')
    const grant = await open(nexus)
    answer = () => sse([words(ULTRAFAST)])
    await (await ask(grant, nexus)).text()
    expect(sent[0].body.model).toBe(ULTRAFAST)

    vi.setSystemTime(now - 60 * 60_000)
    monotonicNow += 6 * 60_000
    serverNow = now + 6 * 60_000
    answer = () => sse([words(NEXUS)])
    await (await ask(grant, nexus, { messages: [{ role: 'user', content: 'later' }] })).text()
    expect(sent[1].body.model).toBe(NEXUS)
  } finally {
    vi.useRealTimers()
  }
})

it('stops in time after waking from sleep even when the monotonic clock did not advance', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    const now = Date.parse('2027-01-02T12:00:00Z')
    vi.setSystemTime(now)
    const end = now + 10 * 60_000
    let serverNow = now
    nexusStatus((_req, res) => sendJson(res, 200, statusWindow(end, serverNow)))
    const nexus = account('fireworks-nexus')
    const grant = await open(nexus)
    answer = () => sse([words(ULTRAFAST)])
    await (await ask(grant, nexus)).text()
    expect(sent[0].body.model).toBe(ULTRAFAST)

    vi.setSystemTime(now + 6 * 60_000)
    monotonicNow += 1_000
    serverNow = now + 6 * 60_000
    answer = () => sse([words(NEXUS)])
    await (await ask(grant, nexus, { messages: [{ role: 'user', content: 'later' }] })).text()
    expect(sent[1].body.model).toBe(NEXUS)
  } finally {
    vi.useRealTimers()
  }
})

it('drops unverified sends after their window plus an hour', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  try {
    const now = Date.parse('2027-01-02T12:00:00Z')
    vi.setSystemTime(now)
    const end = now + 10 * 60_000
    let mode: 'on' | 'unknown' | 'off' = 'on'
    let serverNow = now
    let activeEnd = end
    nexusStatus((_req, res) => {
      if (mode === 'unknown') {
        sendJson(res, 500, { error: { message: 'busy' } })
        return
      }
      if (mode === 'off') {
        sendJson(res, 200, {
          featureAvailable: false,
          readTime: new Date(now + 3 * 60_000).toISOString()
        })
        return
      }
      sendJson(res, 200, statusWindow(activeEnd, serverNow))
    })
    const nexus = account('fireworks-nexus')
    const grant = await open(nexus)
    answer = () => sse([words(ULTRAFAST)])
    await (await ask(grant, nexus)).text()

    vi.setSystemTime(now + 2 * 60_000)
    monotonicNow += 2 * 60_000
    serverNow = now + 2 * 60_000
    mode = 'unknown'
    answer = () => sse([words(NEXUS)])
    await (await ask(grant, nexus, { messages: [{ role: 'user', content: 'unknown' }] })).text()

    vi.setSystemTime(now + 2 * 60 * 60_000)
    monotonicNow += 2 * 60 * 60_000
    mode = 'off'
    await (await ask(grant, nexus, { messages: [{ role: 'user', content: 'off' }] })).text()
    const [first] = await readAnswers()
    expect(first).toMatchObject({ asked: ULTRAFAST })
    expect(first.ultraFastPrice).toBeUndefined()
    expect(warn).not.toHaveBeenCalled()

    vi.setSystemTime(now + 2 * 60 * 60_000 + 2 * 60_000)
    monotonicNow += 2 * 60_000
    serverNow = now + 2 * 60 * 60_000 + 2 * 60_000
    activeEnd = serverNow + 2 * 60 * 60_000
    mode = 'on'
    answer = () => sse([words(ULTRAFAST)])
    await (await ask(grant, nexus, { messages: [{ role: 'user', content: 'again' }] })).text()
    expect(sent.at(-1)!.body.model).toBe(ULTRAFAST)
  } finally {
    warn.mockRestore()
    vi.useRealTimers()
  }
})

it('stops Ultra-fast for the run and charges its price when the next look says there was no drop', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  try {
    const now = Date.parse('2027-01-02T12:00:00Z')
    vi.setSystemTime(now)
    const end = now + 2 * 60 * 60_000
    let on = true
    let read = now
    nexusStatus((_req, res) =>
      sendJson(
        res,
        200,
        on
          ? statusWindow(end, read)
          : { featureAvailable: false, readTime: new Date(read).toISOString() }
      )
    )
    const nexus = account('fireworks-nexus')
    await nameAccount(nexus, 'Nexus')
    answer = () => sse([words(ULTRAFAST), { choices: [], usage }])
    const grant = await open(nexus)
    await (await ask(grant, nexus)).text()
    expect((await accountsUsage({ kind: 'days', days: 1 }))[0].usd).toBeCloseTo(ordinaryCost, 12)

    vi.setSystemTime(now + 2 * 60_000)
    read = now + 60_000
    on = false
    answer = () => sse([words(NEXUS)])
    await (await ask(grant, nexus, { messages: [{ role: 'user', content: 'again' }] })).text()
    const [first] = await readAnswers()
    expect(first).toMatchObject({ asked: ULTRAFAST, ultraFastPrice: true })
    expect((await accountsUsage({ kind: 'days', days: 1 }))[0].usd).toBeCloseTo(ultraFastCost, 12)
    const logged = warn.mock.calls.flat().join('\n')
    expect(logged).toContain('Ultra-fast')
    expect(logged).not.toContain(KEY)
    expect(logged).not.toContain(NEXUS_REMOTE_ACCOUNT)

    on = true
    read = now + 3 * 60_000
    vi.setSystemTime(now + 4 * 60_000)
    await (await ask(grant, nexus, { messages: [{ role: 'user', content: 'third' }] })).text()
    expect(sent.at(-1)!.body.model).toBe(NEXUS)
  } finally {
    warn.mockRestore()
    vi.useRealTimers()
  }
})
