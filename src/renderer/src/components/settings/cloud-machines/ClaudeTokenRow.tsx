// How Claude signs in on a new machine: by a token the person keeps at InstaBox, or its own page.
import { useState } from 'react'
import { AgentIcon } from '@/components/agent/icons/AgentIcon'
import { ClaudeTokenSteps } from '@/components/cloud-machines/ClaudeTokenSteps'
import { ClaudeTokenThere } from '@/components/cloud-machines/ClaudeTokenThere'
import { useClaudeTokenPart } from '@/components/cloud-machines/use-claude-token-part'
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
  const there = provider.account?.claudeToken ?? null
  const part = useClaudeTokenPart(PLACE, there)
  const [isBackOpen, setIsBackOpen] = useState(false)
  if (!provider.account) {
    return null
  }
  if (there) {
    return (
      <div data-settings-row="" className="space-y-3 py-3">
        <ClaudeTokenThere
          provider={provider}
          place={PLACE}
          part={part}
          hint={t('cloudMachines.token.codex', 'Codex still asks you, once per machine.')}
          end={
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-expanded={isBackOpen}
              onClick={() => setIsBackOpen(!isBackOpen)}
            >
              {t('cloudMachines.token.back', 'Take it back')}
            </Button>
          }
        />
        {isBackOpen ? (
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
        ) : null}
      </div>
    )
  }
  return (
    <div data-settings-row="" className="space-y-3 py-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <AgentIcon agent="claude" size={20} />
        <div className="min-w-0 flex-1 basis-48">
          <p className="text-sm font-medium">
            {t('cloudMachines.token.let', 'Let Claude sign in by itself')}
          </p>
          <p className="text-xs text-muted-foreground">
            {there === null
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
          aria-expanded={part.isOpen}
          onClick={() => part.setIsOpen(!part.isOpen)}
        >
          {part.isOpen
            ? t('cloudMachines.token.hide', 'Hide')
            : t('cloudMachines.token.setUp', 'Set up')}
        </Button>
      </div>
      {part.isOpen ? <ClaudeTokenSteps place={PLACE} /> : null}
    </div>
  )
}
