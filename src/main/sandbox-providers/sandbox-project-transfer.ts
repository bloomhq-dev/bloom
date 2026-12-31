// The project travels between this Mac and a machine over the machine's own SSH door, so the machine
// needs no Git sign-in to get the code and none for Bloom to bring unsaved work back.
import { runProcess } from '@orca/process-host'
import { DOOR_HOST_ALIAS, type SandboxDoor } from './sandbox-doors'

/** On the machine: what it started from. Everything after it is somebody's work. */
const BASE_REF = 'refs/bloom/base'
const UNSAVED_REFS = 'refs/bloom/unsaved'
const RESCUED_REFS = 'refs/bloom/rescued'
const TRANSFER_TIMEOUT_MS = 10 * 60_000
const CHECK_TIMEOUT_MS = 60_000

async function git(
  cwd: string,
  args: string[],
  door?: SandboxDoor
): Promise<{ ok: boolean; stdout: string; stderr: string }> {
  const result = await runProcess({
    program: 'git',
    args,
    cwd,
    env: {
      ...process.env,
      GIT_TERMINAL_PROMPT: '0',
      ...(door ? { GIT_SSH_COMMAND: `ssh -F '${door.sshConfigFile}'` } : {})
    },
    timeoutMs: TRANSFER_TIMEOUT_MS
  })
  return { ok: result.code === 0, stdout: result.stdout.trim(), stderr: result.stderr.trim() }
}

export const machineRepoUrl = (projectRoot: string): string =>
  `ssh://${DOOR_HOST_ALIAS}${projectRoot}`

export function buildEmptyProjectCommand(projectRoot: string, originUrl: string | null): string {
  return [
    'set -e',
    `mkdir -p '${projectRoot}' && cd '${projectRoot}'`,
    'git init -q -b bloom-start .',
    // A push from the Mac then also updates the files, as long as nobody changed them.
    'git config receive.denyCurrentBranch updateInstead',
    'git config user.name >/dev/null || git config user.name Bloom',
    'git config user.email >/dev/null || git config user.email bloom@localhost',
    ...(originUrl ? [`git remote add origin '${withoutSignIn(originUrl)}'`] : [])
  ].join('\n')
}

/** A remote URL can carry a token; that must not end up in a prepared machine. */
export function withoutSignIn(url: string): string {
  return url.replace(/^(https?:\/\/)[^/@]*@/, '$1').replaceAll("'", '')
}

