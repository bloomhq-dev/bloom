// Once per project: make one machine, put the project and its tools on it, save it, remove it.
import { randomUUID } from 'node:crypto'
import path from 'node:path'
import type { SandboxBaseStore, PreparedBase } from './sandbox-base-store'
import type { SandboxDoor, SandboxDoors } from './sandbox-doors'
import { assertWithinLimits, type SandboxLimits } from './sandbox-limits'
import { sandboxMachineLabels, sandboxMachineName } from './sandbox-machine-names'
import { buildEmptyProjectCommand, resolveStart, sendProject } from './sandbox-project-transfer'
import type { SandboxProvider } from './sandbox-provider'

export type PreparationStep =
  | 'machine'
  | 'tools'
  | 'project'
  | 'server'
  | 'setup'
  | 'check'
  | 'save'

const COMMAND_TIMEOUT_MS = 60_000
const SETUP_TIMEOUT_MS = 30 * 60_000
/** Long enough for a slow install, short enough that a crash costs cents. */
const PREPARING_DELETE_AFTER_SECONDS = 2 * 60 * 60

const toolsCommand = (needsSshd: boolean): string =>
  [
    'set -e',
    'missing=""',
    'command -v git >/dev/null || missing="$missing git"',
    ...(needsSshd
      ? [
          '{ command -v sshd >/dev/null || [ -x /usr/sbin/sshd ]; } || missing="$missing openssh-server"',
          'command -v ssh-keygen >/dev/null || missing="$missing openssh-client"'
        ]
      : []),
    'if [ -n "$missing" ]; then',
    '  export DEBIAN_FRONTEND=noninteractive',
    '  sudo -n apt-get update -qq >/dev/null && sudo -n apt-get install -y -qq $missing >/dev/null',
    'fi',
    'cd && pwd'
  ].join('\n')

// Copies of the machine must not share a sign-in, a pairing key or a door key. Removing comes right
// before looking, and looking decides: a sign-in that is put back at once stops the save.
const SIGN_INS = [
  '.claude/.credentials.json',
  '.codex/auth.json',
  '.local/share/opencode/auth.json',
  '.config/gh/hosts.yml',
  '.git-credentials',
  '.netrc',
  '.config/orca',
  '.bloom-door'
]
export const REMOVE_SIGN_INS_COMMAND = [
  'cd',
  ...SIGN_INS.map((path) => `rm -rf "./${path}"`),
  ...SIGN_INS.map((path) => `[ ! -e "./${path}" ] || echo "left ${path}"`),
  'echo checked'
].join('\n')

export async function prepareSandboxBase(args: {
  provider: SandboxProvider
  doors: SandboxDoors
  store: SandboxBaseStore
  limits: SandboxLimits
  repoId: string
  repoPath: string
  originUrl: string | null
  accountAccess: boolean
  /** The three below are for a test that has to be cheap and leave nothing behind. */
  smallest?: boolean
  deleteAfterSeconds?: number
  baseName?: string
  /** The project's own setup script, already approved by the person. */
  setupScript?: string
  /** Bloom's server on the prepared machine, so its copies need no upload. */
  server?: { version: string; install: (name: string, door: SandboxDoor) => Promise<void> }
  signal?: AbortSignal
  onStep?: (step: PreparationStep) => void
  now?: () => number
}): Promise<PreparedBase> {
  const { provider, doors, store } = args
  const installId = await store.installId()
  await assertWithinLimits(provider, installId, args.limits)
  const start = await resolveStart(args.repoPath)
  const name = sandboxMachineName(randomUUID())
  const run = async (id: string, command: string, timeoutMs = COMMAND_TIMEOUT_MS) => {
    args.signal?.throwIfAborted()
    const result = await provider.run(id, command, timeoutMs)
    if (result.exitCode !== 0) {
      throw new Error(`Preparing the machine failed. ${result.stderr.trim().slice(-500)}`.trim())
    }
    return result.stdout.trim()
  }

  args.onStep?.('machine')
  let machineId: string | null = null
  let keepsMachine = false
  try {
    const machine = await provider.create(
      {
        name,
        from: null,
        labels: sandboxMachineLabels(installId, name, 'prepare'),
        accountAccess: args.accountAccess,
        deleteAfterSeconds: args.deleteAfterSeconds ?? PREPARING_DELETE_AFTER_SECONDS,
        sleepAfterIdleSeconds: PREPARING_DELETE_AFTER_SECONDS,
        ...(args.smallest ? { smallest: true } : {})
      },
      args.signal
    )
    machineId = machine.id

    args.onStep?.('tools')
    const home =
      (await run(machine.id, toolsCommand(provider.capabilities.needsSshd), 5 * 60_000))
        .split('\n')
        .at(-1) ?? ''
    if (!/^\/[\w./-]+$/.test(home)) {
      throw new Error('The machine has no usable home folder.')
    }
    const projectRoot = `${home}/${folderNameOf(args.repoPath)}`

    args.onStep?.('project')
    await run(machine.id, buildEmptyProjectCommand(projectRoot, args.originUrl))
    const door = await doors.open(
      name,
      await provider.openSsh(machine.id, await doors.publicKeyFor(name))
    )
    await sendProject(args.repoPath, door, projectRoot, start)
    await run(machine.id, `cd '${projectRoot}' && git checkout -q -f '${start.branch}'`)

    if (args.setupScript) {
      args.onStep?.('setup')
      await run(machine.id, `cd '${projectRoot}' && ${args.setupScript}`, SETUP_TIMEOUT_MS)
    }

    if (args.server) {
      args.onStep?.('server')
      await args.server.install(name, door)
    }

    args.onStep?.('check')
    await doors.closeSocket(name)
    const check = await run(machine.id, REMOVE_SIGN_INS_COMMAND)
    if (check !== 'checked') {
      throw new Error(
        `The prepared machine still holds a sign-in, so it was not saved: ${check.replace(/\n?checked$/, '')}`
      )
    }

    args.onStep?.('save')
    const previous = await store.find(provider.id, args.repoId)
    const saved = await provider.saveBase(
      machine.id,
      args.baseName ?? `bloom-${name.slice(-12)}`,
      args.signal
    )
    const base: PreparedBase = {
      provider: provider.id,
      repoId: args.repoId,
      ref: saved.ref,
      projectRoot,
      startSha: start.sha,
      accountAccess: args.accountAccess,
      preparedAt: args.now?.() ?? Date.now(),
      ...(args.server ? { serverVersion: args.server.version } : {})
    }
    await store.save(base)
    if (saved.ref.includes(machine.id)) {
      // This provider copies from the machine itself, so it has to stay, asleep.
      keepsMachine = true
    }
    if (previous && previous.ref !== base.ref) {
      await provider.removeBase({ ref: previous.ref }).catch(() => undefined)
    }
    return base
  } finally {
    await doors.forget(name)
    if (!keepsMachine) {
      // A create that failed or got no answer can have made the machine all the same.
      const made = machineId ?? (await provider.find(name).catch(() => null))?.id
      if (made) {
        await provider.remove(made).catch(() => undefined)
      }
    }
  }
}

/** The project is called the same there; a name that a shell or a home folder would stumble on is not used. */
function folderNameOf(repoPath: string): string {
  const name = path.basename(repoPath)
  return /^[A-Za-z0-9][\w.-]{0,60}$/.test(name) ? name : 'project'
}
