import { addWslEnvKeys } from '#shared/shell/wsl/wsl-env'
import type { TuiAgent } from '#shared/agent-launch/catalog/tui-agent'
import { randomUUID, createHash } from 'node:crypto'
import { homedir } from 'node:os'
import { agentHookServer } from '../agent-hooks/server/agent-hook-server'
import {
  tokenizeStartupCommand,
  type AgentStartupShell
} from '#shared/agent-launch/startup/tui-agent-startup-shell'
import { isOpenCodeRunCommand } from '#shared/agent-status/process/opencode-headless-command'
import {
  OPENCODE_STARTUP_PROMPT_SHA256_ENV,
  OPENCODE_STARTUP_PROMPT_NONCE_ENV,
  OPENCODE_STARTUP_PROMPT_ENDPOINT_ENV,
  OPENCODE_STARTUP_PROMPT_BODY_ENV,
  OPENCODE_STARTUP_PROMPT_SHELL_ENV,
  OPENCODE_STARTUP_EFFORT_ENV
} from '#shared/agent-launch/startup/opencode-startup-prompt'

const intentKeys = [
  OPENCODE_STARTUP_PROMPT_SHA256_ENV,
  OPENCODE_STARTUP_PROMPT_NONCE_ENV,
  OPENCODE_STARTUP_PROMPT_ENDPOINT_ENV,
  OPENCODE_STARTUP_PROMPT_BODY_ENV,
  OPENCODE_STARTUP_PROMPT_SHELL_ENV,
  OPENCODE_STARTUP_EFFORT_ENV
]

import { deleteRequestedEnvKeys } from '../pty/host-env/path'
import { probeOpenCodeLaunchCapabilities } from './model-launch/opencode-launch-capabilities'
import { reserveOpenCodeStartupPrompt } from './startup-prompts/opencode-startup-prompt-owner'
import { installOpenCodeStartupPromptForLaunch } from './startup-prompts/opencode-startup-prompt-installer'
import { needsOpenCodePrivateServer, withOpenCodeStandaloneServer } from './opencode-private-server'
import { applyOpenCodeRootModelOverlay } from './model-launch/opencode-root-model-launch'
import { modelInOpenCodeCommand } from './model-launch/opencode-root-model-overlay'
import { openCodeProviderStart } from './model-launch/opencode-provider-start'

/** Refuses what Bloom may not start in a terminal, and hands on the rules for the rest. */
async function keepTerminalToItsProvider(
  command: string,
  launchEnv: Record<string, string>,
  probeEnv: Record<string, string>,
  options: { shell?: AgentStartupShell; cwd?: string; envToDelete: string[] },
  cli: { version: string | null; pluginApi: string | null }
): Promise<string> {
  const rules = await openCodeProviderStart({
    agent: 'opencode',
    model: options.shell ? modelInOpenCodeCommand(command, options.shell) : null,
    version: cli.version,
    env: { ...probeEnv, ...launchEnv },
    homePath: homedir(),
    directory: options.cwd ?? homedir(),
    surface: 'terminal'
  })
  if (!rules.env.OPENCODE_CONFIG_CONTENT) {
    return command
  }
  Object.assign(launchEnv, rules.env)
  const deletion = options.envToDelete.indexOf('OPENCODE_CONFIG_CONTENT')
  if (deletion !== -1) {
    options.envToDelete.splice(deletion, 1)
  }
  // A shared server would never read this start's rules.
  return cli.pluginApi === 'v2' && options.shell
    ? withOpenCodeStandaloneServer(command, options.shell)
    : command
}

/** The same where OpenCode did not tell what it can do; another program's command is left alone. */
async function keepUnprobedTerminal(
  command: string | undefined,
  env: Record<string, string> | undefined,
  probeEnv: Record<string, string>,
  options: Parameters<typeof keepTerminalToItsProvider>[3] & { wsl?: object },
  version: string | null
): Promise<{ env: Record<string, string> | undefined; command: string | undefined }> {
  if (options.wsl || !command || !/\bopencode2?\b/.test(command)) {
    return { env, command }
  }
  const launchEnv = { ...env }
  const cli = { version, pluginApi: null }
  await keepTerminalToItsProvider(command, launchEnv, probeEnv, options, cli)
  return { env: Object.keys(launchEnv).length > 0 ? launchEnv : env, command }
}

