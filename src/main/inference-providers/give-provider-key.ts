import { managedProvider } from '#shared/inference-providers/inference-providers'
import type { ProviderKeysStatus } from '#shared/inference-providers/provider-keys'
import { getRuntimeEnvironmentRegistryRoot } from '../runtime/environments/catalog/runtime-environment-registry-root'
import { desktopServerCalls } from '../runtime/environments/requests/desktop-server-calls'
import { readProviderKey } from './provider-key-store'

const GIVE_TIMEOUT_MS = 20_000

/** Sends this computer's key to one it is paired with, without a window ever holding it. */
export async function giveProviderKey(
  providerId: string,
  environmentId: string
): Promise<ProviderKeysStatus> {
  const key = await readProviderKey(providerId)
  if (!key) {
    throw new Error(
      `This computer has no key of ${managedProvider(providerId)?.name ?? providerId} to give.`
    )
  }
  const call =
    desktopServerCalls?.call ??
    (await import('../runtime/environments/requests/runtime-environment-transport-routing'))
      .callRuntimeEnvironment
  const response = await call(
    getRuntimeEnvironmentRegistryRoot(),
    environmentId,
    'inferenceProviders.saveKey',
    { providerId, key },
    GIVE_TIMEOUT_MS
  )
  if (!response.ok) {
    throw new Error(response.error.message)
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the reply of the method called above.
  return response.result as ProviderKeysStatus
}
