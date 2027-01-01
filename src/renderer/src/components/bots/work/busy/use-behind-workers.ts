// The busy workers under a bot that itself stands under the one row of its server.
import { useLayoutEffect, useState } from 'react'
import { formatUiShortTimeAgo } from '@/i18n/short-time-ago'
import { useIntlLocale } from '@/i18n/use-translate'
import { useNowSnapshot } from '@/lib/window-activity/use-now'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import type { BusyWorker } from '#shared/bots/work/busy-workers'
import { toggleBehindBot } from '../../sidebar/main-bots/main-bot-choice'
import type { BehindEntry, BehindLineOf } from '../../sidebar/main-bots/use-behind-line'
import { useBotBusyWorkers } from './use-bot-busy-workers'

export type BehindWorkers = {
  open: boolean
  workers: readonly BusyWorker[]
  onToggle: () => void
}

const NOBODY: readonly BusyWorker[] = []

/** Null while it has none at work, which is no arrow. While `held`, one that finished keeps its line,
 *  so nothing moves under the pointer. */
export function useBehindWorkers(
  { entry: { id, bot, home }, state }: BehindLineOf<Extract<BehindEntry, { kind: 'bot' }>>,
  held: boolean
): BehindWorkers | null {
  const open = useAppStoreKey('botSidebarView', ({ openBehindBots }) => openBehindBots.includes(id))
  const busy = useBotBusyWorkers(state === undefined && !held ? null : bot, home)
  const [kept, setKept] = useState(NOBODY)
  const now = busy.filter(({ isOwn }) => !isOwn)
  const byKey = new Map(now.map((worker) => [worker.key, worker]))
  const before = new Set(kept.map(({ key }) => key))
  const workers = held
    ? [
        ...kept.map((worker) => byKey.get(worker.key) ?? worker),
        ...now.filter(({ key }) => !before.has(key))
      ]
    : now
  const said = JSON.stringify(workers)
  useLayoutEffect(() => setKept(JSON.parse(said)), [said])
  return workers.length > 0 ? { open, workers, onToggle: () => toggleBehindBot(id) } : null
}

/** "12m". */
export function useBusyTime({ since }: BusyWorker): string {
  const locale = useIntlLocale()
  return useNowSnapshot(30_000, (now) =>
    since === undefined ? '' : formatUiShortTimeAgo(since, locale, now)
  )
}
