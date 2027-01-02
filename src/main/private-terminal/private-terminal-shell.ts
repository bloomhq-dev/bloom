import { access, constants } from 'node:fs/promises'
import path from 'node:path'

/** The person's shell, or one that every Mac and Linux computer has. */
export async function usableShell(wanted: string): Promise<string> {
  if (process.platform === 'win32' || !path.isAbsolute(wanted)) {
    return wanted
  }
  for (const shell of [wanted, '/bin/zsh', '/bin/bash', '/bin/sh']) {
    try {
      await access(shell, constants.X_OK)
      return shell
    } catch {
      // The next one.
    }
  }
  throw new Error(`No shell found: ${wanted}`)
}

/** Runs one fixed command in the person's own shell and ends with it, so its exit code says how it went and
 *  nothing typed later lands in a shell's history. */
export function privateShellArgs(shell: string, command: string): string[] {
  const name = path.win32
    .basename(shell)
    .toLowerCase()
    .replace(/\.exe$/, '')
  if (name === 'cmd') {
    return ['/d', '/c', command]
  }
  if (name === 'powershell' || name === 'pwsh') {
    // npx is a script there, which Windows refuses by default. Without a command $LASTEXITCODE stays empty.
    return [
      '-NoLogo',
      '-ExecutionPolicy',
      'Bypass',
      '-Command',
      `${command}; if ($?) { exit 0 }; if ($LASTEXITCODE) { exit $LASTEXITCODE }; exit 1`
    ]
  }
  return ['-ilc', command]
}
