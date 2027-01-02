// What a job does on its machine: made by the sandbox provider, reached as one of Bloom's own
// servers, and worked on by an ordinary worker that the asking chat started there.
import { getEphemeralVmRecipeResultConnection } from '#shared/remote-runtime/ephemeral-vm-recipes/ephemeral-vm-recipes'
import {
  listEphemeralVmRuntimes,
  updateEphemeralVmRuntimeStatus
} from '#shared/remote-runtime/ephemeral-vm-store/ephemeral-vm-runtime-store'
import type { EphemeralVmRuntimeRecord } from '#shared/remote-runtime/ephemeral-vm-store/ephemeral-vm-runtimes'
import { WorkerStartParams } from '#shared/rpc-contract/orchestration/orchestration-worker-start-params'
import { cleanupOwnedEphemeralVmRuntime } from '../ephemeral-vm/owned-runtime-cleanup'
import {
  provisionEphemeralVmRuntime,
  suspendEphemeralVmRuntime
} from '../ephemeral-vm/runtime-service'
import { newEphemeralVmInstanceId } from '../ephemeral-vm/runtime-provisioning-persistence'
import {
  connectRuntimeOwnedSshTarget,
  disconnectRuntimeOwnedSshTarget
} from '../ephemeral-vm/runtime-ssh'
import { getRuntimeRecipeContext } from '../ipc/ephemeral-vm/ephemeral-vm-recipe-context'
import {
  getRemoteDispatch,
  isRemoteDispatchTerminal
} from '../runtime/orchestration/db/remote-owned/remote-dispatch-records'
import { getRemoteRunLink } from '../runtime/orchestration/db/remote-owned/remote-run-links'
import { startRemoteOwnedWorker } from '../runtime/orchestration/federation/remote-owned/remote-owned-start'
import { stopRemoteWorker } from '../runtime/orchestration/federation/remote-owned/remote-owned-stop'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import { resolveOrchestrationSessionCaller } from '../runtime/rpc/orchestration/callers/orchestration-session-caller'
import {
  ensureSandboxBase,
  SandboxNotPossibleError
} from '../sandbox-providers/sandbox-project-ready'
import {
  buildFindUnsavedWorkCommand,
  fetchUnsavedWork,
  parseUnsavedWork,
  UNSAVED_WORK_TIMEOUT_MS
} from '../sandbox-providers/sandbox-project-transfer'
import { LABEL_OWNER, sandboxMachineName } from '../sandbox-providers/sandbox-machine-names'
import { getSandboxProviderEntry } from '../sandbox-providers/sandbox-provider-catalog'
import type { SandboxProvider } from '../sandbox-providers/sandbox-provider'
import type { SandboxRunnerServices } from '../sandbox-providers/sandbox-recipe-runner'
import { connectSandboxProvider, getSandboxServices } from '../sandbox-providers/sandbox-services'
import { persistedStore } from '../ssh/application/ssh-application-context'
import { toSandboxRecipe } from '../sandbox-providers/sandbox-switch'
import type { ClaudeSignIns } from './claude-sign-ins'
import { machineRows, statesOf } from './cloud-workspace-sleep'
import { inTurn, setBranchHome } from './cloud-branch-home'
import { CloudJobFinalError, type CloudJobSight, type CloudJobWork } from './cloud-jobs'
import type { CloudJob, CloudSettings } from './cloud-settings'
import { giveJobItsMachine, isAskedOnly } from './cloud-job-machine'
import { tellCoordinator } from './cloud-job-mail'

/** boxd does not say how fast it takes new machines. */
const USUAL_STARTS_PER_MINUTE = 10
const AWAKE_SECONDS = 15 * 60
const CALL_TIMEOUT_MS = 30_000

export type CloudWorkHost = {
  runtime: OrcaRuntimeService
  userDataPath: string
  settings: CloudSettings
  signIns: ClaudeSignIns
}

