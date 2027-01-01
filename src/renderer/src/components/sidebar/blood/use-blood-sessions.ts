import { useCallback, useMemo, useRef } from 'react'
import { threadAgentStateLabel } from '@/components/activity/threads/activity-thread-presentation'
import { useRecentSessions } from '@/components/looks/studio/use-recent-sessions'
import { formatUiShortTimeAgo } from '@/i18n/short-time-ago'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { readThreadChatAhead, ROW_RESTS_MS } from '@/lib/agent-session/open/read-chat-ahead'
import { useNowSnapshot } from '@/lib/window-activity/use-now'
import { appStoreActions } from '@/store/actions'
import { RECENT_SESSIONS_GROUP_KEY } from '#shared/sidebar-list/sections/group-keys'
import { threadRowTitle } from '../threads/unified/thread-list-title'
import type { UnifiedThreadActions } from '../threads/unified/unified-threads-store'
import { threadMark } from '../threads/unified/thread-mark'
import { feedMark, type FeedSessions } from './blood-feed'
import type { BloodControl } from './blood-paint'
import { BLOOD_TOLD, type BloodTold } from './blood-surface'

/** From blood/sidebar/sidebar.blood: a header, a row, and the room under the last one. */
const HEADER = 32
const ROW = 28
const END = 8

/** Recent sessions for Blood, which draws it between Bots and Projects. */
export function useBloodSessions(actions: UnifiedThreadActions): {
  feed: FeedSessions
  /** The room it takes; the low-window rule in studio.css adds it. */
  height: number
  /** What a row's sign means, in words. */
  stateOf: (at: number) => string
  /** The row the pointer is on, or none: resting there fetches the end of its chat. */
  over: (row: BloodControl['row']) => void
  /** Whether the click was for a session. */
  answer: (told: BloodTold) => boolean
} {
  const t = useTranslate()
  const locale = useIntlLocale()
  const { recent, frontKey, folded } = useRecentSessions()
  const now = useNowSnapshot(30_000, (time) => Math.floor(time / 60_000) * 60_000)
  const feed = useMemo(
    () => ({
      open: !folded,
      items: recent.map((thread) => ({
        title: threadRowTitle(thread, thread.worktree.displayName?.trim(), t),
        time: formatUiShortTimeAgo(thread.latestTimestamp, locale, now),
        mark: feedMark(threadMark(thread)),
        active: thread.paneKey === frontKey
      }))
    }),
    [recent, frontKey, folded, locale, now, t]
  )
  const rest = useRef<{ key: string; timer: ReturnType<typeof setTimeout> } | null>(null)
  const over = useCallback(
    (row: BloodControl['row']) => {
      const thread = row?.kind === 'session' ? recent[row.at] : undefined
      if (rest.current?.key === thread?.paneKey) {
        return
      }
      clearTimeout(rest.current?.timer)
      rest.current = thread
        ? {
            key: thread.paneKey,
            timer: setTimeout(() => readThreadChatAhead(thread), ROW_RESTS_MS)
          }
        : null
    },
    [recent]
  )
  return {
    feed,
    over,
    height: recent.length === 0 ? 0 : HEADER + (folded ? 0 : recent.length * ROW + END),
    stateOf: (at) => (recent[at] ? threadAgentStateLabel(recent[at], t) : ''),
    answer: ({ what, at }) => {
      if (what === BLOOD_TOLD.toggleSessions) {
        appStoreActions.toggleCollapsedGroup(RECENT_SESSIONS_GROUP_KEY)
        return true
      }
      if (what === BLOOD_TOLD.openSession) {
        if (recent[at]) {
          actions.open(recent[at])
        }
        return true
      }
      return false
    }
  }
}
