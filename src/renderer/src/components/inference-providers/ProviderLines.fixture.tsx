// One model from several providers, where chats and Team name it. Made-up data.
import { defineFixture } from '../../component-fixtures/component-fixture'
import { AgentPickerModelRow } from '@/components/agent/AgentPickerModelRow'
import { pickerRowLabel } from '@/components/agent/agent-launch-model-label'
import { routedModelWords } from '#shared/agent-session/options/model-catalog/model-origin'
import { AgentLaunchPickerTrigger } from '@/components/agent/AgentLaunchPickerTriggerLabel'
import { Command, CommandList } from '@/components/ui/command'
import { DropdownMenu } from '@/components/ui/dropdown-menu'
import { TeamCard, TeamRow, TeamSection } from '@/components/team/TeamParts'
import { startWords } from '@/components/team/team-words'
import { ProviderLogo } from '../agent/icons/ProviderLogo'

const MODELS = [
  'relace/deepseek-ai/DeepSeek-V4.1-Flash-1214',
  'routerplus/deepseek-v4.1-flash-1214',
  'vercel-token-pass/deepseek/deepseek-v4.1-flash-1214',
  'opencode-go/deepseek-v4.1-flash',
  'vercel/deepseek/deepseek-v4.1-flash',
  'my-server/a-model-with-a-very-long-name-that-has-to-fit-in-a-narrow-list-too'
]
const noop = (): void => undefined

const list = (width: number) =>
  defineFixture({
    look: 'studio',
    width,
    render: () => (
      <div className="bg-background p-4">
        <Command surface="inline" density="model">
          <CommandList>
            {MODELS.map((id, index) => {
              const words = routedModelWords('opencode', { id, label: id })!
              return (
                <AgentPickerModelRow
                  key={id}
                  value={id}
                  source={words.source}
                  label={pickerRowLabel(words.name, words.source)}
                  current={index === 0}
                  onSelect={noop}
                />
              )
            })}
          </CommandList>
        </Command>
      </div>
    )
  })

export const models = list(460)
export const modelsNarrow = list(260)

const ROLES = [
  ['Chats and bots', 'What you talk to. Counts for new chats', MODELS[1]],
  ['Workers that build', 'As many at once as the chat asks for', MODELS[0]],
  ['Small jobs', 'Texts, looking something up', MODELS[2]]
] as const

const team = (width: number) =>
  defineFixture({
    look: 'studio',
    width,
    render: () => (
      <div className="@container/rail-page bg-background p-6">
        <TeamSection title="Who does what">
          <TeamCard>
            <DropdownMenu>
              {ROLES.map(([name, about, model]) => {
                const words = startWords({ agent: 'opencode', model }, {})
                return (
                  <TeamRow
                    key={name}
                    control={
                      <AgentLaunchPickerTrigger
                        triggerRef={null}
                        chip={false}
                        triggerName={name}
                        onTypeahead={noop}
                        open={false}
                        settled
                        wide
                        icon={words.source && <ProviderLogo provider={words.source} size={14} />}
                        label={words.label}
                        detail={words.detail}
                      />
                    }
                  >
                    <div className="text-[13px] font-medium">{name}</div>
                    <div className="text-xs text-muted-foreground">{about}</div>
                  </TeamRow>
                )
              })}
            </DropdownMenu>
          </TeamCard>
        </TeamSection>
      </div>
    )
  })

export const teamPage = team(760)
export const teamNarrow = team(380)
