// Jobs that cost money on machines Bloom cannot see into. Each case names what would be lost,
// left running or paid for twice when it breaks.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { CloudJobFinalError, CloudJobs, type CloudJobSight, type CloudJobWork } from './cloud-jobs'
import { giveJobItsMachine } from './cloud-job-machine'
import { CLOUD_MACHINES_FILE, CloudSettings, type CloudJob } from './cloud-settings'

const MINUTE = 60_000
let root: string
let settings: CloudSettings
let now: number
let jobs: CloudJobs
let cloud: ReturnType<typeof standIn>

/** A provider with machines in memory; each switch is one way in which it goes wrong. */
function standIn() {
  const state = {
    machines: new Set<string>(),
    awake: new Set<string>(),
    sight: new Map<string, CloudJobSight>(),
    most: 100,
    perMinute: 100,
    startMs: 5,
    lookMs: 0,
    failStarts: new Map<string, number>(),
    finalError: false,
    allowed: true,
    roomError: null as string | null,
    homeError: null as string | null,
    removeError: null as string | null,
    ids: 0,
    made: 0,
    prepared: 0,
    /** Bloom is gone once the provider made the machine: nothing after that reaches the job. */
    crash: false,
    /** What the machine records say is finished, which is on the disk before the job knows. */
    onRecord: new Set<string>(),
    agents: [] as string[],
    atOnce: 0,
    mostAtOnce: 0,
    told: [] as string[],
    stopped: [] as string[],
    removed: [] as string[]
  }
  const work: CloudJobWork = {
    allowed: () => state.allowed,
    room: async () => {
      if (state.roomError) {
        throw new Error(state.roomError)
      }
      return { free: state.most - state.machines.size, startsPerMinute: state.perMinute }
    },
    prepare: async () => void (state.prepared += 1),
    start: async (job, note, signal) => {
      state.atOnce += 1
      state.mostAtOnce = Math.max(state.mostAtOnce, state.atOnce)
      try {
        await giveJobItsMachine(job, note, {
          newId: () => `m${(state.ids += 1)}`,
          finished: (id) => (state.onRecord.has(id) ? { machineId: id } : null),
          clear: async (id) => {
            state.machines.delete(id)
            state.awake.delete(id)
          },
          make: async (id) => {
            state.made += 1
            state.machines.add(id)
            state.awake.add(id)
            if (state.crash) {
              await new Promise(() => undefined)
            }
            return { machineId: id }
          }
        })
        await new Promise((resolve) => setTimeout(resolve, state.startMs))
        signal.throwIfAborted()
        const left = state.failStarts.get(job.title) ?? 0
        if (left > 0) {
          state.failStarts.set(job.title, left - 1)
          throw state.finalError ? new CloudJobFinalError('key') : new Error('no room there')
        }
        state.agents.push(job.title)
        state.sight.set(job.id, 'working')
        await note({ dispatchId: `d-${job.id}`, environmentId: 'e' })
      } finally {
        state.atOnce -= 1
      }
    },
    look: async (job) => {
      const sight = state.sight.get(job.id) ?? 'unknown'
      await new Promise((resolve) => setTimeout(resolve, state.lookMs))
      return sight
    },
    bringHome: async () => {
      if (state.homeError) {
        throw new Error(state.homeError)
      }
      return { commits: 1 }
    },
    stop: async (job) => void state.stopped.push(job.title),
    sleep: async (job) => void state.awake.delete(job.machineId ?? ''),
    stayAwake: async () => undefined,
    remove: async (job) => {
      if (state.removeError) {
        throw new Error(state.removeError)
      }
      state.removed.push(job.title)
      state.machines.delete(job.machineId ?? '')
      state.awake.delete(job.machineId ?? '')
    },
    tell: async (job, what) => void state.told.push(`${job.title}: ${what}`)
  }
  return { ...state, state, work }
}

const open = async (): Promise<CloudJobs> => {
  settings = await CloudSettings.open(root)
  return new CloudJobs(settings, cloud.work, undefined, () => now)
}
const add = (title: string): Promise<CloudJob> =>
  jobs.add({
    provider: 'instabox',
    repoId: 'r',
    title,
    project: 'p',
    agent: 'claude',
    startSha: 'abc',
    branch: `cloud/${title}`,
    taskId: `task-${title}`,
    ask: { sessionId: null, from: 'term_a', params: {} }
  })
