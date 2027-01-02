// Ten jobs, each on a machine of its own: starts them side by side at the provider's pace, tries a
// failed one once more, brings finished work home and puts quiet machines to sleep. What each step
// does is in cloud-job-work.ts; this file only decides when.
import { randomUUID } from 'node:crypto'
import {
  SLEEP_AFTER_QUIET_MINUTES,
  type CloudJobStep,
  type CloudProviderId
} from '#shared/cloud-machines/cloud-machines'
import { errorMessage } from '#shared/errors/error-message'
import { isAskedOnly } from './cloud-job-machine'
import type { CloudJob, CloudSettings } from './cloud-settings'

export type CloudJobSight = 'working' | 'asks' | 'done' | 'failed' | 'stopped' | 'unknown'

export type CloudJobWork = {
  /** Whether the person agreed to send this project to that provider. */
  allowed(job: CloudJob): boolean
  /** How many more machines may be made now, and how many a minute. Throws when nobody can say. */
  room(provider: CloudProviderId): Promise<{ free: number; startsPerMinute: number }>
  /** One machine per project that the others are copies of; at once when it is there. */
  prepare(job: CloudJob, signal: AbortSignal): Promise<void>
  /** From nothing to a working agent. Notes what it made as soon as it exists. */
  start(
    job: CloudJob,
    note: (patch: Partial<CloudJob>) => Promise<void>,
    signal: AbortSignal
  ): Promise<void>
  look(job: CloudJob): Promise<CloudJobSight>
  bringHome(job: CloudJob): Promise<{ commits: number }>
  /** Stops the agent there. */
  stop(job: CloudJob): Promise<void>
  sleep(job: CloudJob): Promise<void>
  /** Holds off the provider's own sleep while an agent works. */
  stayAwake(job: CloudJob, awake: boolean): Promise<void>
  /** Brings unsaved work home first, and throws without deleting when it cannot check. */
  remove(job: CloudJob): Promise<void>
  tell(job: CloudJob, what: 'failed' | 'home' | 'not-home'): Promise<void>
}

const MINUTE = 60_000
const MOST_AT_ONCE = 10
/** A machine that will not start twice has a reason that a third try does not change. */
const TRIES = 2
const STAY_AWAKE_EVERY_MS = 4 * MINUTE
const HOME_RETRY_MS = MINUTE

export class CloudJobs {
  private readonly running = new Map<string, AbortController>()
  private readonly busy = new Map<string, Promise<unknown>>()
  private readonly leaving = new Set<string>()
  /** Being stopped: what a look saw before that is old news. */
  private readonly ending = new Set<string>()
  private readonly started: Record<string, number[]> = {}
  private readonly heldAwakeAt = new Map<string, number>()
  private readonly homeTriedAt = new Map<string, number>()
  private readonly waitingHome = new Map<string, Promise<CloudJob | null>>()
  private turn: Promise<void> | null = null
  private again = false
  private closed = false

  constructor(
    private readonly settings: CloudSettings,
    private readonly work: CloudJobWork,
    private readonly changed: () => void = () => undefined,
    private readonly now: () => number = Date.now
  ) {}

  /** After a start of Bloom: a job that was halfway goes on from what was noted. */
  async recover(): Promise<void> {
    for (const job of this.settings.jobs) {
      if (job.state === 'starting' && !this.running.has(job.id)) {
        await this.patch(job.id, { state: 'waiting', step: null })
      }
    }
  }

  async add(
    job: Omit<
      CloudJob,
      | 'id'
      | 'state'
      | 'step'
      | 'attempt'
      | 'createdAt'
      | 'changedAt'
      | 'home'
      | 'machine'
      | 'quietSince'
      | 'runtimeId'
      | 'machineId'
      | 'environmentId'
      | 'workspaceId'
      | 'dispatchId'
      | 'why'
    >,
    id: string = randomUUID()
  ): Promise<CloudJob> {
    const at = this.now()
    const made: CloudJob = {
      ...job,
      id,
      state: 'waiting',
      step: null,
      attempt: 0,
      createdAt: at,
      changedAt: at,
      home: null,
      machine: 'none',
      quietSince: null,
      runtimeId: null,
      machineId: null,
      environmentId: null,
      workspaceId: null,
      dispatchId: null,
      why: null
    }
    await this.settings.addJob(made)
    this.changed()
    this.kick()
    return made
  }

