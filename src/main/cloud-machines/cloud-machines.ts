// The cloud machines of this Bloom: what is connected, what runs, and the way in for a worker that
// a chat or a bot wants there.
import {
  CLAUDE_TOKEN_SECRET,
  CLOUD_PROVIDERS,
  isCloudJobOpen,
  MOST_CLOUD_MACHINES,
  type CloudJobView,
  type CloudMachineView,
  type CloudProviderId,
  type CloudProviderView,
  type CloudView,
  type WorkersOn
} from '#shared/cloud-machines/cloud-machines'
import { getAppEnvironment } from '#shared/app-lifecycle/app-environment'
import { botHomeOfSession } from '#shared/bots/chats/bot-home-of'
import { errorMessage } from '#shared/errors/error-message'
import { listEphemeralVmRuntimes } from '#shared/remote-runtime/ephemeral-vm-store/ephemeral-vm-runtime-store'
import type { WorkerStartReceipt } from '#shared/orchestration/workers/orchestration-worker-start-result'
import { botOfSession } from '../bots/chats/bot-session-tabs'
import { botHomeRootOf } from '../bots/workspaces/bot-home-chat-name'
import { isEnvironmentProviderError } from '../environment-providers/environment-provider-driver'
import { resumeEphemeralVmWorkspace } from '../ephemeral-vm/workspace-resume'
import { acceptEphemeralVmWorkspaceWake } from '../ephemeral-vm/workspace-resume-wake'
import { getStructuredAgentSessionHost } from '../native-chat/agent-session-wire/host/structured-agent-session-registry'
import { OrchestrationError } from '../runtime/orchestration/orchestration-error'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import type { RpcContext } from '../runtime/rpc/core'
import { prepareWorkerStart } from '../runtime/rpc/methods/orchestration/worker/worker-start-method'
import type { WorkerStartInput } from '../runtime/rpc/methods/orchestration/worker/start/worker-start-input'
import { forgetSandboxKey, hasSandboxKey, saveSandboxKey } from '../sandbox-providers/sandbox-keys'
import { listSandboxMachines } from '../sandbox-providers/sandbox-limits'
import { sandboxMachineName } from '../sandbox-providers/sandbox-machine-names'
import { getSandboxProviderEntry } from '../sandbox-providers/sandbox-provider-catalog'
import { connectSandboxProvider, getSandboxServices } from '../sandbox-providers/sandbox-services'
import { persistedStore } from '../ssh/application/ssh-application-context'
import { resolveCloudStart } from './cloud-branch-home'
import { createCloudJobWork } from './cloud-job-work'
import { CloudJobs } from './cloud-jobs'
import { readCloudSettings, type CloudJob } from './cloud-settings'

const LOOK_EVERY_MS = 10_000
/** The list asks the provider itself at most this often, however many windows look. */
const ANSWER_KEPT_MS = 8_000
const ONE_JOB_MS = 15 * 60_000

type Ask = Pick<
  RpcContext,
  'runtime' | 'orchestrationCaller' | 'orchestrationCompatibilityEvidence'
>
type ProviderAnswer = Pick<CloudProviderView, 'account' | 'trouble' | 'currency' | 'spent'> & {
  machines: CloudMachineView[]
  spentBy: ReadonlyMap<string, number>
}

export class CloudMachines {
  private readonly answers = new Map<
    CloudProviderId,
    { at: number; answer: Promise<ProviderAnswer> }
  >()
  /** When the choice for one job was first used. */
  private readonly nextUsedAt = new Map<string, number>()
  private timer: NodeJS.Timeout | null = null

  private constructor(
    private readonly runtime: OrcaRuntimeService,
    private readonly userDataPath: string,
    private readonly settings: Awaited<ReturnType<typeof readCloudSettings>>,
    private readonly jobs: CloudJobs
  ) {}

  static async open(runtime: OrcaRuntimeService): Promise<CloudMachines> {
    const userDataPath = getAppEnvironment().getPath('userData')
    const settings = await readCloudSettings(userDataPath)
    const jobs = new CloudJobs(settings, createCloudJobWork({ runtime, userDataPath, settings }))
    await jobs.recover()
    const cloud = new CloudMachines(runtime, userDataPath, settings, jobs)
    cloud.look()
    return cloud
  }

