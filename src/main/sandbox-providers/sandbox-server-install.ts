// Puts Bloom's server on the machine that is being prepared, without starting it, so that the
// copies have it already instead of each being sent some 75 MB.
import { getAppEnvironment } from '#shared/app-lifecycle/app-environment'
import type { SshTarget } from '#shared/remote-runtime/ssh/ssh-types'
import { resolveOrcadRemoteContext } from '../managed-server/install/orcad-remote-context'
import { readLocalFullVersion } from '../managed-server/install/remote-versioned-install'
import { installOrcadSlot } from '../managed-server/lifecycle/orcad-bun-deploy'
import { requireManagedOrcadInfrastructure } from '../managed-server/lifecycle/orcad-managed-runtime-context'
import {
  hasOrcadTemplate,
  materializeOrcadArtifact
} from '../orcad/artifact-slots/orcad-artifact-materializer'
import type { SandboxDoor } from './sandbox-doors'

/** The version a machine prepared by this Bloom holds; null when this build carries no server. */
export async function sandboxServerVersion(): Promise<string | null> {
  return (await hasOrcadTemplate()) ? getAppEnvironment().getVersion() : null
}

export async function installSandboxServer(
  machineName: string,
  door: SandboxDoor,
  signal?: AbortSignal
): Promise<void> {
  const { connectionManager } = requireManagedOrcadInfrastructure()
  const target: SshTarget = {
    id: `prepare-${machineName}`,
    label: machineName,
    host: door.host,
    configHost: door.host,
    port: door.port,
    username: door.username,
    identityFile: door.identityFile,
    identitiesOnly: true,
    ...(door.proxyCommand ? { proxyCommand: door.proxyCommand } : {}),
    source: 'manual'
  }
  try {
    const conn = await connectionManager.connect(target, { probe: true })
    const { host, remoteHome, serverTarget } = await resolveOrcadRemoteContext(target, conn, signal)
    const localOrcadDir = await materializeOrcadArtifact(serverTarget, { signal })
    await installOrcadSlot(
      { conn, host, remoteHome, target: serverTarget, localOrcadDir, signal },
      await readLocalFullVersion(localOrcadDir)
    )
  } finally {
    await connectionManager.disconnect(target.id).catch(() => undefined)
  }
}
