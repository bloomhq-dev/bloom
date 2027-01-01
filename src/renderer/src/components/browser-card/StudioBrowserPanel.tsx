import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, Globe, X } from 'lucide-react'
import { PanelHeightHandle } from '@/components/panel-heights/PanelHeightHandle'
import { tooLow } from '@/components/panel-heights/too-low'
import { panelSlideMs, useBodyDrawn } from '@/components/panel-heights/use-body-drawn'
import { usePanelHeight } from '@/components/panel-heights/use-panel-height'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { changeBrowserCard } from '@/lib/browser/card/browser-card'
import { foldedByPerson, shownByPerson, usedByPerson } from '@/lib/browser/card/browser-card-rules'
import {
  useBrowserCardWorkspace,
  useShownBrowserCard,
  type ShownBrowserCard
} from '@/lib/browser/card/use-shown-browser-card'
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
import { isBlankBrowserUrl } from '@/lib/browser/palette/browser-palette-search'
import { cn } from '@/lib/class-names'
import { appStoreActions } from '@/store/actions'
import type { RuntimeClientTarget } from '#shared/remote-runtime/host-catalog/runtime-client-target'
import { LiveBrowserActionBar } from '../browser-live-view/LiveBrowserActionBar'
import { LiveBrowserDot } from '../browser-live-view/LiveBrowserDot'
import { useLiveBrowserAgent } from '../browser-live-view/use-live-browser-agent'

/** Its header, the address row and enough of a page to see what it is. */
const LEAST = 220
/** What is left shows the lists and the other panels. */
const automaticHeight = ({ height }: { height: number }): number => Math.floor(height * 0.62)
/** A page an agent opened is laid out for a screen and scaled, not squeezed like on a phone. */
const AGENT_PAGE_WIDTH = 800
// Only an agent of this computer names its chat, so its page is here too.
const LOCAL: RuntimeClientTarget = { kind: 'local' }

/** False in the first frame, so a new panel slides open from its header. */
function useArrived(arrives: boolean): boolean {
  const [arrived, setArrived] = useState(!arrives)
  useEffect(() => {
    const frame = requestAnimationFrame(() => setArrived(true))
    return () => cancelAnimationFrame(frame)
  }, [])
  return arrived
}

function useJustOpened(open: boolean): boolean {
  const [settled, setSettled] = useState(open)
  useEffect(() => {
    if (!open) {
      setSettled(false)
      return
    }
    const timer = setTimeout(() => setSettled(true), panelSlideMs())
    return () => clearTimeout(timer)
  }, [open])
  return open && !settled
}