  /** Runs only while there is something to look after. */
  private look(): void {
    if (this.timer || !this.settings.jobs.some(needsCare)) {
      return
    }
    this.timer = setInterval(() => {
      if (this.settings.jobs.some(needsCare)) {
        void this.jobs.kick()
      } else if (this.timer) {
        clearInterval(this.timer)
        this.timer = null
      }
    }, LOOK_EVERY_MS)
    this.timer.unref()
    void this.jobs.kick()
  }

  async view(): Promise<CloudView> {
    const asked = await Promise.all(
      CLOUD_PROVIDERS.map(async (id) => {
        const entry = getSandboxProviderEntry(id)
        const connected = await hasSandboxKey(id)
        const answer = connected ? await this.ask(id) : NOT_ASKED
        const provider: CloudProviderView = {
          id,
          name: entry.name,
          untried: entry.offered === 'untried',
          keyPage: entry.keyPage,
          website: entry.website,
          connected,
          limits: this.settings.of(id).limits,
          account: answer.account,
          trouble: answer.trouble,
          currency: answer.currency,
          spent: answer.spent
        }
        return { provider, answer }
      })
    )
    const spentBy = new Map(asked.flatMap(({ answer }) => [...answer.spentBy]))
    return {
      providers: asked.map(({ provider }) => provider),
      machines: asked.flatMap(({ answer }) => answer.machines),
      jobs: this.settings.jobs.map((job) => jobView(job, spentBy, this.needsOk(job))).toReversed()
    }
  }

  private ask(id: CloudProviderId): Promise<ProviderAnswer> {
    const known = this.answers.get(id)
    if (known && Date.now() - known.at < ANSWER_KEPT_MS) {
      return known.answer
    }
    const answer = this.askNow(id).catch((error: unknown): ProviderAnswer => ({
      ...NOT_ASKED,
      trouble: {
        kind: isEnvironmentProviderError(error, 'unauthorized')
          ? 'key'
          : isEnvironmentProviderError(error, 'unavailable') ||
              isEnvironmentProviderError(error, 'timeout')
            ? 'unreachable'
            : 'other',
        text: errorMessage(error)
      }
    }))
    this.answers.set(id, { at: Date.now(), answer })
    return answer
  }

  private async askNow(id: CloudProviderId): Promise<ProviderAnswer> {
    const { provider, store } = await getSandboxServices(id, this.userDataPath)
    const names = this.machineNames()
    const installId = await store.installId()
    const [account, room, secrets, listed] = await Promise.all([
      provider.account(),
      provider.room?.(),
      // A key that may not read them is no reason to hide the machines.
      provider.secretNames?.().catch(() => null),
      listSandboxMachines(provider, installId, new Set(names.keys()))
    ])
    const claudeToken = secrets ? secrets.includes(CLAUDE_TOKEN_SECRET) : null
    await this.useClaudeToken(id, claudeToken)
    return {
      account: {
        label: account.label,
        plan: room?.plan ?? null,
        planMachines: room?.maxMachines ?? null,
        claudeToken
      },
      trouble: null,
      currency: listed.currency,
      spent: listed.total,
      spentBy: new Map(
        listed.rows.flatMap(({ id: machine, spent }) => (spent === null ? [] : [[machine, spent]]))
      ),
      machines: listed.rows.map((row) => ({
        provider: id,
        id: row.id,
        name: row.name,
        state: row.state,
        since: row.createdAt,
        spent: row.spent,
        title: names.get(row.name)?.title ?? null,
        jobId: names.get(row.name)?.jobId ?? null
      }))
    }
  }

  /** New machines ask for the token as soon as the person keeps one there, and stop when it is gone. */
  private async useClaudeToken(id: CloudProviderId, there: boolean | null): Promise<void> {
    const now = this.settings.of(id)
    const secrets = there ? [CLAUDE_TOKEN_SECRET] : []
    if (there !== null && now.secrets.join() !== secrets.join()) {
      await this.settings.setProvider(id, { ...now, secrets })
    }
  }

