import { useTranslate } from '@/i18n/use-translate'
import { inferenceProvider } from '#shared/inference-providers/inference-providers'
import type { ProviderSwitch } from '#shared/inference-providers/provider-accounts'

/** Under the model of a chat whose own OpenCode settings bring in a second provider. */
export function ProviderSwitchNote({
  switches
}: {
  switches: readonly ProviderSwitch[]
}): React.JSX.Element | null {
  const t = useTranslate()
  return switches.length > 0 ? (
    <div className="shrink-0 space-y-0.5 border-t border-border px-2.5 py-1.5 text-xs text-muted-foreground">
      {switches.map(({ agent, providerId }) => {
        const provider = inferenceProvider(providerId).name
        return (
          <p key={agent ?? ''}>
            {agent === null
              ? t(
                  'inferenceProviders.titleElsewhere',
                  'Your OpenCode settings let {{provider}} write the titles',
                  { provider }
                )
              : t(
                  'inferenceProviders.agentElsewhere',
                  'Your OpenCode settings let {{provider}} run “{{agent}}”',
                  { provider, agent }
                )}
          </p>
        )
      })}
    </div>
  ) : null
}
