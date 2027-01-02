import { useEffect, useId, useLayoutEffect, useMemo, useRef } from 'react'
import { createPortal } from 'react-dom'
import { Columns2, PanelRight, PanelTop, X } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { requestBrowserFocus } from '@/lib/browser/navigation/browser-focus'
import {
  getBrowserPageViewportWidth,
  scaleBrowserPage
} from '@/lib/browser/guest/browser-page-viewport'
import { useLiveBrowserPage } from '@/lib/browser/live-view/live-browser-pages'
import {
  floatBrowserTab,
  useFloatedBrowserTab,
  type LiveBrowserFloat
} from '@/lib/browser/live-view/live-browser-windows'
import {
  noteOwnBrowserWindowDrawn,
  offerOwnBrowserWindowFocus,
  setOwnBrowserWindow,
  useOwnBrowserWindow,
  type OwnBrowserWindow as OwnWindow
} from '@/lib/browser/live-view/own-browser-window'
import { isBlankBrowserUrl } from '@/lib/browser/palette/browser-palette-search'
import { useShallow } from '@/store/shallow'
import { useAppStoreFields } from '@/store/use-app-store-keys'
import type { BrowserPage } from '#shared/browser/workspaces/browser-workspace-types'
import type { RuntimeClientTarget } from '#shared/remote-runtime/host-catalog/runtime-client-target'
import { BrowserWindowButton } from '../browser-live-view/BrowserWindowButton'
import { clampLiveBrowserGeometry } from '../browser-live-view/live-browser-geometry'
import { LiveBrowserActionBar } from '../browser-live-view/LiveBrowserActionBar'
import { LiveBrowserDot } from '../browser-live-view/LiveBrowserDot'
import { useBrowserWindowGeometry } from '../browser-live-view/use-browser-window-geometry'
import { useLiveBrowserAgent } from '../browser-live-view/use-live-browser-agent'
import { useOwnWindowFocusReturn } from './use-own-window-focus-return'
import { useRestoredBrowserWindow } from './use-restored-browser-window'
import { OwnWindowStepStop } from './OwnWindowStepStop'
import {
  isInOwnBrowserWindow,
  ownBrowserWindowPane
} from '../tab-bar/own-browser-window/own-browser-window-focus'
import {
  canPutBrowserBeside,
  canShowBrowserInSidebar,
  closeOwnBrowserWindow,
  keepPageOutOfPanes,
  putBrowserBeside,
  showBrowserInSidebar,
  showBrowserInTab
} from '../tab-bar/own-browser-window/own-browser-window-placement'
import {
  firstOwnBrowserGeometry,
  OWN_BROWSER_GEOMETRY_KEY,
  useAppRoom
} from './own-browser-window-room'

// Only an agent of this computer names its chat, so its page is here too.
const LOCAL: RuntimeClientTarget = { kind: 'local' }
/** Its 36px, less the 8px of room under the page whose place it takes. */
const AGENT_BAR = 28

/** The person's own browser over the whole app. It stays while they go to other chats and pages. */
export function OwnBrowserWindow(): React.JSX.Element | null {
  const place = useOwnBrowserWindow()
  useRestoredBrowserWindow(place !== null)
  return place ? <Placed key={place.browserTabId} place={place} /> : null
}

function Placed({ place }: { place: OwnWindow }): React.JSX.Element | null {
  const { browserTabId, worktreeId } = place
  const { exists, page } = useAppStoreFields(
    ['browserTabsByWorktree', 'browserPagesByWorkspace'],
    useShallow((state) => {
      const tab = state.browserTabsByWorktree[worktreeId]?.find(({ id }) => id === browserTabId)
      const pages = state.browserPagesByWorkspace[browserTabId]
      return {
        exists: tab !== undefined,
        page: pages?.find(({ id }) => id === tab?.activePageId) ?? pages?.[0] ?? null
      }
    })
  )
  useEffect(() => {
    if (!exists) {
      setOwnBrowserWindow(null)
    }
  }, [exists])
  useEffect(() => keepPageOutOfPanes({ browserTabId, worktreeId }), [browserTabId, worktreeId])
  return page ? <Window place={place} page={page} /> : null
}

