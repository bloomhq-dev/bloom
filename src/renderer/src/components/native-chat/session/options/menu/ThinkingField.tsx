import { useTranslate } from '@/i18n/use-translate'
import { NativeChatSessionOptionWriteGroup } from '../controls/NativeChatSessionOptionWriteGroup'
import { sayNativeChatSessionOptionTranslated as say } from '../controls/native-chat-session-option-labels-text'
import type { SessionOptionDescriptor } from '#shared/native-chat/input/native-chat-session-options'
import {
  displayedEffortLevel,
  effortSliderLevels
} from '#shared/native-chat/input/session-options/native-chat-effort-levels'
import {
  nativeChatSessionChoiceLabel,
  nativeChatSessionChoiceShortLabel,
  nativeChatSessionOptionDisabledReason,
  selectedNativeChatChoice
} from '#shared/native-chat/input/session-options/native-chat-session-option-labels'
import { ChoiceField, NoChoice } from './ChoiceField'
import { thinkingWords } from './thinking-words'

/** Five levels this long stand beside each other; a longer name gets its short form. */
const FITS = 6

/** How long the model thinks: its levels in one field, with what each gives. */
export function ThinkingField({
  effort,
  loading,
  busy,
  onPick
}: {
  /** Absent for a model without levels. */
  effort: SessionOptionDescriptor | undefined
  /** Its levels are still on their way. */
  loading: boolean
  busy: boolean
  onPick: (level: string) => void
}): React.JSX.Element {
  const t = useTranslate()
  const title = t('modelMenu.thinking.title', 'Thinking')
  const choices = effort?.kind.type === 'select' ? effort.kind.choices : []
  const { stops } = effortSliderLevels(choices)
  const current = effort?.kind.type === 'select' ? effort.kind.currentValue : undefined
  const level = displayedEffortLevel(stops, current)
  const reason = effort
    ? nativeChatSessionOptionDisabledReason(effort.disabledReason, say)
    : loading
      ? say('modelsLoading')
      : null
  // A value its maker does not list, or one set by the agent's own Arguments.
  const unlisted =
    effort && current !== undefined && !stops.some((stop) => stop.value === level)
      ? selectedNativeChatChoice(effort)
      : null
  const [only] = stops
  if (!effort || !only || (stops.length === 1 && !unlisted)) {
    return (
      <NoChoice
        title={title}
        says={
          (unlisted && nativeChatSessionChoiceLabel(unlisted, say, 'effort')) ??
          reason ??
          t('modelMenu.thinking.oneLevel', 'This model has one level')
        }
      />
    )
  }
  const shown = stops.find((stop) => stop.value === level)
  return (
    <NativeChatSessionOptionWriteGroup busy={busy}>
      <div data-option-id={effort.id}>
        <ChoiceField
          title={title}
          value={shown?.value}
          disabled={!effort.settable}
          says={
            (effort.settable ? null : reason) ??
            (shown
              ? thinkingWords(shown, stops, t)
              : unlisted
                ? nativeChatSessionChoiceLabel(unlisted, say, 'effort')
                : t('modelMenu.thinking.default', 'The level the agent takes by itself'))
          }
          choices={stops.map((stop) => {
            const name = nativeChatSessionChoiceLabel(stop, say, 'effort')
            const label =
              name.length <= FITS ? name : nativeChatSessionChoiceShortLabel(stop, say, 'effort')
            return {
              value: stop.value,
              label,
              name: name === label ? undefined : name,
              says: thinkingWords(stop, stops, t)
            }
          })}
          onPick={onPick}
        />
      </div>
    </NativeChatSessionOptionWriteGroup>
  )
}
