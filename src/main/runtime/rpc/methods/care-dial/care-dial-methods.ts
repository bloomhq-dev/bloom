import {
  CareDialGetParams,
  CareDialSetParams
} from '#shared/rpc-contract/care-dial/care-dial-params'
import type { RpcResultByMethod } from '#shared/rpc-contract/rpc-result-by-method'
import { careDialOf } from '../../../../care-dial/care-dial-runtime'
import { defineMethod } from '../../core'

export const CARE_DIAL_METHODS = [
  defineMethod({
    name: 'careDial.get',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'refused', teammate: 'refused' },
    params: CareDialGetParams,
    handler: async ({ of }, { runtime }): Promise<RpcResultByMethod['careDial.get']> => ({
      choice: await careDialOf(runtime).chosen(of)
    })
  }),
  defineMethod({
    name: 'careDial.set',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'refused', teammate: 'refused' },
    params: CareDialSetParams,
    handler: async (
      { of, agent, step },
      { runtime }
    ): Promise<RpcResultByMethod['careDial.set']> => ({
      choice: await careDialOf(runtime).choose(of, agent, step)
    })
  })
]
