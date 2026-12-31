// The first test against the real boxd, run by a person: makes up to two machines at a time, times
// every step, and removes everything it made. Nothing in Bloom has to be running.
//   BOXD_TOKEN=bxd_... pnpm exec bun config/scripts/sandbox-providers/first-real-test.ts <project folder>
import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { promisify } from 'node:util'
import { createBoxdProvider } from '../../../src/main/sandbox-providers/boxd/boxd-provider'
import { SandboxBaseStore } from '../../../src/main/sandbox-providers/sandbox-base-store'
import { SandboxDoors } from '../../../src/main/sandbox-providers/sandbox-doors'
import {
  LABEL_OWNER,
  sandboxMachineName
} from '../../../src/main/sandbox-providers/sandbox-machine-names'
import { prepareSandboxBase } from '../../../src/main/sandbox-providers/sandbox-preparation'
import { SandboxRecipeRunner } from '../../../src/main/sandbox-providers/sandbox-recipe-runner'

const run = promisify(execFile)
const key = process.env.BOXD_TOKEN
const project = process.argv[2] ? resolve(process.argv[2]) : null
if (!key || !project) {
  console.error('Usage: BOXD_TOKEN=bxd_... pnpm exec bun <this file> <project folder>')
  process.exit(2)
}
if (!process.argv.includes('--yes')) {
  const prompt = createInterface({ input: process.stdin, output: process.stdout })
  const answer = await prompt.question(
    'This makes up to 2 small machines at boxd for a few minutes and one snapshot, and deletes them.\nThe project is copied there. Expected cost: a few cents. Go on? (yes/no) '
  )
  prompt.close()
  if (answer.trim().toLowerCase() !== 'yes') {
    process.exit(1)
  }
}

const times: [string, number][] = []
const timed = async <T>(label: string, step: () => Promise<T>): Promise<T> => {
  const started = performance.now()
  try {
    return await step()
  } finally {
    const ms = Math.round(performance.now() - started)
    times.push([label, ms])
    console.log(`${String(ms).padStart(7)} ms  ${label}`)
  }
}

const provider = createBoxdProvider(key, process.env.BOXD_BASE_URL)
const work = await mkdtemp('/tmp/bloom-first-')
const installId = `first-test-${randomUUID().slice(0, 8)}`
const doors = new SandboxDoors(join(work, 'doors'))
const store = new SandboxBaseStore(work, () => installId)
const limits = { maxMachines: 2, maxPerMonth: null }
const repoId = 'first-test'
const runner = new SandboxRecipeRunner(
  { id: 'sandbox-boxd', name: 'boxd' },
  project,
  async () => ({ provider, doors, store, limits }),
  repoId
)
const ssh = async (instanceId: string, command: string): Promise<string> => {
  const door = doors.get(sandboxMachineName(instanceId))
  const { stdout } = await run('ssh', ['-F', door?.sshConfigFile ?? '', 'machine', command])
  return stdout.trim()
}

try {
  console.log(`Signed in as ${(await timed('check the key', () => provider.account())).label}`)
  let last = performance.now()
  let step = 'start'
  const mark = (next: string): void => {
    console.log(`${String(Math.round(performance.now() - last)).padStart(7)} ms    ${step}`)
    last = performance.now()
    step = next
  }
  await timed('PREPARE the project, once', async () => {
    await prepareSandboxBase({
      provider,
      doors,
      store,
      limits,
      repoId,
      repoPath: project,
      originUrl: null,
      accountAccess: false,
      onStep: mark
    })
    mark('done')
  })
  for (const instanceId of ['first-1', 'first-2']) {
    const context = { instanceId }
    const made = await timed('NEW machine, ready for SSH', () => runner.runCreate({ context }))
    if (!made.ok) {
      throw new Error(made.error)
    }
    await timed('  first command over SSH', () => ssh(instanceId, 'true'))
    await timed('  next command over SSH', () => ssh(instanceId, 'true'))
    console.log(
      await ssh(
        instanceId,
        'cd project && git log -1 --format="  at commit %h" && (claude --version; codex --version) 2>&1 | head -2'
      )
    )
    const steps = { context: made.context, recipeResult: made.result }
    const check = async (label: string, call: () => Promise<{ ok: boolean; error?: string }>) => {
      const result = await timed(label, call)
      if (!result.ok) {
        throw new Error(result.error)
      }
    }
    await check('  sleep', () => runner.runSuspend(steps))
    await check('  wake, ready for SSH', () => runner.runResume(steps))
    await timed('  first command after waking', () => ssh(instanceId, 'true'))
    await check('  look for unsaved work, delete', () => runner.runDestroy(steps))
  }
} finally {
  await doors.closeAll()
  const base = await store.find('boxd', repoId)
  if (base) {
    await provider
      .removeBase({ ref: base.ref })
      .catch((error) => console.error('Snapshot left:', base.ref, error))
  }
  const left = await provider.list({ [LABEL_OWNER]: installId })
  for (const machine of left) {
    await provider
      .remove(machine.id)
      .catch((error) => console.error('Machine left:', machine.name, error))
  }
  console.log(
    `Left at boxd: ${(await provider.list({ [LABEL_OWNER]: installId })).length} machines`
  )
  await provider.close?.()
  await rm(work, { recursive: true, force: true })
}
