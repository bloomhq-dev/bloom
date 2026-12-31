// The real SDK, real git and real ssh against a local stand-in for boxd. Each case names what would
// be lost, left behind or leaked when it breaks.
import { execFile, execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  foldersAsMachines,
  STAND_IN_KEY,
  startBoxdStandIn
} from './boxd/boxd-stand-in.test-fixture'
import { createBoxdProvider } from './boxd/boxd-provider'
import { SandboxBaseStore } from './sandbox-base-store'
import { SandboxDoors } from './sandbox-doors'
import { listSandboxMachines, type SandboxLimits } from './sandbox-limits'
import { sandboxMachineName } from './sandbox-machine-names'
import { prepareSandboxBase } from './sandbox-preparation'
import type { SandboxProvider } from './sandbox-provider'
import { SandboxRecipeRunner } from './sandbox-recipe-runner'

const REPO_ID = 'repo-1'

describe('a workspace on a sandbox', () => {
  let root: string
  let project: string
  let boxd: Awaited<ReturnType<typeof startBoxdStandIn>>
  let provider: SandboxProvider
  let doors: SandboxDoors
  let store: SandboxBaseStore
  let limits: SandboxLimits

  const git = (cwd: string, ...args: string[]): string =>
    execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@t', ...args], {
      cwd,
      encoding: 'utf8'
    }).trim()

  beforeEach(async () => {
    root = mkdtempSync('/tmp/bloom-sbx-')
    project = join(root, 'project')
    git(root, 'init', '-q', '-b', 'main', project)
    writeFileSync(join(project, 'a.txt'), 'one\n')
    git(project, 'add', '-A')
    git(project, 'commit', '-qm', 'first')
    boxd = await startBoxdStandIn(foldersAsMachines(root))
    provider = createBoxdProvider(STAND_IN_KEY, boxd.url)
    doors = new SandboxDoors(join(root, 'doors'))
    store = new SandboxBaseStore(root, () => 'install-1')
    limits = { maxMachines: 3, maxPerMonth: null }
  })

  afterEach(async () => {
    await doors.closeAll()
    await provider.close?.()
    boxd.stop()
    rmSync(root, { recursive: true, force: true })
  })

  const prepare = () =>
    prepareSandboxBase({
      provider,
      doors,
      store,
      limits,
      repoId: REPO_ID,
      repoPath: project,
      originUrl: 'https://token@github.com/a/b.git',
      accountAccess: true
    })
  const runner = () =>
    new SandboxRecipeRunner(
      { id: 'sandbox-boxd', name: 'boxd' },
      project,
      async () => ({ provider, doors, store, limits }),
      REPO_ID
    )
  const create = async (instanceId: string) => {
    const made = await runner().runCreate({ context: { instanceId } })
    if (!made.ok) {
      throw new Error(made.error)
    }
    const machine = [...boxd.machines.values()].find(
      (candidate) => candidate.name === sandboxMachineName(instanceId)
    )
    if (!machine) {
      throw new Error('no machine')
    }
    return {
      machine,
      files: join(boxd.home(machine.id), 'project'),
      step: { context: made.context, recipeResult: made.result }
    }
  }
  // Not the sync kind: the machine it talks to lives in this same process.
  const ssh = async (machineName: string, command: string, ...options: string[]) => {
    const config = doors.get(machineName)?.sshConfigFile ?? ''
    const { stdout } = await promisify(execFile)(
      'ssh',
      ['-F', config, ...options, 'machine', command],
      { timeout: 5000 }
    )
    return stdout.trim()
  }

  it('starts from the prepared machine with the newest commits, and ssh works after sleep', async () => {
    await prepare()
    expect([...boxd.machines.values()]).toEqual([])
    writeFileSync(join(project, 'a.txt'), 'two\n')
    git(project, 'commit', '-qam', 'second')

    const { machine, files, step } = await create('orca-1')
    expect(readFileSync(join(files, 'a.txt'), 'utf8')).toBe('two\n')
    expect(git(files, 'remote', 'get-url', 'origin')).toBe('https://github.com/a/b.git')
    expect(machine).toMatchObject({ deleteAfterSecs: 0, hibernateAfterSecs: 900, proxyAuth: 'on' })

    expect((await runner().runSuspend(step)).ok).toBe(true)
    expect(machine.status).toBe('hibernated')
    expect((await runner().runResume(step)).ok).toBe(true)
    expect(await ssh(machine.name, 'cat project/a.txt')).toBe('two')

    // Bloom restarts: Orca dials the address it saved, so the same socket has to lead there again.
    await doors.closeAll()
    doors = new SandboxDoors(join(root, 'doors'))
    await doors.reopen(machine.name, () => provider.reopenSsh?.(machine.id) ?? null)
    expect(await ssh(machine.name, 'cat project/a.txt')).toBe('two')
  })

  it('data loss: brings every kind of unsaved work to this Mac before it deletes', async () => {
    await prepare()
    const { machine, files, step } = await create('orca-1')
    git(files, 'worktree', 'add', '-q', '-b', 'task', '../task')
    const task = join(files, '../task')
    writeFileSync(join(task, 'committed.txt'), 'c\n')
    git(task, 'add', '-A')
    git(task, 'commit', '-qm', 'work')
    writeFileSync(join(task, 'a.txt'), 'changed\n')
    writeFileSync(join(task, 'new file.txt'), 'n\n')
    writeFileSync(join(files, 'a.txt'), 'stashed\n')
    git(files, 'stash', '-q')
    git(files, 'worktree', 'add', '-q', '--detach', '../loose')
    writeFileSync(join(files, '../loose/loose.txt'), 'l\n')
    git(join(files, '../loose'), 'add', '-A')
    git(join(files, '../loose'), 'commit', '-qm', 'loose')

    expect((await runner().runDestroy(step)).error).toBeUndefined()
    expect(boxd.machines.size).toBe(0)
    const kept = git(
      project,
      'for-each-ref',
      '--format=%(refname)',
      `refs/bloom/rescued/${machine.name}`
    )
    const show = (ref: RegExp, path: string) =>
      git(project, 'show', `${kept.split('\n').find((name) => ref.test(name))}:${path}`)
    expect(show(/branches\/task$/, 'committed.txt')).toBe('c')
    expect(show(/files\/\d-task$/, 'a.txt')).toBe('changed')
    expect(show(/files\/\d-task$/, 'new file.txt')).toBe('n')
    expect(show(/stash$/, 'a.txt')).toBe('stashed')
    expect(show(/commits\/\d-loose$/, 'loose.txt')).toBe('l')
  })

  it('data loss: keeps a machine it cannot check', async () => {
    await prepare()
    const { files, step } = await create('orca-1')
    writeFileSync(join(files, '.git/HEAD'), 'broken')
    const result = await runner().runDestroy(step)
    expect(result.ok).toBe(false)
    expect(result.error).toContain('kept')
    expect(boxd.machines.size).toBe(1)
  })

  it('forgotten machines: a lost answer makes no second one, and a crash leaves one that ends by itself', async () => {
    await prepare()
    let timerWhenLost = 0
    boxd.loseAnswerOf('createVmFromSnapshot', () => {
      timerWhenLost = [...boxd.machines.values()][0]?.deleteAfterSecs ?? 0
    })
    const { machine } = await create('orca-1')
    expect(boxd.machines.size).toBe(1)
    expect(timerWhenLost).toBe(900)

    const known = await listSandboxMachines(provider, 'install-1', new Set([machine.name]))
    expect(known.rows.map((row) => row.forgotten)).toEqual([false])
    const lost = await listSandboxMachines(provider, 'install-1', new Set())
    expect(lost.rows.map((row) => row.forgotten)).toEqual([true])

    // After a crash the record has the instance id and nothing else.
    const context = { instanceId: 'orca-1', recipeId: 'sandbox-boxd', repoPath: project }
    expect((await runner().runDestroy({ context })).ok).toBe(true)
    expect(boxd.machines.size).toBe(0)
  })

  it('leak: no sign-in or door key is saved in the prepared machine', async () => {
    await provider
      .create({
        name: 'probe',
        from: null,
        labels: {},
        accountAccess: true,
        deleteAfterSeconds: 60,
        sleepAfterIdleSeconds: 60
      })
      .then((machine) => provider.remove(machine.id))
    const original = provider.run
    provider.run = async (id, command, timeoutMs) => {
      if (command.includes('checkout')) {
        await original(
          id,
          'mkdir -p ~/.claude ~/.config/orca && echo x > ~/.claude/.credentials.json',
          5000
        )
      }
      return original(id, command, timeoutMs)
    }
    const base = await prepare()
    const saved = join(root, 'snapshots', base.ref)
    expect(readdirSync(join(saved, '.claude'))).toEqual([])
    expect(existsSync(join(saved, '.config/orca'))).toBe(false)
    expect(existsSync(join(saved, '.bloom-door'))).toBe(false)

    // Something puts the sign-in back at once: then there must be no save.
    provider.run = async (id, command, timeoutMs) => {
      const result = await original(id, command, timeoutMs)
      return command.includes('echo checked')
        ? { ...result, stdout: 'left .claude/.credentials.json\nchecked\n' }
        : result
    }
    await expect(prepare()).rejects.toThrow('still holds a sign-in')
    expect((await store.find('boxd', REPO_ID))?.ref).toBe(base.ref)
    expect(boxd.machines.size).toBe(0)
  })

  it('leak: two copies have their own keys, and the provider key is in no file or command', async () => {
    await prepare()
    const [first, second] = [await create('orca-1'), await create('orca-2')]
    const hostKey = (id: string) =>
      readFileSync(join(boxd.home(id), '.bloom-door/host.pub'), 'utf8')
    expect(hostKey(first.machine.id)).not.toBe(hostKey(second.machine.id))
    const own = doors.get(first.machine.name)
    // The first machine's key at the second machine's door, whatever that machine calls itself.
    await expect(
      ssh(
        second.machine.name,
        'true',
        '-o',
        'StrictHostKeyChecking=no',
        '-o',
        `IdentityFile=${own?.identityFile}`,
        '-F',
        own?.sshConfigFile ?? '',
        '-o',
        `ProxyCommand=${doors.get(second.machine.name)?.proxyCommand}`
      )
    ).rejects.toThrow('Permission denied')

    for (const file of readdirSync(join(root, 'doors'), { withFileTypes: true })) {
      if (file.isFile()) {
        expect(readFileSync(join(root, 'doors', file.name), 'utf8')).not.toContain(STAND_IN_KEY)
      }
    }
    expect(boxd.calls.join('\n')).not.toContain(STAND_IN_KEY)
    expect(JSON.stringify(first.step)).not.toContain(STAND_IN_KEY)
  })

  it('money: refuses above the limit before it makes anything', async () => {
    await prepare()
    await create('orca-1')
    limits = { maxMachines: 1, maxPerMonth: null }
    await expect(create('orca-2')).rejects.toThrow('which is your limit')
    limits = { maxMachines: 5, maxPerMonth: 1 }
    await expect(create('orca-3')).rejects.toThrow('is used up')
    expect(boxd.machines.size).toBe(1)
  })
})