export async function prepareOpenCodePtyLaunch(options: {
  command: string | undefined
  agent?: TuiAgent
  env: Record<string, string> | undefined
  envToDelete: string[]
  cwd?: string
  connectionId?: string | null
  isFreshLaunch: boolean
  wsl?: { distro?: string }
  shell?: AgentStartupShell
}): Promise<{ env: Record<string, string> | undefined; command: string | undefined }> {
  let command = options.command
  const env = options.env ? { ...options.env } : undefined
  const requestedPrompt = env?.[OPENCODE_STARTUP_PROMPT_SHA256_ENV]
  const body = env?.[OPENCODE_STARTUP_PROMPT_BODY_ENV]
  const shell = env?.[OPENCODE_STARTUP_PROMPT_SHELL_ENV]
  const effort = env?.[OPENCODE_STARTUP_EFFORT_ENV]
  if (env) {
    delete env.ORCA_OPENCODE_PLUGIN_API
    for (const key of intentKeys) {
      delete env[key]
    }
  }
  // Providers merge their own ambient environment after this preparation.
  if (!options.envToDelete.includes('ORCA_OPENCODE_PLUGIN_API')) {
    options.envToDelete.push('ORCA_OPENCODE_PLUGIN_API')
  }
  for (const key of intentKeys) {
    if (!options.envToDelete.includes(key)) {
      options.envToDelete.push(key)
    }
  }
  if (options.connectionId || !options.isFreshLaunch) {
    return { env, command }
  }
  const probeEnv: Record<string, string> = {}
  for (const [key, value] of Object.entries({ ...process.env, ...env })) {
    if (value !== undefined) {
      probeEnv[key] = value
    }
  }
  deleteRequestedEnvKeys(probeEnv, options.envToDelete)
  const capabilities = await probeOpenCodeLaunchCapabilities({
    ...options,
    env: probeEnv
  })
  if (!capabilities || capabilities.pluginApi === 'unknown') {
    return keepUnprobedTerminal(command, env, probeEnv, options, capabilities?.version ?? null)
  }
  const launchEnv: Record<string, string> = {
    ...env,
    ORCA_OPENCODE_PLUGIN_API: capabilities.pluginApi
  }
  options.envToDelete.splice(options.envToDelete.indexOf('ORCA_OPENCODE_PLUGIN_API'), 1)
  if (
    capabilities.promptMode === 'prefill' &&
    !options.wsl &&
    launchEnv.ORCA_AGENT_LAUNCH_TOKEN &&
    requestedPrompt &&
    body &&
    command &&
    (shell === 'posix' || shell === 'powershell' || shell === 'cmd') &&
    createHash('sha256').update(body).digest('hex') === requestedPrompt
  ) {
    const parsed = tokenizeStartupCommand(command, shell)
    const last = parsed.ok ? parsed.tokens.length - 1 : -1
    if (
      parsed.ok &&
      !isOpenCodeRunCommand(parsed.tokens, shell) &&
      parsed.tokens.filter((token) => token === '--prompt').length === 1 &&
      parsed.tokens[last - 1] === '--prompt' &&
      parsed.tokens[last] === body &&
      !parsed.spans[last].divergesFromShell &&
      !parsed.spans[last - 1].divergesFromShell
    ) {
      const endpoint = agentHookServer.endpointFilePath
      if (endpoint) {
        launchEnv[OPENCODE_STARTUP_PROMPT_SHA256_ENV] = requestedPrompt
        launchEnv[OPENCODE_STARTUP_PROMPT_BODY_ENV] = body
        launchEnv[OPENCODE_STARTUP_PROMPT_NONCE_ENV] = randomUUID()
        launchEnv[OPENCODE_STARTUP_PROMPT_ENDPOINT_ENV] = endpoint
        if (installOpenCodeStartupPromptForLaunch(launchEnv, false, probeEnv)) {
          for (const key of [
            'OPENCODE_CONFIG_DIR',
            'ORCA_OPENCODE_CONFIG_DIR',
            'ORCA_OPENCODE_SOURCE_CONFIG_DIR'
          ]) {
            const deletion = options.envToDelete.indexOf(key)
            if (launchEnv[key] && deletion !== -1) {
              options.envToDelete.splice(deletion, 1)
            }
          }
        }
        const nonce = launchEnv[OPENCODE_STARTUP_PROMPT_NONCE_ENV]
        if (nonce && reserveOpenCodeStartupPrompt(nonce, requestedPrompt)) {
          command = command.slice(0, parsed.spans[last - 1].start).trimEnd()
        } else {
          for (const key of intentKeys) {
            delete launchEnv[key]
          }
        }
        for (const key of intentKeys) {
          if (launchEnv[key]) {
            options.envToDelete.splice(options.envToDelete.indexOf(key), 1)
          }
        }
      }
    }
  }
  if (capabilities.pluginApi === 'v2' && options.shell && !options.wsl && command) {
    command = await applyOpenCodeRootModelOverlay({
      command,
      shell: options.shell,
      version: capabilities.version,
      launchEnv,
      probeEnv,
      envToDelete: options.envToDelete,
      cwd: options.cwd,
      promptBody: body,
      effort
    })
    // Only launches that would start the shared service may claim its port.
    const standalone = withOpenCodeStandaloneServer(command, options.shell)
    if (standalone !== command && needsOpenCodePrivateServer(probeEnv)) {
      command = standalone
    }
  }
  if (!options.wsl && command) {
    command = await keepTerminalToItsProvider(command, launchEnv, probeEnv, options, capabilities)
  }
  if (options.wsl) {
    addWslEnvKeys(launchEnv, ['ORCA_OPENCODE_PLUGIN_API'])
  }
  return { env: launchEnv, command }
}
