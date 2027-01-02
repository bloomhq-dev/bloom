import { memo, useCallback, useEffect, useMemo } from 'react'
import { LiveBrowserSplitBar } from '@/components/browser-live-view/LiveBrowserSplitBar'
import { useLiveBrowserPage } from '@/lib/browser/live-view/live-browser-pages'
import { useFloatedBrowserTab } from '@/lib/browser/live-view/live-browser-windows'
import {
  getOwnBrowserWindow,
  useIsInOwnBrowserWindow,
  useTabsOutsidePanes
} from '@/lib/browser/live-view/own-browser-window'
import { OwnWindowStepStop } from '@/components/own-browser-window/OwnWindowStepStop'
import {
  canPopOutBrowser,
  popOutBrowser
} from '@/components/tab-bar/own-browser-window/own-browser-window-placement'
import {
  listBrowserPageViewportIdsInSlot,
  registerBrowserOverlaySlotViewport
} from '@/lib/browser/guest/browser-page-viewport'
import { replacePersistentWebview } from '@/lib/browser/guest/browser-webview-disposal'
import { useShallow } from '@/store/shallow'
import { useAppStore } from '../../../store/index'
import { useAppStoreFields, useAppStoreKey } from '@/store/use-app-store-keys'
import { usedByPerson } from '@/lib/browser/card/browser-card-rules'
import { resolveBrowserWorkspaceOwner } from '@/lib/browser/workspace/browser-workspace-source-resolution'
import type { BrowserWorkspace } from '#shared/browser/workspaces/browser-workspace-types'
import type { Tab, TabGroup } from '#shared/workspace-layout/tab-groups/tab-types'
import BrowserPane from './browser-workspace-pane'
import { BrowserInWindowContext } from './browser-in-window-context'
import { BrowserPopOutContext } from './browser-pop-out-context'
import {
  changeBrowserCard,
  hasBrowserCard,
  isInBrowserCard,
  useIsInBrowserCard
} from '@/lib/browser/card/browser-card'
import {
  BrowserCardContext,
  ShowInBrowserCardContext,
  type BrowserCardControls
} from '@/lib/browser/card/browser-card-context'
import {
  DeferredBrowserContent,
  DeferredBrowserWorkspace,
  useBrowserOverlayPaintable
} from './DeferredBrowserContent'
import type { BrowserChromeShortcutScope } from '../describe-page/browser-page-types'
import { tabGroupBodyAnchorName } from '../../tab-group/retained-pane/tab-group-body-anchor'
import { useTabGroupOverlayFrame } from '../../tab-group/retained-pane/use-tab-group-overlay-frame'
import { PaneCard } from '../../tab-group/panel/PaneCard'
import { isFloatingWorkspaceId } from '#shared/workspace/identity/floating-workspace-worktree'
import {
  isClientHostedBrowserRowSelectionLive,
  useClientHostedBrowserRowSelection,
  useClientHostedBrowserRows
} from '@/runtime/browser/client-hosting/client-hosted-browser-row-state'
import { ClientHostedBrowserHostRowPane } from './client-hosted/client-hosted-browser-host-row-pane'
import { useViewedTeammateName } from '@/components/bots/people/use-viewed-teammate-name'
import { BrowserExtensionSidePanelDock } from '../extension-side-panel/BrowserExtensionSidePanelDock'
import { appStoreActions } from '@/store/actions'

// Why: Electron <webview> destroys its guest on DOM reparent, so BrowserPanes render at worktree level and moving a tab between groups only swaps the overlay's CSS position-anchor.

type BrowserOverlayAssignment = {
  groupId: string
  isActiveInGroup: boolean
}

const EMPTY_BROWSER_TABS: readonly BrowserWorkspace[] = []
const EMPTY_UNIFIED_TABS: readonly Tab[] = []
const EMPTY_GROUPS: readonly TabGroup[] = []

