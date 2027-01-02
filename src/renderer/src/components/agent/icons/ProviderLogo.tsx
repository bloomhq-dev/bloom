import { OpenCodeIcon } from '@/components/agent/icons/agent-icon-glyphs'
import { AgentIcon } from '@/components/agent/icons/AgentIcon'
import { RouterPlusIcon, VercelIcon } from '@/components/status-bar/accounts/provider-icons'
import { agentModel } from '#shared/agent-status/presentation/agent-model-words'
import type { InferenceProvider } from '#shared/inference-providers/inference-providers'

/** Relace's own mark, from relace.ai. */
function RelaceIcon({ size }: { size: number }): React.JSX.Element {
  return (
    <svg
      aria-hidden="true"
      className="block shrink-0 text-foreground"
      fill="currentColor"
      height={size}
      width={size}
      viewBox="0 0 32 32"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path d="M14.758 25.037c.967 2.269 2.008 4.665 3.26 6.963H0v-4.515c4.016.12 8.37-.251 12.264-1.496a24 24 0 0 0 2.494-.952" />
      <path d="M32 32h-9.073c-1.764-2.751-3.104-5.893-4.49-9.138a15 15 0 0 0 1.766-1.586c2.188-2.3 3.617-5.302 3.945-9.065.196-2.246-.197-5.639-2.535-7.698-2.145-1.889-5.883-2.616-8.5-.409-1.18.994-1.796 2.343-2.124 3.495-.767 2.696-.463 5.503.175 8.02.495 1.95 1.222 3.845 1.927 5.524a19 19 0 0 1-2.117.812C7.592 23.036 3.68 23.368 0 23.248V0h32z" />
      <path d="M15.842 7.342c.6-.505 1.956-.545 2.972.35.822.724 1.269 2.392 1.115 4.15-.247 2.836-1.287 4.93-2.795 6.515q-.21.22-.434.43c-.556-1.372-1.07-2.788-1.43-4.208-.549-2.163-.687-4.136-.207-5.82v-.002c.2-.705.484-1.166.78-1.415Z" />
    </svg>
  )
}

/** Fireworks' own mark, from fireworks.ai. */
function FireworksIcon({ size }: { size: number }): React.JSX.Element {
  return (
    <svg
      aria-hidden="true"
      className="block shrink-0 text-foreground"
      fill="currentColor"
      height={size}
      width={size}
      viewBox="0 0 85 85"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path d="M81.7 54.2c-3.2.4-26.3 2.6-26.3 2.6S73.6 41.8 75.9 40l-3.3-7.9-19.3 19.2c-6 6-4 10.8 4.4 10.8H85zM12.4 32.1 9.1 40c2.3 1.8 20.5 16.8 20.5 16.8S6.5 54.6 3.3 54.2L0 62.1h27.3c8.4 0 10.4-4.8 4.4-10.8zM58.8 22.9 48.3 48c-3.2 7.8-8.4 7.8-11.6 0L26.2 22.9h8.7c.7 2.8 7.6 25.2 7.6 25.2s6.8-22.1 7.6-25.2z" />
    </svg>
  )
}

/** The provider's own logo, or its first letter where Bloom has none. Its name stands beside it. */
export function ProviderLogo({
  provider,
  size = 14
}: {
  provider: Pick<InferenceProvider, 'name' | 'logo'>
  size?: number
}): React.JSX.Element {
  switch (provider.logo) {
    case 'relace':
      return <RelaceIcon size={size} />
    case 'vercel':
      return <VercelIcon size={size} />
    case 'routerplus':
      return <RouterPlusIcon size={size} />
    case 'fireworks':
      return <FireworksIcon size={size} />
    case 'opencode':
      return <OpenCodeIcon size={size} />
    case null:
      return (
        <span
          aria-hidden
          className="grid shrink-0 place-items-center rounded-[3px] bg-foreground/12 leading-none font-semibold text-foreground"
          style={{ width: size, height: size, fontSize: Math.round(size * 0.65) }}
        >
          {provider.name.charAt(0).toUpperCase()}
        </span>
      )
  }
}

/** Who runs it where the agent can use several, else the agent itself. */
export function ModelSourceIcon({
  agent,
  model,
  size = 14
}: {
  agent: string | undefined
  model: string | null | undefined
  size?: number
}): React.JSX.Element {
  const provider = agentModel(agent, model)?.provider
  return provider ? (
    <ProviderLogo provider={provider} size={size} />
  ) : (
    <AgentIcon agent={agent ?? null} size={size} />
  )
}
