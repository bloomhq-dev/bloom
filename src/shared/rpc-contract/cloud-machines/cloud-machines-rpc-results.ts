import type { CloudView, WorkersOn } from '../../cloud-machines/cloud-machines'

type Done = { done: true }

export type CloudMachinesRpcResults = {
  'cloudMachines.view': CloudView
  'cloudMachines.connect': Done
  'cloudMachines.disconnect': Done
  'cloudMachines.setLimits': Done
  'cloudMachines.agreed': { agreed: { envFiles: boolean } | null }
  'cloudMachines.agree': Done
  'cloudMachines.workersOn': { on: WorkersOn; nextOnly: boolean }
  'cloudMachines.setWorkersOn': Done
  'cloudMachines.sleep': Done
  'cloudMachines.wake': Done
  'cloudMachines.remove': Done
  'cloudMachines.stopAll': { failed: string[] }
  'cloudMachines.removeMachine': Done
  'cloudMachines.sleepMachine': Done
  /** For the bot that started the job: fetches its work now. */
  'cloudMachines.bringHome': { branch: string; commits: number; state: string; startSha: string }
}