type BrowserOverlaySlotProps = {
  worktreeId: string
  browserTab: BrowserWorkspace
  isWorktreeActive: boolean
  // Why: undefined = orphan tab (in browserTabs but not referenced by any group's unified-tab list); the fallback branch keeps these hidden.
  groupId: string | undefined
  isActive: boolean
  // Why: the overlay sits outside its group's DOM, so it mirrors the group's unfocused mark for the strip-tinted toolbar.
  unfocusedSplitGroup: boolean
  chromeShortcutScope: BrowserChromeShortcutScope
  // Why: overlay is a sibling of the group layout, so pane focus doesn't bubble to TabGroupPanel; re-sync it here or split-view clicks leave activeGroupIdByWorktree stale.
  onFocusOwningGroup: ((groupId: string) => void) | undefined
}

// Why: memoize each slot so unrelated worktree mutations don't cascade a re-render into every BrowserPane subtree.
const BrowserOverlaySlot = memo(function BrowserOverlaySlot({
  worktreeId,
  browserTab,
  isWorktreeActive,
  groupId,
  isActive,
  unfocusedSplitGroup,
  chromeShortcutScope,
  onFocusOwningGroup
}: BrowserOverlaySlotProps): React.JSX.Element {
  const paneFrame = useTabGroupOverlayFrame(worktreeId, groupId)
  // Why: persistent page viewports (webview guests) live under this root so they survive BrowserPane chrome unmounts without reparenting.
  const setSlotViewportRef = useCallback(
    (node: HTMLDivElement | null): void => {
      if (!node) {
        const strandedPageIds = listBrowserPageViewportIdsInSlot(browserTab.id)
        registerBrowserOverlaySlotViewport(browserTab.id, null)
        // Slot unmount detaches and destroys its webviews; clear renderer registries and old main guest binding.
        for (const pageId of strandedPageIds) {
          void replacePersistentWebview(pageId)
        }
        return
      }
      registerBrowserOverlaySlotViewport(browserTab.id, node)
    },
    [browserTab.id]
  )
  const anchorName = groupId !== undefined ? tabGroupBodyAnchorName(groupId) : undefined
  // A window over a chat draws the page while its own tab is behind another.
  const float = useFloatedBrowserTab(browserTab.id)
  const own = float?.own === true
  const inCard = useIsInBrowserCard(browserTab.id)
  const card = inCard ? float?.card : undefined
  const windowAnchor = float && (own || card || !isActive) ? float.anchorName : null
  // Before its first frame too, or the page would jump back into its tab for a moment.
  const isInOwnWindow = useIsInOwnBrowserWindow(browserTab.id)
  // Also on its way to the window, or a silent video would stop for a moment.
  const isShown = isActive || (windowAnchor !== null && card !== 'folded') || isInOwnWindow
  const live = useLiveBrowserPage(browserTab.activePageId ?? null)
  // In the window the person watches until they take over; then the agent's commands wait.
  const watchOnly = windowAnchor !== null && live?.live === true && !live.held
  const isPaintable = useBrowserOverlayPaintable(browserTab, isShown)
  // Anchor changes move tabs without reparenting guests; unassigned orphans stay hidden.
  const style: React.CSSProperties = useMemo(
    () =>
      windowAnchor
        ? {
            // Fixed: the window is outside this workspace's own box, and can be over another workspace.
            position: 'fixed',
            positionAnchor: windowAnchor,
            top: `anchor(${windowAnchor} top)`,
            left: `anchor(${windowAnchor} left)`,
            width: `anchor-size(${windowAnchor} width)`,
            height: `anchor-size(${windowAnchor} height)`,
            visibility: 'visible',
            ...(card
              ? {
                  display: isPaintable ? 'flex' : 'none',
                  // Folded it is out of sight and drawn on for an agent only, as in a tab behind another.
                  opacity: card === 'folded' ? 0 : 1,
                  pointerEvents: card === 'folding' || card === 'folded' ? 'none' : 'auto',
                  // Folded, its place is cut off by the panel, and the page would go at once.
                  positionVisibility: 'always',
                  zIndex: 5
                }
              : // The person's own window stands over the whole app, its page right over the window's frame.
                { display: 'flex', zIndex: own ? 35 : 20 })
          }
        : anchorName
          ? {
              position: 'absolute',
              positionAnchor: anchorName,
              top: `anchor(${anchorName} top)`,
              left: `anchor(${anchorName} left)`,
              width: `anchor-size(${anchorName} width)`,
              height: `anchor-size(${anchorName} height)`,
              display: isPaintable ? 'flex' : 'none',
              pointerEvents: isActive ? 'auto' : 'none',
              opacity: isActive ? 1 : 0
            }
          : {
              position: 'absolute',
              top: 0,
              left: 0,
              width: 0,
              height: 0,
              display: 'none',
              pointerEvents: 'none'
            },
    [anchorName, card, isActive, isPaintable, own, windowAnchor]
  )
  // Portaled content still bubbles React focus here, so an inert hidden slot must not claim its group.
  const handleFocus = useCallback(() => {
    if (isActive && !isInOwnWindow && !inCard && groupId !== undefined && onFocusOwningGroup) {
      onFocusOwningGroup(groupId)
    }
  }, [groupId, inCard, isActive, isInOwnWindow, onFocusOwningGroup])
  const popOut = useMemo(
    () =>
      isInOwnWindow || !canPopOutBrowser(worktreeId)
        ? null
        : () => popOutBrowser({ id: browserTab.id, worktreeId }),
    [browserTab.id, isInOwnWindow, worktreeId]
  )

  const handlePress = useCallback(() => {
    if (card) {
      changeBrowserCard(worktreeId, (now) => now && usedByPerson(now, browserTab.id))
    }
    handleFocus()
  }, [browserTab.id, card, handleFocus, worktreeId])
  const canGoToCard = useAppStoreKey('settings', (settings) => hasBrowserCard(settings, worktreeId))
  const forCard = useMemo(
    () => (canGoToCard && !windowAnchor ? { id: browserTab.id, worktreeId } : null),
    [browserTab.id, canGoToCard, windowAnchor, worktreeId]
  )
  const cardControls = useMemo<BrowserCardControls | null>(
    () => (card ? { worktreeId, tabId: browserTab.id, watchOnly } : null),
    [browserTab.id, card, watchOnly, worktreeId]
  )

  return (
    <div
      style={style}
      // Clip without scrolling: a squeezed toolbar must neither cover the divider nor slide when a hidden control takes focus.
      className="relative flex min-h-0 flex-1 flex-col overflow-clip"
      data-browser-overlay-tab-id={browserTab.id}
      data-live-browser-float={windowAnchor ? (own ? 'own' : card ? 'card' : 'watch') : undefined}
      data-browser-card-phase={card}
      data-unfocused-split-group={unfocusedSplitGroup ? '' : undefined}
      {...(windowAnchor ? {} : paneFrame)}
      inert={!isShown}
      aria-hidden={!isShown}
      onPointerDown={handlePress}
      onFocusCapture={handleFocus}
    >
      <PaneCard clip="clip" surfaceClassName="bg-background">
        <div className="relative flex min-h-0 flex-1 flex-col" inert={watchOnly && !card}>
          {own ? <OwnWindowStepStop step="before-page" /> : null}
          <div
            ref={setSlotViewportRef}
            // In the card only the page is watched: its address row still has Pop out and the other pages.
            inert={watchOnly}
            className="absolute inset-0 flex min-h-0 flex-col"
          />
          {own ? <OwnWindowStepStop step="after-page" /> : null}
          <BrowserExtensionSidePanelDock workspace={browserTab} isPaintable={isPaintable} />
          <DeferredBrowserWorkspace mountEligible={isPaintable} retainMounted={isWorktreeActive}>
            <BrowserInWindowContext value={windowAnchor !== null && !own && !card}>
              <BrowserPopOutContext value={popOut}>
                <BrowserCardContext value={cardControls}>
                  <ShowInBrowserCardContext value={forCard}>
                    <div className="contents" data-own-window-tools={own ? '' : undefined}>
                      <BrowserPane
                        browserTab={browserTab}
                        isWorktreeActive={isWorktreeActive}
                        isActive={isShown}
                        chromeShortcutScope={
                          own || card
                            ? 'owned-target'
                            : windowAnchor
                              ? 'inactive'
                              : chromeShortcutScope
                        }
                      />
                    </div>
                  </ShowInBrowserCardContext>
                </BrowserCardContext>
              </BrowserPopOutContext>
            </BrowserInWindowContext>
          </DeferredBrowserWorkspace>
          {own ? <OwnWindowStepStop step="after-tools" /> : null}
        </div>
        {isActive && !own && !card ? (
          <LiveBrowserSplitBar pageId={browserTab.activePageId ?? null} />
        ) : null}
      </PaneCard>
    </div>
  )
})

