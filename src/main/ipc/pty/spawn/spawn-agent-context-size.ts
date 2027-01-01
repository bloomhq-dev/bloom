// How much context an agent in a terminal works with. Given along at each start and never saved with
// the launch, so a restart takes the size of that moment.
import type { TuiAgent } from '#shared/agent-launch/catalog/tui-agent'
import type { SessionOptionValue } from '#shared/native-chat/input/native-chat-session-options'
import { addWslEnvKeys } from '#shared/shell/wsl/wsl-env'
import { claudeTerminalContextSize, codexContextWindow } from '#shared/team/context-sizes'
import type { TeamSettings } from '#shared/team/team-roles'

const CLAUDE_WINDOW_ENV = 'CLAUDE_CODE_AUTO_COMPACT_WINDOW'
// Only a plain Codex command: a wrapper may not pass the option on.
const CODEX_HEAD = /^(?:[^\s"'&|;<>]*[\\/])?codex(?:\.(?:exe|cmd|bat|ps1))?(?=\s|$)/i
const MODEL_ARGUMENT = /\s(?:-m|--model)(?:\s+|=)["']?([\w./:[\]-]+)/

type AgentSpawnArgs = {
  launchAgent?: TuiAgent
  command?: string
  env?: Record<string, string>
  appliedSessionOptions?: Readonly<Record<string, SessionOptionValue>>
}

export function withAgentContextSize<Args extends AgentSpawnArgs>(
  args: Args,
  settings: TeamSettings | null | undefined
): Args {
  const { launchAgent, command, appliedSessionOptions: options } = args
  if (!command || (launchAgent !== 'claude' && launchAgent !== 'codex')) {
    return args
  }
  const model =
    typeof options?.model === 'string' ? options.model : MODEL_ARGUMENT.exec(command)?.[1]
  if (launchAgent === 'codex') {
    const window = command.includes('model_context_window')
      ? null
      : codexContextWindow(settings, model)
    return window === null
      ? args
      : {
          ...args,
          command: command.replace(
            CODEX_HEAD,
            (head) => `${head} -c model_context_window=${window}`
          )
        }
  }
  // What the person set themselves wins.
  const own =
    command.includes('--autocompact') ||
    args.env?.[CLAUDE_WINDOW_ENV] !== undefined ||
    process.env[CLAUDE_WINDOW_ENV] !== undefined
  const size = own ? null : claudeTerminalContextSize(settings, model)
  if (size === null) {
    return args
  }
  const env = { ...args.env, [CLAUDE_WINDOW_ENV]: String(size) }
  if (process.platform === 'win32') {
    addWslEnvKeys(env, [CLAUDE_WINDOW_ENV])
  }
  return { ...args, env }
}
