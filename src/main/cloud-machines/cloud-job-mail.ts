// What the chat that asked for a job hears about it, besides the worker's own report.
import { randomUUID } from 'node:crypto'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import { getSandboxProviderEntry } from '../sandbox-providers/sandbox-provider-catalog'
import type { CloudJob } from './cloud-settings'

export async function tellCoordinator(
  runtime: OrcaRuntimeService,
  job: CloudJob,
  what: 'failed' | 'home' | 'not-home' | 'sign-in-refused'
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
        : what === 'sign-in-refused'
          ? [
              `Claude could not sign in on ${name}: ${job.title}`,
              `Claude refused the token that is kept at ${name}, so every new machine there has the same trouble. Only the person can give another. In a bot's chat, \`orca bot connectors --offer ${job.provider}\` shows them the card with Replace; elsewhere, tell them it is in Settings, under Cloud machines. Never ask for the token.`
            ]
          : [
              `Work is still on ${name}: ${job.title}`,
              `Bloom could not bring it home yet and keeps trying. The machine stays. The reason: ${job.why ?? 'unknown'}`
            ]
  const db = runtime.parts.orchestration.getOrchestrationDb()
  const run = db.tasks.getTask(job.taskId)?.run_id
  const message = db.messages.insertMessage({
    id: `msg_cloud_${randomUUID().slice(0, 12)}`,
    from: name,
    to: job.ask.from,
    type: 'status',
    subject,
    body,
    ...(run ? { runId: run } : {})
  })
  runtime.parts.mail.notifyMessageArrived(message.to_handle, message.type)
}
