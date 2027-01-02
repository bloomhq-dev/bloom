// The steps to keep a token of Claude at InstaBox. Bloom only says and starts them: it never asks for the token,
// and the person gives it to InstaBox's own program.
import { useEffect } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { ClaudeTokenStep } from './ClaudeTokenStep'
import { PrivateTerminal } from './private-terminal/PrivateTerminal'
import { usePrivateTerminal } from './private-terminal/private-terminal'
import { refreshCloudAfresh } from './use-cloud-machines'

export function ClaudeTokenSteps({
  place,
  replaces = false
}: {
  /** The card or page these stand in: the one terminal opens there. */
  place: string
  /** InstaBox has one already. */
  replaces?: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const terminal = usePrivateTerminal()
  const isKept = terminal.done.includes('keep')
  useEffect(() => {
    if (isKept) {
      void refreshCloudAfresh()
    }
  }, [isKept])
  return (
    <div className="space-y-3">
      <ol className="space-y-3">
        <ClaudeTokenStep place={place} step="make" number={1}>
          {t('cloudMachines.token.make', 'Let Claude make a token that works for one year')}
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
        {replaces
          ? t(
              'cloudMachines.token.afterReplace',
              'The old one stays until the third step is done. InstaBox hands the token to Claude; no machine and no chat holds it.'
            )
          : t(
              'cloudMachines.token.after',
              'Bloom sees only its name, within a minute. InstaBox hands the token to Claude; no machine and no chat holds it.'
            )}
      </p>
    </div>
  )
}