function Panel({
  place,
  arrives,
  leaves
}: {
  place: ShownBrowserCard
  arrives: boolean
  /** Its last page is gone: it folds and then goes too. */
  leaves: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const contentId = useId()
  const { worktreeId, card, shown, page } = place
  const { tabId } = shown
  const root = useRef<HTMLElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const arrived = useArrived(arrives)
  const wantsFold = card.folded || !arrived || leaves
  const foldByHand = (): void => changeBrowserCard(worktreeId, (now) => now && foldedByPerson(now))
  const openByHand = (): void =>
    changeBrowserCard(worktreeId, (now) => now && shownByPerson(now, tabId))
  const { shut, canOpen, column, open } = usePanelHeight(root, {
    id: 'browser',
    folded: wantsFold,
    least: LEAST,
    auto: automaticHeight,
    fold: foldByHand
  })
  const squeezed = shut === 'squeezed'
  const folded = wantsFold || shut !== null
  const drawn = useBodyDrawn(folded)
  const opening = useJustOpened(!folded)

  const live = useLiveBrowserPage(page.id)
  const { working, stop } = useLiveBrowserAgent(live, LOCAL, null)
  const watchOnly = live?.live === true && !live.held
  const anchorName = `--browser-card-${useId().replace(/[^\w-]/g, '')}`
  const phase = folded ? (drawn ? 'folding' : 'folded') : opening ? 'opening' : 'open'
  const float = useMemo<LiveBrowserFloat>(
    () => ({ owner: 'browser-card', anchorName, card: phase }),
    [anchorName, phase]
  )
  useLayoutEffect(
    () => (leaves ? undefined : floatBrowserTab(tabId, worktreeId, float)),
    [float, leaves, tabId, worktreeId]
  )
  const drawnHere = useFloatedBrowserTab(tabId) === float

  // Under an agent the page keeps its layout: a narrower or wider sidebar then only scales it.
  const keepsWidth = drawnHere && (shown.byAgent || live?.live === true || live?.held === true)
  useLayoutEffect(() => {
    if (!keepsWidth) {
      return
    }
    const width = shown.byAgent
      ? Math.max(AGENT_PAGE_WIDTH, body.current?.clientWidth ?? 0)
      : getBrowserPageViewportWidth(page.id)
    return width > 0 ? scaleBrowserPage(page.id, width) : undefined
  }, [keepsWidth, page.id, shown.byAgent])

  const uses = (): void => changeBrowserCard(worktreeId, (now) => now && usedByPerson(now, tabId))
  const blank = isBlankBrowserUrl(page.url)
  const closeLabel = t('components.browserCard.close', 'Close this page')
  return (
    <section
      ref={root}
      data-look-panel=""
      data-browser-card={worktreeId}
      data-height-panel={folded ? 'folded' : 'open'}
      className="relative flex w-0 min-w-full shrink-0 flex-col"
    >
      <PanelHeightHandle
        id="browser"
        column={column}
        label={t('components.browserLiveView.title', 'Browser')}
      />
      <h2 className="relative h-(--app-header-height) min-w-0 shrink-0 text-[13px] font-semibold">
        <button
          type="button"
          aria-expanded={!folded}
          aria-controls={contentId}
          aria-disabled={squeezed && !canOpen}
          title={squeezed && !canOpen ? tooLow(t) : undefined}
          className={cn(
            'flex size-full items-center gap-2 rounded-t-[inherit] border-b px-3 text-left outline-none transition-[border-color] duration-[260ms] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring motion-reduce:transition-none',
            folded ? 'border-transparent' : 'border-border'
          )}
          onClick={() => {
            if (!squeezed) {
              ;(card.folded ? openByHand : foldByHand)()
            } else if (canOpen) {
              open()
              openByHand()
            }
          }}
        >
          <Globe className="size-4 shrink-0" aria-hidden />
          {t('components.browserLiveView.title', 'Browser')}
          {live?.live || live?.held ? <LiveBrowserDot live={watchOnly} /> : null}
          <span className="mr-10 min-w-0 truncate text-xs font-normal text-muted-foreground">
            {blank ? '' : page.title}
          </span>
          <ChevronDown
            aria-hidden
            className={cn(
              'mr-0.5 ml-auto size-3 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none',
              folded && '-rotate-90'
            )}
          />
        </button>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost-muted"
              size="icon-xs"
              className="absolute inset-y-0 right-8 my-auto"
              aria-label={closeLabel}
              onClick={() => appStoreActions.closeBrowserTab(tabId)}
            >
              <X className="size-3.5" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="top" sideOffset={4}>
            {closeLabel}
          </TooltipContent>
        </Tooltip>
      </h2>
      <div data-height-clip="">
        <div
          ref={body}
          id={contentId}
          inert={folded}
          data-height-body=""
          className="flex flex-col"
          onPointerDownCapture={uses}
        >
          <div
            className="min-h-0 flex-1"
            // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: React's CSS types lag behind anchor-name.
            style={{ anchorName } as React.CSSProperties}
          />
          {live ? (
            // Stays once an agent was here, so the page above it never changes height by itself.
            <LiveBrowserActionBar
              key={page.id}
              pageId={page.id}
              live={live}
              working={working}
              onStop={stop}
              className="border-t border-border"
            />
          ) : null}
        </div>
      </div>
    </section>
  )
}

function WorkspaceCard({ worktreeId }: { worktreeId: string }): React.JSX.Element | null {
  const now = useShownBrowserCard(worktreeId)
  // What showed last, for the slide shut.
  const [last, setLast] = useState(now)
  const [hadNone, setHadNone] = useState(false)
  useEffect(() => {
    if (now) {
      setLast(now)
      return
    }
    const timer = setTimeout(() => {
      setLast(null)
      setHadNone(true)
    }, panelSlideMs())
    return () => clearTimeout(timer)
  }, [now])
  const place = now ?? last
  return place ? <Panel place={place} arrives={hadNone} leaves={now === null} /> : null
}

/** The built-in browser as a card of the right sidebar. It comes with a page and goes with the last one. */
export default function StudioBrowserPanel(): React.JSX.Element | null {
  const worktreeId = useBrowserCardWorkspace()
  return worktreeId ? <WorkspaceCard key={worktreeId} worktreeId={worktreeId} /> : null
}
