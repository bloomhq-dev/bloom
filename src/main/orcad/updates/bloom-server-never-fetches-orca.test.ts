import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import {
  checkRemoteServerUpdater,
  getRemoteServerUpdaterSnapshot,
  isRemoteServerUpdaterConfigured,
  resetRemoteServerUpdaterForTests,
  startRemoteServerUpdateSchedule
} from '../../runtime/hosts/management/remote-server-updater'

const host = vi.hoisted(() => ({ installRoot: '', userData: '' }))

// Stops right after the launch hook: the server itself is not needed.
vi.mock('../host-runtime/orcad-entry', () => ({
  startOrcad: () => Promise.reject(new Error('launch hook done'))
}))
vi.mock('../host-runtime/orcad-app-paths', () => ({
  resolveOrcadInstallRoot: () => host.installRoot,
  resolveUserDataPath: () => host.userData
}))
vi.mock('../host-lifecycle/orcad-supervisor-channel', () => ({
  takeOrcadSupervisorChannel: () => ({ owned: true, armed: () => Promise.resolve() })
}))
vi.mock('../host-lifecycle/orcad-lifecycle', () => ({ installOrcadShutdownSignals: () => vi.fn() }))
vi.mock('../host-lifecycle/orcad-process-error-guards', () => ({
  installOrcadProcessErrorGuards: () => {}
}))

const root = mkdtempSync(join(tmpdir(), 'bloom-server-'))
const connected = Object.getOwnPropertyDescriptor(process, 'connected')
const platform = Object.getOwnPropertyDescriptor(process, 'platform')!
const arch = Object.getOwnPropertyDescriptor(process, 'arch')!

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  resetRemoteServerUpdaterForTests()
  if (connected) {
    Object.defineProperty(process, 'connected', connected)
  } else {
    Reflect.deleteProperty(process, 'connected')
  }
  Object.defineProperty(process, 'platform', platform)
  Object.defineProperty(process, 'arch', arch)
  rmSync(root, { recursive: true, force: true })
})

// Orca's server replaces itself with Orca's newest release; on Bloom's server that would remove Bloom.
it("never looks for or takes Orca's releases, in the launch where Orca's server does", async () => {
  mkdirSync(join(root, 'orca-server', 'bin'), { recursive: true })
  mkdirSync(join(root, 'data'))
  writeFileSync(join(root, 'orca-server', 'bin', 'orca-ide'), '')
  writeFileSync(
    join(root, 'orca-server', 'VERSION'),
    'orca 1.4.300\norcad 0.1.0+aaaaaaaaaaaa\ntarget linux-x64-glibc\nnode 24.1.0\n'
  )
  host.installRoot = join(root, 'orca-server', 'orcad')
  host.userData = join(root, 'data')
  Object.defineProperty(process, 'connected', { value: true, configurable: true })
  Object.defineProperty(process, 'platform', { value: 'linux', configurable: true })
  Object.defineProperty(process, 'arch', { value: 'x64', configurable: true })
  const fetched = vi.fn(() => Promise.reject(new Error('offline')))
  vi.stubGlobal('fetch', fetched)

  const { main } = await import('../serve-startup/orcad-command-startup')
  await expect(main([])).rejects.toThrow('launch hook done')

  vi.useFakeTimers()
  startRemoteServerUpdateSchedule({
    checksEnabled: () => true,
    installsEnabled: () => true,
    delayDays: () => 0,
    hasWork: () => false,
    isQuiet: () => Promise.resolve(true)
  })
  await vi.advanceTimersByTimeAsync(3 * 24 * 60 * 60_000)

  const asked = await Promise.resolve(checkRemoteServerUpdater('bloom')).catch(String)
  expect(fetched).not.toHaveBeenCalled()
  expect(asked).toContain('remote_update_manual_required')
  expect(isRemoteServerUpdaterConfigured()).toBe(false)
  expect((await getRemoteServerUpdaterSnapshot('bloom')).support).toMatchObject({
    automatic: false,
    reason: 'disabled-by-host-policy'
  })
})
