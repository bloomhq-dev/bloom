import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { orcaUserDir } from '../credentials/orca-user-directory'
import { SandboxBaseStore } from './sandbox-base-store'
import { SandboxDoors } from './sandbox-doors'
import { hasSandboxKey, readSandboxKey } from './sandbox-keys'
import type { SandboxProvider, SandboxProviderId } from './sandbox-provider'
import { getSandboxProviderEntry, SANDBOX_PROVIDERS } from './sandbox-provider-catalog'
import type { SandboxRunnerServices } from './sandbox-recipe-runner'
import { readCloudSettings } from '../cloud-machines/cloud-settings'

const connected = new Map<SandboxProviderId, { key: string; provider: Promise<SandboxProvider> }>()
let doors: SandboxDoors | null = null

const sharedDoors = (): SandboxDoors => (doors ??= new SandboxDoors(join(orcaUserDir(), 'sandbox')))

/** Also for a list or a sleep, which need no project. */
export async function connectSandboxProvider(id: SandboxProviderId): Promise<SandboxProvider> {
  const entry = getSandboxProviderEntry(id)
  const key = await readSandboxKey(id)
  if (!key) {
    throw new Error(`${entry.name} is not connected. Add a key first.`)
  }
  const current = connected.get(id)
  if (current?.key === key) {
    return current.provider
  }
  const provider = entry.connect(key)
  connected.set(id, { key, provider })
  void current?.provider.then((old) => old.close?.()).catch(() => undefined)
  return provider
}

export async function getSandboxServices(
  id: SandboxProviderId,
  userDataPath: string
): Promise<SandboxRunnerServices> {
  const [provider, settings] = await Promise.all([
    connectSandboxProvider(id),
    readCloudSettings(userDataPath)
  ])
  return {
    provider,
    doors: sharedDoors(),
    store: new SandboxBaseStore(userDataPath, randomUUID),
    limits: settings.of(id).limits,
    secrets: settings.of(id).secrets
  }
}

export async function listConnectedSandboxProviders(): Promise<typeof SANDBOX_PROVIDERS> {
  const offered = SANDBOX_PROVIDERS.filter((entry) => entry.offered !== 'no')
  const known = await Promise.all(offered.map((entry) => hasSandboxKey(entry.id)))
  return offered.filter((_entry, index) => known[index])
}

export async function reopenSandboxDoor(
  id: SandboxProviderId,
  machineId: string,
  machineName: string
): Promise<void> {
  const provider = await connectSandboxProvider(id)
  await sharedDoors().reopen(machineName, () => provider.reopenSsh?.(machineId) ?? null)
}
