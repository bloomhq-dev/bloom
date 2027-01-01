import { useEffect, useLayoutEffect, useState } from 'react'
import {
  changeBrowserCard,
  isCardPageBusy,
  setBrowserCardOn,
  setCardPageBusy,
  useBrowserCards
} from '@/lib/browser/card/browser-card'
import {
  agentDone,
  leftCard,
  usedByAgent,
  usedByPerson
} from '@/lib/browser/card/browser-card-rules'
import { useBrowserAgentDrivesAnyPage } from '@/lib/browser/agent-activity/browser-agent-activity-state'
import { useLiveBrowserPage } from '@/lib/browser/live-view/live-browser-pages'
import { resolveBrowserWorkspaceOwner } from '@/lib/browser/workspace/browser-workspace-source-resolution'
import { useAppStore } from '@/store'
import { useShallow } from '@/store/shallow'
import { useAppStoreFields } from '@/store/use-app-store-keys'
import type { RuntimeClientTarget } from '#shared/remote-runtime/host-catalog/runtime-client-target'
import { useLiveBrowserAgent } from '../browser-live-view/use-live-browser-agent'
import { useWindowLook } from '../looks/use-window-look'
import { keepPageOutOfPanes } from '../tab-bar/own-browser-window/own-browser-window-placement'
import { useAgentPagesOfServers } from './use-agent-pages-of-servers'
import { useBrowserCardCloseKey } from './use-browser-card-close-key'

const LOCAL: RuntimeClientTarget = { kind: 'local' }
/** On top of the 20 seconds a page still counts as in use after the last command. */
const DONE_AFTER_MS = 3000
/** The turn of an agent in a terminal or on a server is not known here, only its last command. */
const DONE_AFTER_UNKNOWN_MS = 15_000
/** After a restart a server's tabs may come late. */
const MISSING_AFTER_MS = 60_000

/** Lets the Browser cards open, fold and go by themselves, also of workspaces that are not in front. */
export function BrowserCardKeeper(): React.JSX.Element | null {
  const on = useWindowLook() === 'studio'
  useLayoutEffect(() => setBrowserCardOn(on), [on])
  return on ? <Cards /> : null
}

function Cards(): React.JSX.Element {
  const cards = useBrowserCards()
  useAgentPagesOfServers()
  useBrowserCardCloseKey()
  useEffect(() => {
    const noteUse = ({ browserPageId }: { browserPageId: string }): void => {
      const tab = resolveBrowserWorkspaceOwner(useAppStore.getState(), browserPageId)
      if (tab) {
        changeBrowserCard(tab.worktreeId, (card) => card && usedByPerson(card, tab.workspaceId))
      }
    }
    const stops = [
      window.api.ui.onBrowserPagePointerDown(noteUse),
      window.api.ui.onBrowserPagePersonScroll?.(noteUse)
    ]
    return () => stops.forEach((stop) => stop?.())
  }, [])
  return (
    <>
      {[...cards].flatMap(([worktreeId, { pages }]) =>
        pages.map(({ tabId }) => <PageWatch key={tabId} tabId={tabId} worktreeId={worktreeId} />)
      )}
    </>
  )
}

function PageWatch({ tabId, worktreeId }: { tabId: string; worktreeId: string }): null {
  const { exists, pageId, loaded } = useAppStoreFields(
    ['browserTabsByWorktree', 'workspaceSessionReady', 'activeWorktreeId'],
    useShallow((state) => {
      const tab = state.browserTabsByWorktree[worktreeId]?.find(({ id }) => id === tabId)
      return {
        exists: tab !== undefined,
        pageId: tab?.activePageId ?? null,
        loaded: state.workspaceSessionReady && state.activeWorktreeId === worktreeId
      }
    })
  )
  const [seen, setSeen] = useState(exists)
  useEffect(() => {
    if (exists) {
      setSeen(true)
      return
    }
    if (!seen && !loaded) {
      return
    }
    const timer = setTimeout(
      () => changeBrowserCard(worktreeId, (card) => card && leftCard(card, tabId, isCardPageBusy)),
      seen ? 0 : MISSING_AFTER_MS
    )
    return () => clearTimeout(timer)
  }, [exists, loaded, seen, tabId, worktreeId])

  useEffect(
    () => (exists ? keepPageOutOfPanes({ browserTabId: tabId, worktreeId }) : undefined),
    [exists, tabId, worktreeId]
  )

  const live = useLiveBrowserPage(pageId)
  const { working } = useLiveBrowserAgent(live, LOCAL, null)
  const drives = useBrowserAgentDrivesAnyPage([pageId])
  const acts = live?.live === true || drives
  const held = live?.held === true
  const busy = acts || held || working
  const known = live !== null
  useLayoutEffect(() => {
    setCardPageBusy(tabId, busy)
    return () => setCardPageBusy(tabId, false)
  }, [busy, tabId])
  useEffect(() => {
    if (acts) {
      changeBrowserCard(worktreeId, (card) => card && usedByAgent(card, tabId, isCardPageBusy))
    }
  }, [acts, tabId, worktreeId])
  useEffect(() => {
    if (held) {
      changeBrowserCard(worktreeId, (card) => card && usedByPerson(card, tabId))
    }
  }, [held, tabId, worktreeId])
  useEffect(() => {
    if (busy || !exists) {
      return
    }
    const timer = setTimeout(
      () => changeBrowserCard(worktreeId, (card) => card && agentDone(card, tabId, isCardPageBusy)),
      known ? DONE_AFTER_MS : DONE_AFTER_UNKNOWN_MS
    )
    return () => clearTimeout(timer)
  }, [busy, exists, known, tabId, worktreeId])
  return null
}
