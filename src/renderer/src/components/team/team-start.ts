// What new chats of an agent start on, and whether two computers do the same.
import { careModelId, type CareStep } from '#shared/care-dial/care-dial'
import type { BotLaunch } from '#shared/bots/chats/bot-launch'
import type { TeamRoles, TeamSetup } from '#shared/team/team-roles'

export type TeamStart = { agent: string; model?: string; effort?: string }

export const isSameStart = (a: TeamStart | null, b: TeamStart | null): boolean =>
  a !== null &&
  b !== null &&
  a.agent === b.agent &&
  careModelId(a.model ?? '') === careModelId(b.model ?? '') &&
  a.effort === b.effort

const setupKey = (setup: TeamSetup | undefined): string =>
  !setup
    ? ''
    : 'step' in setup
      ? `${setup.agent ?? ''}/${setup.step}`
      : `${setup.agent}/${setup.model ?? ''}/${setup.effort ?? ''}`

const contextKey = (context: TeamRoles['context']): string =>
  JSON.stringify(Object.entries(context ?? {}).toSorted(([a], [b]) => (a < b ? -1 : 1)))

export const isSameRoles = (a: TeamRoles, b: TeamRoles): boolean =>
  contextKey(a.context) === contextKey(b.context) &&
  setupKey(a.workers) === setupKey(b.workers) &&
  setupKey(a.small) === setupKey(b.small) &&
  (a.secondLook ?? 'ask') === (b.secondLook ?? 'ask')

export const startOfLaunch = (agent: string, launch: BotLaunch | undefined): TeamStart => ({
  agent,
  ...(launch?.model ? { model: launch.model } : {}),
  ...(launch?.options?.effort ? { effort: launch.options.effort } : {})
})

export const launchOfStart = ({ model, effort }: TeamStart): BotLaunch | undefined =>
  model ? { model, ...(effort ? { options: { effort } } : {}) } : undefined

/** A pick in the picker, as the roles keep it. */
export const setupOfPick = (
  agent: string,
  launch: BotLaunch | undefined,
  step?: CareStep
): TeamSetup => (step ? { agent, step } : startOfLaunch(agent, launch))
