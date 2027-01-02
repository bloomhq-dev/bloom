import { defineMethod } from '../../core'
import {
  InferenceProviderGiveKeyParams,
  InferenceProviderNameParams,
  InferenceProviderParams,
  InferenceProviderSaveKeyParams
} from '#shared/rpc-contract/accounts/inference-provider-params'
import type { InferenceProvidersStatus } from '#shared/inference-providers/provider-keys'
import { testAccount } from '../../../../inference-providers/checks/provider-test'
import { goOnWithoutProof } from '../../../../inference-providers/relay/provider-answer-book'
import { inferenceProvidersStatus } from '../../../../opencode/provider-accounts-status'
import {
  forgetProviderKey,
  nameAccount,
  saveProviderKey
} from '../../../../inference-providers/provider-key-store'
import { giveProviderKey } from '../../../environments/give-provider-key'

const REFUSED = {
  share: 'not-shared',
  callers: { phone: 'refused', teammate: 'refused' }
} as const

// Replies say whether there is a key, never what it is. A phone or teammate has no part in this.
export const INFERENCE_PROVIDER_METHODS = [
  defineMethod({
    name: 'inferenceProviders.status',
    permission: 'workspace',
    ...REFUSED,
    params: null,
    handler: async (): Promise<InferenceProvidersStatus> => inferenceProvidersStatus(false)
  }),
  // Free: no model runs.
  defineMethod({
    name: 'inferenceProviders.check',
    permission: 'workspace',
    ...REFUSED,
    params: null,
    handler: async (): Promise<InferenceProvidersStatus> => inferenceProvidersStatus(true)
  }),
  // Paid, so only ever from the person's own click.
  defineMethod({
    name: 'inferenceProviders.test',
    permission: 'accounts-admin',
    ...REFUSED,
    params: InferenceProviderParams,
    handler: async ({ providerId }): Promise<InferenceProvidersStatus> => {
      await testAccount(providerId)
      return inferenceProvidersStatus(false)
    }
  }),
  // Lifts a stop that no test can settle, so only ever from the person's own click.
  defineMethod({
    name: 'inferenceProviders.goOn',
    permission: 'accounts-admin',
    ...REFUSED,
    params: InferenceProviderParams,
    handler: async ({ providerId }): Promise<InferenceProvidersStatus> => {
      await goOnWithoutProof(providerId)
      return inferenceProvidersStatus(false)
    }
  }),
  defineMethod({
    name: 'inferenceProviders.saveKey',
    permission: 'accounts-admin',
    ...REFUSED,
    params: InferenceProviderSaveKeyParams,
    handler: async ({ providerId, key, name }): Promise<InferenceProvidersStatus> => {
      await saveProviderKey(providerId, key)
      if (name) {
        await nameAccount(providerId, name)
      }
      return inferenceProvidersStatus(true)
    }
  }),
  defineMethod({
    name: 'inferenceProviders.rename',
    permission: 'accounts-admin',
    ...REFUSED,
    params: InferenceProviderNameParams,
    handler: async ({ providerId, name }): Promise<InferenceProvidersStatus> => {
      await nameAccount(providerId, name)
      return inferenceProvidersStatus(false)
    }
  }),
  defineMethod({
    name: 'inferenceProviders.forgetKey',
    permission: 'accounts-admin',
    ...REFUSED,
    params: InferenceProviderParams,
    handler: async ({ providerId }): Promise<InferenceProvidersStatus> => {
      await forgetProviderKey(providerId)
      return inferenceProvidersStatus(false)
    }
  }),
  defineMethod({
    name: 'inferenceProviders.giveKey',
    permission: 'accounts-admin',
    ...REFUSED,
    params: InferenceProviderGiveKeyParams,
    handler: async ({ providerId, environmentId }) => giveProviderKey(providerId, environmentId)
  })
] as const
