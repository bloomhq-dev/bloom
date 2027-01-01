import { createHash } from 'node:crypto'
import type {
  ProviderRateLimits,
  RouterPlusAccount,
  RouterPlusModelUsage
} from '#shared/agent-usage/rate-limits/rate-limit-types'
import { withoutResetWindows } from '#shared/agent-usage/rate-limits/without-reset-windows'
import { providerDisabledUsageSnapshot } from '../disabled-usage-snapshot'
import { LONG_STALE_THRESHOLD_MS, STALE_THRESHOLD_MS } from '../service-types'
import type { RouterPlusKeySource } from '../../providers/routerplus/routerplus-opencode-accounts'
import { readRouterPlusModelUsage } from './routerplus-model-usage-reader'
import type { SiblingProviderHost } from './sibling-provider-host'

type Read = { reading: ProviderRateLimits; providerIds: string[]; force: boolean }

type Task = {
  promise: Promise<Read | null>
  abort: () => void
  /** Puts the earlier reading back when a stopped cycle left the slot loading. */
  restore: () => void
  resolve: (read: Read | null) => ProviderRateLimits | null
}

/** What one key last answered; only in memory, by a hash of the key. */
type KeyMemory = { account: RouterPlusAccount | null; holdUntil: number }

/** Numbers of a key stay with their time through a passing failure, never beside a refused key. */
export function keepEarlierRouterPlusAccount(
  fresh: RouterPlusAccount,
  earlier: RouterPlusAccount | null,
  now: number
): RouterPlusAccount {
  const passing = ['network', 'server', 'parse', 'rate-limited']
  const keepFor =
    fresh.failureKind === 'rate-limited' ? LONG_STALE_THRESHOLD_MS : STALE_THRESHOLD_MS
  if (
    !earlier ||
    fresh.failureKind === null ||
    !passing.includes(fresh.failureKind) ||
    now - earlier.updatedAt > keepFor
  ) {
    return fresh
  }
  const { buckets } = withoutResetWindows(
    { session: null, weekly: null, buckets: earlier.limits },
    now
  )
  return { ...earlier, limits: buckets ?? [], failureKind: fresh.failureKind }
}

export class RouterPlusUsage {
  private readonly keys = new Map<string, KeyMemory>()

  constructor(
    private readonly host: Pick<
      SiblingProviderHost,
      | 'currentState'
      | 'isProviderUsageEnabled'
      | 'providerUsageAbortSignal'
      | 'trackActiveFailureStreak'
      | 'updateState'
      | 'withFetchingStatus'
    >
  ) {}

  /** Starts RouterPlus's part of a full cycle; the cycle applies what `resolve` returns. */
  start(signal: AbortSignal, options?: { force?: boolean }): Task {
    const providerSignal = this.host.providerUsageAbortSignal('routerplus')
    const cycle = new AbortController()
    const before = this.host.currentState().routerPlus
    const enabled = this.host.isProviderUsageEnabled('routerplus')
    if (!enabled) {
      const disabled = providerDisabledUsageSnapshot('routerplus')
      if (disabled !== before) {
        this.apply(disabled)
      }
    }
    return {
      promise: enabled
        ? this.read(
            AbortSignal.any([signal, providerSignal, cycle.signal]),
            options?.force === true
          ).catch(() => null)
        : Promise.resolve(null),
      abort: () => cycle.abort(),
      restore: () => {
        if (this.host.currentState().routerPlus?.status === 'fetching') {
          this.apply(before)
        }
      },
      resolve: (read) => {
        if (!this.host.isProviderUsageEnabled('routerplus')) {
          return providerDisabledUsageSnapshot('routerplus')
        }
        return read && !providerSignal.aborted ? this.settle(read) : this.withoutLoading(before)
      }
    }
  }

