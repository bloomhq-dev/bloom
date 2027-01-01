// The models this page speaks of whose context can be chosen: those of the dial, and own picks.
import type { Bot } from '#shared/bot-types'
import { baseModelId } from '#shared/agent-session/options/model-catalog/model-id-label'
import { CARE_SETUPS, CARE_STEPS, isCareAgent, type CareStep } from '#shared/care-dial/care-dial'
import { contextSizesOf } from '#shared/team/context-sizes'
import type { TeamRoles } from '#shared/team/team-roles'
import type { TeamStart } from './team-start'

export type ModelInUse = {
  agent: string
  model: string
  steps: CareStep[]
  /** Bots with this model as a choice of their own. */
  bots: string[]
}

export function modelsInUse(
  start: TeamStart,
  { workers, small }: TeamRoles,
  bots: readonly Bot[]
): ModelInUse[] {
  const rows = new Map<string, ModelInUse>()
  const row = (agent: string, model: string | undefined): ModelInUse | null => {
    const id = model && baseModelId(model)
    if (!id || contextSizesOf(agent, id).sizes.length === 0) {
      return null
    }
    const key = `${agent}/${id}`
    const known = rows.get(key) ?? { agent, model: id, steps: [], bots: [] }
    rows.set(key, known)
    return known
  }
  for (const agent of new Set([start.agent, workers?.agent, small?.agent])) {
    if (isCareAgent(agent)) {
      for (const step of CARE_STEPS) {
        row(agent, CARE_SETUPS[agent][step].model)?.steps.push(step)
      }
    }
  }
  row(start.agent, start.model)
  for (const setup of [workers, small]) {
    if (setup && !('step' in setup)) {
      row(setup.agent, setup.model)
    }
  }
  for (const bot of bots) {
    const used = row(bot.agent, bot.launch?.model)
    if (used && used.steps.length === 0) {
      used.bots.push(bot.name)
    }
  }
  return [...rows.values()]
}
