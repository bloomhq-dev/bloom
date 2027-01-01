import { useMemo } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { useLatestHandler } from '@/lib/use-latest-handler'
import type { StartPageComposerProps } from '@/lib/workspace/creation/start-page-composer-props'
import { CARE_SETUPS, careChoiceHolds, type CareStep } from '#shared/care-dial/care-dial'
import type { AgentPickerChoice } from '@/components/agent/agent-picker-search-rows'
import type { AgentPickerDraft } from '#shared/agent-launch/picker/agent-launch-picker'
import type { SessionOptionDescriptor } from '#shared/native-chat/input/native-chat-session-options'
import { careStepChoices, careStepName, ownChoiceName } from './care-dial-words'
import { useCareDial } from './use-care-dial'

type Pill = StartPageComposerProps['modelPill']

const valueOf = (option: SessionOptionDescriptor | undefined): string | undefined =>
  option?.kind.type === 'select' ? option.kind.currentValue : undefined

const NONE: readonly AgentPickerChoice[] = []

/** The dial for a chat not begun yet: its steps lead the model list, and name the button. */
export function useStartCareDial({
  pill,
  draft,
  onPick
}: {
  pill: Pill
  draft: AgentPickerDraft | undefined
  onPick: (draft: AgentPickerDraft) => void
}): { pill: Pill; choices: readonly AgentPickerChoice[] } {
  const t = useTranslate()
  const agent = pill?.care?.agent
  const setup = { model: valueOf(pill?.chatModel), effort: valueOf(pill?.effort) }
  const dial = useCareDial(
    agent ? { kind: 'agent', agent } : null,
    pill?.care?.environmentId ?? null,
    `${setup.model} ${setup.effort}`
  )
  const ultracode = draft?.agent === agent ? draft?.choices.options?.ultracode : undefined
  const choice = dial?.choice ?? null
  const step = careChoiceHolds(choice, agent, { ...setup, ultracode }) ? choice.step : null
  const turn = useLatestHandler((next: CareStep) => {
    if (!agent || !dial) {
      return
    }
    const { model, effort } = CARE_SETUPS[agent][next]
    const held = draft?.agent === agent ? draft.choices : undefined
    const { ultracode: _ultracode, ...options } = held?.options ?? {}
    dial.choose(agent, next)
    onPick({
      agent,
      surface: 'chat',
      choices: { ...held, model, options: { ...options, effort } },
      arguments: undefined
    })
  })
  const shown = dial !== null
  const choices = useMemo(
    () => (shown ? careStepChoices(step, t, turn) : NONE),
    [shown, step, t, turn]
  )
  if (!pill || !shown) {
    return { pill, choices }
  }
  return {
    choices,
    pill: step
      ? { ...pill, model: careStepName(step, t), options: '' }
      : { ...pill, model: `${ownChoiceName(t)} · ${pill.model}` }
  }
}
