import type { NativeChatMessageListProps } from './native-chat-message-list-props'
import { NativeChatComposerDetailsSlot } from './composer/controls/composer-details-slot'
import { NativeChatTranscriptViewport } from './NativeChatTranscriptViewport'
import { useNativeChatToolRunScroll as useToolRunScroll } from './viewport/scroll/native-chat-transcript-scroll-context'
import { NativeChatTranscriptColumn } from './NativeChatTranscriptColumn'
import { NativeChatLeftOffOverlay } from './viewport/new-rows/NativeChatNewRowsMarker'
import { useNativeChatLeftOff } from './viewport/new-rows/use-native-chat-left-off'
import { useNativeChatLeftOffList } from './viewport/new-rows/use-native-chat-left-off-list'
import { NativeChatLeftOffCutContext } from './viewport/new-rows/left-off-cut-context'
import { useNativeChatRowTypography } from './viewport/virtualization/use-native-chat-row-typography'
import { useNativeChatShownRows } from './conversation/slots/use-native-chat-shown-rows'
import { useMemo, useRef } from 'react'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { nativeChatShowsTurnDiffSummary } from '#shared/native-chat/settings/native-chat-appearance-settings'
import { useNativeChatTranscriptProjection } from './conversation/projection/use-native-chat-transcript-projection'
import { useNativeChatQuestionReceipts } from './conversation/projection/use-native-chat-question-receipts'
import { useNativeChatTaskListPredecessors } from './tools/use-native-chat-task-list-predecessors'
import { NativeChatLoadedMessagesContext } from './tools/tasks/native-chat-launch-call-context'
import { NativeChatDockedTaskList } from './tools/tasks/NativeChatDockedTaskList'
import { useNativeChatTurnStatus } from './conversation/turns/use-native-chat-turn-status'
import { useNativeChatHeldSettledTurns } from './messages/reasoning/NativeChatSwitchingAccountsLine'
import {
  NativeChatTranscriptItems,
  NativeChatWaitingTranscriptItems
} from './viewport/virtualization/NativeChatTranscriptItems'
import { useNativeChatTranscriptRowContext } from './conversation/slots/use-native-chat-transcript-row-context'
import {
  nativeChatLiveBarHoldsLine,
  splitNativeChatSlotsWaitingBehindLiveTurn
} from './conversation/slots/native-chat-transcript-slot-selection'
import { parentQueueSendsNext } from './conversation/slots/native-chat-transcript-input'
import { useNativeChatTranscriptSlots } from './conversation/slots/use-native-chat-transcript-slots'
import { useNativeChatStoppedCutTurn } from './conversation/slots/use-native-chat-folded-cut-turn'
import { useNativeChatTranscriptWindow } from './viewport/virtualization/use-native-chat-transcript-window'
import { nativeChatCatchUp } from './viewport/history/native-chat-catch-up'
import { useNativeChatKeptPage } from './viewport/history/use-native-chat-kept-page'
import { useNativeChatHistoryRetention } from './viewport/history/use-native-chat-history-retention'
import { useNativeChatSubagentScope } from './subagents/use-native-chat-subagent-scope'
import {
  useNativeChatSettledTurnFold,
  useNativeChatTurnFoldMotion
} from './conversation/turns/use-native-chat-turn-fold-motion'
import type { NativeChatTranscriptSlot } from './conversation/slots/native-chat-transcript-slots'
import {
  useNativeChatSideChatForkOffer,
  useNativeChatSideChatForkPointReport
} from './messages/actions/use-native-chat-side-chat'
import { useNativeChatTranscriptScroll } from './viewport/scroll/use-native-chat-transcript-scroll'
import { useNativeChatOlderHistoryAutoload } from './viewport/history/use-native-chat-older-history-autoload'
import { NativeChatOlderHistoryRow } from './viewport/history/NativeChatOlderHistoryRow'
import { useNativeChatSelectionHoldsPlace } from './viewport/history/use-native-chat-selection-holds-place'
import { useNativeChatEndStanding } from './viewport/history/use-native-chat-end-standing'
import { NativeChatLatestLoadingLine } from './viewport/history/NativeChatLatestLoadingLine'
import { useNativeChatLatestWait } from './viewport/history/use-native-chat-latest-wait'
import { useNativeChatMessageRail } from './viewport/rail/use-native-chat-message-rail'
import { NativeChatMessageRail } from './viewport/rail/NativeChatMessageRail'
import {
  useNativeChatNavigation,
  useNativeChatNavigationRequest
} from './viewport/navigation/use-native-chat-transcript-navigation'
import { useNativeChatReaderScrollInput } from './viewport/scroll/native-chat-reader-scroll-input'
import { useNativeChatMessageListHandle } from './messages/actions/use-native-chat-reveal-latest'

