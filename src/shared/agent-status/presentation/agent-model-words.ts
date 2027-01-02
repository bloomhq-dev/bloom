// "Claude · Opus 5.6", "RouterPlus — DeepSeek V4.1": what runs, as far as the agent itself says.
import {
  inferenceProvider,
  isRoutingRuntime,
  type InferenceProvider
} from '../../inference-providers/inference-providers'
import { splitOpenCodeModel } from '../../agent-usage/rate-limits/routerplus-model-usage'
import {
  unlistedModelLabel,
  withoutWindowSuffix
} from '../../agent-session/options/model-catalog/model-id-label'

export type AgentModel = {
  model: string
  /** Who runs it, where the agent can use several. */
  provider: InferenceProvider | null
  /** The agent can use several and does not say which: an old record. */
  providerNotKnown: boolean
}

/** These only ever run their own maker's models, so a slash in an id names no provider. */
const ONE_COMPANY = new Set(['claude', 'claude-agent-teams', 'codex', 'grok', 'gemini', 'muse'])
/** An agent's own word for "whatever is set", which names no model. */
const NO_MODEL = new Set(['', 'default', 'auto', 'inherit'])
/** Null when the agent names no model: that is left out, never guessed. */
export function agentModel(
  agent: string | null | undefined,
  id: string | null | undefined
): AgentModel | null {
  const said = withoutWindowSuffix(id ?? '').trim()
  const routed = ONE_COMPANY.has(agent ?? '') ? null : splitOpenCodeModel(said)
  // A router names the maker too: deepseek/deepseek-v4.1.
  const name = (routed?.model ?? said).split('/').at(-1) ?? ''
  const plain = name.replace(/:[a-z-]+$/i, '').replace(/[-@]\d{8}$/, '')
  if (NO_MODEL.has(plain.toLowerCase())) {
    return null
  }
  return {
    model: unlistedModelLabel(/^claude/i.test(plain) ? 'claude' : 'codex', plain),
    provider: routed ? inferenceProvider(routed.providerId) : null,
    providerNotKnown: !routed && isRoutingRuntime(agent)
  }
}
