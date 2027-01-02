// A token of Claude is at InstaBox. That is all Bloom knows of it, until a machine says that Claude refused it.
import { CircleAlert } from 'lucide-react'
import { AgentIcon } from '@/components/agent/icons/AgentIcon'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import type { CloudProviderView } from '#shared/cloud-machines/cloud-machines'
import { ClaudeTokenSteps } from './ClaudeTokenSteps'
import type { ClaudeTokenPart } from './use-claude-token-part'

export function ClaudeTokenThere({
  provider,
  place,
  part,
  hint,
  end
}: {
  provider: CloudProviderView
  place: string
  part: ClaudeTokenPart
  /** Stands behind the line that says what Bloom knows. */
  hint?: string
  end?: React.ReactNode
}): React.JSX.Element {
  const t = useTranslate()
  const isRefused = provider.account?.claudeRefused === true
  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2">
        <AgentIcon agent="claude" size={18} />
        <div className="min-w-0 flex-1 basis-40" role={isRefused ? 'alert' : undefined}>
          <p className="flex items-center gap-1.5 text-sm font-medium">
            {isRefused ? (
              <CircleAlert className="size-3.5 shrink-0 text-destructive" aria-hidden />
            ) : null}
            {isRefused
              ? t('cloudMachines.token.refused', 'Claude could not sign in on a machine')
              : t('cloudMachines.token.there', 'InstaBox has a token of Claude')}
          </p>
          <p className="text-xs text-muted-foreground">
            {isRefused
              ? t(
                  'cloudMachines.token.refusedText',
                  'Claude refused the token at InstaBox. Replace it.'
                )
              : part.isReplaced && !part.isOpen
                ? t(
                    'cloudMachines.token.replaced',
                    'It has the new one. Machines use it within a minute.'
                  )
                : [
                    t(
                      'cloudMachines.token.thereText',
                      'Bloom sees only its name, not whether it works.'
                    ),
                    hint
                  ]
                    .filter(Boolean)
                    .join(' ')}
          </p>
        </div>
        {end}
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-expanded={part.isOpen}
          onClick={() => part.setIsOpen(!part.isOpen)}
        >
          {part.isOpen
            ? t('cloudMachines.token.hide', 'Hide')
            : t('cloudMachines.token.replace', 'Replace')}
        </Button>
      </div>
      {part.isOpen ? <ClaudeTokenSteps place={place} replaces /> : null}
    </div>
  )
}