  /** Looks at everything once; calls that come while it looks make it look again. */
  kick(): Promise<void> {
    if (this.closed) {
      return Promise.resolve()
    }
    if (this.turn) {
      this.again = true
      return this.turn
    }
    this.turn = (async () => {
      do {
        this.again = false
        await this.once()
      } while (this.again && !this.closed)
    })().finally(() => (this.turn = null))
    return this.turn
  }

  async close(): Promise<void> {
    this.closed = true
    for (const controller of this.running.values()) {
      controller.abort()
    }
    await Promise.allSettled([this.turn, ...this.busy.values()])
    // A machine that was just made and is not on the disk yet would be made and paid for again.
    await this.settings.saved()
  }

  private async once(): Promise<void> {
    await Promise.all([
      ...[...new Set(this.settings.jobs.filter(isWaiting).map((job) => job.provider))].map(
        (provider) => this.startSome(provider)
      ),
      ...this.settings.jobs
        .filter((job) => !this.running.has(job.id) && !this.busy.has(job.id))
        .map((job) => this.watch(job))
    ])
  }

  private async startSome(provider: CloudProviderId): Promise<void> {
    const waiting = this.settings.jobs.filter(
      (job) =>
        isWaiting(job) &&
        job.provider === provider &&
        !this.running.has(job.id) &&
        this.work.allowed(job)
    )
    if (waiting.length === 0) {
      return
    }
    // A job that already has its machine needs no room, only to go on.
    for (const job of waiting.filter((each) => each.machine !== 'none')) {
      this.launch(job)
    }
    const without = waiting.filter((job) => job.machine === 'none')
    if (without.length === 0) {
      return
    }
    let room: { free: number; startsPerMinute: number }
    try {
      room = await this.work.room(provider)
    } catch (error) {
      await Promise.all(without.map((job) => this.note(job.id, { why: errorMessage(error) })))
      return
    }
    // The machine these asked for may be the very one that takes the last place.
    for (const job of without.filter(isAskedOnly)) {
      this.launch(job)
    }
    const fresh = without.filter((job) => !isAskedOnly(job))
    // Machines on their way are not in the provider's count until it has made them.
    const onTheWay = [...this.running.keys()].filter((id) => {
      const job = this.settings.job(id)
      return job?.provider === provider && job.machine === 'none'
    }).length
    let free = room.free - onTheWay
    this.makeRoom(provider, fresh.length - free)
    const recent = (this.started[provider] ?? []).filter((at) => this.now() - at < MINUTE)
    this.started[provider] = recent
    for (const job of fresh) {
      if (free <= 0 || recent.length >= room.startsPerMinute || this.running.size >= MOST_AT_ONCE) {
        break
      }
      free -= 1
      recent.push(this.now())
      this.launch(job)
    }
  }

  /** Finished machines whose work is home make room for jobs that wait. It does not hold up the rest. */
  private makeRoom(provider: CloudProviderId, wanted: number): void {
    const old = this.settings.jobs.filter(
      (job) =>
        job.provider === provider &&
        job.home !== null &&
        job.state === 'done' &&
        (job.machine === 'awake' || job.machine === 'asleep') &&
        !this.leaving.has(job.id)
    )
    for (const { id } of old.slice(0, Math.max(0, wanted - this.leaving.size))) {
      this.leaving.add(id)
      void this.remove(id)
        .catch(warn)
        .finally(() => {
          this.leaving.delete(id)
          void this.kick()
        })
    }
  }

  private launch(job: CloudJob): void {
    const controller = new AbortController()
    this.running.set(job.id, controller)
    void this.run(job, controller)
      .catch((error: unknown) => console.warn('[cloud-machines] a job could not be saved', error))
      .finally(() => {
        this.running.delete(job.id)
        void this.kick()
      })
  }

