import { pickerRowLabel } from '@/components/agent/agent-launch-model-label'
import { routedModelWords } from '#shared/agent-session/options/model-catalog/model-origin'
import type { InferenceProvider } from '#shared/inference-providers/inference-providers'
import type { NativeChatHarnessSwitchControl } from '../structured/use-native-chat-harness-switch'

/** The chat's own model with who runs it; null while a switch names another. */
export function shownRoutedModel(
  agent: string | null | undefined,
  known: { value: string; label: string } | false | null | undefined,
  harnessSwitch: NativeChatHarnessSwitchControl | null | undefined
): { source: InferenceProvider; label: string } | null {
  if (
    !agent ||
    !known ||
    harnessSwitch?.pendingSwitch ||
    harnessSwitch?.targetModelLabel ||
    harnessSwitch?.pickedTargetSelection
  ) {
    return null
  }
  const routed = routedModelWords(agent, { id: known.value, label: known.label })
  return routed
    ? { source: routed.source, label: pickerRowLabel(routed.name, routed.source) }
    : null
}