export function createCloudJobWork(host: CloudWorkHost): CloudJobWork {
  const { runtime, userDataPath, settings, signIns } = host

  const storeOf = () => {
    if (!persistedStore) {
      throw new Error('Bloom has not opened its projects yet.')
    }
    return persistedStore
  }
  const repoOf = (job: CloudJob) => {
    const repo = storeOf().getRepo(job.repoId)
    if (!repo) {
      throw new CloudJobFinalError('The project of this job is not in Bloom any more.')
    }
    return repo
  }
  const findRecord = (runtimeId: string | null) =>
    listEphemeralVmRuntimes(userDataPath).find(({ id }) => id === runtimeId)
  const recordOf = (job: CloudJob): EphemeralVmRuntimeRecord => {
    const record = findRecord(job.runtimeId)
    if (!record) {
      throw new Error('Bloom has no record of the machine of this job.')
    }
    return record
  }
  const projectRootOf = (record: EphemeralVmRuntimeRecord): string => {
    const connection =
      record.recipeResult && getEphemeralVmRecipeResultConnection(record.recipeResult)
    if (connection?.type !== 'ssh') {
      throw new Error('This record does not say where the project is on the machine.')
    }
    return connection.projectRoot
  }
  const call = (job: CloudJob, method: string, params: unknown) => {
    if (!job.environmentId) {
      throw new Error('This machine has no connection yet.')
    }
    return runtime.parts.orchestration.callOrchestrationWorkerServer(
      job.environmentId,
      method,
      params,
      CALL_TIMEOUT_MS
    )
  }
  const machineOf = async (
    job: CloudJob
  ): Promise<{ provider: SandboxProvider; services: SandboxRunnerServices; id: string }> => {
    const services = await getSandboxServices(job.provider, userDataPath)
    if (!job.machineId) {
      throw new Error('This job has no machine.')
    }
    return { provider: services.provider, services, id: job.machineId }
  }

  const workerContext = async (job: CloudJob) => {
    const params = { ...job.ask.params, from: job.ask.from }
    if (!job.ask.sessionId) {
      return { params, ctx: { runtime } }
    }
    const evidence = { agentSessionId: job.ask.sessionId }
    const { caller, request } = await resolveOrchestrationSessionCaller(
      runtime,
      {
        id: job.id,
        authToken: '',
        method: 'orchestration.workerStart',
        params,
        orchestrationCompatibilityEvidence: evidence
      },
      undefined,
      'from'
    )
    return {
      params: request.params,
      ctx: {
        runtime,
        orchestrationCaller: caller,
        orchestrationCompatibilityEvidence: request.orchestrationCompatibilityEvidence
      }
    }
  }

  const removeRecorded = async (runtimeId: string): Promise<void> => {
    const left = await cleanupOwnedEphemeralVmRuntime(storeOf(), userDataPath, runtimeId)
    if (left.cleanupStatus !== 'succeeded') {
      throw new Error(left.cleanupLastError ?? 'The machine could not be deleted.')
    }
  }
  /** For a machine no agent worked on yet. Without a record the provider still knows its name. */
  const removeMachine = async (from: CloudJob['provider'], runtimeId: string): Promise<void> => {
    if (findRecord(runtimeId)) {
      return removeRecorded(runtimeId)
    }
    const { provider } = await getSandboxServices(from, userDataPath)
    const machine = await provider.find(sandboxMachineName(runtimeId))
    if (machine) {
      await provider.remove(machine.id)
    }
  }

  const fetchWork = async (job: CloudJob): Promise<string[]> => {
    const { services, provider, id } = await machineOf(job)
    const root = projectRootOf(recordOf(job))
    const answer = await provider.run(
      id,
      buildFindUnsavedWorkCommand(root),
      UNSAVED_WORK_TIMEOUT_MS
    )
    const refs = answer.exitCode === 0 ? parseUnsavedWork(answer.stdout) : null
    if (refs === null) {
      throw new Error('Bloom could not read what is on the machine, so its work is still there.')
    }
    if (refs.length === 0) {
      return []
    }
    const name = sandboxMachineName(job.runtimeId ?? '')
    const door =
      services.doors.get(name) ??
      (await services.doors.open(
        name,
        await provider.openSsh(id, await services.doors.publicKeyFor(name))
      ))
    return fetchUnsavedWork(repoOf(job).path, door, root, name, refs)
  }

  return {
    allowed: (job) => settings.agreed(job.provider, job.repoId) !== null,

    room: async (id) => {
      const { provider, limits, store } = await getSandboxServices(id, userDataPath)
      const installId = await store.installId()
      const [room, ours, spend] = await Promise.all([
        provider.room?.(),
        provider.list({ [LABEL_OWNER]: installId }),
        limits.maxPerMonth === null ? null : provider.spend?.(startOfMonth())
      ])
      if (spend && limits.maxPerMonth !== null && spend.total >= limits.maxPerMonth) {
        throw new Error(
          `This month's limit of ${spend.currency} ${limits.maxPerMonth} is reached. Raise it in Settings to go on.`
        )
      }
      const byPlan = room?.maxMachines == null ? Infinity : room.maxMachines - room.machines
      return {
        free: Math.min(limits.maxMachines - ours.length, byPlan),
        startsPerMinute: room?.startsPerMinute ?? USUAL_STARTS_PER_MINUTE
      }
    },

    prepare: async (job, signal) => {
      try {
        await ensureSandboxBase({
          userDataPath,
          provider: job.provider,
          repoId: job.repoId,
          signal
        })
      } catch (error) {
        throw error instanceof SandboxNotPossibleError
          ? new CloudJobFinalError(error.message)
          : error
      }
    },

    start: async (given, note, signal) => {
      let job = given
      const noted = async (patch: Partial<CloudJob>): Promise<void> => {
        job = { ...job, ...patch }
        await note(patch)
      }
      const repo = repoOf(job)
      await giveJobItsMachine(job, noted, {
        newId: newEphemeralVmInstanceId,
        finished: (id) => {
          const record = findRecord(id)
          return record?.status === 'running' && record.recipeResult ? machineIn(record) : null
        },
        clear: (id) => removeMachine(job.provider, id),
        make: async (instanceId) => {
          const made = await provisionEphemeralVmRuntime({
            userDataPath,
            repoPath: repo.path,
            repoId: repo.id,
            recipe: toSandboxRecipe(getSandboxProviderEntry(job.provider)),
            instanceId,
            workspaceName: job.title,
            ref: job.startSha,
            branch: job.branch,
            signal
          })
          if (!made.ok) {
            throw new Error(made.start.error)
          }
          return machineIn(made.runtime)
        }
      })
      const record = recordOf(job)
      const root = projectRootOf(record)

      await noted({ step: 'connect' })
      if (!record.recipeResult) {
        throw new Error('This machine was not finished.')
      }
      const connection = getEphemeralVmRecipeResultConnection(record.recipeResult)
      if (connection.type !== 'ssh') {
        throw new Error('This machine has no SSH address.')
      }
      const ssh = await connectRuntimeOwnedSshTarget({ runtimeId: record.id, connection })
      updateEphemeralVmRuntimeStatus(userDataPath, record.id, {
        sshTargetId: ssh.targetId,
        runtimeEnvironmentId: ssh.environmentId
      })
      await noted({ environmentId: ssh.environmentId })

      await noted({ step: 'project' })
      await call(job, 'repo.add', { path: root })

      await noted({ step: 'agent' })
      const { params, ctx } = await workerContext(job)
      const receipt = await startRemoteOwnedWorker(
        runtime,
        WorkerStartParams.parse({
          ...withoutPlace(params),
          // The dial counts what runs on the person's own computers.
          moreWorkers: true,
          task: job.taskId,
          on: ssh.environmentId,
          worktree: `path:${root}`
        }),
        ctx,
        job.id
      )
      const started = readReceipt(receipt)
      if (!started.dispatchId || started.state === 'failed') {
        throw new Error(started.lastError ?? 'The agent did not start on the machine.')
      }
      await noted({ dispatchId: started.dispatchId })
      const worktreeId = getRemoteDispatch(
        runtime.parts.orchestration.getOrchestrationDb(),
        started.dispatchId
      )?.worktree_id
      if (worktreeId) {
        updateEphemeralVmRuntimeStatus(userDataPath, record.id, {
          workspaceId: worktreeId,
          workspaceName: job.title
        })
        await noted({ workspaceId: worktreeId })
      }
    },

    look: async (job) => {
      if (!job.environmentId) {
        return 'unknown'
      }
      const rows = await machineRows(runtime, job.environmentId)
      if (rows === null) {
        return 'unknown'
      }
      // How the job itself stands does not wait on this.
      const isRefused = await signIns
        .look(job.provider, job.environmentId, rows)
        .catch((error: unknown) => console.warn('[cloud-machines]', error))
      if (isRefused) {
        await tellCoordinator(runtime, job, 'sign-in-refused')
      }
      const states = statesOf(rows)
      if (states.includes('working')) {
        return 'working'
      }
      if (states.includes('permission')) {
        return 'asks'
      }
      return workerSight(runtime, job)
    },

    bringHome: (job) =>
      inTurn(repoOf(job).path, async () => {
        const home = await setBranchHome({
          repoPath: repoOf(job).path,
          refs: await fetchWork(job),
          branch: job.branch,
          startSha: job.startSha
        })
        if (home.branch !== job.branch) {
          await settings.patchJob(job.id, { branch: home.branch })
        }
        return { commits: home.commits }
      }),

    stop: async (job) => {
      const db = runtime.parts.orchestration.getOrchestrationDb()
      const record = job.dispatchId ? getRemoteDispatch(db, job.dispatchId) : undefined
      const link = record && getRemoteRunLink(db, record.conversation_id)
      if (record && link && !isRemoteDispatchTerminal(record)) {
        await stopRemoteWorker(runtime, link, record.dispatch_id, undefined)
      }
    },

    sleep: async (job) => {
      const record = recordOf(job)
      const context = await getRuntimeRecipeContext(storeOf(), userDataPath, record.id)
      const result = await suspendEphemeralVmRuntime({
        userDataPath,
        repoPath: context.repoPath,
        recipe: context.recipe,
        runtimeId: record.id
      })
      if (!result.ok) {
        throw new Error(result.error)
      }
      await disconnectRuntimeOwnedSshTarget(record.sshTargetId).catch(() => undefined)
    },

    stayAwake: async (job, awake) => {
      if (job.machineId) {
        const provider = await connectSandboxProvider(job.provider)
        await provider.keepAwake?.(job.machineId, awake ? AWAKE_SECONDS : 0)
      }
    },

    remove: async (job) => {
      if (isAskedOnly(job) && job.runtimeId) {
        await removeMachine(job.provider, job.runtimeId)
      } else if (job.runtimeId) {
        await removeRecorded(job.runtimeId)
      }
    },

    tell: (job, what) => tellCoordinator(runtime, job, what)
  }
}

