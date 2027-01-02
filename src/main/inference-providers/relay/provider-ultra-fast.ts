// Whether Nexus's Ultra-fast is free for an account right now, and the few requests that may use it.
import { createHash } from 'node:crypto'
import { isPlainRecord } from '#shared/validation/plain-record'
import { accountTitle, managedAccount } from '#shared/inference-providers/inference-providers'
import { readFetchResponseTextWithinLimit } from '#shared/network/fetch-response-body'
import { getMainHttpClient } from '../../network/http-client'
import { chargeUltraFastAnswers } from './provider-answer-book'
import type { ProviderFetch } from './provider-request'

export const FIREWORKS_GATEWAY_URL = 'https://api.fireworks.ai'
export const ULTRAFAST_LOOK_MS = 2 * 60_000
export const ULTRAFAST_MARGIN_MS = 5 * 60_000
export const ULTRAFAST_REST_MS = 5 * 60_000
export const ULTRAFAST_WAIT_MS = 1_200
export const ULTRAFAST_TIMEOUT_MS = 10_000
const ULTRAFAST_SEND_GRACE_MS = 60 * 60_000
const MAX_ULTRAFAST_SENDS = 64
const MAX_STATUS_BYTES = 256 * 1024

type Window = {
  id: string | null
  source: string | null
  start: number | null
  end: number
}

type Look = {
  atLocal: number
  monotonicAt: number
  readTime: number | null
  kind: 'on' | 'off' | 'unknown'
  window: Window | null
}

export type UltraSend = {
  atLocal: number
  monotonicAt: number
  atServer: number
  /** The drop under which this request was sent. */
  window: Window
  charged: boolean
}

type AccountState = {
  keyHash: string
  remoteAccountId: string | null
  look: Look | null
  lastAttemptAt: number
  lastAttemptMonotonicAt: number
  inflight: Promise<Look> | null
  inflightWaited: boolean
  banned: boolean
  restUntil: number
  sends: UltraSend[]
  logged: boolean
}

export type UltraFastDecision = { model: string; send: UltraSend } | null

export type UltraFastOptions = {
  fetch?: ProviderFetch
  baseUrl?: string
  waitMs?: number
  lookMs?: number
  restMs?: number
  timeoutMs?: number
  now?: () => number
  monotonic?: () => number
  warn?: (message: string) => void
}

const hashKey = (key: string): string => createHash('sha256').update(key).digest('base64url')

const parseTime = (value: unknown): number | null => {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value
  }
  if (typeof value !== 'string' || !value.trim()) {
    return null
  }
  const ms = Date.parse(value)
  return Number.isFinite(ms) ? ms : null
}

const field = (object: Record<string, unknown>, camel: string, snake: string): unknown =>
  object[camel] ?? object[snake]

const stringOrNull = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim().slice(0, 200) : null

const unknownLook = (atLocal: number, monotonicAt: number): Look => ({
  atLocal,
  monotonicAt,
  readTime: null,
  kind: 'unknown',
  window: null
})

const offLook = (atLocal: number, monotonicAt: number, readTime: number | null = null): Look => ({
  atLocal,
  monotonicAt,
  readTime,
  kind: 'off',
  window: null
})

function parseStatus(body: unknown, atLocal: number, monotonicAt: number): Look {
  if (!isPlainRecord(body)) {
    return unknownLook(atLocal, monotonicAt)
  }
  const readTime = parseTime(field(body, 'readTime', 'read_time'))
  if (field(body, 'featureAvailable', 'feature_available') !== true) {
    return offLook(atLocal, monotonicAt, readTime)
  }
  const active = field(body, 'activeWindow', 'active_window')
  if (!isPlainRecord(active)) {
    return offLook(atLocal, monotonicAt, readTime)
  }
  const end = parseTime(field(active, 'endTime', 'end_time'))
  if (readTime === null || end === null) {
    return unknownLook(atLocal, monotonicAt)
  }
  const window: Window = {
    id: stringOrNull(field(active, 'windowId', 'window_id')),
    source: stringOrNull(active.source),
    start: parseTime(field(active, 'startTime', 'start_time')),
    end
  }
  const usable = end - ULTRAFAST_MARGIN_MS > readTime
  return { atLocal, monotonicAt, readTime, kind: usable ? 'on' : 'off', window }
}

