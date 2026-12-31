import { listEphemeralVmRuntimes } from '../../shared/remote-runtime/ephemeral-vm-store/ephemeral-vm-runtime-store'
import { sandboxMachineName } from './sandbox-machine-names'
import { sandboxProviderIdOf } from './sandbox-switch'

/** The local sockets end with the app, and Orca dials its saved SSH addresses by itself after a
 *  restart. Listening alone does not touch or wake a machine. */
export async function reopenSandboxDoorsOnStartup(userDataPath: string): Promise<void> {
  try {
    const running = listEphemeralVmRuntimes(userDataPath).flatMap((runtime) => {
      const id = runtime.recipe ? sandboxProviderIdOf(runtime.recipe) : null
      const machineId = runtime.recipeResult?.userData?.machineId
      return id && runtime.status === 'running' && typeof machineId === 'string'
        ? [{ id, machineId, name: sandboxMachineName(runtime.id) }]
        : []
    })
    if (running.length === 0) {
      return
    }
    const { reopenSandboxDoor } = await import('./sandbox-services')
    const reopened = await Promise.allSettled(
      running.map(({ id, machineId, name }) => reopenSandboxDoor(id, machineId, name))
    )
    for (const result of reopened) {
      if (result.status === 'rejected') {
        console.warn('[sandbox-providers] Could not reopen the way to a machine:', result.reason)
      }
    }
  } catch (error) {
    console.warn('[sandbox-providers] Could not read which machines run:', error)
  }
}
