// The first test against a real provider, run by a person: one small machine at a time, every step
// timed, and everything it made removed, also after Ctrl-C, an error or the time limit. Nothing in
// Bloom has to be running.
//   BOXD_TOKEN=bxd_... bun <this file> <project folder>
//   INSTABOX_API_KEY=ibk_... bun <this file> <project folder> --provider instabox --result result.txt
import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { appendFileSync, writeFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { format, parseArgs, promisify } from 'node:util'
import { SandboxBaseStore } from '../../../src/main/sandbox-providers/sandbox-base-store'
import { SandboxDoors } from '../../../src/main/sandbox-providers/sandbox-doors'
import {
  LABEL_OWNER,
  sandboxMachineName
} from '../../../src/main/sandbox-providers/sandbox-machine-names'
import { prepareSandboxBase } from '../../../src/main/sandbox-providers/sandbox-preparation'
import type { SandboxMachine } from '../../../src/main/sandbox-providers/sandbox-provider'
import { SandboxRecipeRunner } from '../../../src/main/sandbox-providers/sandbox-recipe-runner'
import { TEST_PROVIDERS } from './test-providers'

/** After this the test stops by itself and cleans up. */
const TIME_LIMIT_MS = 20 * 60_000
/** And this is for when not even that works: the provider deletes the machine by itself. */
const DELETE_AFTER_SECONDS = 30 * 60
const STEP_TO_SETTLE_MS = 90_000
const MINUTE_MS = 60_000

const run = promisify(execFile)
const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    provider: { type: 'string', default: 'boxd' },
    result: { type: 'string' },
    yes: { type: 'boolean', default: false }
  }
})
const test = TEST_PROVIDERS[values.provider]
const key = test ? process.env[test.keyVariable]?.trim() : undefined
const project = positionals[0] ? resolve(positionals[0]) : null
if (!test || !key || !project) {
  console.error(
    `Usage: <key in ${test?.keyVariable ?? 'its variable'}> bun <this file> <project folder> [--provider ${Object.keys(TEST_PROVIDERS).join('|')}] [--result file]`
  )
  process.exit(2)
}
// ssh, git and ssh-keygen run as children and have no use for it.
delete process.env[test.keyVariable]

const clean = (text: string): string =>
  text.replaceAll(key, '(key)').replaceAll(test.secrets, '(key)')
if (values.result) {
  writeFileSync(values.result, '', { mode: 0o600 })
}
const print = (stream: NodeJS.WriteStream, parts: unknown[]): void => {
  const line = `${clean(format(...parts))}\n`
  if (values.result) {
    appendFileSync(values.result, line)
  }
  stream.write(line)
}
console.log = (...parts) => print(process.stdout, parts)
console.warn = (...parts) => print(process.stderr, parts)
console.error = (...parts) => print(process.stderr, parts)
// A closed terminal window must not end the clean-up.
for (const stream of [process.stdout, process.stderr]) {
  stream.on('error', () => undefined)
}

const provider = test.connect(key)
const testId = randomUUID().slice(0, 8)
const installId = `first-test-${testId}`
const baseName = `bloom-test-${testId}`

const stop = new AbortController()
class Stopped extends Error {}
const interrupt = (reason: string): void => {
  if (stop.signal.aborted) {
    console.log('Still cleaning up. Please leave this window open.')
    return
  }
  console.log(`\n${reason} Cleaning up first, which can take a minute.`)
  stop.abort(new Stopped(reason))
}

const timed = async <T>(label: string, step: () => Promise<T>): Promise<T> => {
  stop.signal.throwIfAborted()
  const started = performance.now()
  const result = await step()
  console.log(`${String(Math.round(performance.now() - started)).padStart(7)} ms  ${label}`)
  return result
}

let startsPerMinute: number | null = null
const starts: number[] = []
/** A plan can allow few starts a minute. Waiting here keeps that out of the times. */
const waitForStart = async (): Promise<void> => {
  if (startsPerMinute !== null) {
    const recent = starts.filter((time) => Date.now() - time < MINUTE_MS + 3_000)
    const oldest = recent.at(-startsPerMinute)
    if (oldest !== undefined) {
      const wait = oldest + MINUTE_MS + 3_000 - Date.now()
      console.log(
        `        (waiting ${Math.ceil(wait / 1000)} s: this plan allows ${startsPerMinute} starts a minute; not in the times)`
      )
      await new Promise<void>((done) => {
        const timer = setTimeout(done, wait)
        stop.signal.addEventListener('abort', () => (clearTimeout(timer), done()), { once: true })
      })
    }
  }
  stop.signal.throwIfAborted()
  starts.push(Date.now())
}

