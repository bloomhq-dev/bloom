// The script a person runs with a real key: what it leaves behind costs money every hour.
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { foldersAsMachines, STAND_IN_KEY, startBoxdStandIn } from './boxd-stand-in.test-fixture'

let root: string
let boxd: Awaited<ReturnType<typeof startBoxdStandIn>>

beforeEach(async () => {
  root = mkdtempSync('/tmp/bloom-bxs-')
  execFileSync('git', ['init', '-q', '-b', 'main', join(root, 'project')])
  execFileSync(
    'git',
    ['-c', 'user.name=T', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'first'],
    { cwd: join(root, 'project') }
  )
  boxd = await startBoxdStandIn(foldersAsMachines(root))
})

afterEach(() => {
  boxd.stop()
  rmSync(root, { recursive: true, force: true })
})

function script() {
  const result = join(root, 'result.txt')
  const child = spawn(
    resolve('node_modules/.bin/bun'),
    [
      resolve('config/scripts/sandbox-providers/first-real-test.ts'),
      join(root, 'project'),
      '--yes',
      '--result',
      result
    ],
    {
      env: { ...process.env, BOXD_TOKEN: STAND_IN_KEY, BOXD_BASE_URL: boxd.url },
      stdio: 'ignore'
    }
  )
  return {
    child,
    ended: new Promise<number | null>((done) => child.on('exit', done)),
    text: () => (existsSync(result) ? readFileSync(result, 'utf8') : '')
  }
}

it('money: boxd stays the provider without a choice, and nothing is left there', async () => {
  const { ended, text } = script()
  expect(await ended).toBe(0)
  expect(text()).toContain('Left at boxd: nothing (0 machines, 0 snapshots)')
  expect([boxd.machines.size, boxd.snapshots.size]).toEqual([0, 0])
}, 30_000)

it('money: after Ctrl-C with a snapshot and a new machine there, nothing is left at boxd', async () => {
  const { child, ended, text } = script()
  while (boxd.snapshots.size === 0 || ![...boxd.calls].includes('createVmFromSnapshot')) {
    await new Promise((done) => setTimeout(done, 5))
  }
  child.kill('SIGINT')
  expect(await ended).toBe(1)
  expect(text()).toContain('Left at boxd: nothing')
  expect([boxd.machines.size, boxd.snapshots.size]).toEqual([0, 0])
}, 30_000)
