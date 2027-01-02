// Limits, what the person agreed to, where workers run, and the jobs: one file, written before
// anything is made, so a job that costs money is never only in memory.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import {
  CLOUD_JOB_STATES,
  CLOUD_JOB_STEPS,
  CLOUD_PROVIDERS,
  DEFAULT_CLOUD_LIMITS,
  type WorkersOn
} from '#shared/cloud-machines/cloud-machines'
import { lazyZodSchema } from '#shared/schema/lazy-zod-schema'
import { durableWriteTempPath, writeFileDurable } from '../filesystem/durable-file-write'

const CloudJobSchema = lazyZodSchema(() =>
  z.object({
    id: z.string(),
    provider: z.enum(CLOUD_PROVIDERS),
    repoId: z.string(),
    title: z.string(),
    project: z.string(),
    agent: z.string().nullable(),
    state: z.enum(CLOUD_JOB_STATES),
    step: z.enum(CLOUD_JOB_STEPS).nullable(),
    attempt: z.number(),
    createdAt: z.number(),
    changedAt: z.number(),
    /** The commit it starts from, fixed when it was asked for. */
    startSha: z.string(),
    branch: z.string(),
    home: z.object({ commits: z.number() }).nullable(),
    machine: z.enum(['none', 'awake', 'asleep', 'gone']),
    /** Since when nothing works there; null while something does. */
    quietSince: z.number().nullable(),
    runtimeId: z.string().nullable(),
    machineId: z.string().nullable(),
    environmentId: z.string().nullable(),
    workspaceId: z.string().nullable(),
    dispatchId: z.string().nullable(),
    taskId: z.string(),
    why: z.string().nullable(),
    /** Who asked, and with what: enough to start the worker in their name after a restart. */
    ask: z.object({
      sessionId: z.string().nullable(),
      from: z.string(),
      params: z.record(z.string(), z.unknown())
    })
  })
)
export type CloudJob = z.infer<typeof CloudJobSchema>

const ProviderSettingsSchema = lazyZodSchema(() =>
  z.object({
    limits: z.object({ maxMachines: z.number(), maxPerMonth: z.number().nullable() }),
    /** Names only. */
    secrets: z.array(z.string()),
    /** How the last sign-in with the token went, or when it was replaced; see claude-sign-ins.ts. */
    claudeSignIn: z.object({ at: z.number(), failed: z.boolean() }).optional()
  })
)
export type CloudProviderSettings = z.infer<typeof ProviderSettingsSchema>

const FileSchema = lazyZodSchema(() =>
  z.object({
    providers: z.partialRecord(z.enum(CLOUD_PROVIDERS), ProviderSettingsSchema),
    agreed: z.record(z.string(), z.object({ at: z.number(), envFiles: z.boolean() })),
    workersOn: z.record(z.string(), z.string()),
    jobs: z.array(CloudJobSchema)
  })
)
type CloudFile = z.infer<typeof FileSchema>

export const CLOUD_MACHINES_FILE = 'cloud-machines.json'
/** Closed jobs kept for the list; open ones always stay. */
const KEPT_CLOSED_JOBS = 200
const EMPTY: CloudFile = { providers: {}, agreed: {}, workersOn: {}, jobs: [] }

export class CloudSettings {
  private state: CloudFile = EMPTY
  private writing: Promise<void> = Promise.resolve()
  private readonly file: string

  private constructor(userDataPath: string) {
    this.file = join(userDataPath, CLOUD_MACHINES_FILE)
  }

  static async open(userDataPath: string): Promise<CloudSettings> {
    const settings = new CloudSettings(userDataPath)
    try {
      settings.state = FileSchema.parse(JSON.parse(await readFile(settings.file, 'utf8')))
    } catch (error) {
      // A file that cannot be read may name machines that cost money, so it is not read as empty.
      if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) {
        throw error
      }
    }
    return settings
  }

  of(provider: string): CloudProviderSettings {
    const known = CLOUD_PROVIDERS.find((id) => id === provider)
    return (
      (known && this.state.providers[known]) ?? { limits: { ...DEFAULT_CLOUD_LIMITS }, secrets: [] }
    )
  }

  setProvider(provider: (typeof CLOUD_PROVIDERS)[number], next: CloudProviderSettings) {
    return this.write({ providers: { ...this.state.providers, [provider]: next } })
  }

  agreed(provider: string, repoId: string): { at: number; envFiles: boolean } | null {
    return this.state.agreed[`${provider}:${repoId}`] ?? null
  }

  agree(provider: string, repoId: string, envFiles: boolean, at: number): Promise<void> {
    return this.write({
      agreed: { ...this.state.agreed, [`${provider}:${repoId}`]: { at, envFiles } }
    })
  }

  workersOn(key: string): WorkersOn | null {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: only setWorkersOn writes these, from a checked value.
    return (this.state.workersOn[key] as WorkersOn | undefined) ?? null
  }

  setWorkersOn(key: string, on: WorkersOn | null): Promise<void> {
    const { [key]: _old, ...others } = this.state.workersOn
    return this.write({ workersOn: on === null ? others : { ...others, [key]: on } })
  }

  get jobs(): readonly CloudJob[] {
    return this.state.jobs
  }

  job(id: string): CloudJob | null {
    return this.state.jobs.find((job) => job.id === id) ?? null
  }

  addJob(job: CloudJob): Promise<void> {
    return this.write({ jobs: [...this.state.jobs, job] })
  }

  async patchJob(id: string, patch: Partial<CloudJob>): Promise<CloudJob | null> {
    if (this.job(id)) {
      await this.write({
        jobs: this.state.jobs.map((job) => (job.id === id ? { ...job, ...patch } : job))
      })
    }
    return this.job(id)
  }

  forgetJob(id: string): Promise<void> {
    return this.write({ jobs: this.state.jobs.filter((job) => job.id !== id) })
  }

  /** Once all that was noted so far is on the disk, or could not be written. */
  saved(): Promise<void> {
    return this.writing.catch(() => undefined)
  }

  private write(patch: Partial<CloudFile>): Promise<void> {
    const next = { ...this.state, ...patch }
    const closed = next.jobs.filter((job) => job.machine === 'gone' || job.machine === 'none')
    const old = new Set(
      closed
        .filter(({ state }) => state === 'done' || state === 'failed' || state === 'stopped')
        .slice(0, -KEPT_CLOSED_JOBS)
    )
    this.state = { ...next, jobs: next.jobs.filter((job) => !old.has(job)) }
    // One after another, each with the newest state; a failed write fails the step that needed it.
    const mine = this.writing
      .catch(() => undefined)
      .then(() =>
        writeFileDurable(
          durableWriteTempPath(this.file),
          this.file,
          JSON.stringify(this.state, null, 2),
          0o600
        )
      )
    this.writing = mine
    return mine
  }
}

const opened = new Map<string, Promise<CloudSettings>>()

export function readCloudSettings(userDataPath: string): Promise<CloudSettings> {
  let settings = opened.get(userDataPath)
  if (!settings) {
    settings = CloudSettings.open(userDataPath)
    opened.set(userDataPath, settings)
    settings.catch(() => opened.delete(userDataPath))
  }
  return settings
}