  private machineNames(): Map<string, { title: string; jobId: string | null }> {
    const jobs = new Map(this.settings.jobs.map((job) => [job.runtimeId, job]))
    return new Map(
      listEphemeralVmRuntimes(this.userDataPath)
        .filter(({ status }) => status !== 'cleaned')
        .map((record) => [
          sandboxMachineName(record.id),
          {
            title: jobs.get(record.id)?.title ?? record.workspaceName ?? '',
            jobId: jobs.get(record.id)?.id ?? null
          }
        ])
    )
  }

  async connect(id: CloudProviderId, key: string): Promise<void> {
    const entry = getSandboxProviderEntry(id)
    const provider = await entry.connect(key.trim())
    try {
      // Nothing is kept of a key that does not work.
      await provider.account()
    } finally {
      await provider.close?.().catch(() => undefined)
    }
    await saveSandboxKey(id, key.trim())
    this.answers.delete(id)
  }

  /** The machines stay; without the key Bloom only cannot reach them, so open ones are refused first. */
  async disconnect(id: CloudProviderId): Promise<void> {
    const open = this.settings.jobs.filter(
      (job) => job.provider === id && (isCloudJobOpen(job.state) || job.machine === 'awake')
    )
    if (open.length > 0) {
      throw new Error(
        `${open.length === 1 ? 'One machine is' : `${open.length} machines are`} still in use. Put them to sleep or delete them first.`
      )
    }
    await forgetSandboxKey(id)
    this.answers.delete(id)
  }

  async setLimits(
    id: CloudProviderId,
    limits: { maxMachines: number; maxPerMonth: number | null }
  ): Promise<void> {
    await this.settings.setProvider(id, {
      ...this.settings.of(id),
      limits: {
        maxMachines: Math.min(MOST_CLOUD_MACHINES, Math.max(1, Math.round(limits.maxMachines))),
        maxPerMonth: limits.maxPerMonth === null ? null : Math.max(1, limits.maxPerMonth)
      }
    })
    void this.jobs.kick()
  }

  agreed(id: CloudProviderId, repoId: string) {
    return this.settings.agreed(id, repoId)
  }

  async agree(id: CloudProviderId, repoId: string, envFiles: boolean): Promise<void> {
    await this.settings.agree(id, repoId, envFiles, Date.now())
    void this.jobs.kick()
  }

  private needsOk(job: CloudJob): boolean {
    return job.state === 'waiting' && this.settings.agreed(job.provider, job.repoId) === null
  }

  private keysOf(sessionId: string): { chat: string; next: string; bot: string | null } {
    const host = getStructuredAgentSessionHost()
    const rootOf = host ? botHomeRootOf(host) : (id: string) => id
    const root = rootOf(sessionId)
    const bot = botOfSession(this.runtime.parts.bots.records, sessionId)
    return {
      chat: `chat:${root}`,
      next: `next:${root}`,
      bot: bot && botHomeOfSession(bot, sessionId, rootOf) ? `bot:${bot.id}` : null
    }
  }

  /** What was chosen for the next job wins, then the chat's own choice, then its bot's. */
  workersOn(of: { botId: string } | { sessionId: string }): { on: WorkersOn; nextOnly: boolean } {
    if ('botId' in of) {
      return { on: this.settings.workersOn(`bot:${of.botId}`) ?? 'here', nextOnly: false }
    }
    const keys = this.keysOf(of.sessionId)
    const usedAt = this.nextUsedAt.get(keys.next)
    const next =
      usedAt !== undefined && Date.now() - usedAt > ONE_JOB_MS
        ? null
        : this.settings.workersOn(keys.next)
    return {
      on:
        next ??
        this.settings.workersOn(keys.chat) ??
        (keys.bot === null ? null : this.settings.workersOn(keys.bot)) ??
        'here',
      nextOnly: next !== null
    }
  }

  async setWorkersOn(
    of: { botId: string } | { sessionId: string },
    on: WorkersOn,
    nextOnly: boolean
  ): Promise<void> {
    if ('botId' in of) {
      await this.settings.setWorkersOn(`bot:${of.botId}`, on === 'here' ? null : on)
      return
    }
    const keys = this.keysOf(of.sessionId)
    this.nextUsedAt.delete(keys.next)
    await this.settings.setWorkersOn(keys.next, nextOnly ? on : null)
    if (!nextOnly) {
      await this.settings.setWorkersOn(keys.chat, on)
    }
  }

