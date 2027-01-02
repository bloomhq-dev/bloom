import { Suspense, type ReactNode } from 'react'
import { PlayerSlot } from '@/components/player/PlayerSlot'
import { lazyWithRetry } from '@/app-shell/startup/lazy-with-retry'

const StudioBrowserPanel = lazyWithRetry(
  () => import('@/components/browser-card/StudioBrowserPanel')
)
const StudioArtifactsPanel = lazyWithRetry(() => import('./artifacts/StudioArtifactsPanel'))
const StudioTerminalPanel = lazyWithRetry(() => import('./StudioTerminalPanel'))

/** Stacks Orca's right sidebar on the browser, the artifacts, the player and the terminal panel; off, it adds no box around it. */
export function StudioRightColumn({
  on,
  open,
  children
}: {
  on: boolean
  open: boolean
  children: ReactNode
}): React.JSX.Element {
  return (
    <div
      data-studio-right=""
      className={on ? 'flex min-h-0 shrink-0 flex-col gap-2' : 'contents'}
      hidden={on && !open}
    >
      {children}
      {on && open ? (
        <Suspense fallback={null}>
          <StudioBrowserPanel />
        </Suspense>
      ) : null}
      {on && open ? (
        <Suspense fallback={null}>
          <StudioArtifactsPanel />
        </Suspense>
      ) : null}
      {on && open ? <PlayerSlot side="right" /> : null}
      {on && open ? (
        <Suspense fallback={null}>
          <StudioTerminalPanel />
        </Suspense>
      ) : null}
    </div>
  )
}
