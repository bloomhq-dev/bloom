import { homedir } from 'node:os'
import {
  isRoutingRuntime,
  PROVIDER_RELAY_TOKEN_VARIABLE
} from '#shared/inference-providers/inference-providers'
import { overlayLaunchEnvironment } from '#shared/shell/launch/environment-overlay'
import { childEnvironmentView } from './acp-structured-launch-skill-roots'
import { openCodeProviderStart } from '../../opencode/model-launch/opencode-provider-start'
import { noteProviderSwitches } from '../../opencode/model-launch/opencode-provider-switches'
import { providerRelay } from '../../inference-providers/relay/provider-relay'

type LaunchEnvironment = {
  env: Record<string, string>
  envToDelete: string[]
  backgroundCompactionApplied?: boolean
  /** Set on a provider Bloom sets up: its token is good only while this app and this agent run. */
  releaseProvider?: () => void
}

/** Sets one chat's OpenCode up for the provider of its model, or refuses to start it. */
export async function withInferenceProviderEnv(
  launched: LaunchEnvironment,
  input: {
    agent: string
    sessionId: string
    model: string | null
    version: string | null
    /** The agent that runs on keeps the environment it was started with. */
    kept: boolean
    homePath?: string
    cwd: string
    inherited: NodeJS.ProcessEnv
    worksAlone?: () => boolean
  }
): Promise<LaunchEnvironment> {
  if (!isRoutingRuntime(input.agent)) {
    return launched
  }
  const view = childEnvironmentView(launched.env, input.inherited, launched.envToDelete)
  const homePath = input.homePath ?? homedir()
  const { agent, model } = input
  await noteProviderSwitches(input.sessionId, {
    agent,
    model,
    env: view,
    homePath,
    directory: input.cwd
  })
  if (input.kept) {
    return launched
  }
  const { env, release } = await openCodeProviderStart({
    agent,
    model,
    version: input.version,
    env: view,
    homePath,
    directory: input.cwd,
    openRelay: (accountId, ownKey) =>
      providerRelay().grant(input.sessionId, accountId, { ownKey, worksAlone: input.worksAlone })
  })
  const inherited =
    view[PROVIDER_RELAY_TOKEN_VARIABLE] === undefined ? [] : [PROVIDER_RELAY_TOKEN_VARIABLE]
  if (Object.keys(env).length === 0 && inherited.length === 0) {
    return launched
  }
  const cleared = { ...launched, envToDelete: [...launched.envToDelete, ...inherited] }
  return {
    ...cleared,
    ...overlayLaunchEnvironment(cleared, process.platform, env),
    ...(release ? { releaseProvider: release } : {})
  }
}

/** The agent's end also ends its way to the provider, with whatever else this launch gives back. */
export function withProviderRelease(
  { releaseProvider }: LaunchEnvironment,
  { release }: { release?: () => Promise<void> }
): { release?: () => Promise<void> } {
  return releaseProvider
    ? {
        release: async () => {
          releaseProvider()
          await release?.()
        }
      }
    : {}
}
