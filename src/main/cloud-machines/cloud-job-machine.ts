// One machine for a job, also when Bloom stops anywhere between asking for it and writing it down.
import type { CloudJob } from './cloud-settings'

export type CloudJobMachines = {
  newId(): string
  /** The provider's id of a machine that is on record as finished. */
  finished(runtimeId: string): { machineId: string | null } | null
  /** Takes away whatever came of an earlier asking, also when that is nothing. */
  clear(runtimeId: string): Promise<void>
  make(runtimeId: string): Promise<{ machineId: string | null }>
}

/** Whether a machine was asked for of which the job never heard. */
export const isAskedOnly = (job: CloudJob): boolean =>
  job.runtimeId !== null && job.machine === 'none'

export async function giveJobItsMachine(
  job: CloudJob,
  note: (patch: Partial<CloudJob>) => Promise<void>,
  machines: CloudJobMachines
): Promise<void> {
  let made: { machineId: string | null } | null = null
  if (job.runtimeId !== null) {
    if (!isAskedOnly(job)) {
      return
    }
    made = machines.finished(job.runtimeId)
    if (!made) {
      await machines.clear(job.runtimeId)
    }
  }
  if (!made) {
    const runtimeId = machines.newId()
    // On the disk before anyone is asked: this id is how the next start finds the machine.
    await note({ runtimeId })
    made = await machines.make(runtimeId)
  }
  await note({ machineId: made.machineId, machine: 'awake' })
}
