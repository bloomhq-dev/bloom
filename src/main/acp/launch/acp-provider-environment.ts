import { homedir } from 'node:os'
import { isRoutingRuntime } from '#shared/inference-providers/inference-providers'
import { overlayLaunchEnvironment } from '#shared/shell/launch/environment-overlay'
import { childEnvironmentView } from './acp-structured-launch-skill-roots'
import {
  openCodeProviderStart,
  PROVIDER_KEY_VARIABLES
} from '../../opencode/model-launch/opencode-provider-start'

type LaunchEnvironment = {
  env: Record<string, string>
  envToDelete: string[]
  backgroundCompactionApplied?: boolean
}

/** Sets one chat's OpenCode up for the provider of its model, or refuses to start it. */
export async function withInferenceProviderEnv(
  launched: LaunchEnvironment,
  input: {
    agent: string
    model: string | null
    version: string | null
    /** The agent that runs on keeps the environment it was started with. */
    kept: boolean
    homePath?: string
    cwd: string
    inherited: NodeJS.ProcessEnv
  }
): Promise<LaunchEnvironment> {
  if (!isRoutingRuntime(input.agent) || input.kept) {
    return launched
  }
  const view = childEnvironmentView(launched.env, input.inherited, launched.envToDelete)
  const { env } = await openCodeProviderStart({
    agent: input.agent,
    model: input.model,
    version: input.version,
    env: view,
    homePath: input.homePath ?? homedir(),
    directory: input.cwd
  })
  const inherited = PROVIDER_KEY_VARIABLES.filter((name) => view[name] !== undefined)
  if (Object.keys(env).length === 0 && inherited.length === 0) {
    return launched
  }
  const cleared = { ...launched, envToDelete: [...launched.envToDelete, ...inherited] }
  return { ...cleared, ...overlayLaunchEnvironment(cleared, process.platform, env) }
}
