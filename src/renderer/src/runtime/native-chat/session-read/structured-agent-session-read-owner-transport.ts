import type { AgentProviderSessionMetadata } from '../../../../../shared/agent-session/lifecycle/agent-session-resume'
import { runChatReadListener, tellChatReadListeners } from './chat-read-listener-guard'
import { startStructuredAgentSessionReadTransport } from './structured-agent-session-read-transport'
import { nativeChatShowsPromptSuggestions } from '../../../../../shared/native-chat/settings/native-chat-appearance-settings'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { StructuredAgentSessionAction } from '../../../../../shared/agent-session/view/live-read/structured-agent-session-reducer'
import type { createReadOwnerCommandCredit } from './structured-agent-session-read-owner-command-credit'
import {
  createStructuredAgentSessionReadHydrate,
  lacksRestOfFirstPage
} from './structured-agent-session-read-hydrate'
import type { NativeChatOlderPageResult } from './native-chat-pagination'
import type { createStructuredAgentSessionPRLinkObserver } from './structured-agent-session-pr-link-observer'
import { warmWorkerDockFeed } from '@/runtime/native-chat/orchestration/warm-worker-dock-feed'
import type { createReadOwnerReplyTextInterest } from './structured-agent-session-reply-text-interest'
import type {
  StructuredAgentSessionReadEffects,
  StructuredAgentSessionReadSnapshot
} from './structured-agent-session-read-owner-contract'

export function createReadOwnerTransport(
  target: RuntimeClientTarget | null,
  sessionId: string,
  {
    getSnapshot,
    getReplyTextInterest,
    apply,
    waitForStaging,
    setProviderSession,
    commandListeners,
    observePRLinks,
    commandCredit,
    invalidateOlderPages,
    shareOlderPage
  }: {
    getSnapshot: () => StructuredAgentSessionReadSnapshot
    getReplyTextInterest: () => ReturnType<typeof createReadOwnerReplyTextInterest>
    apply: (action: StructuredAgentSessionAction) => void
    waitForStaging: (ready: Promise<void> | null) => void
    setProviderSession: (providerSession: AgentProviderSessionMetadata | undefined) => void
    commandListeners: ReadonlySet<() => void>
    observePRLinks: ReturnType<typeof createStructuredAgentSessionPRLinkObserver>
    commandCredit: ReturnType<typeof createReadOwnerCommandCredit>
    invalidateOlderPages: () => void
    shareOlderPage: (page: Promise<NativeChatOlderPageResult>, shouldStop: () => boolean) => void
  }
) {
  let stopActiveRun: (() => void) | null = null
  let flushActiveRun: (() => void) | null = null
  let transcriptShown = false
  let warmDock: { source: string; prefix: string; release: () => void } | null = null
  const releaseWarmDock = (): void => {
    if (!warmDock) {
      return
    }
    warmDock.release()
    warmDock = null
  }
  const observeWorkerDock = (): void => {
    const presence = getSnapshot().state.backgroundTasks?.workerDock
    if (!target || !presence?.open || !transcriptShown) {
      releaseWarmDock()
      return
    }
    if (
      warmDock &&
      (presence.revision === warmDock.source || presence.revision.startsWith(warmDock.prefix))
    ) {
      return
    }
    releaseWarmDock()
    const colon = presence.revision.indexOf(':')
    const source = colon === -1 ? presence.revision : presence.revision.slice(0, colon)
    const warm = warmWorkerDockFeed(target, sessionId, presence)
    warmDock = { source, prefix: `${source}:`, release: warm.release }
    waitForStaging(warm.answered)
  }
  const retiredHistoryRead = (): boolean => true
  let captureActiveHistoryReadGuard = (): (() => boolean) => retiredHistoryRead
  const { hydrate, readRest } = createStructuredAgentSessionReadHydrate({
    target,
    sessionId,
    getState: () => getSnapshot().state,
    apply,
    setProviderSession
  })

  /** Each start and stop: what an earlier run still waits for then lands nowhere. */
  let run = 0
  let aheadGeneration = 0
  let ahead: Promise<void> | null = null
  /** Reads the first look before anyone opens the chat; an open meanwhile waits for it. */
  const readAhead = (wholePage: boolean): Promise<void> => {
    const generation = aheadGeneration
    ahead ??= hydrate(() => generation !== aheadGeneration, wholePage)
      // Nobody asked to see this chat yet; opening it asks again and says what is wrong.
      .catch(() => undefined)
      .finally(() => {
        ahead = null
      })
    return ahead
  }

  const start = (effects: StructuredAgentSessionReadEffects): void => {
    if (!target) {
      return
    }
    if (getSnapshot().state.epoch === null) {
      apply({ type: 'loading' })
    }
    const thisRun = ++run
    const stopped = (): boolean => thisRun !== run
    const fillFirstPage = (): void => {
      if (!stopped() && lacksRestOfFirstPage(getSnapshot().state)) {
        shareOlderPage(readRest(stopped), stopped)
      }
    }
    const openFirst = async (shouldStop: () => boolean): Promise<void> => {
      await ahead
      if (!shouldStop() && getSnapshot().state.epoch === null) {
        await hydrate(shouldStop, effects.hasReadingPosition?.() === true)
      }
      fillFirstPage()
    }
    const replyTextInterest = getReplyTextInterest()
    transcriptShown = replyTextInterest.shown()
    const transport = startStructuredAgentSessionReadTransport({
      showsPromptSuggestions: nativeChatShowsPromptSuggestions(effects.getState().settings),
      replyText: replyTextInterest.replyText,
      subscribeRetryNow: effects.subscribeRetryNow,
      applyRequests: apply,
      applyEvent: (event, options) => {
        const lostCommands =
          getSnapshot().state.commands != null && 'commands' in event && event.commands === null
        apply({ type: 'event', event, ...options })
        if (
          event.type !== 'end' &&
          (event.commandsChanged || options?.opensSubscription || lostCommands)
        ) {
          tellChatReadListeners('commands', commandListeners)
        }
        runChatReadListener('pr-links', () => observePRLinks(event, effects.getState))
        runChatReadListener('worker-dock', observeWorkerDock)
      },
      applyError: (message, refusal) => {
        // After loading, transport failures retain history while retrying; host refusals are explicit answers to show.
        if (getSnapshot().state.epoch !== null && refusal === undefined) {
          return
        }
        apply({ type: 'error', message, refusal })
      },
      getCursor: () => getSnapshot().state.cursor,
      ...commandCredit.forRun(),
      onHistoryReadInvalidated: invalidateOlderPages,
      hydrate: getSnapshot().state.epoch === null ? openFirst : undefined,
      sessionId,
      target
    })
    if (getSnapshot().state.epoch !== null) {
      fillFirstPage()
    }
    const stopReaderWatch = replyTextInterest.replyText.subscribe(() => {
      transcriptShown = replyTextInterest.shown()
      observeWorkerDock()
    })
    captureActiveHistoryReadGuard = transport.captureHistoryReadGuard
    flushActiveRun = transport.flush
    stopActiveRun = () => {
      run += 1
      captureActiveHistoryReadGuard = () => retiredHistoryRead
      flushActiveRun = null
      transcriptShown = false
      stopReaderWatch()
      transport.dispose()
      releaseWarmDock()
      stopActiveRun = null
      commandCredit.lost()
    }
  }

  return {
    readAhead,
    dropAhead: () => {
      aheadGeneration += 1
    },
    start,
    stop: () => stopActiveRun?.(),
    flushPending: () => flushActiveRun?.(),
    captureHistoryReadGuard: () => captureActiveHistoryReadGuard()
  }
}
