import { useContext, useLayoutEffect, useRef } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { observeElementResize } from '@/lib/dom/shared-resize-observer'
import { keepFocusPressProps } from '@/lib/overlay-interaction/focus-keeping-press'
import {
  setLiveBrowserWindow,
  useLiveBrowserWindow
} from '@/lib/browser/live-view/live-browser-windows'
import { changeBrowserCard, useBrowserCard } from '@/lib/browser/card/browser-card'
import { foldedByPerson } from '@/lib/browser/card/browser-card-rules'
import { useAppStoreFields, useAppStoreKey } from '@/store/use-app-store-keys'
import { NativeChatViewTabContext } from '../native-chat/pane/ownership/native-chat-view-memory'
import {
  WORKER_DOCK_FLOAT_CLASS,
  WORKER_DOCK_SURFACE_CLASS,
  useWorkerDockJumpLift,
  workerDockScope
} from '../native-chat/tools/tasks/dock/WorkerDockPill'
import { useWorkerChipPlacement } from '../native-chat/tools/tasks/dock/worker-chip-slot'
import { LiveBrowserDot } from './LiveBrowserDot'
import { isShownBeside, showOverChat, type LiveBrowserChat } from './live-browser-placement'
import { liveBrowserWindowId, requestLiveBrowserFocus } from './live-browser-window-focus'
import { useChatLiveBrowserPages } from './use-chat-live-browser-pages'

// The open questions' button stands further right by this much.
const LABEL_ROOM = '--native-chat-live-browser-label-room'

/** Whether this chat has a page to show, so the row above the message box needs its label. */
export function useLiveBrowserLabelShown(sessionId: string, isVisible: boolean): boolean {
  const pages = useChatLiveBrowserPages(sessionId, isVisible)
  const shown = useLiveBrowserWindow(sessionId)
  return (
    pages.some((page) => page.live || page.held) ||
    (shown?.view === 'small' && pages.some((page) => page.pageId === shown.pageId))
  )
}

/** "Browser, live": opens the card or window with the page this chat's agent uses, and makes it small again. */
export function LiveBrowserLabel({
  sessionId,
  hasWork
}: {
  sessionId: string
  /** The worker chip keeps the middle of the row; the label then stands right of it. */
  hasWork: boolean
}): React.JSX.Element | null {
  const t = useTranslate()
  const pages = useChatLiveBrowserPages(sessionId, true)
  const tab = useContext(NativeChatViewTabContext)
  const shownWindow = useLiveBrowserWindow(sessionId)
  const root = useRef<HTMLDivElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const placement = useWorkerChipPlacement()
  const used = pages.filter((page) => page.live || page.held)
  const target =
    pages.find((page) => page.pageId === shownWindow?.pageId) ?? used[0] ?? pages[0] ?? null
  const groupId = useAppStoreFields(['unifiedTabsByWorktree'], (state) =>
    tab
      ? state.unifiedTabsByWorktree[tab.worktreeId]?.find((each) => each.id === tab.tabId)?.groupId
      : undefined
  )
  const chat: LiveBrowserChat | null = tab
    ? { sessionId, tabId: tab.tabId, groupId, worktreeId: tab.worktreeId }
    : null
  const beside = useAppStoreFields(
    ['unifiedTabsByWorktree', 'groupsByWorktree'],
    (state) => chat !== null && target !== null && isShownBeside(state, chat, target.page)
  )
  const card = useBrowserCard(tab?.worktreeId ?? null)
  const sidebarOpen = useAppStoreKey('rightSidebarOpen')
  const inCard =
    sidebarOpen && card !== null && !card.folded && card.shownId === target?.page.workspaceId
  const open = inCard || (shownWindow?.view === 'open' && !beside)
  useWorkerDockJumpLift({
    root,
    chip: box,
    stack: box,
    shown: !hasWork,
    open: false,
    placement
  })
  useLayoutEffect(() => {
    const label = box.current
    const scope = workerDockScope(root.current)
    if (!hasWork || !label || !scope) {
      return undefined
    }
    const stop = observeElementResize(label, () =>
      scope.style.setProperty(LABEL_ROOM, `${label.offsetWidth + 6}px`)
    )
    return () => {
      stop()
      scope.style.removeProperty(LABEL_ROOM)
    }
  }, [hasWork, placement])
  if (!target || !chat) {
    return null
  }
  const live = used.some((page) => page.live)
  const held = used.some((page) => page.held)
  const words = held
    ? t('components.browserLiveView.labelHeld', 'Browser, you have it')
    : live
      ? t('components.browserLiveView.labelLive', 'Browser, live')
      : t('components.browserLiveView.title', 'Browser')
  const comma = words.indexOf(',')
  const lead = comma === -1 ? words : words.slice(0, comma)
  const rest = words.slice(lead.length)
  const toggle = (byKey: boolean): void => {
    if (inCard) {
      changeBrowserCard(target.page.worktreeId, (now) => now && foldedByPerson(now))
      return
    }
    if (open) {
      setLiveBrowserWindow(sessionId, { view: 'small', pageId: target.pageId })
      return
    }
    if (byKey) {
      requestLiveBrowserFocus(sessionId)
    }
    showOverChat(chat, target.page)
  }
  return (
    <div
      ref={root}
      data-live-browser-label-row=""
      className={cn(WORKER_DOCK_FLOAT_CLASS, hasWork && 'absolute inset-x-0 bottom-0')}
    >
      <div
        ref={box}
        className={cn(
          WORKER_DOCK_SURFACE_CLASS,
          'absolute bottom-0 z-20 flex overflow-hidden rounded-xl shadow-sm',
          'left-1/2 max-w-full -translate-x-1/2',
          hasWork &&
            '[[style*="--native-chat-worker-chip-width"]_&]:left-[calc(50%+var(--native-chat-worker-chip-width)/2+var(--spacing)*1.5)] [[style*="--native-chat-worker-chip-width"]_&]:max-w-[calc(50%-var(--native-chat-worker-chip-width)/2-var(--spacing)*5.5)] [[style*="--native-chat-worker-chip-width"]_&]:translate-x-0'
        )}
      >
        <button
          type="button"
          data-live-browser-label=""
          aria-label={used.length > 1 ? `${words} · ${used.length}` : words}
          aria-expanded={open}
          aria-controls={open && !inCard ? liveBrowserWindowId(sessionId) : undefined}
          className={cn(
            'flex h-6 min-w-0 items-center gap-1.5 rounded-[inherit] px-2.5 text-xs whitespace-nowrap hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
            open && 'bg-accent'
          )}
          {...keepFocusPressProps}
          onClick={(event) => toggle(event.detail === 0)}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && open) {
              event.preventDefault()
              event.stopPropagation()
              toggle(true)
            }
          }}
        >
          <LiveBrowserDot live={live && !held} />
          {/* Short of room, all after "Browser" drops out whole, onto a hidden second line. */}
          <span className="flex h-[1lh] min-w-0 flex-wrap overflow-hidden">
            <span className="shrink-0">{lead}</span>
            <span className="shrink-0 whitespace-pre">
              {rest}
              {used.length > 1 ? ` · ${used.length}` : null}
            </span>
          </span>
        </button>
      </div>
      <span className="sr-only" role="status">
        {words}
      </span>
    </div>
  )
}