  /** Where a start that names no place goes; `null` for here. The choice for one job ends some
   *  minutes after its first worker, so the ten of one job go to the same place. */
  placeOf(sessionId: string | undefined): string | null {
    if (!sessionId) {
      return null
    }
    const { on, nextOnly } = this.workersOn({ sessionId })
    const { next } = this.keysOf(sessionId)
    if (nextOnly && !this.nextUsedAt.has(next)) {
      this.nextUsedAt.set(next, Date.now())
      setTimeout(() => {
        if (this.nextUsedAt.delete(next)) {
          void this.settings.setWorkersOn(next, null)
        }
      }, ONE_JOB_MS).unref()
    }
    return on === 'here' ? null : on.startsWith('server:') ? on.slice('server:'.length) : on
  }

  /** Writes the Task and the job, and answers before there is a machine: ten in one go. */
  async startWorker(
    provider: CloudProviderId,
    params: WorkerStartInput,
    ask: Ask,
    requestId: string | undefined
  ): Promise<WorkerStartReceipt> {
    const { name } = getSandboxProviderEntry(provider)
    const known = requestId ? this.settings.job(requestId) : null
    if (known) {
      return this.receipt(known)
    }
    if (!(await hasSandboxKey(provider))) {
      throw refused('cloud_not_connected', `${name} is not connected in Bloom.`, [
        `Ask the person to connect ${name} in Settings, under Cloud machines, or start the worker here.`
      ])
    }
    if (params.terminal || params.retryOf || params.origin) {
      throw refused(
        'invalid_argument',
        `A worker on ${name} starts fresh: leave out --terminal, --retry-of and --item.`,
        []
      )
    }
    const repo = await this.repoOf(params, ask)
    const startSha = await resolveCloudStart(repo.path, params.baseBranch)
    const prepared = await prepareWorkerStart({ ...params, moreWorkers: true }, ask)
    const db = this.runtime.parts.orchestration.getOrchestrationDb()
    const { run } = prepared.bindRun()
    const task =
      prepared.existingTask ??
      db.tasks.createTask({
        spec: prepared.params.spec ?? '',
        taskTitle: prepared.params.taskTitle,
        deps: prepared.taskDeps,
        parentId: prepared.params.parent,
        createdByTerminalHandle: prepared.coordinator?.terminalHandle ?? undefined,
        createdByPaneKey: prepared.coordinator?.paneKey ?? undefined,
        createdByRunGeneration: run.consumer_generation,
        runId: run.id
      })
    const title =
      params.displayName ?? task.display_name ?? task.task_title ?? firstWords(task.spec)
    const job = await this.jobs.add(
      {
        provider,
        repoId: repo.id,
        project: repo.displayName,
        title,
        agent: prepared.params.agent ?? null,
        startSha,
        branch: `cloud/${slug(params.name ?? title)}-${task.id.slice(-4)}`,
        taskId: task.id,
        ask: {
          sessionId: ask.orchestrationCaller?.orcaSessionId ?? null,
          from: params.from,
          params: { ...params }
        }
      },
      requestId
    )
    this.look()
    return prepared.withRun({ ...this.receipt(job), runId: run.id })
  }

  private receipt(job: CloudJob): WorkerStartReceipt {
    const { name } = getSandboxProviderEntry(job.provider)
    const ok = this.needsOk(job)
      ? `The code of ${job.project} goes to ${name}, another company, so this waits until the person agrees once: Bloom asks them above the message box of this chat. Tell them so. `
      : ''
    return {
      taskId: job.taskId,
      dispatchId: job.dispatchId ?? '',
      state: 'waiting_for_machine',
      server: { name },
      next: `${ok}Queued for a machine of its own at ${name}; the first one of a project takes a few minutes, later ones about one. Start the other jobs now, then end your turn: Orca wakes you when a worker reports, and again when its work is home as branch ${job.branch}. Join branches one after another.`
    }
  }