async function fetchWithin(
  fetch: ProviderFetch,
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response | null> {
  const controller = new AbortController()
  let timer: NodeJS.Timeout | undefined
  const timedOut = new Promise<null>((resolve) => {
    timer = setTimeout(() => {
      controller.abort()
      resolve(null)
    }, timeoutMs)
  })
  try {
    return await Promise.race([fetch(url, { ...init, signal: controller.signal }), timedOut]).catch(
      () => null
    )
  } finally {
    clearTimeout(timer)
  }
}

export class UltraFastControl {
  private readonly states = new Map<string, AccountState>()

  constructor(private readonly deps: UltraFastOptions = {}) {}

  private now(): number {
    return (this.deps.now ?? Date.now)()
  }

  private monotonic(): number {
    return (this.deps.monotonic ?? (() => performance.now()))()
  }

  private elapsed(atLocal: number, monotonicAt: number, now: number, monotonic: number): number {
    return Math.max(0, now - atLocal, monotonic - monotonicAt)
  }

  private fetch(): ProviderFetch {
    return this.deps.fetch ?? ((url, init) => getMainHttpClient().fetch(url, init))
  }

  private stateFor(accountId: string, key: string): AccountState {
    const keyHash = hashKey(key)
    const existing = this.states.get(accountId)
    if (existing?.keyHash === keyHash) {
      return existing
    }
    const fresh: AccountState = {
      keyHash,
      remoteAccountId: null,
      look: null,
      lastAttemptAt: 0,
      lastAttemptMonotonicAt: 0,
      inflight: null,
      inflightWaited: false,
      banned: false,
      restUntil: 0,
      sends: [],
      logged: false
    }
    this.states.set(accountId, fresh)
    return fresh
  }

  private usableNow(state: AccountState, now = this.now(), monotonic = this.monotonic()): boolean {
    if (state.banned || now < state.restUntil) {
      return false
    }
    const { look } = state
    if (!look || look.kind !== 'on' || !look.window || look.readTime === null) {
      return false
    }
    const elapsed = this.elapsed(look.atLocal, look.monotonicAt, now, monotonic)
    return look.window.end - ULTRAFAST_MARGIN_MS > look.readTime + elapsed
  }

  /** The drop's end on this computer's clock, while Ultra-fast may be used. */
  until(accountId: string, now = this.now()): number | null {
    const state = this.states.get(accountId)
    if (!state) {
      return null
    }
    this.pruneSends(state, now, this.monotonic())
    if (!this.usableNow(state, now)) {
      return null
    }
    const look = state.look!
    return look.window!.end + (look.atLocal - look.readTime!)
  }

  private stale(state: AccountState, now: number, monotonic: number): boolean {
    return (
      this.elapsed(state.lastAttemptAt, state.lastAttemptMonotonicAt, now, monotonic) >=
      (this.deps.lookMs ?? ULTRAFAST_LOOK_MS)
    )
  }

  private pruneSends(state: AccountState, now: number, monotonic: number): void {
    if (state.sends.length === 0) {
      return
    }
    state.sends = state.sends.filter((send) => {
      const elapsed = this.elapsed(send.atLocal, send.monotonicAt, now, monotonic)
      return send.atServer + elapsed <= send.window.end + ULTRAFAST_SEND_GRACE_MS
    })
    if (state.sends.length > MAX_ULTRAFAST_SENDS) {
      state.sends = state.sends.slice(-MAX_ULTRAFAST_SENDS)
    }
  }

  private async waitFor(state: AccountState, waitMs: number): Promise<boolean> {
    const inflight = state.inflight
    if (!inflight || waitMs <= 0) {
      return true
    }
    let timer: NodeJS.Timeout | undefined
    const timeout = new Promise<'timeout'>((resolve) => {
      timer = setTimeout(() => resolve('timeout'), waitMs)
    })
    try {
      const result = await Promise.race([inflight.then(() => 'done' as const), timeout])
      return result === 'timeout'
    } finally {
      clearTimeout(timer)
    }
  }

  private startLook(accountId: string, state: AccountState, key: string): void {
    state.lastAttemptAt = this.now()
    state.lastAttemptMonotonicAt = this.monotonic()
    state.inflightWaited = false
    const promise = this.lookNow(state, key)
      .catch((): Look => unknownLook(this.now(), this.monotonic()))
      .then((look) => {
        this.applyLook(accountId, state, look)
        state.inflight = null
        state.lastAttemptAt = this.now()
        state.lastAttemptMonotonicAt = this.monotonic()
        return look
      })
    state.inflight = promise
  }

  private async lookNow(state: AccountState, key: string): Promise<Look> {
    const base = this.deps.baseUrl ?? FIREWORKS_GATEWAY_URL
    const timeoutMs = this.deps.timeoutMs ?? ULTRAFAST_TIMEOUT_MS
    const fetch = this.fetch()
    const headers = { authorization: `Bearer ${key}`, accept: 'application/json' }
    let remote = state.remoteAccountId
    if (!remote) {
      const verified = await fetchWithin(
        fetch,
        `${base}/verifyApiKey`,
        { method: 'GET', headers, redirect: 'error' },
        timeoutMs
      )
      if (!verified?.ok) {
        await verified?.body?.cancel().catch(() => undefined)
        return unknownLook(this.now(), this.monotonic())
      }
      const said =
        verified.headers
          .get('x-fireworks-account-id')
          ?.trim()
          .replace(/^accounts\//, '') ?? ''
      await verified.body?.cancel().catch(() => undefined)
      if (!said) {
        return unknownLook(this.now(), this.monotonic())
      }
      remote = said
      state.remoteAccountId = remote
    }
    const response = await fetchWithin(
      fetch,
      `${base}/v1/accounts/${encodeURIComponent(remote)}/nexusUltrafastStatus`,
      { method: 'GET', headers, redirect: 'error' },
      timeoutMs
    )
    if (!response) {
      return unknownLook(this.now(), this.monotonic())
    }
    if (response.status === 401 || response.status === 403) {
      state.remoteAccountId = null
    }
    if (response.status >= 400 && response.status < 500 && response.status !== 429) {
      await response.body?.cancel().catch(() => undefined)
      return offLook(this.now(), this.monotonic())
    }
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined)
      return unknownLook(this.now(), this.monotonic())
    }
    const text = await readFetchResponseTextWithinLimit(response, MAX_STATUS_BYTES).catch(
      () => null
    )
    if (text === null) {
      return unknownLook(this.now(), this.monotonic())
    }
    try {
      return parseStatus(JSON.parse(text), this.now(), this.monotonic())
    } catch {
      return unknownLook(this.now(), this.monotonic())
    }
  }

  private sameWindow(one: Window, two: Window): boolean {
    if (one.id && two.id) {
      return one.id === two.id
    }
    return one.end === two.end && one.start === two.start
  }

  private verdict(
    look: Look,
    send: UltraSend,
    now: number,
    monotonic: number
  ): 'covered' | 'contradicted' | 'pending' {
    const own = send.window
    if (look.window) {
      if (this.sameWindow(own, look.window)) {
        return 'covered'
      }
      // A new drop after the old one ended says nothing about the old window's requests.
      if (look.window.start !== null && look.window.start >= own.end) {
        return 'covered'
      }
      if (look.window.start === null || send.atServer >= look.window.start) {
        return send.atServer <= look.window.end ? 'covered' : 'contradicted'
      }
      return 'contradicted'
    }
    if (look.kind === 'unknown') {
      return 'pending'
    }
    if (look.readTime !== null) {
      return look.readTime >= own.end ? 'covered' : 'contradicted'
    }
    const elapsed = this.elapsed(send.atLocal, send.monotonicAt, now, monotonic)
    return send.atServer + elapsed >= own.end ? 'covered' : 'contradicted'
  }

  private applyLook(accountId: string, state: AccountState, look: Look): void {
    const now = this.now()
    const monotonic = this.monotonic()
    this.pruneSends(state, now, monotonic)
    if (state.sends.length > 0) {
      const pending: UltraSend[] = []
      const contradicted: UltraSend[] = []
      for (const send of state.sends) {
        const verdict = this.verdict(look, send, now, monotonic)
        if (verdict === 'covered') {
          continue
        }
        if (verdict === 'contradicted') {
          send.charged = true
          contradicted.push(send)
        } else {
          pending.push(send)
        }
      }
      state.sends = pending
      if (contradicted.length > 0) {
        state.banned = true
        state.restUntil = 0
        const from = Math.min(...contradicted.map(({ atLocal }) => atLocal))
        const to = Math.max(now, ...contradicted.map(({ atLocal }) => atLocal))
        const account = managedAccount(accountId)
        const ultraFast = account?.provider.managed.ultraFast
        if (ultraFast) {
          void chargeUltraFastAnswers(accountId, ultraFast.id, from, to).catch(() => undefined)
        }
        if (!state.logged) {
          state.logged = true
          const title = account ? accountTitle(account) : 'Fireworks Nexus'
          const warn = this.deps.warn ?? ((message: string) => console.warn(message))
          warn(
            `[inference-providers] ${title}: Ultra-fast was used while no drop was on. Those requests are counted at the Ultra-fast price, and Ultra-fast stays off for this account until Bloom starts again.`
          )
        }
      }
    }
    state.look = look
  }

  private async usable(
    accountId: string,
    key: string,
    waitMs: number
  ): Promise<{ state: AccountState; usable: boolean }> {
    const state = this.stateFor(accountId, key)
    const now = this.now()
    const monotonic = this.monotonic()
    this.pruneSends(state, now, monotonic)
    if (state.banned || now < state.restUntil) {
      return { state, usable: false }
    }
    if (!state.inflight && this.stale(state, now, monotonic)) {
      this.startLook(accountId, state, key)
    }
    if (state.inflight) {
      if (state.inflightWaited) {
        return { state, usable: false }
      }
      const timedOut = await this.waitFor(state, waitMs)
      if (timedOut) {
        state.inflightWaited = true
        return { state, usable: false }
      }
    }
    return { state, usable: this.usableNow(state, this.now(), this.monotonic()) }
  }

  /** The model id for this request, or null for the ordinary one. */
  async decide(
    accountId: string,
    provider: { managed: { ultraFast?: { id: string } } },
    key: string,
    waitMs = this.deps.waitMs ?? ULTRAFAST_WAIT_MS
  ): Promise<UltraFastDecision> {
    const ultraFast = provider.managed.ultraFast
    if (!ultraFast) {
      return null
    }
    const { state, usable } = await this.usable(accountId, key, waitMs)
    if (!usable || !state.look?.window || state.look.readTime === null) {
      return null
    }
    const now = this.now()
    const monotonic = this.monotonic()
    const send: UltraSend = {
      atLocal: now,
      monotonicAt: monotonic,
      atServer:
        state.look.readTime +
        this.elapsed(state.look.atLocal, state.look.monotonicAt, now, monotonic),
      window: state.look.window,
      charged: false
    }
    state.sends.push(send)
    this.pruneSends(state, now, monotonic)
    return { model: ultraFast.id, send }
  }

  /** A refusal before any answer: the request goes once to the ordinary id, and Ultra-fast rests. */
  noteFailure(accountId: string, key: string, send: UltraSend): void {
    const state = this.stateFor(accountId, key)
    state.sends = state.sends.filter((each) => each !== send)
    state.restUntil = this.now() + (this.deps.restMs ?? ULTRAFAST_REST_MS)
  }

  /** For Settings: looks if stale, then answers with the drop's end while it may be used. */
  async checkForSettings(
    accountId: string,
    key: string,
    waitMs = ULTRAFAST_WAIT_MS
  ): Promise<number | null> {
    const state = this.stateFor(accountId, key)
    const now = this.now()
    const monotonic = this.monotonic()
    this.pruneSends(state, now, monotonic)
    if (state.banned || now < state.restUntil) {
      return null
    }
    if (!state.inflight && this.stale(state, now, monotonic)) {
      this.startLook(accountId, state, key)
    }
    if (state.inflight) {
      if (state.inflightWaited) {
        return null
      }
      const timedOut = await this.waitFor(state, waitMs)
      if (timedOut) {
        state.inflightWaited = true
        return null
      }
    }
    return this.until(accountId)
  }
}
