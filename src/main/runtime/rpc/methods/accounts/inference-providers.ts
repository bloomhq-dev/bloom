import { defineMethod } from '../../core'
import {
  InferenceProviderGiveKeyParams,
  InferenceProviderParams,
  InferenceProviderSaveKeyParams
} from '#shared/rpc-contract/accounts/inference-provider-params'
import type { RpcResultByMethod } from '#shared/rpc-contract/rpc-result-by-method'
import {
  forgetProviderKey,
  providerKeysStatus,
  saveProviderKey
} from '../../../../inference-providers/provider-key-store'
import { giveProviderKey } from '../../../../inference-providers/give-provider-key'

// Replies say whether there is a key, never what it is. A phone or teammate has no part in this.
export const INFERENCE_PROVIDER_METHODS = [
  defineMethod({
    name: 'inferenceProviders.status',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'refused', teammate: 'refused' },
    params: null,
    handler: async (): Promise<RpcResultByMethod['inferenceProviders.status']> =>
      providerKeysStatus()
  }),
  defineMethod({
    name: 'inferenceProviders.saveKey',
    permission: 'accounts-admin',
    share: 'not-shared',
    callers: { phone: 'refused', teammate: 'refused' },
    params: InferenceProviderSaveKeyParams,
    handler: async ({
      providerId,
      key
    }): Promise<RpcResultByMethod['inferenceProviders.saveKey']> => {
      await saveProviderKey(providerId, key)
      return providerKeysStatus()
    }
  }),
  defineMethod({
    name: 'inferenceProviders.forgetKey',
    permission: 'accounts-admin',
    share: 'not-shared',
    callers: { phone: 'refused', teammate: 'refused' },
    params: InferenceProviderParams,
    handler: async ({ providerId }): Promise<RpcResultByMethod['inferenceProviders.forgetKey']> => {
      await forgetProviderKey(providerId)
      return providerKeysStatus()
    }
  }),
  defineMethod({
    name: 'inferenceProviders.giveKey',
    permission: 'accounts-admin',
    share: 'not-shared',
    callers: { phone: 'refused', teammate: 'refused' },
    params: InferenceProviderGiveKeyParams,
    handler: async ({
      providerId,
      environmentId
    }): Promise<RpcResultByMethod['inferenceProviders.giveKey']> =>
      giveProviderKey(providerId, environmentId)
  })
] as const
