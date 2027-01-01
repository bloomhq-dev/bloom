import type { Translate } from '@/i18n/use-translate'
import { formatContextTokenCount } from '#shared/native-chat/native-chat-context-usage-summary'
import { agentModel } from '#shared/agent-status/presentation/agent-model-words'
import { getAgentLabel } from '@/lib/agent-catalog/agent-catalog'

/** "Claude · Opus 5.6", "OpenCode · DeepSeek V4.1 · RouterPlus". */
export function agentAndModel(
  { agent, model }: { agent: string | undefined; model: string | undefined },
  t: Translate,
  /** Says that no model was told. */
  saysUnknown = false
): string {
  const known = agentModel(agent, model)
  return [
    agent && getAgentLabel(agent),
    known?.model ?? (saysUnknown && t('bots.busy.modelUnknown', 'model not known')),
    known?.company
  ]
    .filter(Boolean)
    .join(' · ')
}

export const tokenWords = (tokens: number, t: Translate): string =>
  t('bots.busy.tokens', '{{tokens}} tokens', { tokens: formatContextTokenCount(tokens) })
