import { lazy, Suspense, useEffect, useRef } from 'react'
import { Lock, SquareTerminal, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { closePrivateTerminal, keepPrivateTerminal, usePrivateTerminal } from './private-terminal'

const PrivateTerminalScreen = lazy(() => import('./PrivateTerminalScreen'))

/** The one small terminal under the three steps. */
export function PrivateTerminal(): React.JSX.Element {
  const t = useTranslate()
  const { phase, run, why } = usePrivateTerminal()
  const box = useRef<HTMLElement>(null)
  useEffect(keepPrivateTerminal, [])
  useEffect(() => {
    void box.current?.scrollIntoView({ block: 'nearest' })
  }, [run])
  return (
    <section
      ref={box}
      aria-label={t('cloudMachines.terminal.title', 'Terminal')}
      className="scroll-my-10 overflow-hidden rounded-lg border border-border bg-background"
    >
      <header className="flex items-center gap-2 border-b border-border py-1 pr-1 pl-3">
        <SquareTerminal className="size-4 shrink-0" aria-hidden />
        <span className="text-xs font-semibold">
          {t('cloudMachines.terminal.title', 'Terminal')}
        </span>
        <p className="flex min-w-0 flex-1 items-center gap-1.5 text-xs text-muted-foreground">
          <Lock className="size-3 shrink-0" aria-hidden />
          <span className="min-w-0">
            {t(
              'cloudMachines.terminal.private',
              'Private: Bloom shows it to no agent and saves nothing'
            )}
          </span>
        </p>
        <Button
          type="button"
          variant="ghost-muted"
          size="icon-sm"
          aria-label={t('cloudMachines.terminal.close', 'Close the terminal')}
          onClick={closePrivateTerminal}
        >
          <X className="size-3.5" />
        </Button>
      </header>
      <div className="h-60">
        <Suspense fallback={null}>
          <PrivateTerminalScreen />
        </Suspense>
      </div>
      <p role="status" className="border-t border-border px-3 py-1.5 text-xs text-muted-foreground">
        {phase === 'failed' ? (
          <span className="text-destructive">
            {why ||
              t(
                'cloudMachines.terminal.failed',
                'That did not work. Read what it says, then run it again.'
              )}
          </span>
        ) : (
          t(
            'cloudMachines.terminal.clipboard',
            'A token you copy stays on the clipboard, where other programs can read it. Copy something else when you are done.'
          )
        )}
      </p>
    </section>
  )
}
