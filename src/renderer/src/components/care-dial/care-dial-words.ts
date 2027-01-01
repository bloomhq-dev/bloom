import { CARE_STEPS, type CareStep } from '#shared/care-dial/care-dial'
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

/** What the step does, without names of models. */
export function careStepWords(step: CareStep, t: Translate): string {
  switch (step) {
    case 'light':
      return t('careDial.light.words', 'A smaller model. At most one worker.')
    case 'balanced':
      return t(
        'careDial.balanced.words',
        'The strong model, one agent. Ask for a second look when you want one.'
      )
    case 'thorough':
      return t('careDial.thorough.words', 'Thinks longer. Up to three workers for separate parts.')
  }
}

export const careDialTitle = (t: Translate): string => t('careDial.title', 'Care and cost')
export const ownChoiceName = (t: Translate): string => t('careDial.ownChoice', 'Own choice')

/** Beside the name in a list, where there is room for a few words. */
function careStepShortWords(step: CareStep, t: Translate): string {
  switch (step) {
    case 'light':
      return t('careDial.light.short', 'Smaller model, one worker')
    case 'balanced':
      return t('careDial.balanced.short', 'Strong model, one agent')
    case 'thorough':
      return t('careDial.thorough.short', 'Thinks longer')
  }
}

/** The steps as the first rows of a model list, for a chat not begun yet or a bot. */
export const careStepChoices = (
  held: CareStep | null,
  t: Translate,
  onTurn: (step: CareStep) => void
): AgentPickerChoice[] =>
  CARE_STEPS.map((step) => ({
    id: `care:${step}`,
    label: careStepName(step, t),
    detail: careStepShortWords(step, t),
    checked: step === held,
    leading: true,
    careStep: true as const,
    onSelect: () => onTurn(step)
  }))
