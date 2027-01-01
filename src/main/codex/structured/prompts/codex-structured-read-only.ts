// A read-only Codex session (a bot's look-around or tidy-up): no MCP servers, plugins or web search, and every
// approval answered by the host from Orca's allow-list instead of asking a person nobody is watching.
import {
  codexCommandShells,
  lookAroundShellDecision,
  type ReadOnlySessionMode,
  REPLY_ONLY_REFUSAL
} from '../../../bots/bot-look-around-policy'
import { unwrapCodexPowerShell } from '../../../bots/look-around/bot-look-around-shell-syntax'
import type {
  CodexAppServerConnection,
  CodexAppServerServerRequest
} from '../../app-server/codex-app-server-connection-types'
import {
  CODEX_COMMAND_APPROVAL_METHOD,
  CODEX_FILE_CHANGE_APPROVAL_METHOD,
  CODEX_MCP_ELICITATION_METHOD,
  CODEX_USER_INPUT_METHOD
} from './codex-prompt-registry'
import { isPlainRecord } from '#shared/validation/plain-record'

export { codexReadOnlyThreadConfig } from './codex-read-only-thread-config'

const OWNER_NOT_OFF =
  "Bloom couldn't leave out what you set up in your own Codex, so it won't start this bot with it."
const MCP_NOT_OFF =
  "Orca couldn't turn off this Codex's MCP servers, so it won't start a read-only run with them."
/** Layers Codex loads over a thread's own config, so a server they turn on stays on. */
const LAYERS_OVER_THREAD = new Set([
  'legacyManagedConfigTomlFromFile',
  'legacyManagedConfigTomlFromMdm'
])
const SERVER_NAME = /^[A-Za-z0-9_-]+$/

function layerType(origin: unknown): string | null {
  const name = isPlainRecord(origin) ? origin.name : undefined
  return isPlainRecord(name) && typeof name.type === 'string' ? name.type : null
}

/**
 * `enabled = false` for every MCP server in the effective config this app-server reads from `cwd`
 * (every layer Codex loads: user, system, managed, every project between cwd and its root, and the
 * launch's `-c` flags): there is no one switch for all of them, and a tool marked read-only would
 * otherwise run without an approval to refuse. Throws when that can't be read, or when a layer over
 * the thread's own config turns a server on, so the run doesn't start. The run can't start without
 * this read, so it gets the session's request deadline (the connection's default when unset), not a
 * shorter wait a busy machine can miss. Its error stays the cause, so a missed deadline is reported
 * as one.
 */
export async function codexReadOnlyMcpOff(
  connection: Pick<CodexAppServerConnection, 'request'>,
  cwd: string,
  timeoutMs?: number,
  /** A bot that gets only its own servers: these stay, and so does what an administrator turns on. */
  kept?: ReadonlySet<string>
): Promise<Record<string, false>> {
  const notOff = kept ? OWNER_NOT_OFF : MCP_NOT_OFF
  let response: unknown
  try {
    response = await connection.request(
      'config/read',
      { cwd },
      timeoutMs === undefined ? {} : { timeoutMs }
    )
  } catch (error) {
    throw new Error(notOff, { cause: error })
  }
  const config = isPlainRecord(response) ? response.config : undefined
  const origins = isPlainRecord(response) ? response.origins : undefined
  if (!isPlainRecord(config) || !isPlainRecord(origins)) {
    throw new Error(notOff)
  }
  const servers = config.mcp_servers ?? {}
  if (!isPlainRecord(servers)) {
    throw new Error(notOff)
  }
  const overThread = (name: string): boolean =>
    LAYERS_OVER_THREAD.has(layerType(origins[`mcp_servers.${name}.enabled`]) ?? '')
  const names = Object.keys(servers).filter(
    (name) => !kept || !(kept.has(name) || overThread(name))
  )
  if (names.some((name) => !SERVER_NAME.test(name) || overThread(name))) {
    throw new Error(notOff)
  }
  return Object.fromEntries(names.map((name) => [`mcp_servers.${name}.enabled`, false as const]))
}

/** The launch a read-only thread opens with: its thread config turns off every MCP server
 *  (`codexReadOnlyMcpOff`). That of a bot without its owner's servers turns off all but its own.
 *  Any other launch opens as it is. */
export async function withCodexReadOnlyMcpOff<
  T extends {
    readOnly?: ReadOnlySessionMode
    onlyServers?: readonly string[]
    cwd: string
    threadConfig?: Record<string, unknown>
  }
>(
  connection: Pick<CodexAppServerConnection, 'request'>,
  launch: T,
  timeoutMs?: number
): Promise<T> {
  if (!launch.readOnly && !launch.onlyServers) {
    return launch
  }
  const kept = launch.readOnly ? undefined : new Set(launch.onlyServers)
  const off = await codexReadOnlyMcpOff(connection, launch.cwd, timeoutMs, kept)
  return { ...launch, threadConfig: { ...launch.threadConfig, ...off } }
}

function requestedCommand(params: unknown): string | null {
  if (typeof params !== 'object' || params === null || !('command' in params)) {
    return null
  }
  // An argv array can't be rejoined faithfully (a space inside one argument would read as two
  // words to the check), so only a command string is judged; anything else is declined.
  if (typeof params.command !== 'string') {
    return null
  }
  // On Windows the command arrives inside Codex's PowerShell wrapper; its script is what is judged.
  return (
    (process.platform === 'win32' ? unwrapCodexPowerShell(params.command) : null) ?? params.command
  )
}

/** The host's answer to a read-only session's request; null when it isn't one to answer here. */
export function codexReadOnlyAnswer(
  request: Pick<CodexAppServerServerRequest, 'method' | 'params'>,
  mode: ReadOnlySessionMode = 'look-around'
): { result: unknown } | { error: string } | null {
  switch (request.method) {
    case CODEX_COMMAND_APPROVAL_METHOD: {
      const command = mode === 'look-around' ? requestedCommand(request.params) : null
      const allowed =
        command !== null &&
        lookAroundShellDecision(command, codexCommandShells()).decision === 'allow'
      return { result: { decision: allowed ? 'accept' : 'decline' } }
    }
    case CODEX_FILE_CHANGE_APPROVAL_METHOD:
      return { result: { decision: 'decline' } }
    case CODEX_MCP_ELICITATION_METHOD:
      return { result: { action: 'decline', content: null, _meta: null } }
    case CODEX_USER_INPUT_METHOD:
      return {
        error:
          mode === 'look-around'
            ? 'Nobody is watching a look-around run to answer.'
            : REPLY_ONLY_REFUSAL
      }
    default:
      return null
  }
}
