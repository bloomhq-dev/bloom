import type { ChatCareDial } from '@/components/care-dial/chat-care-dial'
import {
  chosenContextWords,
  ContextSizeField,
  isOwnContextSize
} from '@/components/care-dial/ContextSizeField'
import { ProjectSettingsOffNote } from '@/components/inference-providers/ProjectSettingsOffNote'
import { ProviderSwitchNote } from '@/components/inference-providers/ProviderSwitchNote'
import type { ChatContextControl } from '@/components/care-dial/use-chat-context'
import type { SessionOptionDescriptor } from '#shared/native-chat/input/native-chat-session-options'
import { contextChoice } from '#shared/team/context-sizes'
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
  contextRow: React.ReactNode
  /** The size of one model of one agent: a choice, or the one it has; neither where nothing is known. */
  contextOf: (
    agent: string,
    model: string | undefined
  ) => { context: React.ReactNode; oneSize: string | null }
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
  return {
    contextRow: (
      <>
        <ProjectSettingsOffNote agent={runs} model={id} />
        {pending ? null : <ProviderSwitchNote switches={context?.answer.elsewhere ?? []} />}
      </>
    ),
    contextOf: (shown, listed) => {
      const of = shown === runs ? id : listed
      if (of === undefined) {
        return { context: null, oneSize: null }
      }
      if (context && contextChoice(context.answer, shown, of)) {
        return {
          oneSize: null,
          context: (
            <ContextSizeField
              agent={shown}
              model={of}
              control={context}
              startsAnew={pending !== null || shown !== runs}
              onPick={() => {
                onPick()
                if (shown === runs) {
                  care?.noteOwnPick('context')
                }
              }}
            />
          )
        }
      }
      return { context: null, oneSize: chosenContextWords(context, shown, of) }
    },
    ownSize: isOwnContextSize(context, runs, id) ? chosenContextWords(context, runs, id) : null
  }
}
