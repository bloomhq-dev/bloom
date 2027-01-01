// "Who does what": what chats and bots, workers and small jobs start on, and who looks a second time.
import { useMemo } from 'react'
import { BotAgentLaunchPicker } from '@/components/bots/chats/BotAgentLaunchPicker'
import type { BotAgentMenu } from '@/components/bots/settings-view/use-bot-agent-choices'
import type { AgentPickerChoice } from '@/components/agent/agent-picker-search-rows'
import { careStepChoices, careStepName } from '@/components/care-dial/care-dial-words'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { isBotAgent, type BotAgent } from '#shared/bot-types'
import {
  CARE_SETUPS,
  CARE_WORKER_LIMIT,
  isCareAgent,
  type CareStep
} from '#shared/care-dial/care-dial'
import { LOCAL_EXECUTION_HOST_ID } from '#shared/execution-host/execution-host'
import {
  SECOND_LOOKS,
  type SecondLook,
  type TeamRoles as Roles,
  type TeamSetup
} from '#shared/team/team-roles'
import { startWords } from './team-words'
import { launchOfStart, setupOfPick, startOfLaunch, type TeamStart } from './team-start'
import { TeamCard, TeamRow, TeamSection } from './TeamParts'
import { modelWords, useModelLists } from './use-model-words'

const HERE = { kind: 'local' } as const
type PickerHost = Pick<
  React.ComponentProps<typeof BotAgentLaunchPicker>,
  'model' | 'choices' | 'hostId'
>

/** The dial's steps with the model each stands for: how many workers a chat has does not change here. */
function stepChoices(
  agent: string,
  held: CareStep | null,
  t: Translate,
  onTurn: (step: CareStep) => void
): AgentPickerChoice[] {
  return isCareAgent(agent)
    ? careStepChoices(held, t, onTurn).map((choice, index) => {
        const step = (['light', 'balanced', 'thorough'] as const)[index]!
        const { model, effort } = CARE_SETUPS[agent][step]
        return { ...choice, detail: `${modelWords(agent, model, undefined).name} · ${effort}` }
      })
    : []
}

const secondLookWords = (look: SecondLook, t: Translate): string => {
  switch (look) {
    case 'ask':
      return t('team.secondLook.ask', 'Ask me each time')
    case 'always':
      return t('team.secondLook.always', 'Always for risky work')
    case 'never':
      return t('team.secondLook.never', 'Never')
  }
}

function workersAtOnce(step: CareStep | null, t: Translate): string {
  return step === null
    ? t('team.workers.noLimit', 'As many at once as the chat asks for')
    : t('team.workers.limit', 'At most {{count}} at once for each chat', {
        count: CARE_WORKER_LIMIT[step],
        defaultValue_one: 'One at a time for each chat'
      })
}

function withSetup(roles: Roles, key: 'workers' | 'small', setup: TeamSetup | null): Roles {
  const { [key]: _before, ...others } = roles
  return setup ? { ...others, [key]: setup } : others
}

