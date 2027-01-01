import {
  JobCostsChatParams,
  JobCostsItemParams,
  JobCostsSoFarParams,
  JobCostsWorkerParams
} from '#shared/rpc-contract/job-costs/job-costs-params'
import type { RpcResultByMethod } from '#shared/rpc-contract/rpc-result-by-method'
import { jobCostsOf } from '../../../../job-costs/job-costs-runtime'
import { defineMethod } from '../../core'

export const JOB_COSTS_METHODS = [
  defineMethod({
    name: 'jobCosts.chat',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'refused', teammate: 'refused' },
    params: JobCostsChatParams,
    handler: async ({ sessionId }, { runtime }): Promise<RpcResultByMethod['jobCosts.chat']> =>
      jobCostsOf(runtime).ofChat(sessionId)
  }),
  defineMethod({
    name: 'jobCosts.item',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'refused', teammate: 'refused' },
    params: JobCostsItemParams,
    handler: async ({ itemUid }, { runtime }): Promise<RpcResultByMethod['jobCosts.item']> => ({
      cost: await jobCostsOf(runtime).ofItem(itemUid)
    })
  }),
  // For the cards that name a bot's busy workers: only what is known already.
  defineMethod({
    name: 'jobCosts.soFar',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'refused', teammate: 'refused' },
    params: JobCostsSoFarParams,
    handler: async ({ workers }, { runtime }): Promise<RpcResultByMethod['jobCosts.soFar']> => ({
      tokens: jobCostsOf(runtime).soFar(workers)
    })
  }),
  // A paired computer asks what the worker it started here used, for the total of its own job.
  defineMethod({
    name: 'jobCosts.worker',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'refused', teammate: 'refused' },
    params: JobCostsWorkerParams,
    handler: async (
      { dispatchId },
      { runtime }
    ): Promise<RpcResultByMethod['jobCosts.worker']> => ({
      cost: await jobCostsOf(runtime).ofWorker(dispatchId)
    })
  })
]
