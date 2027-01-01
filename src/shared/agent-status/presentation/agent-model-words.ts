// "Claude · Opus 5.6", "OpenCode · DeepSeek V4.1 · RouterPlus": what runs, as far as the agent itself says.
import { getProviderDisplayName } from '../../agent-usage/display/usage-provider-windows'
import { splitOpenCodeModel } from '../../agent-usage/rate-limits/routerplus-model-usage'
import {
  unlistedModelLabel,
  withoutWindowSuffix
} from '../../agent-session/options/model-catalog/model-id-label'

export type AgentModel = {
  model: string
  /** The company that runs it, where the agent can use several. */
  company: string | null
}

/** These only ever run their own maker's models, so a slash in an id names no company. */
const ONE_COMPANY = new Set(['claude', 'claude-agent-teams', 'codex', 'grok', 'gemini', 'muse'])
/** An agent's own word for "whatever is set", which names no model. */
const NO_MODEL = new Set(['', 'default', 'auto', 'inherit'])
const COMPANIES: Readonly<Record<string, string>> = {
  opencode: 'OpenCode Zen',
  'opencode-go': 'OpenCode Go',
  openrouter: 'OpenRouter',
  anthropic: 'Anthropic',
  openai: 'OpenAI',
  google: 'Google',
  'google-vertex': 'Google Vertex',
  'amazon-bedrock': 'Amazon Bedrock',
  'github-copilot': 'GitHub Copilot',
  xai: 'xAI',
  zai: 'Z.AI',
  lmstudio: 'LM Studio'
}

function companyName(id: string): string {
  const key = id.toLowerCase()
  if (key.startsWith('routerplus')) {
    return 'RouterPlus'
  }
  const known = Object.hasOwn(COMPANIES, key) ? COMPANIES[key] : getProviderDisplayName(key)
  // One the person set up themselves keeps the name they gave it.
  return known === key ? id.charAt(0).toUpperCase() + id.slice(1) : known
}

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
    company: routed ? companyName(routed.providerId) : null
  }
}
