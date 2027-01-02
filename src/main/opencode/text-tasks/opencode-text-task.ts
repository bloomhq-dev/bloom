import { homedir } from 'node:os'
import { mergeCommandEnvironment } from '#shared/shell/launch/command-environment'
import { textGenerationFailure } from '#shared/text-generation/text-generation-failure-copy'
import { cleanAgentAnswer } from '../../text-generation/failures/source-control-agent-failure'
import { wslDistroForCommand } from '#shared/file-access/wsl-paths'
import type { CommitMessagePlan } from '#shared/source-control/ai/generation/commit-message-plan'
import { OpenCodeTextTaskError, runOwnedOpenCodeTextTask } from './opencode-owned-text-task'
import {
  openCodeProviderStart,
  ProviderStartRefusal
} from '../model-launch/opencode-provider-start'
import { modelInOpenCodeArguments } from '../model-launch/opencode-root-model-overlay'
import { runOpenCodeWslTextTask } from './wsl/opencode-wsl-text-task'
import { killSourceControlAgentProcess } from '../../text-generation/execution/source-control-agent-termination'
import {
  clearLocalGenerationCancelToken,
  localGenerationLaneKey,
  setLocalGenerationCancelToken
} from '../../text-generation/execution/source-control-generation-lanes'
import { processEnvWithoutAgentSession } from '#shared/agent-launch/startup/parent-agent-session-env'
import { SOURCE_CONTROL_GENERATION_TIMEOUT_MS } from '../../text-generation/execution/source-control-generation-limits'
import type {
  InternalTextGenerationResult,
  LocalGenerationTarget,
  SpawnSourceControlAgent,
  TextGenerationOperation
} from '../../text-generation/source-control-text-generation-types'

/** These texts go past the chats, so the rules on providers have to be kept here too. */
async function withProviderRules(
  env: NodeJS.ProcessEnv,
  runArgs: readonly string[],
  directory: string
): Promise<NodeJS.ProcessEnv> {
  const given: Record<string, string> = {}
  for (const [name, value] of Object.entries(env)) {
    if (value !== undefined) {
      given[name] = value
    }
  }
  const rules = await openCodeProviderStart({
    agent: 'opencode',
    model: modelInOpenCodeArguments(runArgs),
    version: null,
    env: given,
    homePath: homedir(),
    directory,
    surface: 'text-task'
  })
  return { ...env, ...rules.env }
}

export async function runOpenCodeTextTask(input: {
  plan: CommitMessagePlan
  target: LocalGenerationTarget
  operation: TextGenerationOperation
  spawnAgent: SpawnSourceControlAgent
  shouldExecute?: () => boolean
  legacyVariantFlag?: boolean
  timeoutMs?: number
}): Promise<InternalTextGenerationResult> {
  const task = input.plan.openCodeTask
  if (!task || input.plan.stdinPayload === null) {
    return {
      success: false,
      ...textGenerationFailure('agentCouldNotStart', { label: input.plan.label })
    }
  }
  const canceled = new AbortController()
  const totalTimeoutMs = input.timeoutMs ?? SOURCE_CONTROL_GENERATION_TIMEOUT_MS
  // WSL runtime preparation counts against this deadline too; it is not a separate budget.
  const deadline = AbortSignal.timeout(totalTimeoutMs)
  const signal = AbortSignal.any([canceled.signal, deadline])
  const cancel = () => canceled.abort()
  const lane = localGenerationLaneKey(input.operation, input.target.cwd, input.target.laneId)
  setLocalGenerationCancelToken(lane, cancel)
  try {
    if (input.shouldExecute?.() === false) {
      cancel()
      canceled.signal.throwIfAborted()
    }
    const distro =
      process.platform === 'win32'
        ? wslDistroForCommand(input.target.cwd, input.target.wslDistro)
        : null
    const common = {
      binary: input.plan.binary,
      prefixArgs: task.prefixArgs,
      cwd: input.target.cwd,
      prompt: input.plan.stdinPayload,
      runArgs: task.runArgs,
      legacyVariantFlag: input.legacyVariantFlag,
      operation: input.operation,
      signal
    }
    const env =
      mergeCommandEnvironment(input.target.env, input.plan.env, process.platform) ??
      processEnvWithoutAgentSession()
    const ruled = await withProviderRules(env, task.runArgs, input.target.cwd)
    const rawOutput = distro
      ? await runOpenCodeWslTextTask(
          {
            ...common,
            distro,
            env: input.target.env,
            commandEnv: input.plan.env,
            timeoutMs: totalTimeoutMs,
            shouldExecute: input.shouldExecute
          },
          { spawnAgent: input.spawnAgent }
        )
      : await runOwnedOpenCodeTextTask({
          ...common,
          env: ruled,
          spawn: input.spawnAgent,
          stop: killSourceControlAgentProcess,
          shouldExecute: input.shouldExecute
        })
    const cleaned = cleanAgentAnswer(rawOutput, input.operation)
    if (!cleaned) {
      throw new OpenCodeTextTaskError('session')
    }
    return { success: true, rawOutput: cleaned, agentLabel: input.plan.label }
  } catch (error) {
    if (
      canceled.signal.aborted ||
      (error instanceof OpenCodeTextTaskError && error.stage === 'superseded')
    ) {
      return { success: false, error: 'Generation canceled.', canceled: true }
    }
    if (error instanceof ProviderStartRefusal) {
      return { success: false, error: error.message }
    }
    return {
      success: false,
      ...(deadline.aborted
        ? textGenerationFailure('timedOut', {
            seconds: totalTimeoutMs / 1000
          })
        : textGenerationFailure(
            error instanceof OpenCodeTextTaskError && error.stage === 'session'
              ? 'agentReportedError'
              : 'agentCouldNotStart',
            { label: input.plan.label }
          ))
    }
  } finally {
    clearLocalGenerationCancelToken(lane, cancel)
  }
}
