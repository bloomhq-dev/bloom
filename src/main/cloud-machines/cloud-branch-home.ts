// A finished job's work becomes one branch in the project on this computer. Nothing that is already
// here is moved or overwritten: when the name is taken by other work, the branch gets a number.
import { runProcess } from '@orca/process-host'

async function git(cwd: string, ...args: string[]): Promise<{ ok: boolean; out: string }> {
  const result = await runProcess({
    program: 'git',
    args,
    cwd,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
    timeoutMs: 60_000
  })
  return { ok: result.code === 0, out: result.stdout.trim() }
}

const branchRef = (branch: string): string => `refs/heads/${branch}`

/** Changed files win: their commit has the branch it was made on below it. */
export function chooseHomeRef(refs: readonly string[], branch: string): string | null {
  return (
    refs.find((ref) => ref.includes('/files/')) ??
    refs.find((ref) => ref.endsWith(`/branches/${branch}`)) ??
    refs.find((ref) => ref.includes('/branches/')) ??
    refs.find((ref) => ref.includes('/commits/')) ??
    null
  )
}

/** One at a time per project, so ten that finish together do not lock each other out of Git. */
const turns = new Map<string, Promise<unknown>>()
export function inTurn<T>(repoPath: string, step: () => Promise<T>): Promise<T> {
  const mine = (turns.get(repoPath) ?? Promise.resolve()).catch(() => undefined).then(step)
  const settled = mine
    .catch(() => undefined)
    .finally(() => {
      if (turns.get(repoPath) === settled) {
        turns.delete(repoPath)
      }
    })
  turns.set(repoPath, settled)
  return mine
}

export async function setBranchHome(args: {
  repoPath: string
  refs: readonly string[]
  branch: string
  startSha: string
}): Promise<{ branch: string; commits: number }> {
  const ref = chooseHomeRef(args.refs, args.branch)
  if (!ref) {
    return { branch: args.branch, commits: 0 }
  }
  const sha = (await git(args.repoPath, 'rev-parse', '--verify', `${ref}^{commit}`)).out
  const count = await git(args.repoPath, 'rev-list', '--count', `${args.startSha}..${sha}`)
  const trees = (await git(args.repoPath, 'worktree', 'list', '--porcelain')).out.split('\n')
  for (let number = 1; number < 100; number += 1) {
    const branch = number === 1 ? args.branch : `${args.branch}-${number}`
    const here = await git(args.repoPath, 'rev-parse', '-q', '--verify', branchRef(branch))
    const isOurs =
      !here.ok ||
      here.out === sha ||
      // A branch that is open in a folder would no longer match its files.
      (!trees.includes(`branch ${branchRef(branch)}`) &&
        (await git(args.repoPath, 'merge-base', '--is-ancestor', here.out, sha)).ok)
    if (isOurs) {
      const moved = await git(
        args.repoPath,
        'update-ref',
        '-m',
        'Work from a cloud machine',
        branchRef(branch),
        sha,
        here.ok ? here.out : '0'.repeat(sha.length)
      )
      if (!moved.ok) {
        throw new Error(`The branch ${branch} could not be written in this project.`)
      }
      return { branch, commits: Number(count.out) || 0 }
    }
  }
  throw new Error(`There are too many branches named ${args.branch}.`)
}

/** The commit a job starts from, and the project it is about. */
export async function resolveCloudStart(
  repoPath: string,
  ref: string | undefined
): Promise<string> {
  for (const candidate of ref ? [ref, `origin/${ref}`] : ['refs/remotes/origin/HEAD', 'HEAD']) {
    const found = await runProcess({
      program: 'git',
      args: ['rev-parse', '-q', '--verify', `${candidate}^{commit}`],
      cwd: repoPath,
      env: process.env,
      timeoutMs: 15_000
    })
    if (found.code === 0) {
      return found.stdout.trim()
    }
  }
  throw new Error(ref ? `There is no branch or commit ${ref}.` : 'This project has no commit yet.')
}
