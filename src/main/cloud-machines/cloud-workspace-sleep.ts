// A workspace the person opened on a cloud machine themselves sleeps after the same quiet time as a
// job. A job looks after its own machine; see cloud-jobs.ts.
import {
  cloudProviderOfRecipe,
  SLEEP_AFTER_QUIET_MINUTES,
  type CloudProviderId
} from '#shared/cloud-machines/cloud-machines'
import { listEphemeralVmRuntimes } from '#shared/remote-runtime/ephemeral-vm-store/ephemeral-vm-runtime-store'
import type { EphemeralVmRuntimeRecord } from '#shared/remote-runtime/ephemeral-vm-store/ephemeral-vm-runtimes'
import { suspendEphemeralVmWorkspace } from '../ephemeral-vm/workspace-suspend'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import { connectSandboxProvider } from '../sandbox-providers/sandbox-services'
import { sandboxProviderIdOf } from '../sandbox-providers/sandbox-switch'
import { persistedStore } from '../ssh/application/ssh-application-context'
import type { ClaudeSignIns } from './claude-sign-ins'
import type { CloudSettings } from './cloud-settings'

const CALL_TIMEOUT_MS = 30_000
const MINUTE = 60_000
const STAY_AWAKE_EVERY_MS = 4 * MINUTE

/** The workspaces on a machine and what their agents do; null when nobody knows. */
export async function machineRows(
  runtime: OrcaRuntimeService,
  environmentId: string
): Promise<unknown[] | null> {
  const answer: unknown = await runtime.parts.orchestration.callOrchestrationWorkerServer(
    environmentId,
    'worktree.ps',
    {},
    CALL_TIMEOUT_MS
  )
  const rows: unknown =
    answer && typeof answer === 'object' && 'worktrees' in answer ? answer.worktrees : null
  return Array.isArray(rows) ? rows : null
}

/** In Orca's own words. */
export const statesOf = (rows: readonly unknown[]): unknown[] =>
  rows.map((row) => (row && typeof row === 'object' && 'status' in row ? row.status : 'inactive'))

type AwakeWorkspace = {
  id: string
  workspaceId: string
  environmentId: string
  provider: CloudProviderId | null
}

export class CloudWorkspaces {
  private readonly quietSince = new Map<string, number>()
  private readonly heldAwakeAt = new Map<string, number>()
  private looking: Promise<unknown> | null = null

  constructor(
    private readonly runtime: OrcaRuntimeService,
    private readonly userDataPath: string,
    private readonly settings: CloudSettings,
    private readonly signIns: ClaudeSignIns
  ) {}

  any(): boolean {
    return this.awake().length > 0
  }

  /** Opening its workspace also wakes the machine of a job. */
  wokenJobs(): string[] {
    const asleep = this.settings.jobs.filter(({ machine }) => machine === 'asleep')
    if (asleep.length === 0) {
      return []
    }
    const running = new Set(
      this.records().flatMap(({ id, status }) => (status === 'running' ? [id] : []))
    )
    return asleep.flatMap(({ id, runtimeId }) => (runtimeId && running.has(runtimeId) ? [id] : []))
  }

  look(): Promise<unknown> {
    this.looking ??= Promise.all(
      this.awake().map((workspace) =>
        this.one(workspace).catch((error: unknown) =>
          console.warn('[cloud-machines] a workspace could not be looked at', error)
        )
      )
    ).finally(() => (this.looking = null))
    return this.looking
  }

  private records(): EphemeralVmRuntimeRecord[] {
    return listEphemeralVmRuntimes(this.userDataPath).filter(
      ({ recipe }) => recipe && sandboxProviderIdOf(recipe) !== null
    )
  }

  private awake(): AwakeWorkspace[] {
    const ofJobs = new Set(this.settings.jobs.map(({ runtimeId }) => runtimeId))
    return this.records().flatMap(({ id, status, workspaceId, runtimeEnvironmentId, recipe }) =>
      status === 'running' && workspaceId && runtimeEnvironmentId && !ofJobs.has(id)
        ? [
            {
              id,
              workspaceId,
              environmentId: runtimeEnvironmentId,
              provider: cloudProviderOfRecipe(recipe?.id)
            }
          ]
        : []
    )
  }

  private async one({ id, workspaceId, environmentId, provider }: AwakeWorkspace): Promise<void> {
    const rows = await machineRows(this.runtime, environmentId).catch(() => null)
    if (rows && provider) {
      await this.signIns
        .look(provider, environmentId, rows)
        .catch((error: unknown) => console.warn('[cloud-machines]', error))
    }
    const states = rows && statesOf(rows)
    const at = Date.now()
    // A question waits for the person, and not knowing is no reason to stop anything.
    if (states === null || states.includes('working') || states.includes('permission')) {
      this.quietSince.delete(id)
      if (
        states?.includes('working') &&
        at - (this.heldAwakeAt.get(id) ?? 0) > STAY_AWAKE_EVERY_MS
      ) {
        this.heldAwakeAt.set(id, at)
        await this.stayAwake(id, SLEEP_AFTER_QUIET_MINUTES * 60)
      }
      return
    }
    if (this.heldAwakeAt.delete(id)) {
      await this.stayAwake(id, 0)
    }
    const since = this.quietSince.get(id) ?? at
    this.quietSince.set(id, since)
    if (at - since >= SLEEP_AFTER_QUIET_MINUTES * MINUTE && persistedStore) {
      this.quietSince.delete(id)
      await suspendEphemeralVmWorkspace(persistedStore, workspaceId)
    }
  }

  private async stayAwake(id: string, seconds: number): Promise<void> {
    const record = this.records().find((each) => each.id === id)
    const provider = record?.recipe && sandboxProviderIdOf(record.recipe)
    const machineId = record?.recipeResult?.userData?.machineId
    if (provider && typeof machineId === 'string') {
      await (await connectSandboxProvider(provider)).keepAwake?.(machineId, seconds)
    }
  }
}
