import { access } from 'node:fs/promises'
import { join } from 'node:path'
import { getAppEnvironment } from '#shared/app-lifecycle/app-environment'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import { CLOUD_MACHINES_FILE } from './cloud-settings'

/** Goes on with jobs that were open when Bloom closed. Without the file nothing of this loads. */
export async function startCloudMachinesIfUsed(
  runtime: OrcaRuntimeService,
  signal: AbortSignal
): Promise<void> {
  try {
    await access(join(getAppEnvironment().getPath('userData'), CLOUD_MACHINES_FILE))
  } catch {
    return
  }
  try {
    const { cloudMachinesOf } = await import('./cloud-machines')
    const cloud = await cloudMachinesOf(runtime)
    signal.addEventListener('abort', () => void cloud.close(), { once: true })
  } catch (error) {
    console.warn('[cloud-machines] the open jobs could not be read', error)
  }
}