import { closeNativeChatTurnCard } from './turn-cards/native-chat-turn-cards'
import { NativeChatTranscriptTail } from './turn-cards/NativeChatTranscriptTail'
import { useNativeChatStepsView } from './turn-cards/use-native-chat-turn-cards'
import { useNativeChatFoldedCards } from './turn-cards/use-native-chat-folded-cards'
import { useNativeChatTurnDiffs } from './tools/diffs/use-native-chat-turn-diffs'
import { useNativeChatTurnOpenedPullRequests } from './tools/pull-requests/use-native-chat-turn-opened-pull-requests'
import { NativeChatPullRequestChangeContext } from './tools/pull-requests/NativeChatOpenedPullRequestCard'
import { useNativeChatTranscriptTail } from './conversation/slots/native-chat-transcript-tail-row'
import { useRereadWorkersOnNewRows } from './native-chat-workers-context'
import { NativeChatOpenQuestions } from './bot-items/NativeChatOpenQuestions'
import { NativeChatLiveStepScope } from './conversation/turns/NativeChatLiveClock'
import { NativeChatBotHomeScope } from './NativeChatBotHomeScope'

const NO_SLOTS: readonly NativeChatTranscriptSlot[] = []

export function NativeChatMessageList({
  ref,
  session,
  journalItems,
  journalSubmissions,
  journalLatestTurn: latestTurn,
  journalHostWork: hostWork,
  subagentRoster,
  subagentView,
  railOutline = null,
  isVisible = true,
  isWorking,
  queueSendsNext,
  expandSignal,
  workingStartedAt,
  settledTurns: journalSettledTurns,
  deliveryNotices,
  timedRows,
  awaitingInput = null,
  approvalCardText = null,
  turnActivity,
  stopping: stopRequested = false,
  runtimeContext,
  botHome,
  turnBot,
  structuredAttachments = false,
  workerChip
}: NativeChatMessageListProps): React.JSX.Element {
  const receipts = useNativeChatQuestionReceipts(journalItems)
  const settledTurns = useNativeChatHeldSettledTurns(
    journalSettledTurns,
    journalItems,
    journalSubmissions,
    latestTurn
  )
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const contentRef = useRef<HTMLDivElement | null>(null)
  const transcriptKey = `${session.agent}:${session.sessionId ?? ''}:${subagentView?.agentId ?? ''}:${session.conversationKey ?? ''}`
  const { hasMore, loadingEarlier: paging, loadEarlier } = session
  const catchUp = nativeChatCatchUp(session)
  const historyRetention = useNativeChatHistoryRetention({
    ...session,
    catchUp,
    isVisible,
    root: contentRef,
    sourceKey: `${session.agent}:${session.sessionId}`
  })

  const { messages: conversation, subagentRows } = useNativeChatTranscriptProjection(
    session,
    journalItems,
    journalSubmissions,
    latestTurn
  )
  const scope = useNativeChatSubagentScope({
    view: subagentView,
    conversation,
    subagentRows,
    roster: subagentRoster,
    journalItems,
    journalSubmissions,
    latestTurn,
    hasOlder: hasMore,
    isWorking
  })
  const { agentId: subagentId, messages, turnRows, working, rowsInOrder } = scope
  useRereadWorkersOnNewRows(journalItems?.length ?? 0)
  // Pending reads cannot page, and failed ones only by hand; recovery remounts the sentinel to recheck its range.
  const showOlderHistory =
    hasMore && (session.readPhase === 'ready' || catchUp === 'failed') && scope.pagesHistory
  const endStanding = useNativeChatEndStanding(hasMore, scope, transcriptKey)
  // Ids never change with a reply's text, so the set holds while one streams.
  const saved = turnRows.structureMessages ?? messages
  const loadedMessageIds = useMemo(() => new Set(saved.map(({ id }) => id)), [saved])
  const taskListPredecessors = useNativeChatTaskListPredecessors(messages)
  const { liveTurnKey } = turnRows
  const shown = useNativeChatShownRows(turnRows)
  const { messages: rows, turnKeys, structureMessages } = shown
  const latestTurnKey = turnKeys.findLast((key) => key !== undefined)
  const showTurnDiffs = useAppStoreKey('settings', nativeChatShowsTurnDiffSummary)
  const turns = scope.conversationTurns
  const turnDiffs = useNativeChatTurnDiffs(showTurnDiffs && !turnBot ? turns : null, rowsInOrder)
  const openedPullRequests = useNativeChatTurnOpenedPullRequests(turns, rowsInOrder)
  // The clock starts once the host has the opening message.
  const turnWorking =
    working && (liveTurnKey === undefined || deliveryNotices?.get(liveTurnKey)?.sending !== true)
  const turnStatuses = useNativeChatTurnStatus({
    turnKeys,
    liveTurnKey,
    isWorking: turnWorking,
    workingStartedAt,
    settledTurns
  })
  const {
    expandedTurnIds,
    expandTurn,
    onToggleExpandedTurn,
    turnToggleRevision,
    noteTurnToggle,
    holdingWork,
    turnChange
  } = useNativeChatTurnFoldMotion({
    scrollRef,
    transcriptKey,
    isVisible,
    isWorking: turnWorking,
    liveTurnKey,
    turnKeys,
    turnStatuses,
    reading: historyRetention.reading
  })
  const turnCards = useNativeChatStepsView() !== null
  const [foldedCards, onToggleFoldedCard] = useNativeChatFoldedCards(transcriptKey, noteTurnToggle)
  const displayWorking = working || holdingWork
  // The host's status can clear just before the turn's end arrives; the Stop its rows record holds.
  const stopping = stopRequested || (working && hostWork?.stopTaken === true)
  // Only unshown prompts need a waiting tail row; prompt cards explain their own wait.
  const tail = useNativeChatTranscriptTail(displayWorking, awaitingInput, {
    shown,
    liveTurnKey,
    deliveryNotices,
    journalSubmissions,
    inSubagent: subagentId !== null,
    agent: session.agent,
    turnStatuses
  })
  const { measureContent, typography } = useNativeChatRowTypography(contentRef, isVisible)
  const transcript = useNativeChatTranscriptSlots({
    ...turnRows,
    hasOlder: hasMore,
    agentName: session.agent,
    transcriptKey,
    readCurrent: session.readCurrent,
    journalItems,
    hostClockOffsetMs: hostWork?.hostClockOffsetMs,
    timedRows,
    typography,
    messages: rows,
    structureMessages,
    turnKeys,
    receipts,
    turnStatuses: tail.turnBars,
    turnDiffs,
    openedPullRequests: openedPullRequests.byTurn,
    expandedTurnKeys: expandedTurnIds,
    foldedCards,
    isWorking: displayWorking,
    turnEnded: holdingWork && !working,
    queueSendsNext: parentQueueSendsNext(subagentId, queueSendsNext),
    lifecycleWorking: subagentId === null && session.transcriptLifecycle?.state === 'working',
    subagentHeads: scope.heads,
    forkOffer: useNativeChatSideChatForkOffer(latestTurnKey),
    line: { ...tail, stopping, activityText: turnActivity?.text, retry: turnActivity?.retry }
  })
  useNativeChatSettledTurnFold(turnChange, transcript.quietTurnKeys)
  useNativeChatSideChatForkPointReport(transcript.forkPoint)
  // A message waiting behind the live turn draws after that turn's live activity, not inside it.
  const { slots: shownSlots, waitingSlots } = useMemo(
    () =>
      splitNativeChatSlotsWaitingBehindLiveTurn(
        transcript.slots,
        journalItems,
        stopping,
        journalSubmissions,
        { latestTurn, ...hostWork }
      ),
    [transcript.slots, journalItems, stopping, journalSubmissions, latestTurn, hostWork]
  )
  const slots = useMemo(() => closeNativeChatTurnCard(shownSlots), [shownSlots])
  // A card's live tail draws the line; only Orca's bar can hold it.
  const barLine =
    !turnCards && tail.waitingFor !== null && nativeChatLiveBarHoldsLine(slots)
      ? transcript.liveLine
      : null
  const navigationRequest = useNativeChatNavigationRequest(slots, transcriptKey, isVisible)
  const leftOff = useNativeChatLeftOff({
    session,
    journalItems,
    slots,
    waitingSlots,
    isMain: subagentId === null,
    isVisible,
    scrollRef
  })
  const transcriptWindow = useNativeChatTranscriptWindow({
    scrollRef,
    slots,
    unfoldedForFind: transcript.unfoldedForFind,
    isVisible,
    // Rail jumps, diff reveals and subagent reveals share one mutually exclusive pin.
    revealIndex: navigationRequest.revealIndex,
    newRowsMarkerIndex: leftOff.index,
    typography,
    transcriptKey
  })
  const transcriptScroll = useNativeChatTranscriptScroll({
    scrollRef,
    contentRef,
    // While streaming, the resize observer follows measured growth before paint. Pinning each estimate can block on the compositor.
    itemCount: displayWorking && typeof ResizeObserver !== 'undefined' ? undefined : slots.length,
    // Newest or older rows landing is one step, even while the agent works.
    landing: `${session.readCurrent}:${saved[0]?.id}`,
    isWorking: displayWorking,
    showsTailRow: tail.tailRow !== null,
    isVisible,
    turnToggleRevision,
    alignToViewportTop: transcriptWindow.alignToViewportTop,
    isAlignPending: transcriptWindow.isAlignPending,
    scrollToEnd: transcriptWindow.scrollToEnd,
    restoreScrollOffset: transcriptWindow.restoreScrollOffset,
    consumeProgrammaticScroll: transcriptWindow.consumeProgrammaticScroll,
    takePendingApplicationGeometry: transcriptWindow.takePendingApplicationGeometry,
    reconcileReaderScroll: transcriptWindow.reconcileReaderScroll,
    onLeaveEnd: historyRetention.leaveEnd,
    onReturnToEnd: historyRetention.returnToEnd,
    onToggleResumesFollowing: historyRetention.resumeLive,
    holdLine: leftOff.holdLine,
    transcriptKey
  })
  const { onScroll, scrollToBottom, readerAtEnd, scrollMessageToTop, readerLeavesEnd } =
    transcriptScroll
  // A subagent's view and an older window are not the newest page of the chat.
  useNativeChatKeptPage(
    subagentId === null && !session.returnToLive ? session.keepPageFrom : undefined,
    isVisible,
    { slots, journalItems, committedRowSizes: transcriptWindow.committedRowSizes, readerAtEnd }
  )
  const toolRunScroll = useToolRunScroll(scrollRef, isVisible, transcriptWindow, transcriptScroll)
  const latestWait = useNativeChatLatestWait({
    isVisible,
    catchUp,
    rowCount: slots.length,
    awayFromEnd: historyRetention.browsing || transcriptScroll.showJump,
    selecting: historyRetention.selecting,
    transcriptKey
  })
  const olderHistory = useNativeChatOlderHistoryAutoload({
    scrollRef,
    historyKey: `${transcriptKey}:${session.olderHistoryGeneration}`,
    isVisible,
    hasMore: showOlderHistory,
    autoLoad: historyRetention.autoLoadHistory,
    pausesFill: historyRetention.selecting,
    catchUp: historyRetention.autoLoadCatchUp,
    fillsWhileWaiting: endStanding.stands && latestWait,
    onManualLoad: readerLeavesEnd,
    loadingEarlier: paging,
    loadEarlier
  })
  useNativeChatStoppedCutTurn(showOlderHistory && !olderHistory.isAutoLoadEnabled, transcript)
  useNativeChatSelectionHoldsPlace(historyRetention.selecting, catchUp, transcriptScroll.holdPlace)
  const rail = useNativeChatMessageRail({
    scrollRef,
    // The rail outlines the conversation's prompts; a subagent's view has none.
    slots: subagentId === null ? slots : NO_SLOTS,
    turnRows,
    virtualItems: transcriptWindow.virtualItems,
    outline: railOutline
  })
  const navigation = useNativeChatNavigation({
    ...leftOff.navigation,
    request: navigationRequest,
    rail,
    slots,
    waitingSlots,
    conversation,
    subagentRows,
    roster: subagentRoster,
    journalItems,
    subagentId,
    subagentOpened: subagentView?.opened,
    transcriptKey,
    session,
    catchUp,
    isVisible,
    loadEarlier: olderHistory.loadEarlier,
    offerManualPaging: olderHistory.offerManualPaging,
    holdHistory: historyRetention.leaveEnd,
    releaseHistory: historyRetention.returnToEnd,
    scrollRef,
    scrollMessageToTop,
    readerLeavesEnd,
    readerAtEnd,
    scrollToBottom,
    expandFoldedItem: (itemId) => {
      const turnKey = transcript.foldedTurnOf(itemId)
      if (turnKey === undefined) {
        return false
      }
      const open = foldedCards.has(turnKey) ? onToggleFoldedCard : expandTurn
      open(turnKey)
      return true
    }
  })
  const newRows = useNativeChatLeftOffList(leftOff, {
    session,
    window: transcriptWindow,
    scroll: transcriptScroll,
    navigation,
    loadEarlier: olderHistory.loadEarlier,
    history: historyRetention,
    contentRef
  })
  const readerInput = useNativeChatReaderScrollInput(scrollRef, {
    onReaderScroll: newRows.onReaderScroll,
    onTakeScroll: transcriptWindow.cancelAlign,
    onReaderAct: transcriptWindow.releaseEndPin,
    onLeaveEnd: readerLeavesEnd,
    onScrollGesture: transcriptScroll.forwardedGesture
  })
  useNativeChatMessageListHandle(ref, {
    readerAtEnd,
    navigation,
    scrollToBottom,
    onSent: newRows.dismiss,
    revealFindMatch: readerInput.revealFindMatch,
    slots: transcript.slots
  })

  const sharedRowContext = useNativeChatTranscriptRowContext({
    session,
    turnBot,
    hostWork,
    approvalCardText,
    structuredAttachments,
    expandSignal,
    revealedDiff: navigationRequest.revealedDiff,
    taskListPredecessors,
    expandedTurnIds,
    latestTurnKey,
    deliveryNotices,
    runtimeContext,
    onToggleExpandedTurn,
    onToggleFoldedCard,
    onOpenSubagent: scope.open,
    onScrollMessageToTop: scrollMessageToTop,
    onRevealDiff: navigation.revealDiff
  })
  const rowContext = useMemo(() => ({ ...sharedRowContext, barLine }), [sharedRowContext, barLine])

  const list = (
    <NativeChatBotHomeScope kickoff={botHome} isVisible={isVisible}>
      <NativeChatPullRequestChangeContext.Provider value={openedPullRequests.latestChangeKey}>
        <div className="relative flex min-h-0 flex-1 flex-col bg-chat-pane">
          {scope.header}
          <NativeChatTranscriptViewport
            scrollRef={scrollRef}
            scrollerProps={{ onScroll, ...readerInput.scrollerProps }}
            toolRunScroll={toolRunScroll}
            forwardedGesture={readerInput.forwardedGesture}
            {...newRows.jump}
            label={scope.regionLabel}
            memoryKey={transcriptKey}
            overlays={
              <>
                <NativeChatMessageRail
                  key={session.transcriptIdentity ?? session.sessionId}
                  rail={rail}
                  onSelect={navigation.selectRailItem}
                  pendingId={navigation.pendingRailId}
                  listEnabled={isVisible}
                />
                <NativeChatLatestLoadingLine
                  key={transcriptKey}
                  mounted={isVisible && catchUp === 'waiting' && slots.length > 0}
                  shown={latestWait}
                />
                {transcript.botChat && subagentId === null ? (
                  <NativeChatOpenQuestions
                    slots={slots}
                    sessionId={session.sessionId}
                    scrollRef={scrollRef}
                    isVisible={isVisible}
                    {...newRows.questions}
                  />
                ) : null}
                {subagentId === null ? <NativeChatComposerDetailsSlot /> : null}
                <NativeChatLeftOffOverlay {...newRows.overlay} scrollRef={scrollRef} />
              </>
            }
          >
            {showOlderHistory && (
              <NativeChatOlderHistoryRow
                key={transcriptKey}
                olderHistory={olderHistory}
                loadingEarlier={paging}
                quiet={latestWait}
              />
            )}
            <div className={endStanding.outerClass}>
              <NativeChatTranscriptColumn
                ref={measureContent}
                className={endStanding.columnClass}
                botFindUnfolded={transcript.botChat ? transcript.unfoldedForFind : undefined}
              >
                {scope.lead}
                <NativeChatTranscriptItems
                  transcriptKey={transcriptKey}
                  navigationRequest={navigationRequest}
                  slots={slots}
                  timedRows={timedRows}
                  loadedMessageIds={loadedMessageIds}
                  context={rowContext}
                  window={transcriptWindow}
                  isFollowingEnd={transcriptScroll.isFollowingEnd}
                  newRowsMarker={newRows.marker}
                />
                <NativeChatTranscriptTail
                  slots={slots}
                  liveLine={transcript.liveLine}
                  inBar={barLine !== null}
                  awaitingInput={tail.tailRow === 'awaiting-input'}
                  holdsLineSpace={transcript.keepsLineSpace}
                  agent={subagentId === null ? session.agent : null}
                  context={rowContext}
                />
                <NativeChatWaitingTranscriptItems slots={waitingSlots} context={rowContext} />
              </NativeChatTranscriptColumn>
            </div>
          </NativeChatTranscriptViewport>
          {workerChip}
          <NativeChatDockedTaskList
            key={session.sessionId}
            messages={turnRows.structureMessages ?? turnRows.messages}
            turnKeys={turnRows.turnKeys}
            inline={scope.inSheet}
          />
          {scope.footer}
        </div>
      </NativeChatPullRequestChangeContext.Provider>
    </NativeChatBotHomeScope>
  )
  return (
    <NativeChatLoadedMessagesContext value={saved}>
      <NativeChatLeftOffCutContext value={newRows.cut}>
        <NativeChatLiveStepScope step={transcript.liveStep}>{list}</NativeChatLiveStepScope>
      </NativeChatLeftOffCutContext>
    </NativeChatLoadedMessagesContext>
  )
}
