// What an item's hover card says of the workers on it: the one that asks, or the one that spoke last of
// those at work. Finished ones stand in the item itself.
import { useCallback, useEffect, useRef, useState } from 'react'
import { botTarget } from '@/lib/bot-hosts'
import { useShallow } from '@/store/shallow'
import type { AppState } from '@/store/types'
import { useAppStoreKeyWhen } from '@/store/use-app-store-keys'
import { chatPaneKeySessionId } from '#shared/agent-session/view/chat-pane-address'
import type { AgentStatusEntry } from '#shared/agent-status/contracts/agent-status-types'
import type { Bot } from '#shared/bot-types'
import { botItemWorkerRow } from '#shared/bots/items/bot-item-link-rows'
import { ChatCardBody, LastMessage, TerminalCardBody } from '../../answer-card/AgentCardBody'
import { PlaceLine } from '../../answer-card/ServerSign'
import { statusOfDispatch } from '../../answer-card/status-of-dispatch'
import { useWorkerPlace } from '../../answer-card/use-worker-place'
import { lastStatusMessage, rawStatusMessage } from '../../answer-card/worker-last-message'
import { useWorkerServer } from '../../answer-card/worker-server'
import { useWorkerChatTarget } from '../../answer-card/WorkerCard'
import { WorkerCardStateLine } from '../../answer-card/WorkerCardStateLine'
import { botChatTreeWorkerOpen } from '../../chat-tree/BotChatTreeWorkerRow'
import { itemWorkerDispatch, ownWorkerStatus, type ItemWorker } from './item-card-workers'

const NO_STATUSES: (AgentStatusEntry | undefined)[] = []

function statusOfWorker(
  worker: ItemWorker,
  statuses: AppState['agentStatusByPaneKey']
): AgentStatusEntry | undefined {
  if (worker.paneKey) {
    return ownWorkerStatus(worker, statuses.get(worker.paneKey))
  }
  // A paired server's worker: the bot's host has no pane of it, its own server's status names its work.
  const isOpen = worker.state === 'working' || worker.state === 'unknown'
  return worker.hostEnvironmentId && isOpen
    ? statusOfDispatch(statuses, itemWorkerDispatch(worker))
    : undefined
}

/** What each worker of an item reports now, by its place in `workers`. */
export function useItemWorkerStatuses(
  workers: readonly ItemWorker[]
): readonly (AgentStatusEntry | undefined)[] {
  return useAppStoreKeyWhen(
    workers.length > 0,
    'agentStatusByPaneKey',
    useShallow(
      useCallback(
        (statuses: AppState['agentStatusByPaneKey']) =>
          workers.map((worker) => statusOfWorker(worker, statuses)),
        [workers]
      )
    ),
    NO_STATUSES
  )
}

/** Of the workers at `places`, the one that spoke last. A status is also renewed without new words, so
 *  its time decides only until one of them says something while the card is open. */
export function useLastToSpeak(
  workers: readonly ItemWorker[],
  statuses: readonly (AgentStatusEntry | undefined)[],
  places: readonly number[]
): number {
  const heard = useRef(new Map<string, string>())
  const [speaker, setSpeaker] = useState<string | null>(null)
  useEffect(() => {
    for (const at of places) {
      const ref = workers[at]?.ref
      const status = statuses[at]
      const words = status ? rawStatusMessage(status) : ''
      if (!ref || !words) {
        continue
      }
      const before = heard.current.get(ref)
      heard.current.set(ref, words)
      if (before !== undefined && before !== words) {
        setSpeaker(ref)
      }
    }
  }, [places, statuses, workers])
  const spoke = places.find((at) => workers[at]?.ref === speaker)
  const saidAt = (at: number): number => {
    const status = statuses[at]
    return status && rawStatusMessage(status) ? status.updatedAt : 0
  }
  return spoke ?? places.toSorted((a, b) => saidAt(b) - saidAt(a))[0] ?? -1
}

export function BotItemCardNews({
  bot,
  worker,
  status,
  asks,
  showsPlace,
  stateLine,
  onClose
}: {
  bot: Bot
  worker: ItemWorker
  status: AgentStatusEntry | undefined
  asks: boolean
  /** Where it runs says nothing of the others, so only of a worker alone. */
  showsPlace: boolean
  /** Stands over its words, unless it asks something. */
  stateLine: React.ReactNode
  onClose: () => void
}): React.JSX.Element {
  const { hostEnvironmentId, host, report, reason } = worker
  const paneKey = status?.paneKey ?? worker.paneKey
  const sessionId = paneKey ? chatPaneKeySessionId(paneKey) : null
  const elsewhere = useWorkerChatTarget(paneKey, status?.worktreeId)
  const target = hostEnvironmentId ? elsewhere : botTarget(bot)
  const place = useWorkerPlace({
    ownHostId: bot.hostId,
    hostEnvironmentId,
    hostName: host,
    worktreeId: status?.worktreeId
  })
  const server = useWorkerServer(place)
  const onOpen = (): void => {
    onClose()
    botChatTreeWorkerOpen(bot, botItemWorkerRow(worker))?.()
  }
  const head = (isAsking: boolean): React.JSX.Element => (
    <>
      {isAsking ? <WorkerCardStateLine state={{ kind: 'needs-you' }} /> : stateLine}
      {showsPlace ? (
        <PlaceLine server={server} isWorking workerHeardAt={status?.updatedAt} />
      ) : null}
    </>
  )
  const said = (status && lastStatusMessage(status)) || report?.subject || reason || ''
  return (
    <div data-item-card-news="" className="space-y-2 [&_[data-answer-card-message]]:line-clamp-3">
      {sessionId && target ? (
        <ChatCardBody
          key={sessionId}
          target={target}
          sessionId={sessionId}
          fallback={said}
          onOpenChat={onOpen}
        >
          {(now) => head(now === 'asks')}
        </ChatCardBody>
      ) : (
        <>
          {head(asks)}
          {status ? (
            <TerminalCardBody entry={status} asks={asks} onOpen={onOpen} />
          ) : (
            <LastMessage text={said} />
          )}
        </>
      )}
    </div>
  )
}
