// What waits for the owner at the services of their bots, of every connected computer: one read per
// computer, again after its notice. Nothing is started for it.
import { useSyncExternalStore } from 'react'
import { onBotsChanged } from '@/lib/bots-changed-window-event'
import { botHostTarget, listBotHosts } from '@/lib/bot-hosts'
import { readBots, subscribeToBotCatalog } from '@/lib/bot-catalog'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { sharedBotHostOf } from '@/runtime/hosts/shared-bot-hosts/shared-bot-host-catalog'
import type { BotServicesWaiting } from '#shared/bots/services/bot-services'
import { botHostKey } from '#shared/bots/hosts/bot-host-key'
import { createListenerSet } from '#shared/collections/listener-set'
import type { ExecutionHostId } from '#shared/execution-host/execution-host'

type Waiting = ReadonlyMap<string, BotServicesWaiting>

const listeners = createListenerSet()
const byHost = new Map<ExecutionHostId, readonly BotServicesWaiting[]>()
const asked = new Map<ExecutionHostId, number>()
let waiting: Waiting = new Map()
let stop: (() => void) | null = null
let users = 0

function publish(): void {
  waiting = new Map(
    [...byHost].flatMap(([hostId, bots]) =>
      bots.map((bot) => [botHostKey(hostId, bot.botId), bot] as const)
    )
  )
  listeners.notify()
}

async function read(hostId: ExecutionHostId): Promise<void> {
  const turn = (asked.get(hostId) ?? 0) + 1
  asked.set(hostId, turn)
  const bots = await callRuntimeRpc(botHostTarget(hostId), 'bots.services.waiting', {})
    .then((answer) => answer.bots)
    // An older host asks nothing, and one that is away tells again when it is back.
    .catch(() => [])
  if (stop && asked.get(hostId) === turn) {
    byHost.set(hostId, bots)
    publish()
  }
}

/** Each connected computer once; one that went away no longer waits here. */
function followHosts(): void {
  const now = new Set(
    listBotHosts().flatMap(({ hostId }) => (sharedBotHostOf(hostId) ? [] : [hostId]))
  )
  for (const hostId of asked.keys()) {
    if (!now.has(hostId)) {
      asked.delete(hostId)
      if (byHost.delete(hostId)) {
        publish()
      }
    }
  }
  for (const hostId of now) {
    if (!asked.has(hostId)) {
      void read(hostId)
    }
  }
}

function subscribe(listener: () => void): () => void {
  const leave = listeners.subscribe(listener)
  users += 1
  if (!stop) {
    const stopBots = subscribeToBotCatalog(followHosts)
    const stopNotices = onBotsChanged(
      (hostId) => asked.has(hostId) && void read(hostId),
      undefined,
      { kinds: ['settings', 'bot'] }
    )
    stop = () => {
      stopBots()
      stopNotices()
    }
    followHosts()
  }
  return () => {
    leave()
    users -= 1
    if (users === 0) {
      stop?.()
      stop = null
      asked.clear()
      byHost.clear()
      waiting = new Map()
    }
  }
}

export const useServicesWaiting = (): Waiting => useSyncExternalStore(subscribe, () => waiting)

/** For the sidebar: whether any bot listed here waits. */
export const useServicesWait = (): boolean =>
  useSyncExternalStore(
    subscribe,
    () => waiting.size > 0 && readBots().some((bot) => waiting.has(botHostKey(bot.hostId, bot.id)))
  )