const titlesIn = (state: CloudJob['state']): string[] =>
  settings.jobs.filter((job) => job.state === state).map((job) => job.title)
const until = async (what: () => boolean): Promise<void> => {
  for (let tries = 0; tries < 400 && !what(); tries += 1) {
    await jobs.kick()
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
  expect(what()).toBe(true)
}
const ten = Array.from({ length: 10 }, (_, index) => `j${index}`)

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'bloom-cloud-'))
  now = 1_000_000
  cloud = standIn()
  jobs = await open()
})
afterEach(async () => {
  await jobs.close()
  rmSync(root, { recursive: true, force: true })
})

it('starts ten side by side, and one that fails twice holds up nobody', async () => {
  cloud.state.startMs = 40
  cloud.state.failStarts.set('j3', 2).set('j4', 1)
  await Promise.all(ten.map(add))
  await until(() => titlesIn('working').length === 9 && cloud.state.told.length === 1)
  expect(cloud.state.mostAtOnce).toBeGreaterThanOrEqual(9)
  expect(titlesIn('failed')).toEqual(['j3'])
  expect(cloud.state.told).toEqual(['j3: failed'])
  // The machines of the failed starts are gone, those that work are not.
  expect(cloud.state.machines.size).toBe(9)
})

it('keeps to the pace of the provider and to the room there is', async () => {
  cloud.state.perMinute = 3
  cloud.state.most = 5
  await Promise.all(ten.map(add))
  await until(() => titlesIn('working').length === 3)
  await jobs.kick()
  expect(cloud.state.made).toBe(3)
  now += MINUTE + 1
  await until(() => titlesIn('working').length === 5)
  now += MINUTE + 1
  await jobs.kick()
  expect(cloud.state.made).toBe(5)
  expect(titlesIn('waiting')).toHaveLength(5)
})

it('goes on after Bloom closed halfway, on the machine that was made already', async () => {
  cloud.state.startMs = 60
  await add('a')
  await until(() => settings.jobs[0]?.runtimeId === 'm1')
  await jobs.close()
  expect(cloud.state.agents).toEqual([])
  expect(JSON.parse(readFileSync(join(root, CLOUD_MACHINES_FILE), 'utf8')).jobs).toHaveLength(1)

  jobs = await open()
  await jobs.recover()
  await until(() => titlesIn('working').length === 1)
  expect(cloud.state.made).toBe(1)
  expect(cloud.state.agents).toEqual(['a'])
})

it.each([
  { record: 'finished', made: 1, left: ['m1'] },
  { record: 'not finished', made: 2, left: ['m2'] }
])(
  'pays for one machine when Bloom is killed before the job knows of it, $record on record',
  async ({ record, made, left }) => {
    cloud.state.most = 1
    cloud.state.crash = true
    await add('a')
    await until(() => cloud.state.made === 1)
    if (record === 'finished') {
      cloud.state.onRecord.add('m1')
    }

    cloud.state.crash = false
    jobs = await open()
    await jobs.recover()
    cloud.state.roomError = 'offline'
    await until(() => settings.jobs[0]?.why === 'offline')
    expect(titlesIn('waiting')).toEqual(['a'])
    cloud.state.roomError = null
    await until(() => titlesIn('working').length === 1)
    expect(cloud.state.made).toBe(made)
    expect([...cloud.state.machines]).toEqual(left)
  }
)

it('sleeps after fifteen quiet minutes, never while an agent works or nobody knows', async () => {
  const job = await add('a')
  await until(() => titlesIn('working').length === 1)
  now += 60 * MINUTE
  await jobs.kick()
  expect(cloud.state.awake.size).toBe(1)

  cloud.state.sight.set(job.id, 'done')
  await until(() => settings.jobs[0]?.home !== null)
  // The line is gone: quiet minutes that nobody saw do not count.
  cloud.state.sight.set(job.id, 'unknown')
  now += 20 * MINUTE
  await jobs.kick()
  cloud.state.sight.set(job.id, 'done')
  await jobs.kick()
  expect(cloud.state.awake.size).toBe(1)
  now += 16 * MINUTE
  await until(() => settings.jobs[0]?.machine === 'asleep')
  expect(cloud.state.awake.size).toBe(0)
  expect(cloud.state.machines.size).toBe(1)
})