let awakeSince: number | null = null
let awakeMs = 0
const awake = (now: boolean): void => {
  awakeMs += awakeSince === null ? 0 : performance.now() - awakeSince
  awakeSince = now ? performance.now() : null
}
let perHour = test.perHour
const testStarted = new Date()
const made = new Set<string>()
const remember = (machines: readonly SandboxMachine[]): void => {
  for (const machine of machines) {
    made.add(machine.id)
  }
}
// The machine that prepares is gone before the list is asked, but its cost counts too.
const create = provider.create.bind(provider)
provider.create = async (...args) => {
  const machine = await create(...args)
  made.add(machine.id)
  return machine
}
const ours = (): Promise<SandboxMachine[]> => provider.list({ [LABEL_OWNER]: installId })

const work = await mkdtemp('/tmp/bloom-first-')
const doors = new SandboxDoors(join(work, 'doors'))
const store = new SandboxBaseStore(work, () => installId)
const limits = { maxMachines: test.maxMachines, maxPerMonth: null }
const runner = new SandboxRecipeRunner(
  { id: `sandbox-${values.provider}`, name: test.name },
  project,
  async () => ({ provider, doors, store, limits }),
  'first-test'
)
const ssh = async (instanceId: string, command: string): Promise<string> => {
  const door = doors.get(sandboxMachineName(instanceId))
  const { stdout } = await run('ssh', ['-F', door?.sshConfigFile ?? '', 'machine', command], {
    timeout: MINUTE_MS
  })
  return stdout.trim()
}

async function checkRoom(): Promise<void> {
  const room = await provider.room?.()
  if (!room) {
    return
  }
  if (room.maxMachines !== null && room.machines >= room.maxMachines) {
    throw new Error(
      `Your plan at ${test.name} holds ${room.maxMachines} machine${room.maxMachines === 1 ? '' : 's'}, asleep ones too, and there ${room.machines === 1 ? 'is 1' : `are ${room.machines}`} already. Nothing was made. Save what you need from it, delete it at ${test.machinesPage}, and start this again.`
    )
  }
  startsPerMinute = room.startsPerMinute
  if (test.smallest) {
    perHour = room.smallest.perHour
    console.log(
      `Size: ${room.smallest.vcpus} CPU, ${room.smallest.memoryGiB} GB, ${perHour === 0 ? 'free on this plan' : `${test.symbol}${perHour.toFixed(4)} an hour`}`
    )
  }
}

async function wholeTest(): Promise<void> {
  const { label } = await timed('check the key', () => provider.account())
  console.log(label.includes('@') ? 'The key works.' : `Signed in as ${label}`)
  await checkRoom()

  let last = performance.now()
  let step = 'start'
  const mark = (next: string): void => {
    console.log(`${String(Math.round(performance.now() - last)).padStart(7)} ms    ${step}`)
    last = performance.now()
    step = next
  }
  await waitForStart()
  awake(true)
  await timed('PREPARE the project, once', async () => {
    await prepareSandboxBase({
      provider,
      doors,
      store,
      limits,
      repoId: 'first-test',
      repoPath: project!,
      originUrl: null,
      accountAccess: false,
      smallest: test.smallest,
      deleteAfterSeconds: DELETE_AFTER_SECONDS,
      baseName,
      signal: stop.signal,
      onStep: mark
    })
    mark('done')
  })
  awake(false)

  // New names in every run: a provider can remember a request, or a name, for days.
  for (const instanceId of [`${testId}-1`, `${testId}-2`]) {
    await oneMachine(instanceId)
  }
}

async function oneMachine(instanceId: string): Promise<void> {
  const check = async (label: string, call: () => Promise<{ ok: boolean; error?: string }>) => {
    const result = await timed(label, call)
    if (!result.ok) {
      throw new Error(result.error)
    }
  }
  await waitForStart()
  awake(true)
  const created = await timed('NEW machine, ready for SSH', () =>
    runner.runCreate({ context: { instanceId }, signal: stop.signal })
  )
  if (!created.ok) {
    throw new Error(created.error)
  }
  const steps = { context: created.context, recipeResult: created.result }
  const mine = await timed('  list the machines', ours)
  remember(mine)
  const machine = mine.find((each) => each.name === sandboxMachineName(instanceId))
  if (!machine) {
    throw new Error(`The new machine is not in the list of ${test.name}.`)
  }
  // Finished machines lose their timer; in a test they must not outlive this window.
  await provider.setDeleteTimer?.(machine.id, DELETE_AFTER_SECONDS)

  await timed('  first command over SSH', () => ssh(instanceId, 'true'))
  await timed('  next command over SSH', () => ssh(instanceId, 'true'))
  console.log(
    await ssh(
      instanceId,
      'cd ~/*/.git/.. && git log -1 --format="  at commit %h" && (claude --version; codex --version) 2>&1 | head -2; (nohup sleep 900 >/dev/null 2>&1 & echo $! > ~/.bloom-test-pid)'
    )
  )
  await check('  sleep', () => runner.runSuspend(steps))
  awake(false)
  await waitForStart()
  awake(true)
  await check('  wake, ready for SSH', () => runner.runResume(steps))
  await timed('  first command after waking', () => ssh(instanceId, 'true'))
  const kept = await ssh(
    instanceId,
    'kill "$(cat ~/.bloom-test-pid)" 2>/dev/null && echo yes || echo no'
  )
  console.log(`  a program went on after the sleep: ${kept}`)
  await check('  look for unsaved work, delete', () => runner.runDestroy(steps))
  awake(false)
  if (await provider.find(machine.id)) {
    throw new Error('The machine is still there after its delete.')
  }
}

