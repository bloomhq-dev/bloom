import type { ChosenModel } from '@/components/agent/AgentPickerModelRow'
import type { ChatCareDial } from '@/components/care-dial/chat-care-dial'
import {
  chosenContextWords,
  ContextSizeRow,
  isOwnContextSize
} from '@/components/care-dial/ContextSizeRow'
import { ProjectSettingsOffNote } from '@/components/inference-providers/ProjectSettingsOffNote'
import { ProviderSwitchNote } from '@/components/inference-providers/ProviderSwitchNote'
import type { ChatContextControl } from '@/components/care-dial/use-chat-context'
import type { SessionOptionDescriptor } from '#shared/native-chat/input/native-chat-session-options'
import type { NativeChatHarnessSwitchControl } from '../structured/use-native-chat-harness-switch'

/** What the model menu says about the context of the chosen model. */
export function nativeChatMenuContext({
  care,
  context,
  agent,
  model,
  harnessSwitch,
  onPick
}: {
  care: ChatCareDial | null
  context: ChatContextControl | null
  agent: string | undefined
  model: SessionOptionDescriptor
  harnessSwitch: NativeChatHarnessSwitchControl | null
  onPick: () => void
}): {
  chosen: ChosenModel | undefined
  contextRow: React.ReactNode
  /** Worth a word on the button: only a size this chat does not share with the others. */
  ownSize: string | null
} {
  const pending = harnessSwitch?.pendingSwitch ?? null
  const runs = pending?.agent ?? harnessSwitch?.activeAgent ?? agent ?? ''
  const id = pending
    ? pending.model
    : model.kind.type === 'select' && model.valueSource !== 'unknown'
      ? (model.fallbackModel ?? model.kind.currentValue)
      : undefined
  const words = chosenContextWords(context, runs, id)
  return {
    chosen: care ? { context: words, byStep: care.step !== null } : undefined,
    contextRow: (
      <>
        <ProjectSettingsOffNote agent={runs} model={id} />
        {pending ? null : <ProviderSwitchNote switches={context?.answer.elsewhere ?? []} />}
        {context ? (
          <ContextSizeRow
            agent={runs}
            model={id}
            control={context}
            startsAnew={pending !== null}
            onPick={() => {
              onPick()
              care?.noteOwnPick('context')
            }}
          />
        ) : null}
      </>
    ),
    ownSize: isOwnContextSize(context, runs, id) ? words : null
  }
}