// Memoize the layer against unrelated parent props; focused-split state comes from its own selector.
const BrowserPaneOverlayLayer = memo(function BrowserPaneOverlayLayer({
  worktreeId,
  isWorktreeActive
}: {
  worktreeId: string
  isWorktreeActive: boolean
}): React.JSX.Element {
  const { browserTabs, unifiedTabs, groups, focusedGroupId } = useAppStoreFields(
    [
      'browserTabsByWorktree',
      'unifiedTabsByWorktree',
      'groupsByWorktree',
      'activeGroupIdByWorktree'
    ],
    useShallow((state) => ({
      browserTabs: state.browserTabsByWorktree[worktreeId] ?? EMPTY_BROWSER_TABS,
      unifiedTabs: state.unifiedTabsByWorktree[worktreeId] ?? EMPTY_UNIFIED_TABS,
      groups: state.groupsByWorktree[worktreeId] ?? EMPTY_GROUPS,
      // Why: the focused split within this worktree; gates the browser Find shortcut so a focused terminal in the same split keeps Cmd/Ctrl+F (#11348).
      focusedGroupId: state.activeGroupIdByWorktree[worktreeId]
    }))
  )
  const outsidePanes = useTabsOutsidePanes()
  const focusGroup = appStoreActions.focusGroup
  const isFloatingWorkspace = isFloatingWorkspaceId(worktreeId)
  const knownFocusedGroupId = useMemo(
    () =>
      focusedGroupId !== undefined && groups.some((group) => group.id === focusedGroupId)
        ? focusedGroupId
        : undefined,
    [focusedGroupId, groups]
  )

  // Why: stable identity so BrowserOverlaySlot's memo holds; groupId is passed at call time so one callback serves every slot.
  const focusOwningGroup = useCallback(
    (groupId: string) => focusGroup(worktreeId, groupId),
    [focusGroup, worktreeId]
  )

  // Why: build this lookup outside the zustand selector — a fresh object inside it would break useShallow equality and re-render on every unrelated mutation.
  const groupActiveTabById = useMemo(() => {
    const lookup: Record<string, string | null | undefined> = {}
    for (const group of groups) {
      lookup[group.id] = group.activeTabId
    }
    return lookup
  }, [groups])

  // Transient mid-move tabs may have no owning group; keep them as hidden orphans.
  const assignments = useMemo(() => {
    const entries = new Map<string, BrowserOverlayAssignment>()
    for (const tab of unifiedTabs) {
      if (tab.contentType !== 'browser') {
        continue
      }
      entries.set(tab.entityId, {
        groupId: tab.groupId,
        isActiveInGroup: groupActiveTabById[tab.groupId] === tab.id
      })
    }
    return entries
  }, [groupActiveTabById, unifiedTabs])

  // Why: a click into a page is a press in another WebContents; the slot's own pointer and focus
  // handlers never see it, so its split stayed inactive (#22144). Main reports the press instead.
  useEffect(() => {
    if (!isWorktreeActive) {
      return
    }
    return window.api.ui.onBrowserPagePointerDown(({ browserPageId }) => {
      const state = useAppStore.getState()
      const owner = resolveBrowserWorkspaceOwner(state, browserPageId, worktreeId)
      const groupId = owner
        ? state.unifiedTabsByWorktree[worktreeId]?.find(
            (tab) => tab.contentType === 'browser' && tab.entityId === owner.workspaceId
          )?.groupId
        : undefined
      // A press in the person's own window or the card says nothing about the splits behind it.
      if (
        groupId &&
        owner &&
        owner.workspaceId !== getOwnBrowserWindow()?.browserTabId &&
        !isInBrowserCard(owner.workspaceId)
      ) {
        focusOwningGroup(groupId)
      }
    })
  }, [focusOwningGroup, isWorktreeActive, worktreeId])

  return (
    <>
      {browserTabs.map((browserTab) => {
        const assignment = assignments.get(browserTab.id)
        const isOutside = outsidePanes.has(browserTab.id)
        const isActive = Boolean(
          isWorktreeActive && assignment && assignment.isActiveInGroup && !isOutside
        )
        const inFocusedGroup =
          knownFocusedGroupId !== undefined && assignment?.groupId === knownFocusedGroupId
        const chromeShortcutScope: BrowserChromeShortcutScope = !isActive
          ? 'inactive'
          : // Why: 'focused' means the main window's focused split, so a floating browser answers only its own chords.
            isFloatingWorkspace
            ? inFocusedGroup
              ? 'owned-target-focused'
              : 'owned-target'
            : knownFocusedGroupId === undefined
              ? 'owned-target'
              : inFocusedGroup
                ? 'focused'
                : 'inactive'
        return (
          <BrowserOverlaySlot
            key={browserTab.id}
            worktreeId={worktreeId}
            browserTab={browserTab}
            isWorktreeActive={isWorktreeActive}
            groupId={assignment?.groupId}
            isActive={isActive}
            unfocusedSplitGroup={groups.length > 1 && !inFocusedGroup && !isOutside}
            chromeShortcutScope={chromeShortcutScope}
            onFocusOwningGroup={focusOwningGroup}
          />
        )
      })}
      {/* Render last so this tabless placeholder paints above the group’s unchanged active guest. */}
      <ClientHostedBrowserRowOverlaySlot
        worktreeId={worktreeId}
        groups={groups}
        isWorktreeActive={isWorktreeActive}
        focusedGroupId={knownFocusedGroupId}
      />
    </>
  )
})

