import { ChoiceField, NoChoice } from '../native-chat/session/options/menu/ChoiceField'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { managedChoice } from '#shared/agent-session/options/model-catalog/model-origin'
import { formatContextTokenCount } from '#shared/native-chat/native-chat-context-usage-summary'
import { contextChoice } from '#shared/team/context-sizes'
import type { ChatContextControl, ContextPick } from './use-chat-context'

type Choice = NonNullable<ReturnType<typeof contextChoice>>

const STANDARD = 'standard'

const sizeName = (size: number | null, t: Translate): string =>
  size === null ? t('team.context.standard', 'Standard') : formatContextTokenCount(size)

function helpFor({ size, sizes, window, recommended }: Choice, t: Translate) {
  if (size === null) {
    return window === null
      ? null
      : t('contextSize.standard', 'The {{size}} this model has by itself', {
          size: formatContextTokenCount(window)
        })
  }
  if (size === recommended) {
    return t('contextSize.recommendedByAnthropic', 'Recommended by Anthropic')
  }
  return size === sizes.at(-1)
    ? t('contextSize.largest', 'Remembers the most, and costs more')
    : t('contextSize.smaller', 'Summarizes sooner, and costs less')
}

/** Wider for more, without the largest taking all. */
const weightOf = (size: number | null, window: number | null): number =>
  ((size ?? window ?? 400_000) / 200_000) ** 0.4

/** How much context the chosen model works with in this chat. */
export function ContextSizeField({
  agent,
  model,
  control,
  startsAnew,
  onPick
}: {
  agent: string
  model: string
  control: ChatContextControl
  /** The next message starts another agent, so the size counts at once. */
  startsAnew: boolean
  onPick: () => void
}): React.JSX.Element | null {
  const t = useTranslate()
  const { answer, choose } = control
  const choice = contextChoice(answer, agent, model)
  if (!choice) {
    return null
  }
  const { started, running } = answer
  const now = started && contextChoice(started, agent, model)
  const waits = running && !startsAnew && (now ? now.size !== choice.size : choice.isOwn)
  return (
    <div data-context-size="">
      <ChoiceField
        title={t('contextSize.title', 'Context')}
        value={choice.size === null ? STANDARD : String(choice.size)}
        says={[
          helpFor(choice, t),
          waits
            ? now
              ? t(
                  'contextSize.waitsNow',
                  'This chat stays on {{size}} until its agent starts again',
                  { size: sizeName(now.size, t) }
                )
              : t('contextSize.waits', 'Counts once the agent of this chat starts again')
            : null
        ]
          .filter(Boolean)
          .join('. ')}
        choices={choice.sizes.map((size) => ({
          value: size === null ? STANDARD : String(size),
          label: sizeName(size, t),
          says: helpFor({ ...choice, size }, t),
          weight: weightOf(size, choice.window)
        }))}
        onPick={(value) => {
          const size = choice.sizes.find(
            (each) => (each === null ? STANDARD : String(each)) === value
          )
          if (size !== undefined) {
            onPick()
            // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: taken from CONTEXT_SIZES by contextChoice.
            choose(choice.model, size as ContextPick)
          }
        }}
      />
    </div>
  )
}

/** The context of a model that has one size. */
export function OneContextSize({ size }: { size: string }): React.JSX.Element {
  const t = useTranslate()
  return (
    <NoChoice
      title={t('contextSize.title', 'Context')}
      says={t('contextSize.only', '{{size}}, the one size this model has', { size })}
    />
  )
}

/** How much a model works with, where that is known. */
export function chosenContextWords(
  control: ChatContextControl | null,
  agent: string,
  model: string | undefined
): string | null {
  const choice = control && model !== undefined ? contextChoice(control.answer, agent, model) : null
  const provided = managedChoice(agent, model)
  const tokens = choice
    ? (choice.size ?? choice.window)
    : provided.kind === 'allowed'
      ? provided.model.context
      : null
  return tokens ? formatContextTokenCount(tokens) : null
}

/** Whether this chat works with another size than the Team page gives the model. */
export function isOwnContextSize(
  control: ChatContextControl | null,
  agent: string,
  model: string | undefined
): boolean {
  if (!control || model === undefined) {
    return false
  }
  const { team, chat } = control.answer
  const here = contextChoice({ team, chat }, agent, model)
  return here !== null && here.size !== contextChoice({ team, chat: {} }, agent, model)?.size
}
