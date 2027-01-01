import type { BotItemJobCost, ChatJobCosts, RemoteWorkerCost } from '../../job-costs/job-cost'

export type JobCostsRpcResults = {
  'jobCosts.chat': ChatJobCosts
  'jobCosts.item': { cost: BotItemJobCost | null }
  'jobCosts.soFar': { tokens: (number | null)[] }
  'jobCosts.worker': { cost: RemoteWorkerCost | null }
}