function ClientHostedBrowserRowOverlaySlot({
  worktreeId,
  groups,
  isWorktreeActive,
  focusedGroupId
}: {
  worktreeId: string
  groups: readonly TabGroup[]
  isWorktreeActive: boolean
  focusedGroupId: string | undefined
}): React.JSX.Element | null {
  const rows = useClientHostedBrowserRows(worktreeId)
  const selection = useClientHostedBrowserRowSelection()
  const teammateName = useViewedTeammateName(worktreeId)
  const liveSelection =
    selection?.worktreeId === worktreeId && isClientHostedBrowserRowSelectionLive(selection, groups)
      ? selection
      : null
  const paneFrame = useTabGroupOverlayFrame(worktreeId, liveSelection?.groupId)
  const selectedRow = liveSelection
    ? rows.find((row) => row.browserPageId === liveSelection.browserPageId)
    : undefined
  const anchorName =
    selectedRow && liveSelection ? tabGroupBodyAnchorName(liveSelection.groupId) : undefined
  const style = useMemo<React.CSSProperties | null>(
    () =>
      anchorName
        ? {
            position: 'absolute',
            positionAnchor: anchorName,
            top: `anchor(${anchorName} top)`,
            left: `anchor(${anchorName} left)`,
            width: `anchor-size(${anchorName} width)`,
            height: `anchor-size(${anchorName} height)`
          }
        : null,
    [anchorName]
  )
  if (!selectedRow || !style || !isWorktreeActive) {
    return null
  }
  return (
    <div
      style={style}
      className="flex min-h-0 flex-col overflow-clip"
      data-client-hosted-browser-host-row-pane={selectedRow.browserPageId}
      data-unfocused-split-group={
        groups.length > 1 && liveSelection?.groupId !== focusedGroupId ? '' : undefined
      }
      {...paneFrame}
    >
      <PaneCard clip="clip" surfaceClassName="bg-background">
        <ClientHostedBrowserHostRowPane
          row={selectedRow}
          {...(teammateName === null ? {} : { teammate: { name: teammateName } })}
        />
      </PaneCard>
    </div>
  )
}

export const RetainedBrowserPaneOverlayLayer = memo(function RetainedBrowserPaneOverlayLayer({
  worktreeId,
  isWorktreeActive,
  mountEligible
}: {
  worktreeId: string
  isWorktreeActive: boolean
  mountEligible: boolean
}): React.JSX.Element | null {
  return (
    <DeferredBrowserContent mountEligible={mountEligible} retainMounted>
      <BrowserPaneOverlayLayer worktreeId={worktreeId} isWorktreeActive={isWorktreeActive} />
    </DeferredBrowserContent>
  )
})

export default BrowserPaneOverlayLayer
