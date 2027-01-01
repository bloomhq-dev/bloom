import { useEffect, useId, useLayoutEffect, useRef } from 'react'
import { ChevronDown, SquareTerminal } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { tooLow } from '@/components/panel-heights/too-low'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { getRemoteRuntimePtyEnvironmentId } from '@/runtime/hosted-terminals/identity/remote-runtime-pty-owner'
import { useAppStore } from '@/store'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { revealFloatingWorkspacePanel } from '@/store/workspaces/floating/floating-workspace-panel-reveal'
import { emptyTerminalHeight } from '@/components/panel-heights/panel-height-store'
import { PanelHeightHandle } from '@/components/panel-heights/PanelHeightHandle'
import { usePanelHeight } from '@/components/panel-heights/use-panel-height'
import { StudioDot } from './StudioDot'
import { useStudioComputers } from './studio-computers'
import { toRuntimeExecutionHostId } from '#shared/execution-host/execution-host'
import { FLOATING_TERMINAL_WORKTREE_ID } from '#shared/workspace/identity/floating-workspace-id'
import { SHOW_TERMINAL_PANEL_EVENT } from './show-terminal-panel-event'
import { useTerminalFold } from './use-terminal-fold'

/** Its header, its tabs and a few lines. */
const LEAST = 150
/** Part of the column, or as high as its list while nothing is open. */
const automaticHeight = ({ height }: { height: number }): number =>
  Math.floor(Math.min(height * 0.35, emptyTerminalHeight() ?? height * 0.28))

/** The computer of the open terminal: this one, or the server a Run button opened it on. */
function useTerminalComputerId(): string {
  const tabId = useAppStoreKey(
    'activeTabIdByWorktree',
    (active) => active[FLOATING_TERMINAL_WORKTREE_ID]
  )
  const ptyId = useAppStoreKey(
    'tabsByWorktree',
    (tabs) => tabs[FLOATING_TERMINAL_WORKTREE_ID]?.find(({ id }) => id === tabId)?.ptyId
  )
  const environmentId = ptyId ? getRemoteRuntimePtyEnvironmentId(ptyId) : null
  return environmentId ? toRuntimeExecutionHostId(environmentId) : 'local'
}

/** The place of Orca's floating terminal; studio.css lays that panel over it and slides both. */
export default function StudioTerminalPanel(): React.JSX.Element {
  const t = useTranslate()
  const root = useRef<HTMLElement>(null)
  const contentId = useId()
  const open = useAppStoreKey('floatingWorkspacePanelOpen')
  const { folded: wantsFold, toggle, fold } = useTerminalFold()
  const {
    shut,
    canOpen,
    column,
    open: makeRoom
  } = usePanelHeight(root, {
    id: 'terminal',
    folded: wantsFold,
    least: LEAST,
    auto: automaticHeight,
    fold
  })
  const squeezed = shut === 'squeezed'
  const folded = wantsFold || shut !== null
  const { computers } = useStudioComputers()
  const computerId = useTerminalComputerId()
  const here = computers.find((computer) => computer.id === computerId)
  useEffect(() => {
    const show = (): void => {
      if (squeezed && canOpen) {
        makeRoom()
      }
    }
    window.addEventListener(SHOW_TERMINAL_PANEL_EVENT, show)
    return () => window.removeEventListener(SHOW_TERMINAL_PANEL_EVENT, show)
  }, [squeezed, canOpen, makeRoom])
  useLayoutEffect(() => {
    const app = root.current?.closest('.app-layout')
    app?.setAttribute('data-studio-terminal', '')
    return () => {
      if (useAppStore.getState().floatingWorkspacePanelOpen) {
        // Left open, the terminal waits out of sight; StudioTopBar lifts this once it closes.
        app?.setAttribute('data-studio-terminal', 'away')
      } else {
        app?.removeAttribute('data-studio-terminal')
      }
    }
  }, [])
  useLayoutEffect(() => {
    const app = root.current?.closest('.app-layout')
    app?.toggleAttribute('data-studio-terminal-folded', folded)
    app?.toggleAttribute('data-studio-terminal-squeezed', squeezed)
  }, [folded, squeezed])
  return (
    <section
      ref={root}
      data-look-panel=""
      data-studio-terminal-panel=""
      data-height-panel={folded ? 'folded' : 'open'}
      className="relative w-0 min-w-full shrink-0"
    >
      <PanelHeightHandle id="terminal" column={column} label={t('studio.terminal', 'Terminal')} />
      <h2 className="h-(--app-header-height) text-[13px] font-semibold">
        <button
          type="button"
          data-studio-terminal-fold=""
          aria-expanded={!folded}
          aria-controls={contentId}
          aria-disabled={squeezed && !canOpen}
          title={squeezed && !canOpen ? tooLow(t) : undefined}
          className={cn(
            'flex size-full items-center gap-2 rounded-t-[inherit] border-b px-3 text-left outline-none transition-[border-color] duration-[260ms] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring motion-reduce:transition-none',
            folded ? 'border-transparent' : 'border-border'
          )}
          onClick={(event) => {
            if (!squeezed) {
              toggle(event)
            } else if (canOpen) {
              makeRoom()
            }
          }}
        >
          <SquareTerminal className="size-4 shrink-0" aria-hidden />
          {t('studio.terminal', 'Terminal')}
          {here ? (
            <>
              <StudioDot tone={here.tone} />
              <span className="truncate font-normal">{here.name}</span>
            </>
          ) : null}
          <ChevronDown
            aria-hidden
            className={cn(
              'mr-0.5 ml-auto size-3 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none',
              folded && '-rotate-90'
            )}
          />
        </button>
      </h2>
      <div
        id={contentId}
        data-studio-terminal-slot=""
        inert={folded}
        className="flex items-center justify-center"
      >
        {open ? null : (
          <Button
            variant="outline"
            size="sm"
            onClick={() => revealFloatingWorkspacePanel(useAppStore.getState())}
          >
            {t('studio.openTerminal', 'Open the terminal')}
          </Button>
        )}
      </div>
    </section>
  )
}
