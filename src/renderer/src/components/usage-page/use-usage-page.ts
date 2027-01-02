import { useCallback, useEffect, useState } from 'react'
import { rememberAccountNames } from '#shared/inference-providers/inference-providers'
import { isRefusedByHost } from '#shared/older-versions/hosts-before'
import type { RateLimitState } from '#shared/agent-usage/rate-limits/rate-limit-types'
import type { RuntimeClientTarget } from '#shared/remote-runtime/host-catalog/runtime-client-target'
import type { UsagePageAnswer, UsagePagePeriod } from '#shared/usage-book/usage-page'
import { connectedUsageProviders } from '@/components/status-bar/composition/connected-usage-providers'
import { adoptRemoteRateLimits } from '@/components/status-bar/usage/owner-usage-rate-limits'
import { useMachineLabels } from '@/components/status-bar/usage/use-usage-host-options'
import {
  readOwnerAccounts,
  subscribeOwnerAccounts
} from '@/runtime/provider-accounts/observations/owner-accounts-stream'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { NO_ANSWER, withConnected, type UsageComputer } from './usage-page-model'

const READ_AGAIN_MS = 60_000
const READ_AGAIN_WHILE_FILLING_MS = 1_500
/** New work is read in the background right after the first answer. */
const SECOND_LOOK_MS = 2_500

type Heard = Pick<UsageComputer, 'state' | 'answer'>

const LOCAL = 'local'
const NOT_YET: Heard = { state: 'reading', answer: null }
/** What was last heard, so the page opens with numbers and a period already seen shows at once. */
let lastHeard: ReadonlyMap<string, Heard> = new Map()

const targetOf = (id: string): RuntimeClientTarget =>
  id === LOCAL ? { kind: 'local' } : { kind: 'environment', environmentId: id }

/** Another time was shown before: its limits are true now, its work is not of this time. */
function earlier(known: ReadonlyMap<string, Heard>, id: string): Heard {
  for (const period of ['now', 'month', 'quarter']) {
    const answer = known.get(`${period}:${id}`)?.answer
    if (answer) {
      return { state: 'reading', answer: { ...answer, rows: [] } }
    }
  }
  return NOT_YET
}

async function hear(id: string, period: UsagePagePeriod): Promise<Heard> {
  try {
    const answer: UsagePageAnswer = await callRuntimeRpc(
      targetOf(id),
      'usagePage.read',
      { period },
      { background: true }
    )
    // After a start nothing else has told this window the names of the accounts yet.
    rememberAccountNames(answer.accounts ?? [])
    return { state: 'ready', answer }
  } catch (error) {
    return { state: isRefusedByHost(error) ? 'older' : 'away', answer: null }
  }
}

/** What every server tells about its agents, from the same stream as the pop-up. */
function usePublishedLimits(ids: string): ReadonlyMap<string, RateLimitState> {
  const [published, setPublished] = useState<ReadonlyMap<string, RateLimitState>>(new Map())
  useEffect(() => {
    const servers = ids.split('\n').filter((id) => id !== LOCAL)
    const read = (): void =>
      setPublished(
        new Map(
          servers.flatMap((id): [string, RateLimitState][] => {
            const limits = readOwnerAccounts(id)?.snapshot?.rateLimits
            return limits ? [[id, adoptRemoteRateLimits(limits)]] : []
          })
        )
      )
    const stops = servers.map((id) => subscribeOwnerAccounts(id, read))
    read()
    return () => stops.forEach((stop) => stop())
  }, [ids])
  return published
}

/** Every computer answers for itself, each as soon as it can. */
export function useUsagePage(period: UsagePagePeriod): {
  computers: UsageComputer[]
  setReading: (ids: readonly string[], on: boolean) => Promise<void>
} {
  const machines = useMachineLabels()
  const rateLimits = useAppStoreKey('rateLimits')
  const settings = useAppStoreKey('settings')
  const detectedAgentIds = useAppStoreKey('detectedAgentIds')
  const [known, setKnown] = useState(lastHeard)
  const [asked, setAsked] = useState(0)
  const ids = machines.map((machine) => machine.environmentId ?? LOCAL).join('\n')
  const published = usePublishedLimits(ids)

  useEffect(() => {
    let ended = false
    const timers = new Map<string, number>()
    const follow = async (id: string, looks: number): Promise<void> => {
      const heard = await hear(id, period)
      if (ended) {
        return
      }
      const key = `${period}:${id}`
      const before = lastHeard.get(key)
      // Out of reach for a moment: what it said before still stands.
      lastHeard = new Map(lastHeard).set(
        key,
        heard.answer === null && before?.answer ? { ...before, state: heard.state } : heard
      )
      setKnown(lastHeard)
      const delay = heard.answer?.fill
        ? READ_AGAIN_WHILE_FILLING_MS
        : looks === 0 && heard.answer
          ? SECOND_LOOK_MS
          : READ_AGAIN_MS
      timers.set(
        id,
        window.setTimeout(() => void follow(id, looks + 1), delay)
      )
    }
    ids.split('\n').forEach((id) => void follow(id, 0))
    return () => {
      ended = true
      timers.forEach((timer) => window.clearTimeout(timer))
    }
  }, [ids, period, asked])

  const setReading = useCallback(async (which: readonly string[], on: boolean) => {
    await Promise.all(
      which.map((id) => callRuntimeRpc(targetOf(id), 'usagePage.setReading', { on }))
    )
    setAsked((count) => count + 1)
  }, [])

  const computers = machines.map(({ environmentId, label }): UsageComputer => {
    const id = environmentId ?? LOCAL
    const heard = known.get(`${period}:${id}`) ?? earlier(known, id)
    // The window knows the limits already, also of a server without a day-book, so those never wait.
    const limits = id === LOCAL ? rateLimits : published.get(id)
    const connected =
      limits &&
      connectedUsageProviders({
        rateLimits: limits,
        settings,
        remoteOwned: id !== LOCAL,
        isWslOwner: false,
        detectedAgentIds: id === LOCAL ? detectedAgentIds : null
      })
    return {
      id,
      name: label,
      state: heard.state,
      answer: connected ? withConnected(heard.answer ?? NO_ANSWER, connected) : heard.answer
    }
  })
  return { computers, setReading }
}
