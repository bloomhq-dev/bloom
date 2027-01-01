import React, { useRef, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Popover, PopoverContent } from '@/components/ui/popover'
import { lazyWithPreload } from '@/app-shell/startup/lazy-with-retry'
import { RecoverableRenderErrorBoundary } from '@/components/error-boundaries/RecoverableRenderErrorBoundary'
import type { ResourcePtyEndAllConfirmation } from './pty/ResourcePtyPanel'
import { STATUS_BAR_CONTEXT_MENU_EXEMPT_PROPS } from '../composition/status-bar-context-menu-policy'
import { isUsageOptionsMenuTarget } from '../usage/status-bar-menu-handoff'
import { useResourceUsageStatusController } from './use-resource-usage-status-controller'
import { useStatusBarPeek } from '../composition/use-status-bar-peek'
import { focusFirstComputer } from './computers/computer-line-keys'
import { ResourceUsageStatusTrigger } from './popover/resource-usage-status-trigger'

// The popover's tabs and confirmations load on the trigger's first hover or focus, so the closed segment stays light.
const loadPanel = () => import('./popover/ResourceUsagePopoverPanel')
const Panel = lazyWithPreload(
  () => loadPanel().then((module) => ({ default: module.ResourceUsagePopoverPanel })),
  { reloadKey: 'resource-usage-popover-panel' }
)
const Dialogs = lazyWithPreload(
  () => loadPanel().then((module) => ({ default: module.ResourceUsageDialogs })),
  { reloadKey: 'resource-usage-popover-panel' }
)
const preloadPanel = (): void => {
  Panel.preload()
  Dialogs.preload()
}

export const ResourceUsageStatusSegment = React.memo(
  function ResourceUsageStatusSegment(): React.JSX.Element {
    const controller = useResourceUsageStatusController()
    const popoverRef = useRef<HTMLDivElement>(null)
    const [endAllConfirmation, setEndAllConfirmation] =
      useState<ResourcePtyEndAllConfirmation | null>(null)
    const {
      open,
      setOpen,
      pinned,
      setPinned,
      killConfirm,
      recordFeatureInteraction,
      orphanCount,
      triggerSessionCount,
      commitToneClass,
      daemonUnreachable,
      resourceManagerAriaLabel,
      takeChatOpenedClose
    } = controller
    // Mounted from the first open on, so a confirmation's close animation and focus return run.
    const [dialogsMounted, setDialogsMounted] = useState(open)
    const [dialogsResetKey, setDialogsResetKey] = useState(0)
    if (open && !dialogsMounted) {
      setDialogsMounted(true)
    }

    const changeOpen = (nextOpen: boolean): void => {
      if (nextOpen && !open) {
        takeChatOpenedClose()
        setDialogsResetKey((key) => key + 1)
      }
      setOpen(nextOpen)
    }
    const peek = useStatusBarPeek({
      open,
      setOpen: changeOpen,
      pinned,
      setPinned: (nextPinned) => {
        if (nextPinned && !(open && pinned)) {
          recordFeatureInteraction('resource-manager')
        }
        setPinned(nextPinned)
      },
      focusContent: () => popoverRef.current?.focus()
    })

    return (
      <Popover open={open} onOpenChange={changeOpen}>
        <ResourceUsageStatusTrigger
          daemonUnreachable={daemonUnreachable}
          resourceManagerAriaLabel={resourceManagerAriaLabel}
          commitToneClass={commitToneClass}
          triggerSessionCount={triggerSessionCount}
          orphanCount={orphanCount}
          otherMachineShown={controller.isWorkElsewhere}
          pointerProps={peek.triggerProps}
          onIntent={preloadPanel}
        />

        <PopoverContent
          ref={popoverRef}
          side="top"
          align="end"
          sideOffset={8}
          collisionPadding={8}
          {...STATUS_BAR_CONTEXT_MENU_EXEMPT_PROPS}
          className="flex max-h-(--radix-popover-content-available-height) w-[380px] max-w-[calc(100vw-2rem)] flex-col select-none"
          {...peek.contentProps}
          onKeyDown={focusFirstComputer}
          onOpenAutoFocus={peek.onOpenAutoFocus}
          onCloseAutoFocus={(event) => {
            // A peek never took focus, so its end must not move it to the trigger.
            if (takeChatOpenedClose() || !pinned) {
              event.preventDefault()
            }
          }}
          // Why: activating a tab focuses xterm's DOM node; Radix would read that as focus-outside and close. Outside-click and Escape still close.
          onFocusOutside={(event) => event.preventDefault()}
          onInteractOutside={(event) => {
            if (killConfirm || endAllConfirmation || isUsageOptionsMenuTarget(event.target)) {
              event.preventDefault()
            }
          }}
        >
          <RecoverableRenderErrorBoundary
            boundaryId="status-bar.resource-usage-panel"
            surface="overlay"
            compact
            className="flex-1"
            onReset={() => setDialogsResetKey((key) => key + 1)}
          >
            <Panel.WithFallback
              recoveryEnabled={open}
              fallback={
                <div className="flex flex-1 flex-col">
                  <div className="flex items-center gap-1.5 border-b border-border/60 px-2.5 py-2">
                    <div className="h-5 w-16 rounded bg-muted/60" />
                    <div className="h-5 w-12 rounded bg-muted/40" />
                    <div className="h-5 w-14 rounded bg-muted/40" />
                  </div>
                  <div className="flex flex-1 items-center justify-center py-6 text-muted-foreground">
                    <Loader2 className="size-4 animate-spin" />
                  </div>
                </div>
              }
              controller={controller}
              onConfirmEndAll={setEndAllConfirmation}
            />
          </RecoverableRenderErrorBoundary>
        </PopoverContent>
        {/* Why: hoisted to a sibling of PopoverContent — nested, the Dialog unmounts with the popover mid-interaction and the kill-confirm flow disappears. */}
        {dialogsMounted ? (
          <RecoverableRenderErrorBoundary
            boundaryId="status-bar.resource-usage-dialogs"
            surface="overlay"
            resetKey={dialogsResetKey}
            fallback={() => null}
          >
            <Dialogs.WithFallback
              // Only an open panel can raise a confirmation, so a dismissed one must not reload the window.
              recoveryEnabled={open}
              fallback={null}
              controller={controller}
              endAllConfirmation={endAllConfirmation}
              setEndAllConfirmation={setEndAllConfirmation}
              popoverRef={popoverRef}
            />
          </RecoverableRenderErrorBoundary>
        ) : null}
      </Popover>
    )
  }
)