  async runCycle(signal: AbortSignal, options?: { force?: boolean }): Promise<void> {
    const providerSignal = this.host.providerUsageAbortSignal('routerplus')
    const cancelled = (): boolean =>
      signal.aborted ||
      (!options?.force &&
        (providerSignal.aborted || !this.host.isProviderUsageEnabled('routerplus')))
    if (cancelled()) {
      return
    }
    const before = this.host.currentState().routerPlus
    const read = await this.read(
      options?.force ? signal : AbortSignal.any([signal, providerSignal]),
      options?.force === true
    ).catch(() => null)
    this.apply(read && !cancelled() ? this.settle(read) : this.withoutLoading(before))
  }

  private async read(signal: AbortSignal, force: boolean): Promise<Read | null> {
    const { readRouterPlusKeySources } =
      await import('../../providers/routerplus/routerplus-opencode-accounts')
    const sources = await readRouterPlusKeySources()
    if (signal.aborted) {
      return null
    }
    const previous = this.host.currentState().routerPlus
    if (sources.length > 0) {
      this.apply(this.host.withFetchingStatus(previous, 'routerplus'))
    }
    const { routerPlusRateLimits } = await import('../../providers/routerplus/routerplus-fetcher')
    const memories = await Promise.all(
      sources.map((source) => this.readAccount(source, signal, force))
    )
    if (signal.aborted) {
      return null
    }
    // A Retry-After of another key must not hold the row's own account back.
    const holdUntil = memories[0]?.holdUntil ?? 0
    return {
      reading: routerPlusRateLimits(
        memories.map(({ account }) => account),
        previous?.routerPlus?.usage ?? { state: 'not-read' },
        holdUntil > Date.now() ? holdUntil : null
      ),
      providerIds: sources.map(({ providerId }) => providerId),
      force
    }
  }

  private async readAccount(
    source: RouterPlusKeySource,
    signal: AbortSignal,
    force: boolean
  ): Promise<{ account: RouterPlusAccount; holdUntil: number }> {
    const hash = createHash('sha256')
      .update(source.apiKey ?? '')
      .digest('hex')
    const earlier = source.apiKey ? this.keys.get(hash) : undefined
    const now = Date.now()
    if (!force && earlier?.account && earlier.holdUntil > now) {
      return { account: earlier.account, holdUntil: earlier.holdUntil }
    }
    const { fetchRouterPlusAccount } = await import('../../providers/routerplus/routerplus-fetcher')
    const { account: fresh, retryAtMs } = await fetchRouterPlusAccount(source, signal)
    const account = keepEarlierRouterPlusAccount(fresh, earlier?.account ?? null, Date.now())
    const memory = { account, holdUntil: retryAtMs ?? 0 }
    if (source.apiKey && !signal.aborted) {
      this.keys.set(hash, memory)
    }
    return memory
  }

  private settle({ reading, providerIds, force }: Read): ProviderRateLimits {
    this.host.trackActiveFailureStreak('routerplus', reading)
    if (providerIds.length > 0) {
      // OpenCode's database can be large; the limits never wait for it.
      void readRouterPlusModelUsage(providerIds, force).then(
        (usage) => this.applyModelUsage(usage),
        () => undefined
      )
    }
    return reading
  }

  private applyModelUsage(usage: RouterPlusModelUsage): void {
    const current = this.host.currentState().routerPlus
    if (!current?.routerPlus || !this.host.isProviderUsageEnabled('routerplus')) {
      return
    }
    if (JSON.stringify(current.routerPlus.usage) !== JSON.stringify(usage)) {
      this.apply({ ...current, routerPlus: { ...current.routerPlus, usage } })
    }
  }

  private withoutLoading(before: ProviderRateLimits | null): ProviderRateLimits | null {
    const current = this.host.currentState().routerPlus
    return current?.status === 'fetching' ? before : current
  }

  private apply(routerPlus: ProviderRateLimits | null): void {
    this.host.updateState({ ...this.host.currentState(), routerPlus })
  }
}
