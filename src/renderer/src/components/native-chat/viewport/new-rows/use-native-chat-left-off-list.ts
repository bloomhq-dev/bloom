import { useCallback, useMemo, useState } from 'react'
import { openBotItemInHome } from '../../../bots/items/opening/bot-item-open'
import type { NativeChatOpenQuestion } from '../../bot-items/NativeChatOpenQuestions'
import type { NativeChatLiveSession } from '../../session/terminal/read/native-chat-live-session-contract'
import type { useNativeChatHistoryRetention } from '../history/use-native-chat-history-retention'
import type { NativeChatOlderHistoryAutoload } from '../history/use-native-chat-older-history-autoload'
import type { useNativeChatNavigation } from '../navigation/use-native-chat-transcript-navigation'
import { readerGestureDirection, type ReaderGesture } from '../scroll/native-chat-autoscroll'
import type { NativeChatTranscriptScroll } from '../scroll/native-chat-transcript-scroll-types'
import type { NativeChatTranscriptWindow } from '../virtualization/native-chat-transcript-window-types'
import { useNativeChatLeftOffReader, type useNativeChatLeftOff } from './use-native-chat-left-off'

/** The line, its pin and button, and the open questions of one message list, beside its scroller and navigation. */
export function useNativeChatLeftOffList(
  leftOff: ReturnType<typeof useNativeChatLeftOff>,
  {
    session,
    window: { visibleRange },
    scroll,
    navigation,
    loadEarlier,
    history: { leaveEnd, askForOlder },
    contentRef
  }: {
    session: NativeChatLiveSession
    window: NativeChatTranscriptWindow
    scroll: NativeChatTranscriptScroll
    navigation: ReturnType<typeof useNativeChatNavigation>
    loadEarlier: NativeChatOlderHistoryAutoload['loadEarlier']
    history: ReturnType<typeof useNativeChatHistoryRetention>
    contentRef: React.RefObject<HTMLElement | null>
  }
) {
  // An older window's end isn't the latest, so the jump stays offered there.
  const showJump = scroll.showJump || session.returnToLive !== undefined
  const reader = useNativeChatLeftOffReader(leftOff, {
    session,
    firstShown: visibleRange?.startIndex,
    lastShown: visibleRange?.endIndex,
    showJump,
    goToLine: scroll.goToLine,
    letGo: scroll.readerLeavesEnd,
    contentRef,
    isRestoring: navigation.isRestoring,
    readPlace: navigation.readPlace,
    loadEarlier,
    holdHistory: leaveEnd
  })
  const { marker, newBelow, noteReaderScroll } = reader
  const [asks, setAsks] = useState<readonly NativeChatOpenQuestion[]>([])
  const { beginNavigation, jumpToLatest, revealQuestion } = navigation
  const { recordReaderScroll } = scroll
  const onShow = ({ questionId, uid, ownerBotId }: NativeChatOpenQuestion): void =>
    // Out of reach (the history that asked it is gone): its item still takes the answer.
    revealQuestion(questionId, () => openBotItemInHome(uid, ownerBotId))
  const cutAt = leftOff.news?.cut
  return {
    marker,
    cut: useMemo(
      () => (cutAt && marker ? { ...cutAt, at: marker.at, done: marker.done } : null),
      [cutAt, marker]
    ),
    onReaderScroll: useCallback(
      (gesture?: ReaderGesture) => {
        beginNavigation()
        recordReaderScroll()
        noteReaderScroll()
        if (newBelow > 0 && gesture?.kind === 'key' && gesture.key === 'End') {
          // The browser goes to an end that moves as the rows on the way are measured.
          jumpToLatest()
        }
        if (gesture && readerGestureDirection(gesture) !== 1) {
          askForOlder()
        }
      },
      [askForOlder, beginNavigation, jumpToLatest, newBelow, noteReaderScroll, recordReaderScroll]
    ),
    jump: {
      showJump,
      newBelow,
      asksBelow: asks.length,
      onJump: () => {
        noteReaderScroll()
        const ask = newBelow > 0 ? asks[0] : undefined
        if (ask) {
          onShow(ask)
        } else {
          jumpToLatest()
        }
      }
    },
    questions: {
      besideJump: showJump,
      onShow,
      onBelow: showJump && newBelow > 0 ? setAsks : null
    },
    pin: {
      at: leftOff.state.entry?.mark.at ?? 0,
      shown: reader.pinShown,
      going: reader.going,
      came: reader.came,
      onGo: reader.goToMark,
      onClose: reader.closeMark
    }
  }
}
