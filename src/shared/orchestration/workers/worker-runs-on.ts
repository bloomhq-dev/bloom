// Which computer a worker was put on, as the host that started it answered: never the chosen setting.
import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'

export const WorkerRunsOn = lazyZodSchema(() =>
  z.object({
    /** A paired server or cloud machine. With neither this nor `sshTargetId`: the chat's own host. */
    environmentId: z.string().optional(),
    sshTargetId: z.string().optional(),
    /** What that computer was called, for when it is gone. */
    name: z.string().optional(),
    /** A dock row's workspace, which tells an SSH host. */
    worktreeId: z.string().optional()
  })
)
export type WorkerRunsOn = z.infer<typeof WorkerRunsOn>
