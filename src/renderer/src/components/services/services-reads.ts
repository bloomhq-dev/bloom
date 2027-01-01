// What each bot may do with each service, read from the computer that runs it, while the page is open.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { callBotRpc } from '@/lib/bot-hosts'
import { onBotsChanged } from '@/lib/bots-changed-window-event'
import type { Bot } from '#shared/bot-types'
import { botHostKey } from '#shared/bots/hosts/bot-host-key'
import type { BotServicesView } from '#shared/bots/services/bot-services'
import { isMethodUnknown } from '#shared/older-versions/hosts-before'
import type { BotServicesChangeParams } from '#shared/rpc-contract/bots-services-params'

export type BotServicesRead = {
  bot: Bot
  /** `old`: the Bloom on its computer does not know the choice yet. */
  state: 'reading' | 'read' | 'old' | 'failed'
  view: BotServicesView | null
}
type Known = Pick<BotServicesRead, 'state' | 'view'>
/** One of `BotServicesChange`, without the bot it is for. */
type WithoutBot<Change> = Change extends unknown ? Omit<Change, 'botId'> : never
export type ServiceChange = WithoutBot<BotServicesChangeParams>

const READING: Known = { state: 'reading', view: null }
export const keyOfBot = (bot: Pick<Bot, 'id' | 'hostId'>): string => botHostKey(bot.hostId, bot.id)

/** What the owner set up in an agent of theirs on a computer; null when it could not be read. */
export type OwnerNames = BotServicesView['owner']['names'] | null
export const ownerAgentKey = (bot: Pick<Bot, 'hostId' | 'agent'>): string =>
  botHostKey(bot.hostId, bot.agent)

export function useServicesReads(bots: readonly Bot[]): {
  reads: BotServicesRead[]
  /** By `ownerAgentKey`; absent while it is read. */
  ownerNames: Readonly<Record<string, OwnerNames>>
  change: (bot: Bot, change: ServiceChange) => Promise<void>
} {
  const [known, setKnown] = useState<Readonly<Record<string, Known>>>({})
  const [ownerNames, setOwnerNames] = useState<Readonly<Record<string, OwnerNames>>>({})
  const latest = useRef(bots)
  const turns = useRef(new Map<string, number>())
  useEffect(() => {
    latest.current = bots
  })
  const take = useCallback((bot: Bot, work: Promise<BotServicesView>): Promise<void> => {
    const key = keyOfBot(bot)
    const turn = (turns.current.get(key) ?? 0) + 1
    turns.current.set(key, turn)
    const put = (next: (before: Known) => Known): void => {
      if (turns.current.get(key) === turn) {
        setKnown((all) => ({ ...all, [key]: next(all[key] ?? READING) }))
      }
    }
    return work.then(
      (view) => put(() => ({ state: 'read', view })),
      (error: unknown) =>
        put((before) =>
          isMethodUnknown(error)
            ? { state: 'old', view: null }
            : { state: before.view ? 'read' : 'failed', view: before.view }
        )
    )
  }, [])
  const read = useCallback(
    (bot: Bot) => take(bot, callBotRpc(bot, 'bots.services.list', { botId: bot.id })),
    [take]
  )
  const keys = bots.map(keyOfBot).join('\n')
  useEffect(() => {
    // The names come from starting the owner's agent, so one bot asks for each agent on a computer.
    const asked = new Set<string>()
    for (const bot of latest.current) {
      const agent = ownerAgentKey(bot)
      const list = read(bot)
      if (!asked.has(agent)) {
        asked.add(agent)
        void list
          .then(() => callBotRpc(bot, 'bots.services.list', { botId: bot.id, owner: true }))
          .then(({ owner }) => owner.names ?? null)
          .catch(() => null)
          .then((names) => setOwnerNames((all) => ({ ...all, [agent]: names })))
      }
    }
    return onBotsChanged(
      (hostId, scope) => {
        for (const bot of latest.current) {
          if (bot.hostId === hostId && (!scope?.botIds || scope.botIds.includes(bot.id))) {
            void read(bot)
          }
        }
      },
      undefined,
      { kinds: ['settings'] }
    )
  }, [keys, read])
  const change = useCallback(
    (bot: Bot, what: ServiceChange) => {
      const call = callBotRpc(bot, 'bots.services.change', { ...what, botId: bot.id })
      void take(bot, call)
      return call.then(() => undefined)
    },
    [take]
  )
  const reads = useMemo(
    () => bots.map((bot) => ({ bot, ...(known[keyOfBot(bot)] ?? READING) })),
    [bots, known]
  )
  return { reads, ownerNames, change }
}
