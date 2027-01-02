// How Claude signs in on a new machine: by a token the person keeps at InstaBox, or its own page.
import { useState } from 'react'
import { Check } from 'lucide-react'
import { AgentIcon } from '@/components/agent/icons/AgentIcon'
import {
  ClaudeTokenSteps,
  useEndsPrivateTerminal
} from '@/components/cloud-machines/ClaudeTokenSteps'
import { isPrivateTerminalAt } from '@/components/cloud-machines/private-terminal/private-terminal'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { CLAUDE_TOKEN_SECRET, type CloudProviderView } from '#shared/cloud-machines/cloud-machines'

const PLACE = 'settings'

export function ClaudeTokenRow({
  provider
}: {
  provider: CloudProviderView
}): React.JSX.Element | null {
  const t = useTranslate()
  const [isOpen, setIsOpen] = useState(() => isPrivateTerminalAt(PLACE))
  useEndsPrivateTerminal(provider.account?.claudeToken === true)
  if (!provider.account) {
    return null
  }
  const there = provider.account.claudeToken
  return (
    <div data-settings-row="" className="space-y-3 py-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <AgentIcon agent="claude" size={20} />
        <div className="min-w-0 flex-1 basis-48">
          <p className="flex items-center gap-1.5 text-sm font-medium">
            {there
              ? t('cloudMachines.token.there', 'Claude signs in by itself')
              : t('cloudMachines.token.let', 'Let Claude sign in by itself')}
            {there ? <Check className="size-3.5 text-muted-foreground" aria-hidden /> : null}
          </p>
          <p className="text-xs text-muted-foreground">
            {there
              ? t(
                  'cloudMachines.token.thereText',
                  'With the token you keep at InstaBox. Codex still asks you, once per machine.'
                )
              : there === null
                ? t(
                    'cloudMachines.token.unknown',
                    'Bloom could not see whether you keep a token of Claude at InstaBox.'
                  )
                : t('cloudMachines.token.once', 'Once for all machines, 3 short steps.')}
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          aria-expanded={isOpen}
          onClick={() => setIsOpen(!isOpen)}
        >
          {isOpen
            ? t('cloudMachines.token.hide', 'Hide')
            : there
              ? t('cloudMachines.token.back', 'Take it back')
              : t('cloudMachines.token.setUp', 'Set up')}
        </Button>
      </div>
      {!isOpen ? null : there ? (
        <ol className="list-decimal space-y-2 pl-5 text-xs">
          <li>
            {t(
              'cloudMachines.token.back1',
              'At InstaBox, under Secrets, delete {{secret}}. Within a minute no machine can use it, and agents ask you to sign in again.',
              { secret: CLAUDE_TOKEN_SECRET }
            )}
          </li>
          <li>
            {t(
              'cloudMachines.token.back2',
              'The token itself ends one year after you made it. If you think someone else has it, ask Anthropic to end it sooner.'
            )}
          </li>
        </ol>
      ) : (
        <ClaudeTokenSteps place={PLACE} />
      )}
    </div>
  )
}