  private async run(job: CloudJob, controller: AbortController): Promise<void> {
    const { signal } = controller
    const note = async (patch: Partial<CloudJob>): Promise<void> => {
      await this.patch(job.id, patch)
      signal.throwIfAborted()
    }
    try {
      await note({ state: 'starting', step: 'prepare' satisfies CloudJobStep, why: null })
      await this.work.prepare(job, signal)
      signal.throwIfAborted()
      await note({ step: 'machine' })
      await this.work.start(this.settings.job(job.id) ?? job, note, signal)
      signal.throwIfAborted()
      await this.patch(job.id, { state: 'working', step: null, quietSince: null })
    } catch (error) {
      // Bloom closes: what was noted is enough to go on from.
      if (this.closed) {
        return
      }
      const now = this.settings.job(job.id)
      if (!now || now.state === 'stopped') {
        return
      }
      const attempt = now.attempt + 1
      const why = errorMessage(error)
      const kept = await this.dropMachine(now)
      if (attempt < TRIES && !kept && !isFinal(error)) {
        await this.patch(job.id, { state: 'waiting', step: null, attempt, why })
        return
      }
      const failed = await this.patch(job.id, { state: 'failed', step: null, attempt, why })
      if (failed) {
        await this.work.tell(failed, 'failed').catch(warn)
      }
    }
  }

  /** A half-started machine goes, unless it cannot be checked. Returns whether it is still there. */
  private async dropMachine(job: CloudJob): Promise<boolean> {
    // One that was only asked for is looked up by the next start, once the provider answers.
    if (job.runtimeId === null || isAskedOnly(job)) {
      return false
    }
    try {
      await this.work.remove(job)
      await this.patch(job.id, NO_MACHINE)
      return false
    } catch (error) {
      console.warn('[cloud-machines] a machine that did not start could not be removed', error)
      return true
    }
  }

  private watch(job: CloudJob): Promise<void> {
    if (job.machine !== 'awake' || job.runtimeId === null || job.state === 'waiting') {
      return Promise.resolve()
    }
    return this.alone(job.id, async () => {
      if (this.ending.has(job.id)) {
        return
      }
      const sight = await this.work.look(job).catch((): CloudJobSight => 'unknown')
      const at = this.now()
      if (this.ending.has(job.id) || this.settings.job(job.id)?.state !== job.state) {
        return
      }
      if (sight === 'unknown') {
        // Nobody knows whether an agent works, so the quiet time starts again.
        await this.note(job.id, { quietSince: null })
        return
      }
      if (sight === 'working' || sight === 'asks') {
        await this.note(job.id, { state: sight, quietSince: null, home: null })
        if (sight === 'working' && at - (this.heldAwakeAt.get(job.id) ?? 0) > STAY_AWAKE_EVERY_MS) {
          this.heldAwakeAt.set(job.id, at)
          await this.work.stayAwake(job, true).catch(warn)
        }
        return
      }
      if (this.heldAwakeAt.delete(job.id)) {
        await this.work.stayAwake(job, false).catch(warn)
      }
      const quietSince = job.quietSince ?? at
      await this.note(job.id, { state: sight, quietSince })
      if (job.home === null && at - (this.homeTriedAt.get(job.id) ?? 0) >= HOME_RETRY_MS) {
        this.homeTriedAt.set(job.id, at)
        await this.home(job.id)
      }
      if (at - quietSince >= SLEEP_AFTER_QUIET_MINUTES * MINUTE) {
        await this.work.sleep(job)
        await this.patch(job.id, { machine: 'asleep' })
      }
    }).catch(warn)
  }

  private async home(id: string): Promise<void> {
    const job = this.settings.job(id)
    if (!job) {
      return
    }
    const firstTry = job.why === null
    try {
      const home = await this.work.bringHome(job)
      const there = await this.patch(id, { home, why: null })
      if (there) {
        await this.work.tell(there, 'home').catch(warn)
      }
    } catch (error) {
      const still = await this.patch(id, { why: errorMessage(error) })
      if (still && firstTry) {
        await this.work.tell(still, 'not-home').catch(warn)
      }
    }
  }

  /** For a bot that wants the work now instead of after the next look. */
  bringHome(id: string): Promise<CloudJob | null> {
    const waiting = this.waitingHome.get(id)
    if (waiting) {
      return waiting
    }
    const mine = this.alone(id, async () => {
      const job = this.settings.job(id)
      if (job && job.machine !== 'none' && job.machine !== 'gone') {
        const home = await this.work.bringHome(job)
        await this.patch(id, { home, why: null })
      }
      return this.settings.job(id)
    }).finally(() => this.waitingHome.delete(id))
    this.waitingHome.set(id, mine)
    return mine
  }

