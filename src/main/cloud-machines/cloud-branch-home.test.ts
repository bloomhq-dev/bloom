import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { setBranchHome } from './cloud-branch-home'

let repo: string
const git = (...args: string[]): string =>
  execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@t', ...args], {
    cwd: repo,
    encoding: 'utf8'
  }).trim()
const commit = (text: string): string => {
  writeFileSync(join(repo, 'a.txt'), text)
  git('add', '-A')
  git('commit', '-qm', text)
  return git('rev-parse', 'HEAD')
}

beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), 'bloom-home-'))
  git('init', '-q', '-b', 'main')
})
afterEach(() => rmSync(repo, { recursive: true, force: true }))

// What would be lost: commits of the person on a branch that happens to have the same name.
it('brings work home as its own branch and never moves one that holds other work', async () => {
  const start = commit('start')
  const theirs = commit('from the machine')
  const ref = 'refs/bloom/rescued/m/branches/cloud/x'
  git('update-ref', ref, theirs)
  git('reset', '-q', '--hard', start)

  const args = { repoPath: repo, refs: [ref], branch: 'cloud/x', startSha: start }
  expect(await setBranchHome(args)).toEqual({ branch: 'cloud/x', commits: 1 })
  expect(git('rev-parse', 'cloud/x')).toBe(theirs)

  // Somebody works on that branch here; the next round from the machine goes beside it.
  git('checkout', '-q', 'cloud/x')
  const mine = commit('mine')
  git('checkout', '-q', 'main')
  expect(await setBranchHome(args)).toEqual({ branch: 'cloud/x-2', commits: 1 })
  expect(git('rev-parse', 'cloud/x')).toBe(mine)

  // Nothing new on the machine: no branch.
  expect(await setBranchHome({ ...args, refs: [] })).toEqual({ branch: 'cloud/x', commits: 0 })
})
