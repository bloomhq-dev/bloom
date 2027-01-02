import type { ChildProcessWithoutNullStreams } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { spawnProcess } from '@orca/process-host'

function menuBarProgram(): string {
  const resources = join(dirname(process.execPath), '..', 'Resources')
  const [bloom, orca] = ['Bloom', 'Orca'].map((app) =>
    join(resources, `${app} Menu Bar.app`, 'Contents', 'MacOS', 'bloom-menu-bar')
  )
  return existsSync(bloom) ? bloom : orca
}

export function spawnMenuBarChild(
  spawn = spawnProcess,
  qa = false,
  executable?: string
): ChildProcessWithoutNullStreams {
  return spawn({
    program: executable ?? menuBarProgram(),
    args: qa ? ['--qa'] : [],
    stdio: 'pipe'
  })
}

// The owned handle protects against PID reuse; SIGSTOP cannot defeat intentional retirement.
export function killMenuBarChild(child: ChildProcessWithoutNullStreams): void {
  if (child.exitCode !== null || child.signalCode !== null || !child.pid) {
    return
  }
  try {
    if (!child.kill('SIGKILL')) {
      console.warn('[menu-bar] helper termination not delivered')
    }
  } catch (error) {
    console.warn('[menu-bar] helper termination failed', error)
  }
}