  async sleep(id: string): Promise<void> {
    await this.alone(id, async () => {
      const job = this.need(id)
      if (job.machine === 'awake') {
        await this.work.sleep(job)
        await this.patch(id, { machine: 'asleep' })
      }
    })
  }

  /** Called once the machine is awake again, whoever woke it. */
  async woke(id: string): Promise<void> {
    await this.patch(id, { machine: 'awake', quietSince: this.now() })
    void this.kick()
  }

  /** Deletes the machine; its work comes home first. */
  remove(id: string): Promise<void> {
    return this.end(id, () =>
      this.alone(id, async () => {
        const job = this.need(id)
        if (job.runtimeId !== null && job.machine !== 'gone') {
          await this.work.remove(job)
          await this.patch(id, { ...NO_MACHINE, machine: 'gone' })
        }
      })
    )
  }

  /** Nothing new starts, and no agent goes on. The machines stay, asleep, with their work. */
  async stopAll(provider?: CloudProviderId): Promise<{ failed: string[] }> {
    const open = this.settings.jobs.filter(
      (job) =>
        (!provider || job.provider === provider) &&
        (job.state === 'waiting' || job.state === 'starting' || job.machine === 'awake')
    )
    const ended = await Promise.allSettled(
      open.map((job) => this.end(job.id, () => this.sleep(job.id)))
    )
    return {
      failed: ended.flatMap((each, index) =>
        each.status === 'rejected' ? [open[index]?.title ?? ''] : []
      )
    }
  }

  private async end(id: string, then: () => Promise<void>): Promise<void> {
    this.ending.add(id)
    try {
      await this.stopAgent(id)
      await then()
    } finally {
      this.ending.delete(id)
    }
  }

  private async stopAgent(id: string): Promise<void> {
    const job = this.need(id)
    if (job.state === 'done' || job.state === 'failed' || job.state === 'stopped') {
      return
    }
    await this.patch(id, { state: 'stopped', step: null })
    this.running.get(id)?.abort()
    while (this.running.has(id)) {
      await new Promise((resolve) => setTimeout(resolve, 20))
    }
    const now = this.need(id)
    if (now.dispatchId !== null && now.machine === 'awake') {
      await this.work.stop(now)
    }
  }

  private need(id: string): CloudJob {
    const job = this.settings.job(id)
    if (!job) {
      throw new Error('This job is not in the list any more.')
    }
    return job
  }

  /** Two steps about one machine never run together. */
  private alone<T>(id: string, step: () => Promise<T>): Promise<T> {
    const before = this.busy.get(id) ?? Promise.resolve()
    const mine = before.catch(() => undefined).then(step)
    const settled = mine
      .catch(() => undefined)
      .finally(() => {
        if (this.busy.get(id) === settled) {
          this.busy.delete(id)
        }
      })
    this.busy.set(id, settled)
    return mine
  }

  private async patch(id: string, patch: Partial<CloudJob>): Promise<CloudJob | null> {
    const job = await this.settings.patchJob(id, { ...patch, changedAt: this.now() })
    this.changed()
    return job
  }

  /** Like patch, but a look that found nothing new writes nothing. */
  private async note(id: string, patch: Partial<CloudJob>): Promise<void> {
    const job = this.settings.job(id)
    if (job && Object.entries(patch).some(([key, value]) => !sameValue(job, key, value))) {
      await this.patch(id, patch)
    }
  }
}

const NO_MACHINE = {
  machine: 'none',
  runtimeId: null,
  machineId: null,
  environmentId: null,
  workspaceId: null,
  dispatchId: null
} as const

const isWaiting = (job: CloudJob): boolean => job.state === 'waiting'
const warn = (error: unknown): void => console.warn('[cloud-machines]', error)
const sameValue = (job: CloudJob, key: string, value: unknown): boolean =>
  Reflect.get(job, key) === value

/** Errors that the same try gives again: a refused key, a limit, a chat that is gone. */
export class CloudJobFinalError extends Error {}
const isFinal = (error: unknown): boolean =>
  error instanceof CloudJobFinalError ||
  (error instanceof Error && 'code' in error && error.code === 'unauthorized')
