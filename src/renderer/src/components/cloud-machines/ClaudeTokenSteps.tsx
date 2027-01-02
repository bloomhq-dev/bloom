// The steps to keep a token of Claude at InstaBox. Bloom only says and starts them: it never asks for the token,
// and the person gives it to InstaBox's own program.
import { useEffect } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { ClaudeTokenStep } from './ClaudeTokenStep'
import { PrivateTerminal } from './private-terminal/PrivateTerminal'
import { endPrivateSteps, usePrivateTerminal } from './private-terminal/private-terminal'
import { refreshCloud } from './use-cloud-machines'

export function ClaudeTokenSteps({
  place,
  className
}: {
  /** The card or page these stand in: the one terminal opens there. */
  place: string
  className?: string
}): React.JSX.Element {
  const t = useTranslate()
  const terminal = usePrivateTerminal()
  const isKept = terminal.done.includes('keep')
  useEffect(() => {
    if (isKept) {
      void refreshCloud()
    }
  }, [isKept])
  return (
    <div className={cn('space-y-3', className)}>
      <ol className="space-y-3">
        <ClaudeTokenStep place={place} step="make" number={1}>
          {t(
            'cloudMachines.token.step1',
            'In a terminal on this computer, let Claude make a token. It works for one year.'
          )}
        </ClaudeTokenStep>
        <ClaudeTokenStep place={place} step="program" number={2}>
          {t('cloudMachines.token.signIn', "Get InstaBox's own program and sign in")}
        </ClaudeTokenStep>
        <ClaudeTokenStep place={place} step="keep" number={3}>
          {t('cloudMachines.token.give', 'Give it the token, never to a chat')}
        </ClaudeTokenStep>
      </ol>
      {terminal.place === place ? <PrivateTerminal /> : null}
      <p className="text-xs text-muted-foreground">
        {t(
          'cloudMachines.token.after',
          'Bloom sees only its name, within a minute. InstaBox hands the token to Claude; no machine and no chat holds it.'
        )}
      </p>
    </div>
  )
}

/** InstaBox says the token is there: what showed it goes. */
export function useEndsPrivateTerminal(isThere: boolean): void {
  useEffect(() => {
    if (isThere) {
      endPrivateSteps()
    }
  }, [isThere])
}