export async function resolveStart(
  repoPath: string,
  ref?: string
): Promise<{ sha: string; branch: string }> {
  for (const candidate of ref ? [ref] : ['refs/remotes/origin/HEAD', 'HEAD']) {
    const sha = await git(repoPath, ['rev-parse', '--verify', `${candidate}^{commit}`])
    if (sha.ok) {
      const name = await git(repoPath, ['rev-parse', '--abbrev-ref', candidate])
      const branch = name.stdout.replace(/^origin\//, '')
      return { sha: sha.stdout, branch: branch && branch !== 'HEAD' ? branch : 'main' }
    }
  }
  throw new Error('This project has no commit to start from.')
}

/** Sends only what the machine lacks: seconds for a first time, under one for a day of commits. */
export async function sendProject(
  repoPath: string,
  door: SandboxDoor,
  projectRoot: string,
  start: { sha: string; branch: string }
): Promise<void> {
  const pushed = await git(
    repoPath,
    [
      'push',
      '--quiet',
      '--force',
      machineRepoUrl(projectRoot),
      `${start.sha}:refs/heads/${start.branch}`,
      `${start.sha}:refs/remotes/origin/${start.branch}`,
      `${start.sha}:${BASE_REF}`
    ],
    door
  )
  if (!pushed.ok) {
    throw new Error(`The project could not be sent to the machine. ${pushed.stderr.slice(-300)}`)
  }
}

/** Puts changed and new files of every worktree in a commit of their own, without touching the
 *  worktree, its index or its branch. Prints one line per ref that holds work not in the base. */
export function buildFindUnsavedWorkCommand(projectRoot: string): string {
  return [
    'set -e',
    `cd '${projectRoot}' 2>/dev/null || { echo done; exit 0; }`,
    `git for-each-ref --format='delete %(refname)' ${UNSAVED_REFS} | git update-ref --stdin`,
    'n=0',
    "git worktree list --porcelain | sed -n 's/^worktree //p' | while IFS= read -r tree; do",
    '  [ -d "$tree" ] || continue',
    '  n=$((n+1))',
    // The folder's name, so a person can tell which workspace it was; the number keeps two apart.
    `  name="$n-$(basename "$tree" | tr -c 'A-Za-z0-9\\n' '-')"`,
    '  if [ -n "$(git -C "$tree" status --porcelain --untracked-files=all)" ]; then',
    '    index="$(mktemp)"',
    '    cp "$(git -C "$tree" rev-parse --path-format=absolute --git-path index)" "$index" 2>/dev/null || rm -f "$index"',
    '    GIT_INDEX_FILE="$index" git -C "$tree" add -A',
    '    files="$(GIT_INDEX_FILE="$index" git -C "$tree" write-tree)"',
    '    parent="$(git -C "$tree" rev-parse -q --verify HEAD || true)"',
    '    saved="$(git -C "$tree" commit-tree "$files" ${parent:+-p "$parent"} -m "Unsaved work from a sandbox")"',
    `    git update-ref "${UNSAVED_REFS}/files/$name" "$saved"`,
    '    rm -f "$index"',
    `  elif ! git -C "$tree" symbolic-ref -q HEAD >/dev/null && [ "$(git -C "$tree" rev-list --count HEAD --not ${BASE_REF} --remotes)" != 0 ]; then`,
    `    git update-ref "${UNSAVED_REFS}/commits/$name" "$(git -C "$tree" rev-parse HEAD)"`,
    '  fi',
    'done',
    `if git rev-parse -q --verify refs/stash >/dev/null; then git update-ref ${UNSAVED_REFS}/stash refs/stash; fi`,
    "git for-each-ref --format='%(refname)' refs/heads | while IFS= read -r ref; do",
    `  if [ "$(git rev-list --count "$ref" --not ${BASE_REF} --remotes)" != 0 ]; then`,
    `    git update-ref "${UNSAVED_REFS}/branches/\${ref#refs/heads/}" "$ref"`,
    '  fi',
    'done',
    `git for-each-ref --format='unsaved %(refname)' ${UNSAVED_REFS}`,
    'echo done'
  ].join('\n')
}

/** Null when the answer is not complete: then nobody knows, which is not the same as "nothing". */
export function parseUnsavedWork(stdout: string): string[] | null {
  const lines = stdout.trim().split('\n')
  return lines.at(-1) === 'done'
    ? lines.filter((line) => line.startsWith('unsaved ')).map((line) => line.slice(8))
    : null
}

/** Copies the work into the project on this Mac; returns the refs it is under. */
export async function fetchUnsavedWork(
  repoPath: string,
  door: SandboxDoor,
  projectRoot: string,
  machineName: string,
  refs: readonly string[]
): Promise<string[]> {
  const target = `${RESCUED_REFS}/${machineName}`
  const fetched = await git(
    repoPath,
    [
      'fetch',
      '--quiet',
      '--no-tags',
      '--no-write-fetch-head',
      machineRepoUrl(projectRoot),
      `+${UNSAVED_REFS}/*:${target}/*`
    ],
    door
  )
  if (!fetched.ok) {
    throw new Error(`Unsaved work could not be copied to this Mac. ${fetched.stderr.slice(-300)}`)
  }
  const kept = refs.map((ref) => ref.replace(UNSAVED_REFS, target))
  for (const ref of kept) {
    if (!(await git(repoPath, ['cat-file', '-e', `${ref}^{commit}`])).ok) {
      throw new Error('Unsaved work did not arrive complete on this Mac.')
    }
  }
  return kept
}

export { CHECK_TIMEOUT_MS as UNSAVED_WORK_TIMEOUT_MS }
