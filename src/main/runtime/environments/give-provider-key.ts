import { accountTitle, managedAccount } from '#shared/inference-providers/inference-providers'
import type { RpcResultByMethod } from '#shared/rpc-contract/rpc-result-by-method'
import { getRuntimeEnvironmentRegistryRoot } from './catalog/runtime-environment-registry-root'
import { desktopServerCalls } from './requests/desktop-server-calls'
import { keptAccounts, readProviderKey } from '../../inference-providers/provider-key-store'

const GIVE_TIMEOUT_MS = 20_000

/** Sends this computer's key to one it is paired with, without a window ever holding it. */
export async function giveProviderKey(
  providerId: string,
  environmentId: string
): Promise<RpcResultByMethod['inferenceProviders.saveKey']> {
  const account = managedAccount(providerId)
  const [key, accounts] = await Promise.all([readProviderKey(providerId), keptAccounts()])
  const name = accounts.find(({ accountId }) => accountId === providerId)?.name
  if (!key) {
    throw new Error(
      `This computer has no key of ${account ? accountTitle(account) : providerId} to give.`
    )
  }
  const call =
    desktopServerCalls?.call ??
    (await import('./requests/runtime-environment-transport-routing')).callRuntimeEnvironment
  const response = await call(
    getRuntimeEnvironmentRegistryRoot(),
    environmentId,
    'inferenceProviders.saveKey',
    { providerId, key, name },
    GIVE_TIMEOUT_MS
  )
  if (!response.ok) {
    throw new Error(response.error.message)
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the reply of the method called above.
  return response.result as RpcResultByMethod['inferenceProviders.saveKey']
}
