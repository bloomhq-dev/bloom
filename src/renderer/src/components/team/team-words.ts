import { botAgentLabel } from '@/components/bots/core/bot-presentation'
import { isBotAgent } from '#shared/bot-types'
import type { AgentSessionModelCatalogResult } from '#shared/agent-session/agent-session-wire'
import type { InferenceProvider } from '#shared/inference-providers/inference-providers'
import { pickerRowLabel } from '@/components/agent/agent-launch-model-label'
import type { TeamStart } from './team-start'
import { modelWords } from './use-model-words'

/** The model the agent's own settings name, when its list says so. */
const configuredModel = (list: AgentSessionModelCatalogResult | undefined): string | undefined =>
  list && list.origin !== 'unknown' && list.listingNamesConfiguredModel
    ? list.models.find(({ isDefault }) => isDefault)?.id
    : undefined

/** "RouterPlus — DeepSeek V4.1" with "high" after it; the agent's name while no model is known. */
export function startWords(
  start: TeamStart,
  lists: Readonly<Record<string, AgentSessionModelCatalogResult>>
): { label: string; detail?: string; source?: InferenceProvider; model?: string } {
  const { agent, effort } = start
  const list = lists[agent]
  const model = start.model ?? configuredModel(list)
  if (!model) {
    return { label: isBotAgent(agent) ? botAgentLabel(agent) : agent }
  }
  const { name, provider, source } = modelWords(agent, model, list)
  return {
    label: pickerRowLabel(name, source),
    source,
    model,
    detail: [source ? null : provider, effort].filter(Boolean).join(' · ') || undefined
  }
}