/** Asks the provider, not our own memory: a create that got no answer can have worked. */
async function cleanUp(): Promise<string[]> {
  const left = new Map<string, string>()
  const attempt = async (what: string, step: () => Promise<unknown>): Promise<void> => {
    await step().catch((error: unknown) =>
      left.set(what, error instanceof Error ? error.message : String(error))
    )
  }
  for (let round = 0; round < 3; round += 1) {
    left.clear()
    let found = 0
    // Machines first: one that is still being saved holds on to its snapshot.
    await attempt(`perhaps a machine labelled ${LABEL_OWNER}: ${installId}`, async () => {
      const machines = await ours()
      remember(machines)
      found += machines.length
      for (const machine of machines) {
        await attempt(`machine ${machine.name}`, () => provider.remove(machine.id))
      }
    })
    await attempt(`perhaps the snapshot ${baseName}`, async () => {
      const base = await provider.findBase(baseName)
      if (base) {
        found += 1
        await attempt(`snapshot ${baseName}`, () => provider.removeBase(base))
      }
    })
    // Only a round that finds nothing proves it.
    if (found === 0 && left.size === 0) {
      return []
    }
    await new Promise((done) => setTimeout(done, 1_000))
  }
  for (const [what, why] of left) {
    console.error(`Could not delete ${what}: ${why}`)
  }
  return [...left.keys()]
}

async function tellCosts(): Promise<void> {
  const minutes = awakeMs / MINUTE_MS
  console.log(
    `Cost at most: ${test.symbol}${((awakeMs / 3_600_000) * perHour).toFixed(4)} (${minutes.toFixed(1)} minutes awake at ${test.symbol}${perHour.toFixed(4)} an hour)`
  )
  const since = new Date(testStarted.getTime() - MINUTE_MS)
  const started = performance.now()
  const spend = await provider.spend?.(since).catch((error) => {
    console.log(`The costs could not be asked: ${error instanceof Error ? error.message : error}`)
    return null
  })
  if (spend) {
    console.log(`${String(Math.round(performance.now() - started)).padStart(7)} ms  ask the costs`)
    const counted = [...spend.byMachine].reduce(
      (sum, [id, amount]) => sum + (made.has(id) ? amount : 0),
      0
    )
    console.log(
      `${test.name} itself counts ${test.symbol}${counted.toFixed(4)} for this test so far; its count runs behind.`
    )
  }
}

if (!values.yes) {
  const prompt = createInterface({ input: process.stdin, output: process.stdout })
  prompt.on('SIGINT', () => process.exit(1))
  const answer = await prompt.question(
    `This makes small machines at ${test.name}, one after the other, and one snapshot, and deletes them.\nThe project is copied there. It stops by itself after ${TIME_LIMIT_MS / MINUTE_MS} minutes. Expected cost: a few cents at most. Go on? (yes/no) `
  )
  prompt.close()
  if (answer.trim().toLowerCase() !== 'yes') {
    await rm(work, { recursive: true, force: true })
    console.log('Nothing was made.')
    process.exit(1)
  }
}

process.on('SIGINT', () => interrupt('You stopped the test.'))
process.on('SIGTERM', () => interrupt('The test was stopped.'))
process.on('SIGHUP', () => interrupt('The window was closed.'))
const limit = setTimeout(
  () => interrupt(`The time limit of ${TIME_LIMIT_MS / MINUTE_MS} minutes was reached.`),
  TIME_LIMIT_MS
)

let failed = false
const whole = wholeTest().catch((error: unknown) => {
  failed = true
  if (!stop.signal.aborted) {
    console.error(`The test stopped: ${error instanceof Error ? error.message : String(error)}`)
  }
})
await Promise.race([
  whole,
  new Promise<void>((done) => stop.signal.addEventListener('abort', () => done(), { once: true }))
])
// A step that still runs could make something after we looked.
await Promise.race([whole, new Promise((done) => setTimeout(done, STEP_TO_SETTLE_MS).unref?.())])
clearTimeout(limit)
await doors.closeAll()
const left = await cleanUp()
awake(false)
if (made.size > 0 || awakeMs > 0) {
  await tellCosts()
}
console.log(failed || stop.signal.aborted ? 'The test did not finish.' : 'The test finished.')
await provider.close?.().catch(() => undefined)
await rm(work, { recursive: true, force: true })
console.log(
  left.length === 0
    ? `Left at ${test.name}: nothing (0 machines, 0 snapshots)`
    : `Left at ${test.name}: ${left.join(', ')}. Delete it at ${test.machinesPage}`
)
process.exit(failed || stop.signal.aborted || left.length > 0 ? 1 : 0)
