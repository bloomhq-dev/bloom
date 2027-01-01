// The adapter and the first-test script against a strict local stand-in for InstaBox. Each case
// names what would be lost, left behind or paid for when it breaks.
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { foldersAsMachines } from '../boxd/boxd-stand-in.test-fixture'
import { SandboxBaseStore } from '../sandbox-base-store'
import { SandboxDoors } from '../sandbox-doors'
import { prepareSandboxBase } from '../sandbox-preparation'
import type { SandboxProvider } from '../sandbox-provider'
import { SandboxRecipeRunner } from '../sandbox-recipe-runner'
import { createInstaboxProvider } from './instabox-provider'
import { INSTABOX_STAND_IN_KEY, startInstaboxStandIn } from './instabox-stand-in.test-fixture'

const SCRIPT = resolve('config/scripts/sandbox-providers/first-real-test.ts')
const BUN = resolve('node_modules/.bin/bun')

describe('InstaBox', () => {
  let root: string
  let project: string
  let instabox: Awaited<ReturnType<typeof startInstaboxStandIn>>
  let provider: SandboxProvider
  let doors: SandboxDoors
  let store: SandboxBaseStore

  const git = (cwd: string, ...args: string[]): string =>
    execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@t', ...args], {
      cwd,
      encoding: 'utf8'
    }).trim()

  beforeEach(async () => {
    root = mkdtempSync('/tmp/bloom-ibx-')
    project = join(root, 'project')
    git(root, 'init', '-q', '-b', 'main', project)
    writeFileSync(join(project, 'a.txt'), 'one\n')
    git(project, 'add', '-A')
    git(project, 'commit', '-qm', 'first')
    instabox = await startInstaboxStandIn(foldersAsMachines(root))
    provider = createInstaboxProvider(INSTABOX_STAND_IN_KEY, { baseUrl: instabox.url })
    doors = new SandboxDoors(join(root, 'doors'))
    store = new SandboxBaseStore(root, () => 'install-1')
  })

  afterEach(async () => {
    await doors.closeAll()
    await instabox.stop()
    rmSync(root, { recursive: true, force: true })
  })

  const limits = { maxMachines: 1, maxPerMonth: null }
  const prepare = (signal?: AbortSignal) =>
    prepareSandboxBase({
      provider,
      doors,
      store,
      limits,
      repoId: 'repo-1',
      repoPath: project,
      originUrl: null,
      accountAccess: false,
      ...(signal ? { signal } : {})
    })
  const runner = () =>
    new SandboxRecipeRunner(
      { id: 'sandbox-instabox', name: 'InstaBox' },
      project,
      async () => ({ provider, doors, store, limits }),
      'repo-1'
    )
  const create = async (instanceId: string) => {
    const made = await runner().runCreate({ context: { instanceId } })
    if (!made.ok) {
      throw new Error(made.error)
    }
    const machine = [...instabox.machines.values()][0]
    if (!machine) {
      throw new Error('no machine')
    }
    return {
      machine,
      files: join(instabox.home(machine.id), 'project'),
      step: { context: made.context, recipeResult: made.result }
    }
  }
  const spec = {
    name: 'bloom-x',
    from: null,
    labels: { 'bloom-machine': 'bloom-x' },
    accountAccess: false,
    deleteAfterSeconds: 900,
    sleepAfterIdleSeconds: 900
  }
  const count = (route: string) => instabox.calls.filter((call) => call === route).length

  it('data loss: on the free plan, with one machine at a time, unsaved work survives a delete from sleep', async () => {
    await prepare()
    expect(instabox.machines.size).toBe(0)
    const { machine, files, step } = await create('orca-1')
    expect(machine).toMatchObject({ deleteAfterSeconds: 0, closed: true })
    writeFileSync(join(files, 'a.txt'), 'changed\n')
    expect((await runner().runSuspend(step)).error).toBeUndefined()
    expect(machine.state).toBe('suspended')

    expect((await runner().runDestroy(step)).error).toBeUndefined()
    expect(instabox.machines.size).toBe(0)
    const kept = git(project, 'for-each-ref', '--format=%(refname)', 'refs/bloom/rescued')
    expect(git(project, 'show', `${kept}:a.txt`)).toBe('changed')
  })

  it('left behind: a wrong key, a full plan and a start that fails make or leave nothing', async () => {
    const wrong = createInstaboxProvider(`ibk_${'b'.repeat(52)}`, { baseUrl: instabox.url })
    await expect(wrong.account()).rejects.toMatchObject({
      code: 'unauthorized',
      reason: 'invalid_key'
    })

    instabox.settings.failNextStart = true
    await expect(provider.create(spec)).rejects.toThrow('no server has room')
    expect(instabox.machines.size).toBe(0)

    await provider.create({ ...spec, name: 'the-persons-own', labels: {} })
    const before = count('POST machines')
    await expect(provider.create({ ...spec, name: 'bloom-y' })).rejects.toMatchObject({
      code: 'limit_reached',
      reason: 'quota_exceeded'
    })
    expect(count('POST machines')).toBe(before + 1)
    expect([...instabox.machines.values()].map((machine) => machine.name)).toEqual([
      'the-persons-own'
    ])
    expect(await provider.list({ 'bloom-install': 'install-1' })).toEqual([])
  })

  it('left behind: a lost answer, a full minute and a slow start still give one machine', async () => {
    instabox.settings.startMs = 400
    instabox.settings.plan = 'pro'
    instabox.loseAnswerOf('POST machines')
    const machine = await provider.create({ ...spec, smallest: true })
    expect(machine.state).toBe('running')
    expect([...instabox.machines.values()].map((each) => each.size.vcpus)).toEqual([2])

    instabox.settings.startsPerMinute = 1
    setTimeout(() => (instabox.settings.startsPerMinute = 10), 500)
    await provider.sleep(machine.id)
    await provider.wake(machine.id)
    expect((await provider.find(machine.id))?.state).toBe('running')
  })

  it('left behind: a machine that is gone is no error to delete, and one that is busy is waited for', async () => {
    await prepare()
    const { machine, step } = await create('orca-1')
    instabox.settings.startMs = 300
    await provider.sleep(machine.id)
    const waking = provider.wake(machine.id)
    await new Promise((done) => setTimeout(done, 50))
    await provider.remove(machine.id)
    await waking.catch(() => undefined)
    expect(instabox.machines.size).toBe(0)

    expect(await provider.find(machine.id)).toBeNull()
    await provider.remove(machine.id)
    expect((await runner().runResume(step)).ok).toBe(false)
    expect((await runner().runDestroy(step)).ok).toBe(true)
  })

  it('left behind: stopping halfway through the save removes the machine', async () => {
    instabox.settings.saveMs = 60_000
    const stop = new AbortController()
    const preparing = prepare(stop.signal)
    const stopped = expect(preparing).rejects.toThrow('stop now')
    while (instabox.snapshots.size === 0) {
      await new Promise((done) => setTimeout(done, 10))
    }
    stop.abort(new Error('stop now'))
    await stopped
    expect(instabox.machines.size).toBe(0)
    expect(await store.find('instabox', 'repo-1')).toBeNull()
  })

  it('leak: the SSH token, which opens the machine, is not shown to another server', async () => {
    instabox.settings.fingerprint = 'SHA256:somebodyElse'
    await expect(prepare()).rejects.toThrow('another key than the provider says')
    expect(instabox.machines.size).toBe(0)
  })

  const script = (args: string[], env: Record<string, string> = {}) => {
    const result = join(root, 'result.txt')
    const child = spawn(
      BUN,
      [SCRIPT, project, '--provider', 'instabox', '--yes', '--result', result, ...args],
      {
        env: {
          ...process.env,
          INSTABOX_API_KEY: INSTABOX_STAND_IN_KEY,
          INSTABOX_BASE_URL: instabox.url,
          ...env
        },
        stdio: 'ignore'
      }
    )
    const ended = new Promise<number | null>((done) => child.on('exit', done))
    const text = (): string => (existsSync(result) ? readFileSync(result, 'utf8') : '')
    return { child, ended, text }
  }

  it('money: the test script finishes with nothing left and no key or token in its result', async () => {
    // The free plan's three starts a minute would make this take minutes.
    instabox.settings.plan = 'pro'
    expect(await script([]).ended).toBe(0)
    // Again, since InstaBox remembers the requests of the first time for a week.
    const { ended, text } = script([])
    expect(await ended).toBe(0)
    expect(text().trim().split('\n').at(-1)).toBe(
      'Left at InstaBox: nothing (0 machines, 0 snapshots)'
    )
    expect(text()).not.toMatch(/ibk_|ibssh_|stand-in@example/)
    expect([instabox.machines.size, instabox.snapshots.size]).toEqual([0, 0])
  }, 30_000)

  it.each(['SIGINT', 'SIGHUP'] as const)(
    'money: after %s in the middle of a create the script leaves nothing',
    async (signal) => {
      instabox.settings.startMs = 700
      const { child, ended, text } = script([])
      while (!text().includes('PREPARE the project') || instabox.machines.size === 0) {
        await new Promise((done) => setTimeout(done, 10))
      }
      child.kill(signal)
      await new Promise((done) => setTimeout(done, 100))
      child.kill(signal)
      expect(await ended).toBe(1)
      expect(text()).toContain('The test did not finish.')
      expect(text().trim().split('\n').at(-1)).toContain('Left at InstaBox: nothing')
      expect([instabox.machines.size, instabox.snapshots.size]).toEqual([0, 0])
    },
    30_000
  )

  it("money: the script leaves the person's own machine alone and says why it cannot start", async () => {
    await provider.create({ ...spec, name: 'the-persons-own', labels: {} })
    const { ended, text } = script([])
    expect(await ended).toBe(1)
    expect(text()).toContain('Nothing was made')
    expect([...instabox.machines.values()].map((machine) => machine.name)).toEqual([
      'the-persons-own'
    ])
  }, 30_000)
})
