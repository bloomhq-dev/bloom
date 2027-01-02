import { careDialTitle } from '@/components/care-dial/care-dial-words'
import type { Translate } from '@/i18n/use-translate'
import type {
  AgentModelPickerSectionContent as Section,
  AgentModelPickerRow as Row
} from './AgentModelPickerSection'
import type { AgentPickerChoice } from './agent-picker-search-rows'
export const NO_CHOICES: readonly AgentPickerChoice[] = []
/** Long enough to cross the gap between the list and the setup card. */
export const LEAVE_MS = 200

/** What leads the list: the steps of the dial, which set a model and its level in one pick. */
export const careSection = (steps: readonly AgentPickerChoice[], t: Translate): Section[] =>
  steps.length === 0
    ? []
    : [
        {
          key: 'care',
          title: careDialTitle(t),
          rows: steps.map(({ id, label, icon, detail, checked, onSelect }) => ({
            key: id,
            icon: icon ?? <span aria-hidden className="size-4 shrink-0" />,
            label,
            detail,
            current: checked,
            onSelect
          }))
        }
      ]

export const choiceRows =
  (currentKey?: string | null) =>
  (choice: AgentPickerChoice, detail?: string): Row => ({
    key: choice.id,
    icon: choice.icon,
    label: choice.label,
    detail,
    bot: choice.bot,
    current: choice.checked ?? choice.id === currentKey,
    onSelect: choice.onSelect
  })
