import { useContext, useRef } from 'react'
import { ArrowLeft, ArrowRight, PictureInPicture2, RefreshCw, X } from 'lucide-react'
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import {
  BrowserNavigationControlRow,
  type BrowserNavigationControls
} from './browser-navigation-control-row'
import {
  type BrowserChromeFoldStage,
  useBrowserChromeToolFold
} from './use-browser-chrome-tool-fold'
import {
  BrowserAnnotateToolButton,
  BrowserAnnotateToolMenuItems,
  type BrowserChromeElementTools,
  type BrowserChromeMarkupTool,
  type BrowserChromeNoteActions
} from './browser-annotate-tool-button'
import {
  BrowserCardContext,
  ShowInBrowserCardContext
} from '@/lib/browser/card/browser-card-context'
import {
  BrowserCardMoveItems,
  ShowInCardItem
} from '@/components/browser-card/BrowserCardMoveItems'
import { BrowserCardPageList } from '@/components/browser-card/BrowserCardPageList'
import { BrowserPopOutContext } from '../browser-pop-out-context'
import { noteBrowserPopOutUsed, useBrowserPopOutUsed } from './browser-pop-out-used'
import { MarkupDrawButton } from '../../annotate/markup-tools/MarkupDrawButton'

const BASE_FOLD_STAGES: readonly BrowserChromeFoldStage[] = [
  'annotate',
  'forward',
  'reload',
  'back'
]
const EXTENSION_FOLD_STAGES: readonly BrowserChromeFoldStage[] = ['extensions', ...BASE_FOLD_STAGES]
// Pop out outlives annotate: a split is narrow, and a page is popped out most from there.
const withPopOut = (stages: readonly BrowserChromeFoldStage[]): readonly BrowserChromeFoldStage[] =>
  stages.flatMap((stage) => (stage === 'annotate' ? [stage, 'popOut' as const] : [stage]))
const BASE_FOLD_STAGES_WITH_POP_OUT = withPopOut(BASE_FOLD_STAGES)
const EXTENSION_FOLD_STAGES_WITH_POP_OUT = withPopOut(EXTENSION_FOLD_STAGES)
// Its name goes before any control does.
const BASE_FOLD_STAGES_WITH_NAMED_POP_OUT = [
  'popOutLabel' as const,
  ...BASE_FOLD_STAGES_WITH_POP_OUT
]
const EXTENSION_FOLD_STAGES_WITH_NAMED_POP_OUT = [
  'popOutLabel' as const,
  ...EXTENSION_FOLD_STAGES_WITH_POP_OUT
]

function foldStages(
  extensions: boolean,
  popOut: 'none' | 'sign' | 'named'
): readonly BrowserChromeFoldStage[] {
  if (popOut === 'none') {
    return extensions ? EXTENSION_FOLD_STAGES : BASE_FOLD_STAGES
  }
  if (popOut === 'sign') {
    return extensions ? EXTENSION_FOLD_STAGES_WITH_POP_OUT : BASE_FOLD_STAGES_WITH_POP_OUT
  }
  return extensions ? EXTENSION_FOLD_STAGES_WITH_NAMED_POP_OUT : BASE_FOLD_STAGES_WITH_NAMED_POP_OUT
}

export type BrowserChromeOverflowMenuProps = {
  triggerRef: React.RefObject<HTMLButtonElement | null>
  /** Run after menu close without focus return; focusing the ⋯ trigger would immediately dismiss a new popover or dialog. */
  deferUntilClose: (action: () => void) => void
  onMenuCloseAutoFocus: (event: Event) => void
  /** Back, Forward, and Reload rows shown only while folded out of a narrow toolbar. */
  navigationItems: React.ReactNode
  /** Grab and Draw (plus Annotate and notes when folded out of the toolbar). */
  annotateToolItems: React.ReactNode
}

/**
 * One row for browsing and document previews: navigation, the address, one agent tool and ⋯.
 * Page actions live in the address slot; browser actions live in each surface's ⋯ menu.
 */
