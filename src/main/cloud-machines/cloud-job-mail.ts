// What the chat that asked for a job hears about it, besides the worker's own report.
import { randomUUID } from 'node:crypto'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import { getSandboxProviderEntry } from '../sandbox-providers/sandbox-provider-catalog'
import type { CloudJob } from './cloud-settings'

export async function tellCoordinator(
  runtime: OrcaRuntimeService,
  job: CloudJob,
  what: 'failed' | 'home' | 'not-home'
): Promise<void> {
  const name = getSandboxProviderEntry(job.provider).name
  const [subject, body] =
    what === 'failed'
      ? [
          `Did not start on ${name}: ${job.title}`,
          `Bloom tried it ${job.attempt === 1 ? 'once' : 'twice'} and stopped. The reason: ${job.why ?? 'unknown'}\nIts Task ${job.taskId} has no worker. The other jobs go on.`
        ]
      : what === 'home'
        ? [
            `Work is home: ${job.title}`,
            job.home && job.home.commits > 0
              ? `Branch ${job.branch} in this project, ${job.home.commits} ${job.home.commits === 1 ? 'commit' : 'commits'} on top of ${job.startSha.slice(0, 9)}. Read and compare it before you join it with others, one after another.`
              : 'It changed no files.'
          ]
        : [
            `Work is still on ${name}: ${job.title}`,
            `Bloom could not bring it home yet and keeps trying. The machine stays. The reason: ${job.why ?? 'unknown'}`
          ]
  const db = runtime.parts.orchestration.getOrchestrationDb()
  const run = db.tasks.getTask(job.taskId)?.run_id
  const message = db.messages.insertMessage({
    id: `msg_cloud_${randomUUID().slice(0, 12)}`,
    from: `cloud:${job.provider}`,
    to: job.ask.from,
    type: 'status',
    subject,
    body,
    ...(run ? { runId: run } : {})
  })
  runtime.parts.mail.notifyMessageArrived(message.to_handle, message.type)
}
