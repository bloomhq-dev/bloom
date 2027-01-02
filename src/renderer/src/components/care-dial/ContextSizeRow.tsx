import { useId } from 'react'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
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

/** How much context the chosen model works with in this chat; nothing where there is no choice. */
export function ContextSizeRow({
  agent,
  model,
  control,
  startsAnew,
  onPick
}: {
  agent: string
  model: string | undefined
  control: ChatContextControl
  /** The next message starts another agent, so the size counts at once. */
  startsAnew: boolean
  onPick: () => void
}): React.JSX.Element | null {
  const t = useTranslate()
  const labelId = useId()
  const helpId = useId()
  const { answer, choose } = control
  const choice = model === undefined ? null : contextChoice(answer, agent, model)
  if (!choice || model === undefined) {
    return null
  }
  const { started, running } = answer
  const now = started && contextChoice(started, agent, model)
  const waits = running && !startsAnew && (now ? now.size !== choice.size : choice.isOwn)
  const help = helpFor(choice, t)
  return (
    <div data-context-size="" className="shrink-0 border-t border-border px-2.5 pt-2 pb-2">
      <div className="flex items-center gap-3">
        <span id={labelId} className="shrink-0 text-xs text-muted-foreground">
          {t('contextSize.title', 'Context')}
        </span>
        <ToggleGroup
          type="single"
          variant="segmented"
          size="xs"
          spacing={0.5}
          className="min-w-0 flex-1"
          aria-labelledby={labelId}
          aria-describedby={helpId}
          value={choice.size === null ? STANDARD : String(choice.size)}
          onValueChange={(value) => {
            const size = choice.sizes.find(
              (each) => (each === null ? STANDARD : String(each)) === value
            )
            if (size !== undefined) {
              onPick()
              // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: taken from CONTEXT_SIZES by contextChoice.
              choose(choice.model, size as ContextPick)
            }
          }}
        >
          {choice.sizes.map((size) => (
            <ToggleGroupItem
              key={size ?? STANDARD}
              value={size === null ? STANDARD : String(size)}
              className="flex-1"
            >
              {sizeName(size, t)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
      <p id={helpId} aria-live="polite" className="pt-1 text-2xs text-muted-foreground">
        {[
          help,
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
      </p>
    </div>
  )
}

/** Beside a model's name: how much it works with, where that is known. */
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