it('tries again to bring work home, and says both only once', async () => {
  cloud.state.homeError = 'the line is gone'
  const job = await add('a')
  await until(() => titlesIn('working').length === 1)
  cloud.state.sight.set(job.id, 'done')
  await until(() => settings.jobs[0]?.why === 'the line is gone')
  now += 2 * MINUTE
  await jobs.kick()
  expect(cloud.state.told).toEqual(['a: not-home'])
  cloud.state.homeError = null
  now += 2 * MINUTE
  await until(() => settings.jobs[0]?.home !== null)
  expect(cloud.state.told).toEqual(['a: not-home', 'a: home'])
})

it('makes room only by removing a machine whose work is home', async () => {
  cloud.state.most = 1
  const first = await add('a')
  await until(() => titlesIn('working').length === 1)
  await add('b')
  cloud.state.homeError = 'not yet'
  cloud.state.sight.set(first.id, 'done')
  await until(() => settings.job(first.id)?.state === 'done')
  await jobs.kick()
  expect(cloud.state.removed).toEqual([])
  cloud.state.homeError = null
  now += 2 * MINUTE
  await until(() => titlesIn('working').includes('b'))
  expect(cloud.state.removed).toEqual(['a'])
})

it('keeps a machine it cannot check, also when a start failed or a person deletes it', async () => {
  cloud.state.removeError = 'could not check'
  cloud.state.failStarts.set('a', 1)
  const job = await add('a')
  await until(() => titlesIn('failed').length === 1)
  expect(cloud.state.made).toBe(1)
  expect(settings.jobs[0]?.runtimeId).toBe('m1')
  await expect(jobs.remove(job.id)).rejects.toThrow('could not check')
  expect(cloud.state.machines.size).toBe(1)
  expect(settings.jobs[0]?.machine).toBe('awake')
})

it('waits with the reason when the key was taken back or the money limit is reached', async () => {
  cloud.state.roomError = 'This key does not work any more.'
  await add('a')
  await jobs.kick()
  expect(settings.jobs[0]).toMatchObject({
    state: 'waiting',
    why: 'This key does not work any more.'
  })
  expect(cloud.state.made).toBe(0)
  cloud.state.roomError = null
  await until(() => titlesIn('working').length === 1)
  expect(settings.jobs[0]?.why).toBeNull()
})

it('does not try a second machine when the reason will not change', async () => {
  cloud.state.finalError = true
  cloud.state.failStarts.set('a', 2)
  await add('a')
  await until(() => titlesIn('failed').length === 1)
  expect(cloud.state.made).toBe(1)
})

it('stops all: nothing new starts, and no machine stays awake or is deleted', async () => {
  cloud.state.most = 4
  cloud.state.startMs = 30
  await Promise.all(ten.map(add))
  await until(() => titlesIn('working').length === 4)
  expect(await jobs.stopAll()).toEqual({ failed: [] })
  await jobs.kick()
  expect(titlesIn('stopped')).toHaveLength(10)
  expect(cloud.state.made).toBe(4)
  expect(cloud.state.awake.size).toBe(0)
  expect(cloud.state.machines.size).toBe(4)
})

it('does not open a stopped job again with what a slow look saw before', async () => {
  await add('a')
  await until(() => titlesIn('working').length === 1)
  cloud.state.lookMs = 60
  const look = jobs.kick()
  await new Promise((resolve) => setTimeout(resolve, 20))
  await jobs.stopAll()
  await look
  expect(titlesIn('stopped')).toEqual(['a'])
  expect(cloud.state.awake.size).toBe(0)
})

it('sends nothing before the person agreed', async () => {
  cloud.state.allowed = false
  await add('a')
  await jobs.kick()
  expect(titlesIn('waiting')).toEqual(['a'])
  expect([cloud.state.prepared, cloud.state.made]).toEqual([0, 0])
  cloud.state.allowed = true
  void jobs.kick()
  await until(() => titlesIn('working').length === 1)
})

it('does not read a broken file as "no machines"', async () => {
  await add('a')
  await jobs.close()
  const { writeFileSync } = await import('node:fs')
  writeFileSync(join(root, CLOUD_MACHINES_FILE), '{"jobs":')
  await expect(CloudSettings.open(root)).rejects.toThrow()
  jobs = new CloudJobs(settings, cloud.work, undefined, () => now)
})
