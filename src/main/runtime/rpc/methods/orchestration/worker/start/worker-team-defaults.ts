import { isCareAgent } from '#shared/care-dial/care-dial'
import {
  smallJobsSetup,
  teamLaunch,
  workersSetup,
  type TeamSettings
} from '#shared/team/team-roles'
import type { WorkerStartInput } from './worker-start-input'

/** A fresh worker given no model runs what the person set for workers, or for small jobs. Left alone
 *  without such a choice, so the chat that starts it decides as before. */
export function withTeamDefaults(
  params: WorkerStartInput,
  settings: TeamSettings | null | undefined
): WorkerStartInput {
  if (params.terminal || params.retryOf || params.model || params.effort) {
    return params
  }
  const setup = (params.small && smallJobsSetup(settings)) || workersSetup(settings)
  const launch = setup && teamLaunch(setup, params.agent)
  // Only Claude's and Codex's model ids are known to mean the same on a paired server.
  return launch && (!params.on || isCareAgent(launch.agent))
    ? { ...params, ...launch, inheritedLaunchPreferences: true }
    : params
}