export function TeamRoles({
  menu,
  start,
  step,
  roles,
  note,
  onStart,
  onRoles
}: {
  menu: BotAgentMenu
  start: TeamStart
  step: CareStep | null
  roles: Roles
  /** Which computers this counts for. */
  note: string | null
  onStart: (next: TeamStart, step: CareStep | null) => void
  onRoles: (next: Roles) => void
}): React.JSX.Element {
  const t = useTranslate()
  const setups = [roles.workers, roles.small]
  const lists = useModelLists(
    HERE,
    [start, ...setups.map((each) => (each && !('step' in each) ? each : null))],
    true
  )
  const words = startWords(start, lists)
  const agent: BotAgent = isBotAgent(start.agent) ? start.agent : 'claude'
  const picker: PickerHost = {
    model: menu.model,
    choices: menu.choices,
    hostId: LOCAL_EXECUTION_HOST_ID
  }

  const role = (
    key: 'workers' | 'small',
    texts: { name: string; about: string; same: string; sameDetail?: string }
  ) => (
    <TeamRow
      control={
        <SetupPicker
          picker={picker}
          setup={roles[key]}
          fallback={agent}
          lists={lists}
          name={texts.name}
          same={{ label: texts.same, detail: texts.sameDetail }}
          onChange={(setup) => onRoles(withSetup(roles, key, setup))}
        />
      }
    >
      <RoleText name={texts.name} about={texts.about} />
    </TeamRow>
  )

  return (
    <TeamSection title={t('team.whoDoesWhat', 'Who does what')} note={note}>
      <TeamCard>
        <TeamRow
          control={
            <div role="group" aria-label={t('team.chats.name', 'Chats and bots')}>
              <BotAgentLaunchPicker
                {...picker}
                value={{ agent, launch: launchOfStart(start) }}
                trigger={
                  step
                    ? { label: careStepName(step, t), detail: words.label }
                    : { label: words.label, detail: words.detail }
                }
                care={{
                  stepName: null,
                  choices: stepChoices(agent, step, t, (next) => {
                    if (isCareAgent(agent)) {
                      onStart({ agent, ...CARE_SETUPS[agent][next] }, next)
                    }
                  })
                }}
                withPermission={false}
                withoutReset
                showChatDefaultHint={false}
                variant="switcher"
                browseOnTab
                onChange={(pick) => onStart(startOfLaunch(pick.agent, pick.launch), null)}
              />
            </div>
          }
        >
          <RoleText
            name={t('team.chats.name', 'Chats and bots')}
            about={t('team.chats.about', 'What you talk to. Counts for new chats')}
          />
        </TeamRow>
        {role('workers', {
          name: t('team.workers.name', 'Workers that build'),
          about: workersAtOnce(step, t),
          same: t('team.workers.same', 'Same as their chat')
        })}
        {role('small', {
          name: t('team.small.name', 'Small jobs'),
          about: t('team.small.about', 'Texts, looking something up'),
          same: t('team.small.same', 'Same as workers')
        })}
        <TeamRow
          control={
            <Select
              value={roles.secondLook ?? 'ask'}
              onValueChange={(value) => {
                const look = SECOND_LOOKS.find((each) => each === value)
                const { secondLook: _before, ...others } = roles
                onRoles(look && look !== 'ask' ? { ...others, secondLook: look } : others)
              }}
            >
              <SelectTrigger
                className="w-full font-medium"
                aria-label={t('team.secondLook.name', 'A second look')}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SECOND_LOOKS.map((look) => (
                  <SelectItem key={look} value={look}>
                    {secondLookWords(look, t)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          }
        >
          <RoleText
            name={t('team.secondLook.name', 'A second look')}
            about={t('team.secondLook.about', 'Before something risky goes out. For your bots')}
          />
        </TeamRow>
      </TeamCard>
    </TeamSection>
  )
}

function RoleText({ name, about }: { name: string; about: string }): React.JSX.Element {
  return (
    <>
      <div className="text-[13px] font-medium">{name}</div>
      <div className="text-xs text-muted-foreground">{about}</div>
    </>
  )
}

function SetupPicker({
  picker,
  setup,
  fallback,
  lists,
  name,
  same,
  onChange
}: {
  picker: PickerHost
  setup: TeamSetup | undefined
  /** The agent of the chats above, for a step that names none. */
  fallback: BotAgent
  lists: ReturnType<typeof useModelLists>
  name: string
  same: { label: string; detail?: string }
  onChange: (setup: TeamSetup | null) => void
}): React.JSX.Element {
  const t = useTranslate()
  const step = setup && 'step' in setup ? setup.step : null
  const named = setup?.agent ?? (step && !isCareAgent(fallback) ? 'claude' : fallback)
  const agent: BotAgent = isBotAgent(named) ? named : fallback
  const start = useMemo<TeamStart>(
    () =>
      step && isCareAgent(agent)
        ? { agent, ...CARE_SETUPS[agent][step] }
        : setup && !('step' in setup)
          ? setup
          : { agent },
    [agent, setup, step]
  )
  const words = startWords(start, lists)
  return (
    <div role="group" aria-label={name}>
      <BotAgentLaunchPicker
        {...picker}
        value={{ agent, launch: launchOfStart(start) }}
        trigger={
          step
            ? { label: careStepName(step, t), detail: words.label }
            : { label: words.label, detail: words.detail }
        }
        care={{
          stepName: null,
          choices: stepChoices(agent, step, t, (next) => onChange({ agent, step: next }))
        }}
        inherit={{ ...same, chosen: !setup, onChoose: () => onChange(null) }}
        withPermission={false}
        showChatDefaultHint={false}
        variant="switcher"
        browseOnTab
        onChange={(pick) => onChange(setupOfPick(pick.agent, pick.launch))}
      />
    </div>
  )
}