  private async repoOf(params: WorkerStartInput, ask: Ask) {
    const session = ask.orchestrationCaller
    const at =
      params.repo ??
      (session && 'workspaceId' in session ? session.workspaceId.split('::')[0] : undefined)
    if (!at) {
      throw refused('invalid_argument', 'Name the project with --repo.', [])
    }
    const repo = await this.runtime.showRepo(at)
    if (repo.connectionId) {
      throw refused(
        'invalid_argument',
        'This project is on another computer; a cloud machine gets its code from this one.',
        []
      )
    }
    return repo
  }

  sleep(jobId: string): Promise<void> {
    return this.changing(() => this.jobs.sleep(jobId))
  }

  async wake(jobId: string): Promise<void> {
    await this.changing(async () => {
      const job = this.settings.job(jobId)
      if (!job?.workspaceId || !persistedStore) {
        throw new Error('There is no workspace on this machine to go back to.')
      }
      await resumeEphemeralVmWorkspace(
        persistedStore,
        job.workspaceId,
        acceptEphemeralVmWorkspaceWake(job.workspaceId)
      )
      await this.jobs.woke(jobId)
    })
    this.look()
  }

  remove(jobId: string): Promise<void> {
    return this.changing(() => this.jobs.remove(jobId))
  }

  stopAll(): Promise<{ failed: string[] }> {
    return this.changing(() => this.jobs.stopAll())
  }

  bringHome(jobId: string) {
    return this.jobs.bringHome(jobId)
  }

  jobOfTask(taskId: string): CloudJob | null {
    return this.settings.jobs.find((job) => job.taskId === taskId) ?? null
  }

  /** Its workers are not on the person's own computers, so the dial does not count them. */
  get taskIds(): ReadonlySet<string> {
    return new Set(this.settings.jobs.map(({ taskId }) => taskId))
  }

  /** One that no job here belongs to, by its own ID. Only ever by hand: Bloom cannot check its work. */
  async removeMachine(provider: CloudProviderId, machineId: string): Promise<void> {
    await this.changing(async () => {
      const { provider: there, store } = await getSandboxServices(provider, this.userDataPath)
      const { rows } = await listSandboxMachines(there, await store.installId(), new Set())
      const names = this.machineNames()
      const row = rows.find(({ id }) => id === machineId)
      if (!row || names.has(row.name)) {
        throw new Error('This machine belongs to a job or a workspace; delete it there.')
      }
      await there.remove(machineId)
    })
  }

  async sleepMachine(provider: CloudProviderId, machineId: string): Promise<void> {
    await this.changing(async () => (await connectSandboxProvider(provider)).sleep(machineId))
  }

  private async changing<T>(step: () => Promise<T>): Promise<T> {
    try {
      return await step()
    } finally {
      this.answers.clear()
    }
  }

  close(): Promise<void> {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
    return this.jobs.close()
  }
}

const NOT_ASKED: ProviderAnswer = {
  account: null,
  trouble: null,
  currency: null,
  spent: null,
  machines: [],
  spentBy: new Map()
}

const needsCare = (job: CloudJob): boolean =>
  job.state === 'waiting' || job.state === 'starting' || job.machine === 'awake'

function jobView(
  job: CloudJob,
  spentBy: ReadonlyMap<string, number>,
  needsOk: boolean
): CloudJobView {
  const { ask: _ask, runtimeId: _runtime, quietSince: _quiet, ...shown } = job
  const { attempt: _attempt, startSha: _start, ...view } = shown
  return { ...view, needsOk, spent: (job.machineId && spentBy.get(job.machineId)) || null }
}

const firstWords = (text: string): string => text.trim().split('\n')[0]?.slice(0, 60) ?? ''

const slug = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32)
    .replace(/-+$/, '') || 'job'

const refused = (code: string, message: string, nextSteps: string[]): OrchestrationError =>
  new OrchestrationError(code, `${message} No effects were applied.`, {
    effectsApplied: false,
    nextSteps
  })

const opened = new WeakMap<object, Promise<CloudMachines>>()

export function cloudMachinesOf(runtime: OrcaRuntimeService): Promise<CloudMachines> {
  let cloud = opened.get(runtime)
  if (!cloud) {
    cloud = CloudMachines.open(runtime)
    opened.set(runtime, cloud)
    cloud.catch(() => opened.delete(runtime))
  }
  return cloud
}
