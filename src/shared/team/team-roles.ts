// Who does what on a host: the model of workers, small jobs and a second look. Chats and bots keep
// theirs where it always was (default agent, its launch choice, the dial).
import { CARE_SETUPS, isCareAgent, type CareStep } from '../care-dial/care-dial'
import type { ChatContext, ContextChoices } from './context-sizes'

/** A step counts for any agent that has one; a model of your own only for its agent, and without a
 *  model that agent starts as it always does. */
export type TeamSetup =
  | { agent?: string; step: CareStep }
  | { agent: string; model?: string; effort?: string }

export const SECOND_LOOKS = ['ask', 'always', 'never'] as const
export type SecondLook = (typeof SECOND_LOOKS)[number]

/** Absent means as before: workers run what the chat that starts them runs, and bots ask. */
export type TeamRoles = {
  workers?: TeamSetup
  /** Absent follows the workers; a new install begins with Light here. */
  small?: TeamSetup
  secondLook?: SecondLook
  /** How much context a model works with, by its id. */
  context?: ContextChoices
}

export type TeamSettings = {
  teamRoles?: TeamRoles
  /** At the start of one chat: the sizes chosen there, over those of the Team page. */
  chatContext?: ChatContext
}

/** What a chat's agent starts with; `kept` when it runs on and is only attached to again. */
export type ChatTeamSettings = (sessionId: string, kept: boolean) => Promise<TeamSettings>

/** What a worker starts on, or null for what the chat that starts it runs. */
export const workersSetup = (settings: TeamSettings | null | undefined): TeamSetup | null =>
  settings?.teamRoles?.workers ?? null

/** A small job's own setup, or null when it is like any other worker. */
export const smallJobsSetup = (settings: TeamSettings | null | undefined): TeamSetup | null =>
  settings?.teamRoles?.small ?? null

export const secondLook = (settings: TeamSettings | null | undefined): SecondLook =>
  settings?.teamRoles?.secondLook ?? 'ask'

export type TeamLaunch = { agent?: string; model?: string; effort?: string }

/** The agent and model `setup` gives a worker of `agent`; null when it says nothing about that agent. */
export function teamLaunch(setup: TeamSetup, agent: string | undefined): TeamLaunch | null {
  const runs = agent ?? setup.agent
  if ('step' in setup) {
    return isCareAgent(runs) ? { agent: runs, ...CARE_SETUPS[runs][setup.step] } : null
  }
  return runs === setup.agent
    ? {
        agent: runs,
        ...(setup.model ? { model: setup.model } : {}),
        ...(setup.model && setup.effort ? { effort: setup.effort } : {})
      }
    : null
}

/** What bots are told about it: only what the person chose, so nothing chosen adds no word. */
export type TeamRules = {
  /** The agent workers and small jobs start on, when it may not be the bot's own. */
  workerAgent?: string
  small?: { agent?: string }
  secondLook?: Exclude<SecondLook, 'ask'>
}

export function teamRules(settings: TeamSettings | null | undefined): TeamRules {
  const small = smallJobsSetup(settings)
  const look = secondLook(settings)
  const workerAgent = workersSetup(settings)?.agent
  return {
    ...(workerAgent ? { workerAgent } : {}),
    ...(small ? { small: small.agent ? { agent: small.agent } : {} } : {}),
    ...(look === 'ask' ? {} : { secondLook: look })
  }
}
