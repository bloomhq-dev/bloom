import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { orcaUserDir } from '../credentials/orca-user-directory'
import { SandboxBaseStore } from './sandbox-base-store'
import { SandboxDoors } from './sandbox-doors'
import { hasSandboxKey, readSandboxKey } from './sandbox-keys'
import { DEFAULT_SANDBOX_LIMITS } from './sandbox-limits'
import type { SandboxProvider, SandboxProviderId } from './sandbox-provider'
import { getSandboxProviderEntry, SANDBOX_PROVIDERS } from './sandbox-provider-catalog'
import type { SandboxRunnerServices } from './sandbox-recipe-runner'
import { sandboxProvidersEnabled } from './sandbox-switch'

const connected = new Map<SandboxProviderId, { key: string; provider: Promise<SandboxProvider> }>()
let doors: SandboxDoors | null = null

const sharedDoors = (): SandboxDoors => (doors ??= new SandboxDoors(join(orcaUserDir(), 'sandbox')))

async function connect(id: SandboxProviderId): Promise<SandboxProvider> {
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
  return {
    provider: await connect(id),
    doors: sharedDoors(),
    store: new SandboxBaseStore(userDataPath, randomUUID),
    limits: DEFAULT_SANDBOX_LIMITS
  }
}

export async function listConnectedSandboxProviders(): Promise<typeof SANDBOX_PROVIDERS> {
  if (!sandboxProvidersEnabled()) {
    return []
  }
  const known = await Promise.all(SANDBOX_PROVIDERS.map((entry) => hasSandboxKey(entry.id)))
  return SANDBOX_PROVIDERS.filter((_entry, index) => known[index])
}

export async function reopenSandboxDoor(
  id: SandboxProviderId,
  machineId: string,
  machineName: string
): Promise<void> {
  const provider = await connect(id)
  await sharedDoors().reopen(machineName, () => provider.reopenSsh?.(machineId) ?? null)
}
