// Runs Claude's three steps, one at a time. Its text goes to the window that asked and nowhere else: it is never
// read, kept or logged here, and no runtime, agent or device is told that this terminal exists.
import { randomUUID } from 'node:crypto'
import { homedir } from 'node:os'
import type { WebContents } from 'electron'
import type { IPty } from 'node-pty'
import { errorMessage } from '#shared/errors/error-message'
import {
  CLAUDE_TOKEN_COMMANDS,
  PRIVATE_TERMINAL_EVENT,
  type PrivateTerminalEvent,
  type PrivateTerminalRun,
  type PrivateTerminalRunning
} from '#shared/cloud-machines/private-terminal'
import { resolveProfileLoadingShell } from '../shell-environment/hydrate-shell-path'
import { ensureNodePtySpawnHelperExecutableAsync } from '../pty/rust-pty-host/node-pty-fallback'
import { spawnPtyExecutable } from '../providers/local-pty/local-pty-executable-spawn'
import { buildInheritedLocalPtyEnvironment } from '../providers/local-pty/local-pty-spawn-environment'
import { destroyPtyProcess } from '../providers/local-pty/local-pty-termination'
import { setPrivateTerminalOpen } from './private-terminal-open'
import { privateShellArgs, usableShell } from './private-terminal-shell'

const KILL_AFTER_MS = 3_000
const warn = (error: unknown): void => console.warn('[private-terminal]', error)

type Running = { id: string; owner: WebContents; proc: IPty; ended: boolean }

let running: Running | null = null
/** Moves with every start and close, so a start that was overtaken starts nothing. */
let turn = 0
const watched = new WeakSet<WebContents>()

/** A window that reloads, crashes or closes takes its terminal along. */
function endWithWindow(owner: WebContents): void {
  if (watched.has(owner)) {
    return
  }
  watched.add(owner)
  owner.on('did-navigate', closePrivateTerminal)
  owner.on('render-process-gone', closePrivateTerminal)
  owner.once('destroyed', closePrivateTerminal)
}

function stop(one: Running): void {
  one.ended = true
  const kill = (signal?: string): void => {
    try {
      one.proc.kill(signal)
    } catch {
      // Gone by itself.
    }
  }
  kill()
  const hard = setTimeout(
    () => kill(process.platform === 'win32' ? undefined : 'SIGKILL'),
    KILL_AFTER_MS
  )
  hard.unref()
  one.proc.onExit(() => clearTimeout(hard))
}

/** Also what the window calls when the terminal goes off the screen for good. */
export function closePrivateTerminal(): void {
  turn++
  setPrivateTerminalOpen(false)
  if (running) {
    stop(running)
    running = null
  }
}

export async function runInPrivateTerminal(
  owner: WebContents,
  { step, cols, rows }: PrivateTerminalRun,
  /** Before the window hears it. */
  onKept: () => Promise<void>
): Promise<PrivateTerminalRunning> {
  closePrivateTerminal()
  const own = turn
  setPrivateTerminalOpen(true)
  endWithWindow(owner)
  try {
    await ensureNodePtySpawnHelperExecutableAsync()
    const shell = await usableShell(
      resolveProfileLoadingShell() ?? process.env.ComSpec ?? 'cmd.exe'
    )
    const { spawn } = await import('node-pty')
    if (own !== turn) {
      return { ok: false, why: '' }
    }
    const one: Running = {
      id: randomUUID(),
      owner,
      ended: false,
      proc: spawnPtyExecutable({
        file: shell,
        args: privateShellArgs(shell, CLAUDE_TOKEN_COMMANDS[step]),
        cols,
        rows,
        cwd: homedir(),
        env: buildInheritedLocalPtyEnvironment(undefined),
        ptySpawn: spawn
      })
    }
    running = one
    const tell = (event: PrivateTerminalEvent): void => {
      if (!one.ended && !owner.isDestroyed()) {
        owner.send(PRIVATE_TERMINAL_EVENT, event)
      }
    }
    one.proc.onData((data) => tell({ kind: 'data', id: one.id, data }))
    one.proc.onExit(({ exitCode, signal }) => {
      destroyPtyProcess(one.proc, { alreadyKilled: true })
      const well = exitCode === 0 && !signal
      const told = well && step === 'keep' ? onKept().catch(warn) : Promise.resolve()
      void told.then(() => tell({ kind: 'exit', id: one.id, well }))
      // What it showed stays on the screen until the person closes it, so it still counts as open.
      if (running === one) {
        running = null
      }
    })
    return { ok: true, id: one.id }
  } catch (error) {
    closePrivateTerminal()
    return { ok: false, why: errorMessage(error) }
  }
}

const mine = (owner: WebContents, id: string): Running | null =>
  running?.id === id && running.owner === owner ? running : null

export function writePrivateTerminal(owner: WebContents, id: string, data: string): void {
  mine(owner, id)?.proc.write(data)
}

export function resizePrivateTerminal(
  owner: WebContents,
  id: string,
  cols: number,
  rows: number
): void {
  mine(owner, id)?.proc.resize(cols, rows)
}
