import { OneContextSize } from '@/components/care-dial/ContextSizeField'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import type {
  SessionOptionDescriptor,
  SessionOptionValue
} from '#shared/native-chat/input/native-chat-session-options'
import {
  isEffortLevels,
  isFooterChip,
  NativeChatSessionOptionRow
} from '../controls/NativeChatSessionOptionRows'
import { NativeChatEffortControl } from '../controls/NativeChatEffortControl'
import { ThinkingField } from './ThinkingField'

/**
 * What the model in use is set to: its name with Fast and Ultracode, then Thinking and Context
 * beside each other, the line between them under the line between the columns. Nothing where there
 * is nothing to say.
 */
export function ModelTune({
  name,
  options,
  context: choice,
  oneSize,
  thinks,
  loading,
  pendingIds,
  onSet,
  onAction
}: {
  name: string
  options: readonly SessionOptionDescriptor[]
  context: React.ReactNode
  /** The context of a model that has one size. */
  oneSize: string | null
  /** Another model of this agent has levels, so Thinking keeps its place. */
  thinks: boolean
  loading: boolean
  pendingIds: ReadonlySet<string>
  onSet: (descriptor: SessionOptionDescriptor, value: SessionOptionValue) => void
  onAction: (descriptor: SessionOptionDescriptor) => void
}): React.JSX.Element | null {
  const t = useTranslate()
  const effort = options.find(isEffortLevels)
  const chips = options
    .filter(isFooterChip)
    .toSorted((a, b) => Number(a.id === 'ultracode') - Number(b.id === 'ultracode'))
  const rest = options.filter((option) => !isEffortLevels(option) && !isFooterChip(option))
  const hasThinking = Boolean(effort) || thinks
  // Beside Thinking it keeps the room of a choice; alone it fits behind the name.
  const context = choice ?? (oneSize && hasThinking ? <OneContextSize size={oneSize} /> : null)
  const both = hasThinking && Boolean(context)
  if (!hasThinking && !context && !oneSize && options.length === 0) {
    return null
  }
  const row = (descriptor: SessionOptionDescriptor, chip: boolean): React.ReactNode => (
    <NativeChatSessionOptionRow
      key={descriptor.id}
      descriptor={descriptor}
      chip={chip}
      busy={pendingIds.has(descriptor.id)}
      onSet={(value) => onSet(descriptor, value)}
      onAction={() => onAction(descriptor)}
    />
  )
  return (
    <div data-model-tune="" className={cn('pt-1', !hasThinking && !context && 'pb-1')}>
      <div className="flex min-h-7 items-center gap-2 pr-2.5 pl-10">
        <span className="min-w-0 flex-1 truncate text-sm leading-5 font-medium" title={name}>
          {name}
        </span>
        {oneSize && !hasThinking ? (
          <span className="shrink-0 text-xs text-muted-foreground">
            {t('contextSize.title', 'Context')} {oneSize}
          </span>
        ) : null}
        {chips.map((chip) => row(chip, true))}
        {effort ? (
          <NativeChatEffortControl
            descriptor={effort}
            gone={false}
            busy={pendingIds.has(effort.id)}
            reason={null}
            part="ultracode"
            onSet={(value) => onSet(effort, value)}
          />
        ) : null}
      </div>
      <div className={cn(both && '@xl/menu:grid @xl/menu:grid-cols-[17rem_minmax(0,1fr)]')}>
        {hasThinking ? (
          <div
            className={cn(
              'pr-2.5 pb-1.5 pl-10',
              both && '@xl/menu:border-r @xl/menu:border-border'
            )}
          >
            <ThinkingField
              effort={effort}
              loading={loading}
              busy={effort ? pendingIds.has(effort.id) : false}
              onPick={(level) => effort && onSet(effort, level)}
            />
          </div>
        ) : null}
        {context ? (
          <div className="pr-2.5 pb-1.5 pl-10">
            {both ? <div aria-hidden className="mb-1 h-px bg-border @xl/menu:hidden" /> : null}
            {context}
          </div>
        ) : null}
      </div>
      {rest.length ? (
        <div className="flex flex-col gap-0.5 pr-2.5 pb-1.5 pl-10">
          {rest.map((option) => row(option, false))}
        </div>
      ) : null}
    </div>
  )
}
