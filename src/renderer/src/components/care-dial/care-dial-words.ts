import {
  CARE_SETUPS,
  CARE_STEPS,
  CARE_WORKER_LIMIT,
  type CareAgent,
  type CareStep
} from '#shared/care-dial/care-dial'
import { savedModelName } from '#shared/agent-session/options/model-catalog/model-id-label'
import { nativeChatSessionChoiceLabel } from '#shared/native-chat/input/session-options/native-chat-session-option-labels'
import { sayNativeChatSessionOptionTranslated as say } from '../native-chat/session/options/controls/native-chat-session-option-labels-text'
import type { AgentPickerChoice } from '@/components/agent/agent-picker-search-rows'
import type { Translate } from '@/i18n/use-translate'

export function careStepName(step: CareStep, t: Translate): string {
  switch (step) {
    case 'light':
      return t('careDial.light.name', 'Light')
    case 'balanced':
      return t('careDial.balanced.name', 'Balanced')
    case 'thorough':
      return t('careDial.thorough.name', 'Thorough')
  }
}

/** What the step really runs: "Opus 5.6 High" and "up to 3 workers". */
export function careStepUse(agent: CareAgent, step: CareStep, t: Translate): [string, string] {
  const { model, effort } = CARE_SETUPS[agent][step]
  const level = nativeChatSessionChoiceLabel({ value: effort, label: effort }, say, 'effort')
  return [
    `${savedModelName(agent, model)} ${level}`,
    t('careDial.workers', 'up to {{count}} workers', {
      count: CARE_WORKER_LIMIT[step],
      defaultValue_one: '1 worker'
    })
  ]
}

export const careDialTitle = (t: Translate): string => t('careDial.title', 'Care and cost')

/** The steps as the first rows of a model list, for a chat not begun yet or a bot. */
export const careStepChoices = (
  agent: CareAgent,
  held: CareStep | null,
  t: Translate,
  onTurn: (step: CareStep) => void,
  /** In a narrow list only the model fits beside the step. */
  narrow = false
): AgentPickerChoice[] =>
  CARE_STEPS.map((step) => ({
    id: `care:${step}`,
    label: careStepName(step, t),
    detail: narrow ? careStepUse(agent, step, t)[0] : careStepUse(agent, step, t).join(', '),
    checked: step === held,
    leading: true,
    careStep: true as const,
    onSelect: () => onTurn(step)
  }))