function Window({ place, page }: { place: OwnWindow; page: BrowserPage }): React.JSX.Element {
  const t = useTranslate()
  const titleId = useId()
  const frame = useRef<HTMLDivElement>(null)
  const room = useAppRoom()
  const { geometry, dragHandlers, moveWithKeys } = useBrowserWindowGeometry({
    room,
    first: firstOwnBrowserGeometry,
    storageKey: OWN_BROWSER_GEOMETRY_KEY
  })
  const live = useLiveBrowserPage(page.id)
  const { working, stop } = useLiveBrowserAgent(live, LOCAL, null)
  const agentHere = live !== null && (live.live || live.held || working)
  const watchOnly = live?.live === true && !live.held
  const anchorName = `--own-browser-${useId().replace(/[^\w-]/g, '')}`
  const float = useMemo<LiveBrowserFloat>(
    () => ({ owner: 'own-browser-window', anchorName, own: true }),
    [anchorName]
  )
  const ready = geometry !== null
  const { browserTabId, worktreeId } = place
  useLayoutEffect(
    () => (ready ? floatBrowserTab(browserTabId, worktreeId, float) : undefined),
    [browserTabId, float, ready, worktreeId]
  )
  const drawnHere = useFloatedBrowserTab(browserTabId) === float
  useLayoutEffect(() => {
    if (drawnHere) {
      noteOwnBrowserWindowDrawn(browserTabId)
    }
  }, [browserTabId, drawnHere])

  // The page keeps its layout under the agent; a smaller window then scales it.
  const keepsWidth = drawnHere && live !== null && (live.live || live.held)
  useLayoutEffect(() => {
    const width = keepsWidth ? getBrowserPageViewportWidth(page.id) : 0
    return width > 0 ? scaleBrowserPage(page.id, width) : undefined
  }, [keepsWidth, page.id])

  // The page stops listening while the agent works; the keys then stay with the window, not with nothing.
  useEffect(() => {
    if (watchOnly && ownBrowserWindowPane()?.contains(document.activeElement)) {
      frame.current?.focus({ preventScroll: true })
    }
  }, [watchOnly])

  const blank = isBlankBrowserUrl(page.url)
  useEffect(() => {
    if (!drawnHere) {
      return
    }
    return offerOwnBrowserWindowFocus(() => {
      frame.current?.focus({ preventScroll: true })
      if (!watchOnly) {
        requestBrowserFocus({ pageId: page.id, target: blank ? 'address-bar' : 'webview' })
      }
    })
  }, [blank, drawnHere, page.id, watchOnly])

  const leave = useOwnWindowFocusReturn()

  const beside = useAppStoreFields(
    [
      'activeView',
      'activeWorktreeId',
      'activeGroupIdByWorktree',
      'unifiedTabsByWorktree',
      'groupsByWorktree'
    ],
    (state) => canPutBrowserBeside(state, place)
  )
  const hasSidebar = useAppStoreFields(['settings'], (state) =>
    canShowBrowserInSidebar(state, place)
  )
  const name = t('components.browserLiveView.title', 'Browser')
  // The window grows for the agent's bar, so the page under it keeps its size.
  const box =
    geometry && room
      ? agentHere
        ? clampLiveBrowserGeometry({ ...geometry, height: geometry.height + AGENT_BAR }, room)
        : geometry
      : null
  const close = (): void => {
    const hadFocus = isInOwnBrowserWindow(document.activeElement)
    closeOwnBrowserWindow()
    if (hadFocus) {
      leave()
    }
  }
  if (!box) {
    return <div ref={frame} hidden />
  }
  return (
    <div
      ref={frame}
      // Not a dialog: it stays open, and an open dialog holds back focus and questions elsewhere.
      role="region"
      aria-labelledby={titleId}
      tabIndex={-1}
      data-own-browser-window={page.id}
      className="fixed z-34 flex flex-col rounded-xl border border-border bg-popover text-popover-foreground shadow-floating outline-none focus-visible:ring-2 focus-visible:ring-ring"
      style={box}
    >
      <div
        data-own-window-bar=""
        className="flex h-9 shrink-0 cursor-grab touch-none items-center gap-1 pr-1.5 pl-1.5 select-none active:cursor-grabbing"
        {...dragHandlers(false)}
      >
        <button
          type="button"
          id={titleId}
          aria-label={t('components.browserLiveView.move', '{{name}}, move with the arrow keys', {
            name
          })}
          className="flex h-6 shrink-0 cursor-[inherit] items-center gap-2 rounded-md px-1.5 text-[13px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onKeyDown={(event) => moveWithKeys(event, false)}
        >
          {agentHere ? <LiveBrowserDot live={live.live} /> : null}
          {name}
        </button>
        <span className="min-w-0 truncate text-xs text-muted-foreground">
          {blank ? '' : page.title}
        </span>
        <div className="ml-auto flex shrink-0 items-center gap-1">
          <BrowserWindowButton
            label={
              beside
                ? t('components.browserLiveView.beside', 'Put beside the chat')
                : t(
                    'components.ownBrowserWindow.besideElsewhere',
                    'Go to the chat this page belongs to, to put it beside that chat'
                  )
            }
            disabled={!beside}
            onClick={() => putBrowserBeside(place)}
          >
            <Columns2 className="size-3.5" />
          </BrowserWindowButton>
          <BrowserWindowButton
            label={t('components.browserCard.openInTab', 'Open in a tab')}
            onClick={() => showBrowserInTab(place)}
          >
            <PanelTop className="size-3.5" />
          </BrowserWindowButton>
          {hasSidebar ? (
            <BrowserWindowButton
              label={t('components.browserCard.show', 'Show in the sidebar')}
              onClick={() => showBrowserInSidebar(place)}
            >
              <PanelRight className="size-3.5" />
            </BrowserWindowButton>
          ) : null}
          <BrowserWindowButton
            label={t('components.browserLiveView.close', 'Close, the page stays open')}
            onClick={close}
          >
            <X className="size-3.5" />
          </BrowserWindowButton>
        </div>
      </div>
      <OwnWindowStepStop step="after-bar" />
      <div className="mx-2 min-h-0 flex-1 rounded-md border border-border bg-background">
        <div
          className="size-full"
          // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: React's CSS types lag behind anchor-name.
          style={{ anchorName } as React.CSSProperties}
        />
      </div>
      <div data-own-window-end="" className={agentHere ? undefined : 'h-2 shrink-0'}>
        {agentHere ? (
          <LiveBrowserActionBar
            key={page.id}
            pageId={page.id}
            live={live}
            working={working}
            onStop={stop}
          />
        ) : null}
        <button
          type="button"
          aria-label={t('components.browserLiveView.resize', 'Resize with the arrow keys')}
          className="absolute -right-1 -bottom-1 size-4 cursor-nwse-resize touch-none rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onKeyDown={(event) => moveWithKeys(event, true)}
          {...dragHandlers(true)}
        />
      </div>
      {/* The tab rows under it move the app when dragged. macOS reads such areas in the order of the document, whatever
          lies on top, so the one that says no has to come last. */}
      {createPortal(
        <div
          aria-hidden
          className="pointer-events-none fixed [-webkit-app-region:no-drag]"
          style={box}
        />,
        document.body
      )}
    </div>
  )
}
