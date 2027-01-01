import {
  UsagePageReadParams,
  UsagePageSetReadingParams
} from '#shared/rpc-contract/usage-page/usage-page-params'
import type { RpcResultByMethod } from '#shared/rpc-contract/rpc-result-by-method'
import { usageBookOf } from '../../../../usage-book/usage-book-runtime'
import { defineMethod } from '../../core'

export const USAGE_PAGE_METHODS = [
  defineMethod({
    name: 'usagePage.read',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'refused', teammate: 'refused' },
    params: UsagePageReadParams,
    handler: async ({ period }, { runtime }): Promise<RpcResultByMethod['usagePage.read']> =>
      usageBookOf(runtime).read(period)
  }),
  defineMethod({
    name: 'usagePage.setReading',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'refused', teammate: 'refused' },
    params: UsagePageSetReadingParams,
    handler: async ({ on }, { runtime }): Promise<RpcResultByMethod['usagePage.setReading']> => {
      await usageBookOf(runtime).setReading(on)
      return { ok: true }
    }
  })
]
