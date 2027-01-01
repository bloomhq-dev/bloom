import { userInfo } from 'node:os'
import { join } from 'node:path'

/**
 * The home folder whose browsers an import reads. Bloom on a Mac has a HOME of its own, while the person's
 * browsers and keychain are in the home of their macOS account. Only for reading what the person imports.
 */
export function browserDataHome(
  env: NodeJS.ProcessEnv = process.env,
  program = process.execPath
): string {
  const home = env.HOME ?? ''
  if (process.platform !== 'darwin') {
    return home
  }
  // Test copies name a made-up home, so they never see the real browsers.
  if (env.ORCA_BROWSER_DATA_HOME) {
    return env.ORCA_BROWSER_DATA_HOME
  }
  return isBloomItself(env, program) ? userInfo().homedir : home
}

// Terminals in Bloom inherit its variables, so what runs there is told apart by its program.
function isBloomItself(env: NodeJS.ProcessEnv, program: string): boolean {
  const copy = env.ORCA_BLOOD_COPY
  return (
    Boolean(copy) &&
    env.HOME === join(copy ?? '', 'home') &&
    program.startsWith(`${copy}/`) &&
    program.includes('.app/Contents/')
  )
}

/** Whether reading browsers leaves the app's own home, which only an import the person asks for may do. */
export function browserDataIsOutsideAppHome(): boolean {
  return browserDataHome() !== (process.env.HOME ?? '')
}
