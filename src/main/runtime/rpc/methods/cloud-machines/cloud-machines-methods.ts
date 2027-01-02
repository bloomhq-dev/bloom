import {
  CloudAgreeParams,
  CloudConnectParams,
  CloudJobParams,
  CloudLimitsParams,
  CloudMachineParams,
  CloudProjectParams,
  CloudProviderParams,
  CloudTaskParams,
  CloudViewParams,
  CloudWorkersOnGetParams,
  CloudWorkersOnSetParams
} from '#shared/rpc-contract/cloud-machines/cloud-machines-params'
import type { RpcResultByMethod } from '#shared/rpc-contract/rpc-result-by-method'
import { cloudMachinesOf } from '../../../../cloud-machines/cloud-machines'
import { ownerOnly } from '../bots/access/caller-gates'
import { defineMethod } from '../../core'

/** Money and a key: only the person at this computer, never a phone or a teammate. */
const OWNER_ONLY = {
  permission: 'workspace',
  share: 'not-shared',
  callers: { phone: 'refused', teammate: 'refused' }
} as const
const DONE = { done: true } as const

export const CLOUD_MACHINES_METHODS = [
  defineMethod({
    name: 'cloudMachines.view',
    ...OWNER_ONLY,
    params: CloudViewParams,
    handler: async ({ known }, { runtime }): Promise<RpcResultByMethod['cloudMachines.view']> =>
      (await cloudMachinesOf(runtime)).view(known)
  }),
  defineMethod({
    name: 'cloudMachines.connect',
    ...OWNER_ONLY,
    params: CloudConnectParams,
    handler: async ({ provider, key }, context) => {
      ownerOnly(context, 'Only the person at the computer gives a key, in Bloom.')
      await (await cloudMachinesOf(context.runtime)).connect(provider, key)
      return DONE
    }
  }),
  defineMethod({
    name: 'cloudMachines.disconnect',
    ...OWNER_ONLY,
    params: CloudProviderParams,
    handler: async ({ provider }, { runtime }) => {
      await (await cloudMachinesOf(runtime)).disconnect(provider)
      return DONE
    }
  }),
  defineMethod({
    name: 'cloudMachines.setLimits',
    ...OWNER_ONLY,
    params: CloudLimitsParams,
    handler: async ({ provider, ...limits }, { runtime }) => {
      await (await cloudMachinesOf(runtime)).setLimits(provider, limits)
      return DONE
    }
  }),
  defineMethod({
    name: 'cloudMachines.agreed',
    ...OWNER_ONLY,
    params: CloudProjectParams,
    handler: async (
      { provider, repoId },
      { runtime }
    ): Promise<RpcResultByMethod['cloudMachines.agreed']> => {
      const agreed = (await cloudMachinesOf(runtime)).agreed(provider, repoId)
      return { agreed: agreed && { envFiles: agreed.envFiles } }
    }
  }),
  defineMethod({
    name: 'cloudMachines.agree',
    ...OWNER_ONLY,
    params: CloudAgreeParams,
    handler: async ({ provider, repoId, envFiles }, { runtime }) => {
      await (await cloudMachinesOf(runtime)).agree(provider, repoId, envFiles)
      return DONE
    }
  }),
  defineMethod({
    name: 'cloudMachines.workersOn',
    ...OWNER_ONLY,
    params: CloudWorkersOnGetParams,
    handler: async ({ of }, { runtime }): Promise<RpcResultByMethod['cloudMachines.workersOn']> =>
      (await cloudMachinesOf(runtime)).workersOn(of)
  }),
  defineMethod({
    name: 'cloudMachines.setWorkersOn',
    ...OWNER_ONLY,
    params: CloudWorkersOnSetParams,
    handler: async ({ of, on, nextOnly }, { runtime }) => {
      await (await cloudMachinesOf(runtime)).setWorkersOn(of, on, nextOnly)
      return DONE
    }
  }),
  defineMethod({
    name: 'cloudMachines.sleep',
    ...OWNER_ONLY,
    params: CloudJobParams,
    handler: async ({ jobId }, { runtime }) => {
      await (await cloudMachinesOf(runtime)).sleep(jobId)
      return DONE
    }
  }),
  defineMethod({
    name: 'cloudMachines.wake',
    ...OWNER_ONLY,
    params: CloudJobParams,
    handler: async ({ jobId }, { runtime }) => {
      await (await cloudMachinesOf(runtime)).wake(jobId)
      return DONE
    }
  }),
  defineMethod({
    name: 'cloudMachines.remove',
    ...OWNER_ONLY,
    params: CloudJobParams,
    handler: async ({ jobId }, { runtime }) => {
      await (await cloudMachinesOf(runtime)).remove(jobId)
      return DONE
    }
  }),
  defineMethod({
    name: 'cloudMachines.stopAll',
    ...OWNER_ONLY,
    params: null,
    handler: async (_params, { runtime }) => (await cloudMachinesOf(runtime)).stopAll()
  }),
  defineMethod({
    name: 'cloudMachines.removeMachine',
    ...OWNER_ONLY,
    params: CloudMachineParams,
    handler: async ({ provider, machineId }, { runtime }) => {
      await (await cloudMachinesOf(runtime)).removeMachine(provider, machineId)
      return DONE
    }
  }),
  defineMethod({
    name: 'cloudMachines.sleepMachine',
    ...OWNER_ONLY,
    params: CloudMachineParams,
    handler: async ({ provider, machineId }, { runtime }) => {
      await (await cloudMachinesOf(runtime)).sleepMachine(provider, machineId)
      return DONE
    }
  }),
  defineMethod({
    name: 'cloudMachines.bringHome',
    ...OWNER_ONLY,
    params: CloudTaskParams,
    handler: async (
      { task },
      { runtime }
    ): Promise<RpcResultByMethod['cloudMachines.bringHome']> => {
      const cloud = await cloudMachinesOf(runtime)
      const job = cloud.jobOfTask(task)
      const home = job && (await cloud.bringHome(job.id))
      if (!home) {
        throw new Error(`Task ${task} is not a job on a cloud machine.`)
      }
      return {
        branch: home.branch,
        commits: home.home?.commits ?? 0,
        state: home.state,
        startSha: home.startSha
      }
    }
  })
]