export function BrowserChromeToolbar({
  controls,
  addressSlot,
  reloadControl,
  reloadLabel,
  reloadShowsStop = false,
  includeReloadInOverflow = true,
  extensionActions,
  elementTools,
  markup,
  notes,
  shareControl,
  overflowMenu,
  showTourAnchors = false
}: {
  controls: BrowserNavigationControls
  addressSlot: React.ReactNode
  reloadControl?: React.ReactNode
  reloadLabel?: string
  reloadShowsStop?: boolean
  /** False for menus that already list Reload unconditionally (e.g., document previews). */
  includeReloadInOverflow?: boolean
  /** Pinned extension buttons; null where the page's session runs no extensions. `compact` hides them, and unpinned popups anchor to ⋯. */
  extensionActions?:
    | ((
        compact: boolean,
        menuTriggerRef: React.RefObject<HTMLButtonElement | null>
      ) => React.ReactNode)
    | null
  /** Null where the page can't run the element picker; the row then offers Draw alone. */
  elementTools: BrowserChromeElementTools | null
  markup: BrowserChromeMarkupTool
  notes?: BrowserChromeNoteActions | null
  /** Share beside a document chip, which can't hold a nested button the way the address field does. */
  shareControl?: React.ReactNode
  overflowMenu: (props: BrowserChromeOverflowMenuProps) => React.ReactNode
  /** Only the browsing pane anchors the contextual tour; a second anchor would steal its steps. */
  showTourAnchors?: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const rowRef = useRef<HTMLDivElement>(null)
  const overflowTriggerRef = useRef<HTMLButtonElement>(null)
  const popOutPage = useContext(BrowserPopOutContext)
  const popOutUsed = useBrowserPopOutUsed()
  const card = useContext(BrowserCardContext)
  const forCard = useContext(ShowInBrowserCardContext)
  const watchOnly = card?.watchOnly === true
  const popOut = popOutPage
    ? () => {
        noteBrowserPopOutUsed()
        popOutPage()
      }
    : null
  const stages = foldStages(
    extensionActions != null,
    popOut ? (popOutUsed ? 'sign' : 'named') : 'none'
  )
  const folded = useBrowserChromeToolFold(rowRef, stages)
  const popOutFolded = folded.has('popOut')
  const popOutNamed = !popOutUsed && !folded.has('popOutLabel')
  const popOutLabel = t('components.ownBrowserWindow.popOut', 'Pop out')
  const backFolded = folded.has('back')
  const forwardFolded = folded.has('forward')
  const reloadFolded = folded.has('reload')
  const annotateFolded = folded.has('annotate')
  const showFoldedReload = reloadFolded && includeReloadInOverflow
  const hasFoldedNavigation = backFolded || forwardFolded || showFoldedReload

  const afterMenuCloseRef = useRef<(() => void) | null>(null)
  const deferUntilClose = (action: () => void): void => {
    afterMenuCloseRef.current = action
  }
  const onMenuCloseAutoFocus = (event: Event): void => {
    const action = afterMenuCloseRef.current
    if (!action) {
      return
    }
    afterMenuCloseRef.current = null
    event.preventDefault()
    action()
  }

  const foldedNavigation = hasFoldedNavigation ? (
    <>
      {backFolded ? (
        <DropdownMenuItem disabled={!controls.canGoBack} onSelect={controls.goBack}>
          <ArrowLeft className="size-3.5" />
          {t('browser.navigation.back', 'Back')}
        </DropdownMenuItem>
      ) : null}
      {forwardFolded ? (
        <DropdownMenuItem disabled={!controls.canGoForward} onSelect={controls.goForward}>
          <ArrowRight className="size-3.5" />
          {t('browser.navigation.forward', 'Forward')}
        </DropdownMenuItem>
      ) : null}
      {showFoldedReload ? (
        <DropdownMenuItem onSelect={controls.reload}>
          {reloadShowsStop ? <X className="size-3.5" /> : <RefreshCw className="size-3.5" />}
          {reloadLabel ?? t('browser.navigation.reload', 'Reload')}
        </DropdownMenuItem>
      ) : null}
      <DropdownMenuSeparator />
    </>
  ) : null
  const pageItems =
    popOut && popOutFolded ? (
      <>
        {foldedNavigation}
        <DropdownMenuItem onSelect={() => deferUntilClose(popOut)}>
          <PictureInPicture2 className="size-3.5" />
          {popOutLabel}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
      </>
    ) : (
      foldedNavigation
    )
  const navigationItems = (
    <>
      {pageItems}
      {card ? <BrowserCardMoveItems card={card} deferUntilClose={deferUntilClose} /> : null}
      {forCard ? <ShowInCardItem tab={forCard} deferUntilClose={deferUntilClose} /> : null}
    </>
  )

  return (
    <BrowserNavigationControlRow
      rowRef={rowRef}
      controls={controls}
      addressSlot={addressSlot}
      reloadControl={reloadControl}
      reloadLabel={reloadLabel}
      reloadShowsStop={reloadShowsStop}
      hideBack={backFolded}
      hideForward={forwardFolded}
      hideReload={reloadFolded}
      showTourAnchors={showTourAnchors}
      inert={watchOnly}
    >
      <span className="contents" inert={watchOnly}>
        {shareControl}
        {!annotateFolded ? (
          elementTools ? (
            <BrowserAnnotateToolButton
              tools={elementTools}
              markup={markup}
              notes={notes}
              showTourAnchors={showTourAnchors}
            />
          ) : (
            <MarkupDrawButton
              onClick={markup.onToggle}
              disabled={markup.disabled}
              active={markup.active}
              surfaceActive={markup.canShowDiscoveryHint}
            />
          )
        ) : null}
      </span>
      {card ? <BrowserCardPageList worktreeId={card.worktreeId} tabId={card.tabId} /> : null}
      {popOut && !popOutFolded ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              size={popOutNamed ? 'xs' : 'icon-xs'}
              variant={popOutNamed ? 'outline' : 'muted-field-icon'}
              aria-label={popOutLabel}
              onClick={popOut}
            >
              <PictureInPicture2 className="size-3.5" />
              {popOutNamed ? popOutLabel : null}
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom" sideOffset={4}>
            {popOutLabel}
          </TooltipContent>
        </Tooltip>
      ) : null}
      <span
        className="flex shrink-0 items-center"
        // Keep the browsing tour's annotate step anchored to ⋯ when the annotate button itself is folded.
        {...(showTourAnchors && annotateFolded && elementTools
          ? { 'data-contextual-tour-target': 'browser-annotation-control' }
          : {})}
      >
        <span className="contents" inert={watchOnly}>
          {extensionActions?.(folded.has('extensions'), overflowTriggerRef)}
        </span>
        {overflowMenu({
          triggerRef: overflowTriggerRef,
          deferUntilClose,
          onMenuCloseAutoFocus,
          navigationItems,
          annotateToolItems: (
            <BrowserAnnotateToolMenuItems
              tools={elementTools}
              markup={markup}
              notes={notes}
              includeAnnotate={annotateFolded}
            />
          )
        })}
      </span>
    </BrowserNavigationControlRow>
  )
}
