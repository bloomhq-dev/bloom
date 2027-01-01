// How much context each model in use works with. A size belongs to a model, so steps that run the
// same model share one row.
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { careStepName } from '@/components/care-dial/care-dial-words'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import type { Bot } from '#shared/bot-types'
import { formatContextTokenCount } from '#shared/native-chat/native-chat-context-usage-summary'
import { contextSizeOf, contextSizesOf, withContextSize } from '#shared/team/context-sizes'
import type { TeamRoles } from '#shared/team/team-roles'
import { TeamCard, TeamRow, TeamSection } from './TeamParts'
import { modelsInUse } from './team-models-in-use'
import type { TeamStart } from './team-start'
import { modelWords } from './use-model-words'

const STANDARD = 'standard'

export function TeamContext({
  start,
  roles,
  bots,
  onRoles
}: {
  start: TeamStart
  roles: TeamRoles
  bots: readonly Bot[]
  onRoles: (next: TeamRoles) => void
}): React.JSX.Element | null {
  const t = useTranslate()
  const locale = useIntlLocale()
  const models = modelsInUse(start, roles, bots)
  const { context, ...others } = roles
  return models.length === 0 ? null : (
    <TeamSection
      title={t('team.context.title', 'Context')}
      note={t(
        'team.context.about',
        'A smaller context keeps the agent sharper, and it summarizes earlier. Counts for new chats'
      )}
    >
      <TeamCard>
        {models.map(({ agent, model, steps, bots: runBy }) => {
          const { sizes, start: own } = contextSizesOf(agent, model)
          const size = contextSizeOf(context, agent, model)
          const { name } = modelWords(agent, model, undefined)
          return (
            <TeamRow
              key={`${agent}/${model}`}
              control={
                <Select
                  value={size === null ? STANDARD : String(size)}
                  onValueChange={(value) => {
                    const next = withContextSize(
                      context,
                      agent,
                      model,
                      value === STANDARD ? null : Number(value)
                    )
                    onRoles(next ? { ...others, context: next } : others)
                  }}
                >
                  <SelectTrigger
                    className="w-full font-medium"
                    aria-label={t('team.context.of', 'Context of {{model}}', { model: name })}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {own === null ? (
                      <SelectItem value={STANDARD}>
                        {t('team.context.standard', 'Standard')}
                      </SelectItem>
                    ) : null}
                    {sizes.map((each) => (
                      <SelectItem key={each} value={String(each)}>
                        {formatContextTokenCount(each)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              }
            >
              <div className="text-[13px] font-medium">{name}</div>
              <div className="truncate text-xs text-muted-foreground">
                {new Intl.ListFormat(locale).format([
                  ...steps.map((step) => careStepName(step, t)),
                  ...runBy
                ])}
              </div>
            </TeamRow>
          )
        })}
      </TeamCard>
    </TeamSection>
  )
}