function machineIn(record: EphemeralVmRuntimeRecord): { machineId: string | null } {
  const id = record.recipeResult?.userData?.machineId
  return { machineId: typeof id === 'string' ? id : null }
}

/** Where a worker goes is the machine's business here; the rest of what was asked stays. */
function withoutPlace(params: unknown): Record<string, unknown> {
  const {
    spec: _spec,
    taskTitle: _title,
    deps: _deps,
    parent: _parent,
    on: _on,
    worktree: _worktree,
    name: _name,
    repo: _repo,
    baseBranch: _base,
    run: _run,
    terminal: _terminal,
    moreWorkers: _more,
    ...others
  } = params && typeof params === 'object' ? Object.fromEntries(Object.entries(params)) : {}
  return others
}

function readReceipt(receipt: unknown): {
  dispatchId?: string
  state?: string
  lastError?: string
} {
  const values: Record<string, unknown> =
    receipt && typeof receipt === 'object' ? { ...receipt } : {}
  const text = (name: string): string | undefined => {
    const value = values[name]
    return typeof value === 'string' ? value : undefined
  }
  return { dispatchId: text('dispatchId'), state: text('state'), lastError: text('lastError') }
}

/** What its worker said last; a later follow-up of the same Task there counts too. */
function workerSight(runtime: OrcaRuntimeService, job: CloudJob): CloudJobSight {
  if (!job.environmentId) {
    return 'unknown'
  }
  const { db } = runtime.parts.orchestration.getOrchestrationDb()
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the projection names exactly these columns.
  const rows = db
    .prepare(
      `SELECT d.status, d.worker_state,
         EXISTS (SELECT 1 FROM remote_owned_questions q
           WHERE q.dispatch_id = d.dispatch_id AND q.ended IS NULL) AS asks
       FROM remote_dispatches d WHERE d.environment_id = ? ORDER BY d.rowid DESC`
    )
    .all(job.environmentId) as { status: string; worker_state: string | null; asks: number }[]
  const open = rows.filter((row) => !isRemoteDispatchTerminal(row))
  if (open.length > 0) {
    return open.some(({ asks }) => asks === 1) ? 'asks' : 'working'
  }
  const last = rows[0]?.worker_state
  return last === 'failed'
    ? 'failed'
    : last === 'stopped' || last === 'abandoned'
      ? 'stopped'
      : rows.length > 0
        ? 'done'
        : 'unknown'
}

const startOfMonth = (now = new Date()): Date =>
  new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth()))
